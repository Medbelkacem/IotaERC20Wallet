/**
 * Shared application types.
 *
 * IPO
 *   INPUT    n/a — this module is type-only and emits no runtime code.
 *   PROCESS  n/a.
 *   OUTPUT   the vocabulary every other module is written against.
 *
 * A note that governs this whole file: every on-chain quantity is typed
 * `bigint`, never `number`. That is not a stylistic preference. A uint256
 * carries up to 78 decimal digits; a JavaScript `number` is an IEEE-754 double
 * that represents integers exactly only to 2**53-1. Typing a balance as
 * `number` would make the corruption a compile-time-legal operation.
 *
 * `number` appears only for values that are genuinely small and bounded:
 * `decimals` (a uint8), `chainId`, and block numbers.
 */

import type { Eip1193Provider } from "ethers";

/** Lifecycle of the wallet connection, as a discriminated set of states. */
export type WalletStatus =
  | "unsupported" // no injected provider — MetaMask is not installed
  | "disconnected" // provider present, no account authorised
  | "connecting" // account request in flight
  | "connected" // ready to read and write
  | "wrong-network"; // connected, but on a chain the contract is not deployed to

/** Everything the UI needs to know about the current wallet session. */
export interface WalletState {
  status: WalletStatus;
  /** EIP-55 checksummed address of the connected account, or null. */
  address: string | null;
  /** Chain id the wallet is currently on, or null when disconnected. */
  chainId: number | null;
  /** Human-readable network name derived from the chain id. */
  networkName: string | null;
  /** Last connection error, surfaced to the user. */
  error: string | null;
}

/** Immutable metadata read once from the token contract. */
export interface TokenMetadata {
  name: string;
  symbol: string;
  /** uint8 on-chain, so `number` is exact and safe here. */
  decimals: number;
  /** Raw base units. bigint — this is a uint256. */
  totalSupply: bigint;
}

/** A balance in both of its representations, carried together. */
export interface TokenBalance {
  /** The exact uint256 as it exists on-chain. The source of truth. */
  raw: bigint;
  /** `raw` scaled by 10**decimals, as a decimal string. For display only. */
  formatted: string;
}

/** Direction of a transfer relative to the connected account. */
export type TransferDirection = "in" | "out" | "self" | "mint";

/** One `Transfer` event, normalised for rendering. */
export interface TransferRecord {
  /** `${transactionHash}-${logIndex}` — unique even within one transaction. */
  id: string;
  txHash: string;
  from: string;
  to: string;
  /** Raw base units. bigint, always. */
  value: bigint;
  /** `value` formatted for display. */
  valueFormatted: string;
  blockNumber: number;
  /** Unix seconds from the block header; null while still being resolved. */
  timestamp: number | null;
  direction: TransferDirection;
  status: "pending" | "confirmed";
}

/** Result of a gas estimate performed before a transfer is signed. */
export interface GasEstimate {
  /** Gas units the call is expected to consume. */
  gasLimit: bigint;
  /** Effective price per gas in wei (maxFeePerGas, or gasPrice on legacy chains). */
  gasPrice: bigint;
  /** `gasLimit * gasPrice`, in wei. */
  totalFeeWei: bigint;
  /** `totalFeeWei` rendered in ETH, for display. */
  totalFeeEth: string;
}

/**
 * Outcome of a validation routine.
 *
 * A discriminated union rather than `{ ok: boolean; value?: T; error?: string }`
 * so that TypeScript narrows `value` to non-optional on the success branch. The
 * looser shape would let a caller read `result.value` without checking `ok`.
 */
export type ValidationResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: string };

/** Toast notification severity. */
export type ToastVariant = "success" | "error" | "info" | "pending";

/** A single toast notification. */
export interface Toast {
  id: string;
  variant: ToastVariant;
  title: string;
  message?: string;
  /** Optional transaction hash, rendered as a monospace detail line. */
  txHash?: string;
  /** Milliseconds before auto-dismiss. `null` means it stays until dismissed. */
  durationMs: number | null;
}

/**
 * The EIP-1193 provider injected by MetaMask at `window.ethereum`.
 *
 * `Eip1193Provider` from ethers covers `request`, but not the event methods
 * wallets add on top, so those are declared here. They are optional because a
 * conforming EIP-1193 provider is not obliged to implement them.
 */
export interface InjectedProvider extends Eip1193Provider {
  isMetaMask?: boolean;
  on?(event: string, handler: (...args: unknown[]) => void): void;
  removeListener?(event: string, handler: (...args: unknown[]) => void): void;
}

declare global {
  interface Window {
    ethereum?: InjectedProvider;
  }
}
