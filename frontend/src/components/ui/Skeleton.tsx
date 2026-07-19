/**
 * Skeleton loading placeholder.
 *
 * IPO
 *   INPUT    width and height utility classes.
 *   PROCESS  render a shimmering block of the requested size.
 *   OUTPUT   a placeholder that occupies the final content's footprint.
 *
 * Why a skeleton rather than a spinner: the placeholder reserves the same space
 * the real content will occupy, so nothing shifts when data arrives. Layout
 * shift is disproportionately irritating in a wallet, where the number that
 * moves under the cursor is a balance.
 *
 * `aria-hidden` with a `sr-only` "Loading" label: the shimmer is decorative,
 * and the surrounding region announces its own busy state.
 */
export interface SkeletonProps {
  /** Tailwind width class, e.g. "w-32" or "w-full". */
  width?: string;
  /** Tailwind height class, e.g. "h-4". */
  height?: string;
  className?: string;
}

export function Skeleton({
  width = "w-full",
  height = "h-4",
  className = "",
}: SkeletonProps): JSX.Element {
  return (
    <div
      aria-hidden="true"
      className={`relative overflow-hidden rounded-md bg-surface-raised ${width} ${height} ${className}`}
    >
      <div className="absolute inset-0 -translate-x-full animate-shimmer bg-gradient-to-r from-transparent via-white/[0.06] to-transparent" />
    </div>
  );
}

/** Multi-line skeleton for list and table placeholders. */
export function SkeletonRows({ rows = 3 }: { rows?: number }): JSX.Element {
  return (
    <div className="space-y-3" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex items-center gap-3">
          <Skeleton width="w-10" height="h-5" />
          <Skeleton width="w-full" height="h-5" />
          <Skeleton width="w-20" height="h-5" />
        </div>
      ))}
    </div>
  );
}
