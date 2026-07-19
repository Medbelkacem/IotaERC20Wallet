import { useCallback } from "react";
import { Header } from "@/components/Header";
import { WalletStatus } from "@/components/WalletStatus";
import { BalanceCard } from "@/components/BalanceCard";
import { TransferCard } from "@/components/TransferCard";
import { TransactionHistory } from "@/components/TransactionHistory";
import { Footer } from "@/components/Footer";
import { ToastViewport } from "@/components/ToastViewport";
import { Card } from "@/components/ui/Card";
import { useWallet } from "@/hooks/useWallet";
import { useToken } from "@/hooks/useToken";
import { configError } from "@/config";

/**
 * Dashboard — the application's only page.
 *
 * IPO
 *   INPUT    wallet session (`useWallet`) and token data (`useToken`).
 *   PROCESS  compose the dashboard, and gate it on configuration and
 *            connection state.
 *   OUTPUT   the rendered UI.
 *
 * This component holds no state of its own. It wires two hooks to a set of
 * presentational components, which keeps the data flow legible: every value on
 * screen can be traced to exactly one hook.
 */
export default function App(): JSX.Element {
  const wallet = useWallet();
  const token = useToken(wallet.provider, wallet.state.address);

  /**
   * Called after the user's own transfer confirms.
   *
   * The `Transfer` event subscription in `useToken` also fires and refreshes,
   * but that path polls on roughly a four-second interval. This makes the
   * sender's own update immediate rather than leaving them watching a stale
   * balance; the refresh is idempotent, so the duplicate is harmless.
   */
  const handleTransferConfirmed = useCallback((): void => {
    void token.refreshAll();
  }, [token]);

  // A misconfigured build cannot do anything useful, so it says exactly what
  // is wrong and which command fixes it, rather than failing at the first
  // contract call with an opaque decoding error.
  if (configError !== null) {
    return (
      <Shell>
        <Card title="Configuration required">
          <p className="text-sm leading-relaxed text-content-muted">{configError}</p>
          <pre className="mt-4 overflow-x-auto rounded-lg border border-edge bg-base p-3.5 font-mono text-[11px] leading-relaxed text-content-muted">
            {[
              "# terminal 1 — start a local chain",
              "npm run node",
              "",
              "# terminal 2 — deploy (writes frontend/.env.local)",
              "npm run deploy:local",
              "",
              "# terminal 3 — start the UI",
              "npm run frontend:dev",
            ].join("\n")}
          </pre>
        </Card>
      </Shell>
    );
  }

  const isConnected = wallet.state.status === "connected";

  return (
    <Shell>
      <Header
        wallet={wallet.state}
        isConnecting={wallet.isConnecting}
        onConnect={() => void wallet.connect()}
        onDisconnect={wallet.disconnect}
      />

      <div className="space-y-4 sm:space-y-5">
        <WalletStatus
          wallet={wallet.state}
          metadata={token.metadata}
          onSwitchNetwork={() => void wallet.switchToTargetChain()}
        />

        {token.error !== null && (
          <div
            role="alert"
            className="animate-fade-in rounded-card border border-danger/40 bg-danger-muted p-4"
          >
            <p className="text-sm font-medium text-danger">Contract error</p>
            <p className="mt-1 text-xs leading-relaxed text-content-muted">{token.error}</p>
          </div>
        )}

        {/* Balance and transfer sit side by side on wide screens: the user is
            checking one against the other while composing a transaction. */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-5">
          <BalanceCard
            balance={token.balance}
            metadata={token.metadata}
            isLoading={token.isLoadingBalance}
            onRefresh={() => void token.refreshBalance()}
          />

          <TransferCard
            signer={wallet.signer}
            metadata={token.metadata}
            balance={token.balance}
            isConnected={isConnected}
            onTransferConfirmed={handleTransferConfirmed}
          />
        </div>

        <TransactionHistory
          history={token.history}
          metadata={token.metadata}
          chainId={wallet.state.chainId}
          isLoading={token.isLoadingHistory}
          onRefresh={() => void token.refreshHistory()}
        />
      </div>

      <Footer />
      <ToastViewport />
    </Shell>
  );
}

/** Page chrome: the centred, responsive column every view renders into. */
function Shell({ children }: { children: React.ReactNode }): JSX.Element {
  return (
    <div className="min-h-screen bg-base">
      <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-10">{children}</main>
    </div>
  );
}
