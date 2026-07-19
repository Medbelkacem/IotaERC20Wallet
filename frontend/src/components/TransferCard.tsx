import { useCallback, useState, type FormEvent } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useTransfer } from "@/hooks/useTransfer";
import { formatEthAmount, formatGwei, formatTokenAmount } from "@/utils/format";
import type { JsonRpcSigner } from "ethers";
import type { TokenBalance, TokenMetadata } from "@/types";

/**
 * Transfer form.
 *
 * IPO
 *   INPUT     recipient address and amount, typed by the user
 *      ↓
 *   VALIDATE  regex → zero address → EIP-55 checksum; and for the amount,
 *             shape → parseUnits → non-negative → within balance
 *      ↓
 *   CONVERT   decimal string → bigint base units
 *      ↓
 *   PROCESS   estimate gas (optional) → sign in wallet → broadcast → confirm
 *      ↓
 *   OUTPUT    toast notifications; balance and history refresh from the
 *             on-chain `Transfer` event
 *
 * This component owns only the form's local text state. Every rule about what
 * constitutes a valid transfer lives in `utils/validation`, and the pipeline
 * lives in `useTransfer` — so the same rules apply no matter which surface
 * calls them.
 */
export interface TransferCardProps {
  signer: JsonRpcSigner | null;
  metadata: TokenMetadata | null;
  balance: TokenBalance | null;
  isConnected: boolean;
  onTransferConfirmed: () => void;
}

export function TransferCard({
  signer,
  metadata,
  balance,
  isConnected,
  onTransferConfirmed,
}: TransferCardProps): JSX.Element {
  const [recipient, setRecipient] = useState("");
  const [amount, setAmount] = useState("");

  const transfer = useTransfer(
    signer,
    metadata,
    balance?.raw ?? null,
    onTransferConfirmed,
  );

  const isReady = isConnected && signer !== null && metadata !== null && balance !== null;

  const handleSubmit = useCallback(
    async (event: FormEvent<HTMLFormElement>): Promise<void> => {
      event.preventDefault();

      const confirmed = await transfer.send(recipient, amount);
      if (confirmed) {
        setRecipient("");
        setAmount("");
        transfer.reset();
      }
    },
    [transfer, recipient, amount],
  );

  /**
   * Fills the amount field with the entire balance.
   *
   * Uses the FULL-precision string, not the truncated display value. A
   * truncated "Max" would either leave dust stranded or — if it rounded up —
   * fail validation as an overdraft.
   */
  const handleMax = useCallback((): void => {
    if (balance === null || metadata === null) {
      return;
    }
    setAmount(formatTokenAmount(balance.raw, metadata.decimals));
  }, [balance, metadata]);

  const handleEstimate = useCallback((): void => {
    void transfer.estimate(recipient, amount);
  }, [transfer, recipient, amount]);

  return (
    <Card title="Send tokens">
      <form onSubmit={(event) => void handleSubmit(event)} noValidate className="space-y-4">
        <Input
          label="Recipient address"
          placeholder="0x…"
          value={recipient}
          onChange={(event) => setRecipient(event.target.value)}
          error={transfer.errors.recipient}
          hint="Must be a checksummed address. The zero address is rejected."
          disabled={!isReady || transfer.isSubmitting}
          autoComplete="off"
          spellCheck={false}
          mono
        />

        <Input
          label={`Amount${metadata !== null ? ` (${metadata.symbol})` : ""}`}
          placeholder="0.0"
          inputMode="decimal"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          error={transfer.errors.amount}
          hint={
            metadata !== null && balance !== null
              ? `Available: ${formatTokenAmount(balance.raw, metadata.decimals)} ${metadata.symbol} · up to ${metadata.decimals} decimals`
              : "Connect a wallet to see your available balance."
          }
          disabled={!isReady || transfer.isSubmitting}
          autoComplete="off"
          spellCheck={false}
          mono
          trailing={
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleMax}
              disabled={!isReady || transfer.isSubmitting}
              className="shrink-0"
            >
              Max
            </Button>
          }
        />

        {transfer.gasEstimate !== null && (
          <div className="animate-fade-in rounded-lg border border-edge bg-surface-raised p-3.5">
            <p className="mb-2.5 text-xs font-medium text-content-muted">Estimated network fee</p>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
              <dt className="text-content-faint">Gas limit</dt>
              <dd className="text-right font-mono text-content">
                {transfer.gasEstimate.gasLimit.toString()}
              </dd>

              <dt className="text-content-faint">Gas price</dt>
              <dd className="text-right font-mono text-content">
                {formatGwei(transfer.gasEstimate.gasPrice)} gwei
              </dd>

              <dt className="text-content-faint">Total fee</dt>
              <dd className="text-right font-mono font-medium text-content">
                ~{formatEthAmount(transfer.gasEstimate.totalFeeWei)} ETH
              </dd>
            </dl>
            <p className="mt-2.5 border-t border-edge pt-2.5 text-[11px] leading-relaxed text-content-faint">
              Paid in ETH, not {metadata?.symbol ?? "tokens"}. A successful estimate also confirms
              the transfer would not revert.
            </p>
          </div>
        )}

        <div className="flex flex-col gap-2 pt-1 sm:flex-row">
          <Button
            type="button"
            variant="secondary"
            onClick={handleEstimate}
            isLoading={transfer.isEstimating}
            disabled={!isReady || transfer.isSubmitting}
            className="sm:flex-1"
          >
            Estimate fee
          </Button>

          <Button
            type="submit"
            variant="primary"
            isLoading={transfer.isSubmitting}
            disabled={!isReady}
            className="sm:flex-1"
          >
            {transfer.isSubmitting ? "Sending…" : "Send transfer"}
          </Button>
        </div>

        {!isConnected && (
          <p className="text-xs text-content-faint">
            Connect a wallet to send tokens.
          </p>
        )}
      </form>
    </Card>
  );
}
