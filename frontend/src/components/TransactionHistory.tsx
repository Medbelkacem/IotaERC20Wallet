import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { SkeletonRows } from "@/components/ui/Skeleton";
import { explorerTxUrl } from "@/config";
import {
  formatRelativeTime,
  formatTimestamp,
  formatTokenAmountCompact,
  shortenAddress,
  shortenHash,
} from "@/utils/format";
import type { TokenMetadata, TransferDirection, TransferRecord } from "@/types";

/**
 * Transfer history list.
 *
 * IPO
 *   INPUT    normalised `TransferRecord`s from `useToken`, newest first.
 *   PROCESS  group each into a row with direction, amount, counterparty, and
 *            block metadata.
 *   OUTPUT   the history card.
 *
 * The records arrive pre-sorted and pre-formatted from the service layer, so
 * this component performs no arithmetic on any 256-bit value — it only reads
 * `record.value` for display via a formatter that never leaves bigint.
 */
export interface TransactionHistoryProps {
  history: TransferRecord[];
  metadata: TokenMetadata | null;
  chainId: number | null;
  isLoading: boolean;
  onRefresh: () => void;
}

export function TransactionHistory({
  history,
  metadata,
  chainId,
  isLoading,
  onRefresh,
}: TransactionHistoryProps): JSX.Element {
  return (
    <Card
      title="Transfer history"
      action={
        <Button variant="ghost" size="sm" onClick={onRefresh} isLoading={isLoading}>
          Refresh
        </Button>
      }
    >
      {isLoading && history.length === 0 ? (
        <SkeletonRows rows={4} />
      ) : history.length === 0 ? (
        <p className="py-6 text-center text-sm text-content-faint">
          No transfers involving this account yet.
        </p>
      ) : (
        <ul className="divide-y divide-edge">
          {history.map((record) => (
            <HistoryRow
              key={record.id}
              record={record}
              metadata={metadata}
              chainId={chainId}
            />
          ))}
        </ul>
      )}
    </Card>
  );
}

/** One transfer row. */
function HistoryRow({
  record,
  metadata,
  chainId,
}: {
  record: TransferRecord;
  metadata: TokenMetadata | null;
  chainId: number | null;
}): JSX.Element {
  const decimals = metadata?.decimals ?? 18;
  const symbol = metadata?.symbol ?? "";

  const explorerUrl = chainId === null ? null : explorerTxUrl(chainId, record.txHash);
  const counterparty = record.direction === "out" ? record.to : record.from;

  return (
    <li className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
      <DirectionBadge direction={record.direction} />

      <div className="min-w-0 flex-1">
        <p className="truncate font-mono text-sm font-medium text-content">
          <AmountSign direction={record.direction} />
          {formatTokenAmountCompact(record.value, decimals)} {symbol}
        </p>
        <p className="mt-0.5 truncate font-mono text-[11px] text-content-faint">
          {record.direction === "mint"
            ? "minted at deployment"
            : record.direction === "self"
              ? "self-transfer"
              : `${record.direction === "out" ? "to" : "from"} ${shortenAddress(counterparty)}`}
        </p>
      </div>

      <div className="shrink-0 text-right">
        {explorerUrl === null ? (
          <span className="font-mono text-[11px] text-content-faint" title={record.txHash}>
            {shortenHash(record.txHash)}
          </span>
        ) : (
          <a
            href={explorerUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-mono text-[11px] text-brand hover:underline"
            title={record.txHash}
          >
            {shortenHash(record.txHash)}
          </a>
        )}
        <p
          className="mt-0.5 text-[11px] text-content-faint"
          title={formatTimestamp(record.timestamp)}
        >
          {formatRelativeTime(record.timestamp)} · #{record.blockNumber}
        </p>
      </div>
    </li>
  );
}

/**
 * Direction indicator.
 *
 * Carries a text label rather than relying on colour alone, so the direction is
 * legible to a user with a colour vision deficiency and to a screen reader.
 */
function DirectionBadge({ direction }: { direction: TransferDirection }): JSX.Element {
  const config: Record<TransferDirection, { label: string; classes: string }> = {
    in: { label: "IN", classes: "bg-success-muted text-success" },
    out: { label: "OUT", classes: "bg-danger-muted text-danger" },
    self: { label: "SELF", classes: "bg-surface-overlay text-content-muted" },
    mint: { label: "MINT", classes: "bg-brand-muted text-brand" },
  };

  const { label, classes } = config[direction];

  return (
    <span
      className={`flex w-12 shrink-0 justify-center rounded-md px-1.5 py-1 text-[10px] font-bold tracking-wider ${classes}`}
    >
      {label}
    </span>
  );
}

/** Leading sign for the amount. A self-transfer nets to zero, so it gets none. */
function AmountSign({ direction }: { direction: TransferDirection }): JSX.Element | null {
  if (direction === "out") return <span aria-label="minus">−</span>;
  if (direction === "in" || direction === "mint") return <span aria-label="plus">+</span>;
  return null;
}
