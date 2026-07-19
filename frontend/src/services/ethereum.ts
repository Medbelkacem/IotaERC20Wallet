import { BrowserProvider, type JsonRpcSigner } from "ethers";
import type { InjectedProvider } from "@/types";

/**
 * Wallet / provider access layer.
 *
 * IPO
 *   INPUT    the EIP-1193 provider injected at `window.ethereum`.
 *   PROCESS  wrap it in an ethers `BrowserProvider`, request account access,
 *            and read chain identity.
 *   OUTPUT   a provider, a signer, and the connected account.
 *
 * Every function here is deliberately free of React. Keeping the chain plumbing
 * out of components means it can be reasoned about — and reused — without a
 * render cycle in the picture, and the hooks layer stays thin enough to read.
 */

/**
 * Returns the injected provider, or null when no wallet is installed.
 *
 * @returns The EIP-1193 provider at `window.ethereum`, or null.
 */
export function getInjectedProvider(): InjectedProvider | null {
  if (typeof window === "undefined") {
    return null;
  }
  return window.ethereum ?? null;
}

/**
 * Reports whether an injected wallet is available.
 *
 * @returns True when `window.ethereum` is present.
 */
export function isWalletAvailable(): boolean {
  return getInjectedProvider() !== null;
}

/**
 * Creates an ethers provider over the injected wallet.
 *
 * @returns A `BrowserProvider`, or null when no wallet is installed.
 */
export function createProvider(): BrowserProvider | null {
  const injected = getInjectedProvider();
  if (injected === null) {
    return null;
  }

  // `any` as the network argument tells ethers not to pin the chain id at
  // construction. Without it, a user switching networks in MetaMask puts the
  // provider into a permanent "network changed" error state instead of simply
  // reporting the new chain.
  return new BrowserProvider(injected, "any");
}

/**
 * Requests account access, prompting the wallet if the site is not yet
 * authorised.
 *
 * @param provider - An ethers provider over the injected wallet.
 * @returns The signer for the selected account.
 * @throws When the user declines the prompt, or no account is available.
 */
export async function requestSigner(provider: BrowserProvider): Promise<JsonRpcSigner> {
  // `eth_requestAccounts` is what opens the MetaMask prompt. `getSigner` alone
  // resolves against an already-authorised account and would fail silently for
  // a first-time visitor.
  await provider.send("eth_requestAccounts", []);
  return provider.getSigner();
}

/**
 * Reads already-authorised accounts WITHOUT prompting.
 *
 * Used on page load to restore a session the user previously approved.
 * `eth_accounts` returns an empty array when the site is not authorised, which
 * is the correct silent behaviour — a wallet prompt that appears unbidden on
 * every page load is a dark pattern.
 *
 * @param provider - An ethers provider over the injected wallet.
 * @returns Checksummed addresses, empty when the site is not authorised.
 */
export async function getAuthorisedAccounts(provider: BrowserProvider): Promise<string[]> {
  try {
    const accounts = await provider.send("eth_accounts", []);
    return Array.isArray(accounts) ? (accounts as string[]) : [];
  } catch {
    // A wallet that is locked or mid-initialisation can reject this. Treating
    // it as "no accounts" is correct: the user simply is not connected yet.
    return [];
  }
}

/**
 * Reads the chain id the wallet is currently on.
 *
 * @param provider - An ethers provider over the injected wallet.
 * @returns The chain id.
 */
export async function getChainId(provider: BrowserProvider): Promise<number> {
  const network = await provider.getNetwork();
  // A chain id is a small integer, far below MAX_SAFE_INTEGER, so this
  // narrowing is exact. It is the one place a bigint is intentionally
  // converted, and the lint rule is disabled only on this line.
  // eslint-disable-next-line no-restricted-syntax -- chain ids are small integers; conversion is exact
  return Number(network.chainId);
}

/**
 * Asks the wallet to switch to a given chain.
 *
 * @param chainId - Target chain id.
 * @throws When the wallet declines, or does not know the chain.
 */
export async function switchChain(chainId: number): Promise<void> {
  const injected = getInjectedProvider();
  if (injected === null) {
    throw new Error("No wallet is installed.");
  }

  // The RPC expects a hex-encoded chain id, not a decimal number.
  await injected.request({
    method: "wallet_switchEthereumChain",
    params: [{ chainId: `0x${chainId.toString(16)}` }],
  });
}

/**
 * Subscribes to wallet account and chain changes.
 *
 * Both events invalidate everything the app has cached, so callers generally
 * respond by rebuilding their state from scratch.
 *
 * @param onAccountsChanged - Called with the new account list. An empty array
 *                            means the user disconnected the site.
 * @param onChainChanged - Called when the active chain changes.
 * @returns A cleanup function that removes both listeners.
 */
export function subscribeToWalletEvents(
  onAccountsChanged: (accounts: string[]) => void,
  onChainChanged: () => void,
): () => void {
  const injected = getInjectedProvider();

  // `on` / `removeListener` are conventional but not mandated by EIP-1193, so
  // a provider may legitimately lack them. Returning a no-op cleanup keeps the
  // caller's `useEffect` contract intact either way.
  if (injected?.on === undefined || injected.removeListener === undefined) {
    return () => undefined;
  }

  const handleAccounts = (...args: unknown[]): void => {
    const accounts = args[0];
    onAccountsChanged(Array.isArray(accounts) ? (accounts as string[]) : []);
  };

  const handleChain = (): void => {
    onChainChanged();
  };

  injected.on("accountsChanged", handleAccounts);
  injected.on("chainChanged", handleChain);

  return () => {
    injected.removeListener?.("accountsChanged", handleAccounts);
    injected.removeListener?.("chainChanged", handleChain);
  };
}
