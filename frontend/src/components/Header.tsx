import { Button } from "@/components/ui/Button";
import { shortenAddress } from "@/utils/format";
import type { WalletState } from "@/types";

/**
 * Application header: branding, connection control, and account chip.
 *
 * IPO
 *   INPUT    wallet state and connection callbacks.
 *   PROCESS  choose the control appropriate to the current status.
 *   OUTPUT   a `<header>` landmark.
 */
export interface HeaderProps {
  wallet: WalletState;
  isConnecting: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
}

export function Header({
  wallet,
  isConnecting,
  onConnect,
  onDisconnect,
}: HeaderProps): JSX.Element {
  const isConnected = wallet.status === "connected" || wallet.status === "wrong-network";

  return (
    <header className="mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-3">
        <LogoMark />
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-content sm:text-xl">
            IotaERC20Wallet
          </h1>
          <p className="text-xs text-content-faint">
            Precision-safe ERC-20 transfers
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {isConnected && wallet.address !== null ? (
          <>
            <span
              className="rounded-lg border border-edge bg-surface px-3 py-2 font-mono text-xs text-content-muted"
              title={wallet.address}
            >
              {shortenAddress(wallet.address)}
            </span>
            <Button variant="ghost" size="sm" onClick={onDisconnect}>
              Disconnect
            </Button>
          </>
        ) : wallet.status === "unsupported" ? (
          <Button
            variant="primary"
            onClick={() => window.open("https://metamask.io/download/", "_blank", "noopener")}
          >
            Install MetaMask
          </Button>
        ) : (
          <Button variant="primary" onClick={onConnect} isLoading={isConnecting}>
            {isConnecting ? "Connecting…" : "Connect MetaMask"}
          </Button>
        )}
      </div>
    </header>
  );
}

/** Decorative brand mark. Hidden from assistive technology. */
function LogoMark(): JSX.Element {
  return (
    <div
      aria-hidden="true"
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand to-brand-muted text-base font-bold text-white"
    >
      ι
    </div>
  );
}
