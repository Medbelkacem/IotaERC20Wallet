import type { ButtonHTMLAttributes, ReactNode } from "react";

/**
 * Button primitive.
 *
 * IPO
 *   INPUT    variant, size, loading state, and native button props.
 *   PROCESS  resolve the Tailwind class set for that combination.
 *   OUTPUT   an accessible `<button>`.
 *
 * A loading button is `disabled` AND carries `aria-busy`, so the state is
 * conveyed to assistive technology rather than only through the spinner.
 */
export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Shows a spinner, disables interaction, and sets aria-busy. */
  isLoading?: boolean;
  /** Icon or adornment rendered before the label. */
  leading?: ReactNode;
  children: ReactNode;
}

const VARIANT_CLASSES: Readonly<Record<ButtonVariant, string>> = {
  primary:
    "bg-brand text-base font-semibold hover:bg-brand-hover focus-visible:outline-brand disabled:hover:bg-brand",
  secondary:
    "bg-surface-overlay text-content border border-edge hover:border-edge-strong hover:bg-surface-raised focus-visible:outline-edge-strong",
  ghost:
    "bg-transparent text-content-muted border border-edge hover:text-content hover:border-edge-strong focus-visible:outline-edge-strong",
  danger:
    "bg-danger text-base font-semibold hover:opacity-90 focus-visible:outline-danger disabled:hover:opacity-100",
};

const SIZE_CLASSES: Readonly<Record<ButtonSize, string>> = {
  sm: "px-3 py-1.5 text-xs rounded-lg",
  md: "px-4 py-2.5 text-sm rounded-lg",
};

export function Button({
  variant = "primary",
  size = "md",
  isLoading = false,
  leading,
  children,
  className = "",
  disabled,
  ...rest
}: ButtonProps): JSX.Element {
  const isDisabled = disabled === true || isLoading;

  return (
    <button
      {...rest}
      disabled={isDisabled}
      aria-busy={isLoading}
      className={[
        "inline-flex items-center justify-center gap-2 font-medium transition-all duration-150",
        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2",
        "disabled:cursor-not-allowed disabled:opacity-50",
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className,
      ].join(" ")}
    >
      {isLoading ? <Spinner /> : leading}
      {children}
    </button>
  );
}

/** Indeterminate loading spinner. `aria-hidden` — the button carries aria-busy. */
function Spinner(): JSX.Element {
  return (
    <svg
      className="h-3.5 w-3.5 animate-spin"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path
        className="opacity-90"
        fill="currentColor"
        d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
      />
    </svg>
  );
}
