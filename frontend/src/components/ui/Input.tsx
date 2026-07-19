import { useId, type InputHTMLAttributes, type ReactNode } from "react";

/**
 * Labelled text input with validation messaging.
 *
 * IPO
 *   INPUT    label, optional hint, optional error, and native input props.
 *   PROCESS  wire the label, hint and error together with generated ids.
 *   OUTPUT   an accessible field group.
 *
 * ACCESSIBILITY: the error is linked via `aria-describedby` and announced with
 * `role="alert"`, and `aria-invalid` marks the control itself. A red border
 * alone conveys nothing to a screen reader, and nothing at all to a user with
 * a red-green colour vision deficiency.
 */
export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "id"> {
  label: string;
  /** Helper text shown while there is no error. */
  hint?: ReactNode;
  /** Validation message. Its presence switches the field into the error state. */
  error?: string | null;
  /** Node rendered inside the field row, after the input — e.g. a "Max" button. */
  trailing?: ReactNode;
  /** Renders the value in a monospace face, for addresses and amounts. */
  mono?: boolean;
}

export function Input({
  label,
  hint,
  error,
  trailing,
  mono = false,
  className = "",
  ...rest
}: InputProps): JSX.Element {
  // `useId` guarantees uniqueness even when the component is rendered twice on
  // one page — hardcoded ids would silently break label association.
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;

  const hasError = typeof error === "string" && error !== "";

  return (
    <div className="w-full">
      <label htmlFor={id} className="mb-1.5 block text-xs font-medium text-content-muted">
        {label}
      </label>

      <div className="flex gap-2">
        <input
          {...rest}
          id={id}
          aria-invalid={hasError}
          aria-describedby={hasError ? errorId : hint !== undefined ? hintId : undefined}
          className={[
            "min-w-0 flex-1 rounded-lg border bg-base px-3 py-2.5 text-sm text-content",
            "placeholder:text-content-faint",
            "transition-colors duration-150",
            "focus:outline-none focus:ring-2 focus:ring-offset-0",
            hasError
              ? "border-danger focus:border-danger focus:ring-danger/30"
              : "border-edge focus:border-brand focus:ring-brand/30",
            mono ? "font-mono" : "",
            className,
          ].join(" ")}
        />
        {trailing}
      </div>

      {hasError ? (
        <p id={errorId} role="alert" className="mt-1.5 text-xs leading-relaxed text-danger">
          {error}
        </p>
      ) : hint !== undefined ? (
        <p id={hintId} className="mt-1.5 text-xs leading-relaxed text-content-faint">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
