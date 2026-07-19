import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getAddress, type BrowserProvider, type JsonRpcSigner } from "ethers";
import {
  createProvider,
  getAuthorisedAccounts,
  getChainId,
  isWalletAvailable,
  requestSigner,
  subscribeToWalletEvents,
  switchChain,
} from "@/services/ethereum";
import { CHAIN_ID, networkNameFor } from "@/config";
import { describeError, isUserRejection } from "@/utils/errors";
import type { WalletState } from "@/types";

/**
 * Wallet connection hook.
 *
 * IPO
 *   INPUT    the injected provider, plus user intent (a click on "Connect").
 *   PROCESS  request access, read chain identity, and track wallet-side
 *            account and network changes.
 *   OUTPUT   a `WalletState` for rendering, plus `provider` and `signer`
 *            handles for the data layer.
 *
 * Owns exactly one concern: who is connected and on what chain. Token reads
 * and writes live in `useToken`, so neither hook has to grow a second reason
 * to re-render.
 */

export interface UseWalletResult {
  state: WalletState;
  provider: BrowserProvider | null;
  signer: JsonRpcSigner | null;
  /** True while an account request is in flight. */
  isConnecting: boolean;
  /** Opens the wallet prompt and connects. */
  connect: () => Promise<void>;
  /** Clears local session state. */
  disconnect: () => void;
  /** Asks the wallet to switch to the contract's chain. */
  switchToTargetChain: () => Promise<void>;
}

const INITIAL_STATE: WalletState = {
  status: "disconnected",
  address: null,
  chainId: null,
  networkName: null,
  error: null,
};

export function useWallet(): UseWalletResult {
  const [state, setState] = useState<WalletState>(INITIAL_STATE);
  const [provider, setProvider] = useState<BrowserProvider | null>(null);
  const [signer, setSigner] = useState<JsonRpcSigner | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);

  /**
   * Guards against state updates after unmount.
   *
   * Wallet operations are user-paced — a MetaMask prompt can sit open for
   * minutes — so a component can easily unmount mid-await. Writing state then
   * is a memory leak and, in React 18 StrictMode, a confusing double-render.
   */
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const safeSetState = useCallback((next: WalletState) => {
    if (mountedRef.current) {
      setState(next);
    }
  }, []);

  /**
   * Builds session state from an authorised account.
   *
   * Shared by the explicit connect path and the silent restore-on-load path,
   * so both produce identical state for the same wallet condition.
   */
  const establishSession = useCallback(
    async (activeProvider: BrowserProvider, account: string): Promise<void> => {
      const chainId = await getChainId(activeProvider);
      const address = getAddress(account);

      if (chainId !== CHAIN_ID) {
        // Connected, but the contract does not exist on this chain. A distinct
        // state rather than an error: the account is valid and one click fixes
        // it, so the UI can offer that click instead of a dead end.
        setSigner(null);
        safeSetState({
          status: "wrong-network",
          address,
          chainId,
          networkName: networkNameFor(chainId),
          error: null,
        });
        return;
      }

      const activeSigner = await activeProvider.getSigner();
      if (!mountedRef.current) {
        return;
      }

      setSigner(activeSigner);
      safeSetState({
        status: "connected",
        address,
        chainId,
        networkName: networkNameFor(chainId),
        error: null,
      });
    },
    [safeSetState],
  );

  /** Explicit connect. Opens the wallet prompt. */
  const connect = useCallback(async (): Promise<void> => {
    if (!isWalletAvailable()) {
      safeSetState({ ...INITIAL_STATE, status: "unsupported" });
      return;
    }

    const activeProvider = createProvider();
    if (activeProvider === null) {
      safeSetState({ ...INITIAL_STATE, status: "unsupported" });
      return;
    }

    setIsConnecting(true);
    safeSetState({ ...INITIAL_STATE, status: "connecting" });

    try {
      const activeSigner = await requestSigner(activeProvider);
      const account = await activeSigner.getAddress();

      if (!mountedRef.current) {
        return;
      }

      setProvider(activeProvider);
      await establishSession(activeProvider, account);
    } catch (error) {
      // A user closing the prompt is a normal outcome, not a fault. It returns
      // to the disconnected state silently rather than raising an error.
      safeSetState({
        ...INITIAL_STATE,
        status: "disconnected",
        error: isUserRejection(error) ? null : describeError(error),
      });
    } finally {
      if (mountedRef.current) {
        setIsConnecting(false);
      }
    }
  }, [establishSession, safeSetState]);

  /**
   * Clears local session state.
   *
   * Note what this does NOT do: EIP-1193 has no "disconnect" method, so a site
   * cannot revoke its own permission. The wallet still considers this site
   * authorised, and the user can revoke it from within MetaMask. Calling this
   * "disconnect" while only clearing local state would be misleading, so the
   * UI labels it accordingly.
   */
  const disconnect = useCallback((): void => {
    setSigner(null);
    setProvider(null);
    safeSetState(INITIAL_STATE);
  }, [safeSetState]);

  /** Asks the wallet to switch to the chain the contract is deployed on. */
  const switchToTargetChain = useCallback(async (): Promise<void> => {
    try {
      await switchChain(CHAIN_ID);
      // No state update here: the wallet emits `chainChanged`, and the
      // subscription below rebuilds the session. Updating optimistically would
      // race with that event and could leave the UI describing a chain the
      // wallet never actually switched to.
    } catch (error) {
      if (!isUserRejection(error)) {
        safeSetState({ ...state, error: describeError(error) });
      }
    }
  }, [safeSetState, state]);

  /**
   * Restores a previously-approved session on mount, WITHOUT prompting.
   *
   * `eth_accounts` returns an empty array when the site is not authorised, so
   * a first-time visitor sees no wallet popup. A prompt that appears unbidden
   * on page load is a dark pattern.
   */
  useEffect(() => {
    if (!isWalletAvailable()) {
      safeSetState({ ...INITIAL_STATE, status: "unsupported" });
      return;
    }

    const activeProvider = createProvider();
    if (activeProvider === null) {
      return;
    }

    let cancelled = false;

    void (async () => {
      try {
        const accounts = await getAuthorisedAccounts(activeProvider);
        const first = accounts[0];

        if (cancelled || first === undefined) {
          return;
        }

        setProvider(activeProvider);
        await establishSession(activeProvider, first);
      } catch {
        // A locked or initialising wallet is not an error worth showing on
        // load — the user has not asked for anything yet.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [establishSession, safeSetState]);

  /**
   * Tracks wallet-side account and chain changes.
   *
   * Both are handled by rebuilding session state rather than by reloading the
   * page. A full reload would also discard transfer history and any pending
   * transaction the user is watching.
   */
  useEffect(() => {
    return subscribeToWalletEvents(
      (accounts) => {
        const first = accounts[0];

        if (first === undefined) {
          // The user disconnected this site from within the wallet.
          setSigner(null);
          setProvider(null);
          safeSetState(INITIAL_STATE);
          return;
        }

        const activeProvider = createProvider();
        if (activeProvider !== null) {
          setProvider(activeProvider);
          void establishSession(activeProvider, first);
        }
      },
      () => {
        // Chain changed. The old provider has a stale network cached, so a
        // fresh one is built rather than reusing it.
        const activeProvider = createProvider();
        if (activeProvider === null) {
          return;
        }

        setProvider(activeProvider);

        void (async () => {
          const accounts = await getAuthorisedAccounts(activeProvider);
          const first = accounts[0];
          if (first !== undefined) {
            await establishSession(activeProvider, first);
          }
        })();
      },
    );
  }, [establishSession, safeSetState]);

  return useMemo(
    () => ({
      state,
      provider,
      signer,
      isConnecting,
      connect,
      disconnect,
      switchToTargetChain,
    }),
    [state, provider, signer, isConnecting, connect, disconnect, switchToTargetChain],
  );
}
