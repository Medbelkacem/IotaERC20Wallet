import { useCallback, useMemo, useRef, useState } from "react";
import type { JsonRpcSigner } from "ethers";
import { estimateTransferGas, submitTransfer } from "@/services/tokenService";
import { validateAddress, validateAmount } from "@/utils/validation";
import { describeError, isUserRejection } from "@/utils/errors";
import { useToast } from "@/hooks/useToast";
import { shortenHash } from "@/utils/format";
import type { GasEstimate, TokenMetadata } from "@/types";

/**
 * Transfer submission hook.
 *
 * IPO — this hook IS the transaction pipeline described in the README:
 *
 *   INPUT     recipient string, amount string
 *      ↓
 *   VALIDATE  shape, checksum, zero address, non-negative, decimals, balance
 *      ↓
 *   CONVERT   amount string -> bigint base units (parseUnits)
 *      ↓
 *   SIGN      wallet prompt
 *      ↓
 *   BROADCAST transaction hash available here
 *      ↓
 *   CONFIRM   await inclusion in a block
 *      ↓
 *   OUTPUT    success notification; the `Transfer` event subscription in
 *             `useToken` independently refreshes balance and history
 *
 * A deliberate omission: this hook does NOT update the balance itself. It calls
 * back to the caller on success, and the authoritative refresh comes from the
 * on-chain event. Optimistically decrementing a local balance would show the
 * user a state that may never exist — a pending transaction can be dropped,
 * replaced, or reverted.
 */

export interface TransferFormErrors {
  recipient: string | null;
  amount: string | null;
}

export interface UseTransferResult {
  isSubmitting: boolean;
  isEstimating: boolean;
  gasEstimate: GasEstimate | null;
  errors: TransferFormErrors;
  /** Hash of the in-flight or most recent transaction. */
  txHash: string | null;
  /** Validates both fields and paints errors. Returns the parsed values. */
  validate: (recipient: string, amount: string) => { to: string; value: bigint } | null;
  /** Estimates gas for the current inputs. */
  estimate: (recipient: string, amount: string) => Promise<void>;
  /** Runs the full transfer pipeline. Resolves true when confirmed. */
  send: (recipient: string, amount: string) => Promise<boolean>;
  /** Clears errors, the gas estimate, and the last hash. */
  reset: () => void;
}

const NO_ERRORS: TransferFormErrors = { recipient: null, amount: null };

export function useTransfer(
  signer: JsonRpcSigner | null,
  metadata: TokenMetadata | null,
  balance: bigint | null,
  onConfirmed: () => void,
): UseTransferResult {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isEstimating, setIsEstimating] = useState(false);
  const [gasEstimate, setGasEstimate] = useState<GasEstimate | null>(null);
  const [errors, setErrors] = useState<TransferFormErrors>(NO_ERRORS);
  const [txHash, setTxHash] = useState<string | null>(null);

  const toast = useToast();

  /**
   * Mirrors the confirmation callback into a ref.
   *
   * `onConfirmed` is typically an inline arrow from the parent, so its identity
   * changes on every render. Depending on it directly would rebuild `send` each
   * render and invalidate every downstream memo. The ref keeps the callback
   * current without making it a dependency.
   */
  const onConfirmedRef = useRef(onConfirmed);
  onConfirmedRef.current = onConfirmed;

  const reset = useCallback((): void => {
    setErrors(NO_ERRORS);
    setGasEstimate(null);
    setTxHash(null);
  }, []);

  /**
   * Validates both fields, sets error state, and returns parsed values.
   *
   * Both validators always run — the function does not short-circuit after the
   * first failure — so a user with two bad fields sees both problems at once
   * rather than fixing one to discover the next.
   */
  const validate = useCallback(
    (recipient: string, amount: string): { to: string; value: bigint } | null => {
      if (metadata === null || balance === null) {
        setErrors({ recipient: null, amount: "Token data is still loading." });
        return null;
      }

      const addressResult = validateAddress(recipient);
      const amountResult = validateAmount(amount, balance, metadata.decimals, metadata.symbol);

      setErrors({
        recipient: addressResult.ok ? null : addressResult.error,
        amount: amountResult.ok ? null : amountResult.error,
      });

      if (!addressResult.ok || !amountResult.ok) {
        return null;
      }

      return { to: addressResult.value, value: amountResult.value };
    },
    [metadata, balance],
  );

  /** Estimates gas, which also serves as a free pre-flight revert check. */
  const estimate = useCallback(
    async (recipient: string, amount: string): Promise<void> => {
      if (signer === null) {
        return;
      }

      const validated = validate(recipient, amount);
      if (validated === null) {
        setGasEstimate(null);
        return;
      }

      setIsEstimating(true);
      try {
        setGasEstimate(await estimateTransferGas(signer, validated.to, validated.value));
      } catch (caught) {
        setGasEstimate(null);
        toast.error("Gas estimation failed", describeError(caught));
      } finally {
        setIsEstimating(false);
      }
    },
    [signer, validate, toast],
  );

  /** Runs the full pipeline: validate -> sign -> broadcast -> confirm. */
  const send = useCallback(
    async (recipient: string, amount: string): Promise<boolean> => {
      if (signer === null || metadata === null) {
        toast.error("Wallet not connected", "Connect a wallet before sending.");
        return false;
      }

      const validated = validate(recipient, amount);
      if (validated === null) {
        return false;
      }

      setIsSubmitting(true);
      setTxHash(null);

      // A single toast is carried through the whole flow and updated in place,
      // rather than stacking three separate notifications for one action.
      const toastId = toast.pending("Waiting for signature", "Confirm the transaction in your wallet.");

      try {
        const tx = await submitTransfer(signer, validated.to, validated.value);
        setTxHash(tx.hash);

        toast.update(toastId, {
          title: "Transaction broadcast",
          message: `Waiting for confirmation… ${shortenHash(tx.hash)}`,
          txHash: tx.hash,
        });

        const receipt = await tx.wait();

        // `wait()` resolves to null if the transaction was replaced. Treating
        // that as success would report a transfer that never happened.
        if (receipt === null) {
          toast.update(toastId, {
            variant: "error",
            title: "Transaction replaced",
            message: "The transaction was replaced or dropped before confirmation.",
          });
          return false;
        }

        // status === 0 means the transaction was mined but reverted. Gas is
        // still spent, and nothing changed on-chain.
        if (receipt.status === 0) {
          toast.update(toastId, {
            variant: "error",
            title: "Transaction reverted",
            message: "The transaction was mined but reverted. No tokens were transferred.",
            txHash: tx.hash,
          });
          return false;
        }

        toast.update(toastId, {
          variant: "success",
          title: "Transfer confirmed",
          message: `Sent to ${validated.to.slice(0, 10)}… in block ${receipt.blockNumber}.`,
          txHash: tx.hash,
        });

        // The event subscription refreshes independently; this makes the
        // sender's own update immediate rather than waiting on a poll cycle.
        onConfirmedRef.current();
        setGasEstimate(null);
        return true;
      } catch (caught) {
        if (isUserRejection(caught)) {
          // Declining is a normal outcome, not a failure worth an error toast.
          toast.dismiss(toastId);
        } else {
          toast.update(toastId, {
            variant: "error",
            title: "Transfer failed",
            message: describeError(caught),
          });
        }
        return false;
      } finally {
        setIsSubmitting(false);
      }
    },
    [signer, metadata, validate, toast],
  );

  return useMemo(
    () => ({
      isSubmitting,
      isEstimating,
      gasEstimate,
      errors,
      txHash,
      validate,
      estimate,
      send,
      reset,
    }),
    [isSubmitting, isEstimating, gasEstimate, errors, txHash, validate, estimate, send, reset],
  );
}
