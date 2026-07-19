import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  DEFAULT_DURATIONS,
  MAX_TOASTS,
  ToastContext,
  type ToastContextValue,
} from "@/hooks/toastContext";
import type { Toast } from "@/types";

/**
 * Toast notification provider.
 *
 * IPO
 *   INPUT    notification requests from anywhere in the tree.
 *   PROCESS  queue them, assign ids, enforce the cap, and schedule dismissal.
 *   OUTPUT   a live toast list, consumed by `<ToastViewport>`.
 *
 * Implemented as context rather than a module-level store so notifications are
 * scoped to the React tree: unmounting the app disposes them, and a test can
 * mount an isolated provider without cross-test bleed.
 */
export function ToastProvider({ children }: { children: ReactNode }): JSX.Element {
  const [toasts, setToasts] = useState<Toast[]>([]);

  /**
   * Pending dismissal timers, keyed by toast id.
   *
   * Tracked so they can be cleared on unmount and when a toast is dismissed
   * early. Without this, a timer firing after unmount would call setState on an
   * unmounted component, and a manually-dismissed toast would leave an orphaned
   * timer that later removes an unrelated toast which had reused its slot.
   */
  const timersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  /** Monotonic counter for unique ids. */
  const counterRef = useRef(0);

  useEffect(() => {
    // Captured into a local so the cleanup closure cannot observe a different
    // ref object than the one this effect set up against.
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const clearTimer = useCallback((id: string): void => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
  }, []);

  const dismiss = useCallback(
    (id: string): void => {
      clearTimer(id);
      setToasts((current) => current.filter((toast) => toast.id !== id));
    },
    [clearTimer],
  );

  const dismissAll = useCallback((): void => {
    for (const id of [...timersRef.current.keys()]) {
      clearTimer(id);
    }
    setToasts([]);
  }, [clearTimer]);

  const scheduleDismiss = useCallback(
    (id: string, durationMs: number | null): void => {
      clearTimer(id);
      if (durationMs !== null) {
        timersRef.current.set(
          id,
          setTimeout(() => dismiss(id), durationMs),
        );
      }
    },
    [clearTimer, dismiss],
  );

  const show = useCallback<ToastContextValue["show"]>(
    ({ variant, title, message, txHash, durationMs }) => {
      counterRef.current += 1;
      const id = `toast-${counterRef.current}`;
      const lifetime = durationMs === undefined ? DEFAULT_DURATIONS[variant] : durationMs;

      const toast: Toast = { id, variant, title, message, txHash, durationMs: lifetime };

      setToasts((current) => {
        const next = [...current, toast];
        // Evict the oldest beyond the cap, clearing their timers so nothing
        // fires for a toast that is no longer on screen.
        while (next.length > MAX_TOASTS) {
          const evicted = next.shift();
          if (evicted !== undefined) {
            clearTimer(evicted.id);
          }
        }
        return next;
      });

      scheduleDismiss(id, lifetime);
      return id;
    },
    [clearTimer, scheduleDismiss],
  );

  const update = useCallback<ToastContextValue["update"]>(
    (id, patch) => {
      setToasts((current) =>
        current.map((toast) => (toast.id === id ? { ...toast, ...patch } : toast)),
      );

      // A variant change usually implies a new lifetime: a "pending" toast
      // becoming "success" must stop persisting and start counting down.
      if (patch.durationMs !== undefined) {
        scheduleDismiss(id, patch.durationMs);
      } else if (patch.variant !== undefined) {
        scheduleDismiss(id, DEFAULT_DURATIONS[patch.variant]);
      }
    },
    [scheduleDismiss],
  );

  const success = useCallback<ToastContextValue["success"]>(
    (title, message, txHash) => show({ variant: "success", title, message, txHash }),
    [show],
  );

  const error = useCallback<ToastContextValue["error"]>(
    (title, message) => show({ variant: "error", title, message }),
    [show],
  );

  const info = useCallback<ToastContextValue["info"]>(
    (title, message) => show({ variant: "info", title, message }),
    [show],
  );

  const pending = useCallback<ToastContextValue["pending"]>(
    (title, message, txHash) => show({ variant: "pending", title, message, txHash }),
    [show],
  );

  const value = useMemo<ToastContextValue>(
    () => ({ toasts, show, success, error, info, pending, update, dismiss, dismissAll }),
    [toasts, show, success, error, info, pending, update, dismiss, dismissAll],
  );

  return <ToastContext.Provider value={value}>{children}</ToastContext.Provider>;
}
