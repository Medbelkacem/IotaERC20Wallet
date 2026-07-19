import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BrowserProvider } from "ethers";
import {
  fetchBalance,
  fetchTokenMetadata,
  fetchTransferHistory,
  subscribeToTransfers,
} from "@/services/tokenService";
import { describeError } from "@/utils/errors";
import type { TokenBalance, TokenMetadata, TransferRecord } from "@/types";

/**
 * Token data hook: metadata, balance, and transfer history.
 *
 * IPO
 *   INPUT    a connected provider and account.
 *   PROCESS  load metadata once, then keep balance and history current — on
 *            demand and in response to on-chain `Transfer` events.
 *   OUTPUT   token metadata, the current balance, the history list, and their
 *            loading states.
 *
 * THE RULE THIS HOOK ENFORCES: balance is always re-read from the chain, never
 * computed locally. Deriving `balance - amount` after a send assumes this
 * account's balance changed by exactly that much and nothing else happened —
 * false the moment a second transaction from the same account, or an incoming
 * transfer, lands in the same block. `balanceOf` is a free `eth_call`, so
 * there is no reason to guess.
 */

export interface UseTokenResult {
  metadata: TokenMetadata | null;
  balance: TokenBalance | null;
  history: TransferRecord[];
  isLoadingMetadata: boolean;
  isLoadingBalance: boolean;
  isLoadingHistory: boolean;
  error: string | null;
  /** Re-reads the balance from the chain. */
  refreshBalance: () => Promise<void>;
  /** Re-reads transfer history from the chain. */
  refreshHistory: () => Promise<void>;
  /** Re-reads both. */
  refreshAll: () => Promise<void>;
}

export function useToken(
  provider: BrowserProvider | null,
  account: string | null,
): UseTokenResult {
  const [metadata, setMetadata] = useState<TokenMetadata | null>(null);
  const [balance, setBalance] = useState<TokenBalance | null>(null);
  const [history, setHistory] = useState<TransferRecord[]>([]);

  const [isLoadingMetadata, setIsLoadingMetadata] = useState(false);
  const [isLoadingBalance, setIsLoadingBalance] = useState(false);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  /**
   * Mirrors `metadata` into a ref.
   *
   * The event subscription below must read the current decimals when a
   * transfer arrives, but must NOT re-subscribe every time metadata changes —
   * tearing down and rebuilding a filter on every render would drop events in
   * the gap. A ref gives the callback a live value without becoming a
   * dependency.
   */
  const metadataRef = useRef<TokenMetadata | null>(null);
  useEffect(() => {
    metadataRef.current = metadata;
  }, [metadata]);

  /** Loads immutable token metadata. Runs once per provider. */
  useEffect(() => {
    if (provider === null) {
      setMetadata(null);
      return;
    }

    let cancelled = false;
    setIsLoadingMetadata(true);

    void (async () => {
      try {
        const result = await fetchTokenMetadata(provider);
        if (!cancelled && mountedRef.current) {
          setMetadata(result);
          setError(null);
        }
      } catch (caught) {
        if (!cancelled && mountedRef.current) {
          // The overwhelmingly common cause is a contract address that does not
          // exist on the connected chain — a stale .env.local after switching
          // networks, or a local node that has been restarted.
          setError(
            `Could not read the token contract. Check that it is deployed on this network. (${describeError(caught)})`,
          );
        }
      } finally {
        if (!cancelled && mountedRef.current) {
          setIsLoadingMetadata(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [provider]);

  /** Re-reads the balance from the chain. */
  const refreshBalance = useCallback(async (): Promise<void> => {
    const currentMetadata = metadataRef.current;
    if (provider === null || account === null || currentMetadata === null) {
      return;
    }

    setIsLoadingBalance(true);
    try {
      const result = await fetchBalance(provider, account, currentMetadata.decimals);
      if (mountedRef.current) {
        setBalance(result);
      }
    } catch (caught) {
      if (mountedRef.current) {
        setError(describeError(caught));
      }
    } finally {
      if (mountedRef.current) {
        setIsLoadingBalance(false);
      }
    }
  }, [provider, account]);

  /** Re-reads transfer history from the chain. */
  const refreshHistory = useCallback(async (): Promise<void> => {
    const currentMetadata = metadataRef.current;
    if (provider === null || account === null || currentMetadata === null) {
      return;
    }

    setIsLoadingHistory(true);
    try {
      const result = await fetchTransferHistory(provider, account, currentMetadata.decimals);
      if (mountedRef.current) {
        setHistory(result);
      }
    } catch (caught) {
      if (mountedRef.current) {
        // History is supplementary. A failure here degrades one card; it must
        // not blank the balance the user actually came for.
        setError(describeError(caught));
      }
    } finally {
      if (mountedRef.current) {
        setIsLoadingHistory(false);
      }
    }
  }, [provider, account]);

  const refreshAll = useCallback(async (): Promise<void> => {
    await Promise.all([refreshBalance(), refreshHistory()]);
  }, [refreshBalance, refreshHistory]);

  /** Initial load, and reload whenever the account or metadata changes. */
  useEffect(() => {
    if (provider === null || account === null || metadata === null) {
      setBalance(null);
      setHistory([]);
      return;
    }

    void refreshAll();
  }, [provider, account, metadata, refreshAll]);

  /**
   * Live `Transfer` subscription.
   *
   * This is what makes the UI event-driven rather than poll-on-click. It also
   * catches INCOMING transfers the page never initiated — something no amount
   * of local bookkeeping around the send path would ever notice.
   */
  useEffect(() => {
    if (provider === null || account === null || metadata === null) {
      return;
    }

    return subscribeToTransfers(provider, account, () => {
      void refreshBalance();
      void refreshHistory();
    });
  }, [provider, account, metadata, refreshBalance, refreshHistory]);

  return useMemo(
    () => ({
      metadata,
      balance,
      history,
      isLoadingMetadata,
      isLoadingBalance,
      isLoadingHistory,
      error,
      refreshBalance,
      refreshHistory,
      refreshAll,
    }),
    [
      metadata,
      balance,
      history,
      isLoadingMetadata,
      isLoadingBalance,
      isLoadingHistory,
      error,
      refreshBalance,
      refreshHistory,
      refreshAll,
    ],
  );
}
