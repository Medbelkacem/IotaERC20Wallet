import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { CONTRACT_ADDRESS, NETWORK_NAME, CHAIN_ID } from "@/config";
import { shortenAddress } from "@/utils/format";
import type { TokenMetadata, WalletState } from "@/types";

/**
 * Wallet and network status card.
 *
 * IPO
 *   INPUT    wallet state and token metadata.
 *   PROCESS  present connection identity, and surface a network mismatch as an
 *            actionable prompt rather than a dead end.
 *   OUTPUT   a status card.
 */
export interface WalletStatusProps {
  wallet: WalletState;
  metadata: TokenMetadata | null;
  onSwitchNetwork: () => void;
}

export function WalletStatus({
  wallet,
  metadata,
  onSwitchNetwork,
}: WalletStatusProps): JSX.Element {
  const isWrongNetwork = wallet.status === "wrong-network";

  return (
    <Card title="Wallet">
      {isWrongNetwork && (
        <div className="mb-5 animate-fade-in rounded-lg border border-warn/40 bg-warn-muted p-3.5">
          <p className="text-sm font-medium text-warn">Wrong network</p>
          <p className="mt-1 text-xs leading-relaxed text-content-muted">
            Your wallet is on {wallet.networkName ?? "an unknown network"}, but IotaToken is
            deployed on {NETWORK_NAME} (chain {CHAIN_ID}). The contract does not exist on the
            current chain.
          </p>
          <Button variant="secondary" size="sm" className="mt-3" onClick={onSwitchNetwork}>
            Switch to {NETWORK_NAME}
          </Button>
        </div>
      )}

      <dl className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-[9rem_1fr]">
        <Row label="Status">
          <StatusPill status={wallet.status} />
        </Row>

        <Row label="Address">
          <span className="break-all font-mono text-xs text-content" title={wallet.address ?? ""}>
            {wallet.address ?? "—"}
          </span>
        </Row>

        <Row label="Network">
          <span className="font-mono text-xs text-content">
            {wallet.networkName ?? "—"}
            {wallet.chainId !== null && (
              <span className="text-content-faint"> · chain {wallet.chainId}</span>
            )}
          </span>
        </Row>

        <Row label="Token">
          <span className="font-mono text-xs text-content">
            {metadata === null
              ? "—"
              : `${metadata.name} (${metadata.symbol}) · ${metadata.decimals} decimals`}
          </span>
        </Row>

        <Row label="Contract">
          <span
            className="break-all font-mono text-xs text-content-muted"
            title={CONTRACT_ADDRESS}
          >
            {CONTRACT_ADDRESS === "" ? "not configured" : shortenAddress(CONTRACT_ADDRESS, 10, 8)}
          </span>
        </Row>
      </dl>

      {wallet.error !== null && (
        <p role="alert" className="mt-4 text-xs leading-relaxed text-danger">
          {wallet.error}
        </p>
      )}
    </Card>
  );
}

/** One label/value pair in the status grid. */
function Row({ label, children }: { label: string; children: React.ReactNode }): JSX.Element {
  return (
    <>
      <dt className="text-xs text-content-faint sm:py-0.5">{label}</dt>
      <dd className="mb-2 sm:mb-0 sm:py-0.5">{children}</dd>
    </>
  );
}

/** Colour-coded connection state. Text carries the meaning, not colour alone. */
function StatusPill({ status }: { status: WalletState["status"] }): JSX.Element {
  const config: Record<WalletState["status"], { label: string; classes: string }> = {
    connected: { label: "Connected", classes: "bg-success-muted text-success" },
    connecting: { label: "Connecting…", classes: "bg-brand-muted text-brand" },
    disconnected: { label: "Not connected", classes: "bg-surface-overlay text-content-muted" },
    "wrong-network": { label: "Wrong network", classes: "bg-warn-muted text-warn" },
    unsupported: { label: "No wallet detected", classes: "bg-danger-muted text-danger" },
  };

  const { label, classes } = config[status];

  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-1 text-xs font-medium ${classes}`}
    >
      {label}
    </span>
  );
}
