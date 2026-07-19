import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatTokenAmountCompact, groupDigits } from "@/utils/format";
import type { TokenBalance, TokenMetadata } from "@/types";

/**
 * Token balance card.
 *
 * IPO
 *   INPUT    the raw balance (`bigint`) and token metadata.
 *   PROCESS  render it in two forms — human-readable and exact base units.
 *   OUTPUT   the balance card.
 *
 * WHY BOTH REPRESENTATIONS ARE SHOWN
 * ----------------------------------
 * The large figure is scaled for reading and truncated to six decimals. The
 * small monospace line beneath it is the exact `uint256` the contract stores.
 *
 * That pairing is deliberate and is the visual expression of this project's
 * central point: the friendly number is a *rendering*, and the integer is the
 * value. Showing only the scaled figure would hide the distinction the whole
 * precision argument rests on — and would leave a user unable to see dust
 * below the display threshold.
 */
export interface BalanceCardProps {
  balance: TokenBalance | null;
  metadata: TokenMetadata | null;
  isLoading: boolean;
  onRefresh: () => void;
}

export function BalanceCard({
  balance,
  metadata,
  isLoading,
  onRefresh,
}: BalanceCardProps): JSX.Element {
  const showSkeleton = balance === null || metadata === null;

  return (
    <Card
      title="Balance"
      action={
        <Button
          variant="ghost"
          size="sm"
          onClick={onRefresh}
          isLoading={isLoading}
          disabled={showSkeleton}
        >
          Refresh
        </Button>
      }
    >
      {showSkeleton ? (
        <div className="space-y-3">
          <Skeleton width="w-3/5" height="h-9" />
          <Skeleton width="w-4/5" height="h-3" />
        </div>
      ) : (
        <div>
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="break-all text-3xl font-semibold tracking-tight text-content sm:text-4xl">
              {groupDigits(formatTokenAmountCompact(balance.raw, metadata.decimals))}
            </span>
            <span className="text-lg font-medium text-content-muted">{metadata.symbol}</span>
          </div>

          {/* The exact on-chain integer. Never rounded, never abbreviated. */}
          <p className="mt-2 break-all font-mono text-[11px] leading-relaxed text-content-faint">
            {balance.raw.toString()} base units
          </p>

          <p className="mt-3 border-t border-edge pt-3 text-[11px] leading-relaxed text-content-faint">
            1 {metadata.symbol} = 10<sup>{metadata.decimals}</sup> base units. The figure above is
            truncated for display; the integer is exact.
          </p>
        </div>
      )}
    </Card>
  );
}
