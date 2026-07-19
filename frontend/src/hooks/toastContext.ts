import { createContext } from "react";
import type { Toast, ToastVariant } from "@/types";

/**
 * Toast context definition.
 *
 * IPO
 *   INPUT    none — this module defines shape, not behaviour.
 *   PROCESS  none.
 *   OUTPUT   the context object, its value type, and shared constants.
 *
 * Kept separate from both the provider component and the consumer hook so that
 * each file has a single kind of export. React Fast Refresh can only preserve
 * component state when a module exports components exclusively; mixing a
 * provider, a hook, and constants in one file forces a full reload on every
 * edit and loses whatever the user had typed into the transfer form.
 */

export interface ToastContextValue {
  toasts: Toast[];
  /** Shows a toast and returns its id, so the caller can update or dismiss it. */
  show: (toast: Omit<Toast, "id" | "durationMs"> & { durationMs?: number | null }) => string;
  success: (title: string, message?: string, txHash?: string) => string;
  error: (title: string, message?: string) => string;
  info: (title: string, message?: string) => string;
  /** A toast that persists until explicitly dismissed or replaced. */
  pending: (title: string, message?: string, txHash?: string) => string;
  /** Replaces an existing toast in place, preserving its position. */
  update: (id: string, patch: Partial<Omit<Toast, "id">>) => void;
  dismiss: (id: string) => void;
  dismissAll: () => void;
}

/**
 * Null default rather than a no-op implementation.
 *
 * A no-op default would let a component render outside the provider and
 * silently drop every notification. Null makes the mistake throw in
 * `useToast`, where the message can name the actual problem.
 */
export const ToastContext = createContext<ToastContextValue | null>(null);

/** Default lifetimes per variant, in milliseconds. */
export const DEFAULT_DURATIONS: Readonly<Record<ToastVariant, number | null>> = Object.freeze({
  success: 6_000,
  error: 9_000, // longer: an error usually needs reading, not glancing at
  info: 5_000,
  pending: null, // persists until the operation resolves
});

/** Most recent toasts to keep on screen. Older ones are evicted. */
export const MAX_TOASTS = 4;
