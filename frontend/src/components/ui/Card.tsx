import type { ReactNode } from "react";

/**
 * Card container primitive.
 *
 * IPO
 *   INPUT    a title, optional action node, and children.
 *   PROCESS  compose the shared surface, border and spacing treatment.
 *   OUTPUT   a `<section>` landmark with an accessible heading.
 *
 * Presentation only — no state, no data access. Every card in the dashboard
 * routes through this so surface styling is defined in exactly one place.
 */
export interface CardProps {
  /** Section heading. Rendered as an uppercase label. */
  title?: string;
  /** Optional node rendered opposite the title, typically a button. */
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Card({ title, action, children, className = "" }: CardProps): JSX.Element {
  return (
    <section
      className={`rounded-card border border-edge bg-surface p-5 shadow-lg shadow-black/20 sm:p-6 ${className}`}
    >
      {(title !== undefined || action !== undefined) && (
        <header className="mb-5 flex items-center justify-between gap-3">
          {title !== undefined && (
            <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-content-muted">
              {title}
            </h2>
          )}
          {action}
        </header>
      )}
      {children}
    </section>
  );
}
