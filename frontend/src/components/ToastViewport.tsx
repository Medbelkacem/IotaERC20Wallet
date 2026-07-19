import { useToast } from "@/hooks/useToast";
import { shortenHash } from "@/utils/format";
import type { Toast, ToastVariant } from "@/types";

/**
 * Toast notification viewport.
 *
 * IPO
 *   INPUT    the live toast list from `useToast`.
 *   PROCESS  render each with variant-appropriate styling.
 *   OUTPUT   a fixed-position, screen-reader-announced notification stack.
 *
 * ACCESSIBILITY: the container is an `aria-live` region so notifications are
 * announced without stealing focus. Errors use `assertive` (they interrupt),
 * everything else uses `polite` (announced at the next natural pause).
 */
export function ToastViewport(): JSX.Element {
  const { toasts, dismiss } = useToast();

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex flex-col items-center gap-2 p-4 sm:inset-x-auto sm:right-0 sm:top-0 sm:items-end"
      aria-live="polite"
      aria-atomic="false"
    >
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} onDismiss={() => dismiss(toast.id)} />
      ))}
    </div>
  );
}

const VARIANT_STYLES: Readonly<Record<ToastVariant, { border: string; accent: string }>> = {
  success: { border: "border-success/40", accent: "text-success" },
  error: { border: "border-danger/40", accent: "text-danger" },
  info: { border: "border-brand/40", accent: "text-brand" },
  pending: { border: "border-edge-strong", accent: "text-content-muted" },
};

function ToastItem({
  toast,
  onDismiss,
}: {
  toast: Toast;
  onDismiss: () => void;
}): JSX.Element {
  const { border, accent } = VARIANT_STYLES[toast.variant];

  return (
    <div
      role={toast.variant === "error" ? "alert" : "status"}
      className={`pointer-events-auto w-full max-w-sm animate-slide-in rounded-lg border ${border} bg-surface-overlay p-3.5 shadow-xl shadow-black/40`}
    >
      <div className="flex items-start gap-3">
        <VariantIcon variant={toast.variant} className={accent} />

        <div className="min-w-0 flex-1">
          <p className={`text-sm font-medium ${accent}`}>{toast.title}</p>

          {toast.message !== undefined && (
            <p className="mt-1 break-words text-xs leading-relaxed text-content-muted">
              {toast.message}
            </p>
          )}

          {toast.txHash !== undefined && (
            <p
              className="mt-1.5 truncate font-mono text-[11px] text-content-faint"
              title={toast.txHash}
            >
              {shortenHash(toast.txHash)}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="shrink-0 rounded p-0.5 text-content-faint transition-colors hover:text-content focus-visible:outline focus-visible:outline-2 focus-visible:outline-edge-strong"
        >
          <svg
            className="h-3.5 w-3.5"
            viewBox="0 0 14 14"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M3 3l8 8M11 3l-8 8" />
          </svg>
        </button>
      </div>
    </div>
  );
}

/** Variant glyph. Decorative — the title text carries the meaning. */
function VariantIcon({
  variant,
  className,
}: {
  variant: ToastVariant;
  className: string;
}): JSX.Element {
  if (variant === "pending") {
    return (
      <svg
        className={`mt-0.5 h-4 w-4 shrink-0 animate-spin ${className}`}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
      >
        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
        <path className="opacity-90" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
      </svg>
    );
  }

  const paths: Record<Exclude<ToastVariant, "pending">, string> = {
    success: "M4 8.5l3 3 6-6.5",
    error: "M5 5l6 6M11 5l-6 6",
    info: "M8 7v5M8 4.5v.01",
  };

  return (
    <svg
      className={`mt-0.5 h-4 w-4 shrink-0 ${className}`}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[variant]} />
    </svg>
  );
}
