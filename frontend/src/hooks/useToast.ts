import { useContext } from "react";
import { ToastContext, type ToastContextValue } from "@/hooks/toastContext";

/**
 * Accesses the toast API.
 *
 * IPO
 *   INPUT    the surrounding `<ToastProvider>` context.
 *   PROCESS  read it and assert it exists.
 *   OUTPUT   the toast API.
 *
 * @returns The toast context value.
 * @throws When called outside a `<ToastProvider>`. That is a wiring mistake,
 *         not a recoverable runtime condition, so it fails loudly rather than
 *         degrading into silently discarded notifications.
 */
export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);

  if (context === null) {
    throw new Error("useToast must be used within a <ToastProvider>.");
  }

  return context;
}
