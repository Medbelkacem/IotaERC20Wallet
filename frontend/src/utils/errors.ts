/**
 * Error normalisation.
 *
 * IPO
 *   INPUT    an unknown thrown value from ethers, the injected wallet, or the
 *            application itself.
 *   PROCESS  identify the failure class and map it to plain language.
 *   OUTPUT   a message a non-expert can act on.
 *
 * Why this module exists: the raw errors that surface from a wallet stack are
 * some of the least actionable text a user will ever be shown. "missing revert
 * data in call exception" and "Panic(0x11)" are diagnostics for a developer,
 * not instructions for a person trying to send tokens. Each case below is
 * mapped to a sentence that says what happened and what to do about it.
 */

/** Shape of the error objects ethers v6 and EIP-1193 wallets actually throw. */
interface EthersLikeError {
  code?: string | number;
  reason?: string | null;
  shortMessage?: string;
  message?: string;
  data?: unknown;
  info?: { error?: { message?: string; code?: number } };
  error?: { message?: string; code?: number };
}

/**
 * Narrows an unknown thrown value to something with error-like properties.
 *
 * @param error - The caught value.
 * @returns The same value, typed for property access.
 */
function asEthersError(error: unknown): EthersLikeError {
  return typeof error === "object" && error !== null ? (error as EthersLikeError) : {};
}

/**
 * Revert strings defined by the IotaToken contract, mapped to user-facing text.
 *
 * Matched by substring because providers wrap revert reasons differently:
 * Hardhat prefixes with "VM Exception while processing transaction: reverted
 * with reason string ...", while a live node returns the bare reason. Exact
 * equality would work in tests and fail in production.
 */
const CONTRACT_REVERTS: ReadonlyArray<readonly [needle: string, message: string]> = [
  ["Insufficient funds", "Rejected by the contract: your token balance is too low for this transfer."],
  [
    "Transfer to the zero address",
    "Rejected by the contract: tokens cannot be sent to the zero address.",
  ],
];

/**
 * Converts an unknown error into a message suitable for display.
 *
 * Ordering matters: wallet-level rejections are checked before contract
 * reverts, because a user dismissing the MetaMask prompt is by far the most
 * common "failure" and is not an error in any meaningful sense.
 *
 * @param error - The caught value.
 * @returns A single, actionable sentence.
 */
export function describeError(error: unknown): string {
  const err = asEthersError(error);

  // --- Wallet-level outcomes ------------------------------------------------

  // ethers v6 normalises user rejection to ACTION_REJECTED; raw EIP-1193
  // providers report numeric 4001. Both occur in practice.
  if (err.code === "ACTION_REJECTED" || err.code === 4001) {
    return "Transaction rejected in your wallet.";
  }

  if (err.code === "INSUFFICIENT_FUNDS") {
    return "Not enough ETH to pay for gas. This is the network fee, not your token balance.";
  }

  if (err.code === "NETWORK_ERROR") {
    return "Network error. Check that your node is running and the wallet is on the right chain.";
  }

  if (err.code === "UNSUPPORTED_OPERATION") {
    return "Your wallet does not support this operation. Make sure an account is connected.";
  }

  if (err.code === "NONCE_EXPIRED" || err.code === "REPLACEMENT_UNDERPRICED") {
    return "This transaction conflicts with a pending one. Wait for it to confirm, or reset the account nonce in your wallet.";
  }

  // --- Contract-level reverts ----------------------------------------------

  const haystack = [
    err.reason,
    err.shortMessage,
    err.info?.error?.message,
    err.error?.message,
    err.message,
  ]
    .filter((part): part is string => typeof part === "string")
    .join(" | ");

  for (const [needle, message] of CONTRACT_REVERTS) {
    if (haystack.includes(needle)) {
      return message;
    }
  }

  // Panic(0x11) is the EVM's arithmetic overflow/underflow signal. It should be
  // unreachable here — the contract's `require` catches an overdraft first —
  // but if it ever does surface, it must not reach the user as a hex code.
  if (haystack.includes("0x11") && haystack.toLowerCase().includes("panic")) {
    return "Arithmetic error in the contract (overflow or underflow). The transaction was rejected and nothing changed.";
  }

  // --- Fallbacks ------------------------------------------------------------

  if (typeof err.reason === "string" && err.reason !== "") {
    return err.reason;
  }

  if (typeof err.shortMessage === "string" && err.shortMessage !== "") {
    return err.shortMessage;
  }

  if (typeof err.message === "string" && err.message !== "") {
    // Provider messages can be paragraphs long. Trim to something a toast can
    // hold without pushing the rest of the UI off screen.
    return err.message.length > 200 ? `${err.message.slice(0, 197)}…` : err.message;
  }

  return "The transaction failed for an unknown reason.";
}

/**
 * Reports whether an error represents the user declining in their wallet.
 *
 * Callers use this to stay quiet rather than raising an error toast: a
 * deliberate cancellation is a normal outcome, not a fault.
 *
 * @param error - The caught value.
 * @returns True when the user dismissed the wallet prompt.
 */
export function isUserRejection(error: unknown): boolean {
  const err = asEthersError(error);
  return err.code === "ACTION_REJECTED" || err.code === 4001;
}
