// ---------------------------------------------------------------------------
// Solid hook: retained plugin statuses from the `status/plugin/+` channel.
// ---------------------------------------------------------------------------

import { createSignal } from "solid-js";
import { useServiceBus } from "./tui-hooks.js";
import { StatusStore } from "./status-store.js";
import { sortStatuses } from "./status-view.js";
import {
  forgetStatusToasts,
  notifyStatus,
  type StatusToast,
} from "./status-toast.js";
import type { PluginStatus } from "./status.js";

export interface StatusController {
  /** Retained, severity-sorted status list. */
  statuses: () => PluginStatus[];
  /** Apply one bus payload (status or cleared). */
  apply: (payload: unknown) => void;
  /** Drop all retained state (used when the transport is replaced). */
  reset: () => void;
}

/**
 * Core of `usePluginStatuses`, split out so the toast wiring and store→signal
 * updates are testable without a Solid root or a live bus.
 */
export function createStatusController(toast?: StatusToast): StatusController {
  const store = new StatusStore();
  const [statuses, setStatuses] = createSignal<PluginStatus[]>([]);

  function apply(payload: unknown): void {
    const update = store.apply(payload);
    if (!update) return;

    if (update.kind === "status") {
      notifyStatus(toast, update.status);
    } else {
      forgetStatusToasts(update.plugin);
    }

    setStatuses(sortStatuses(store.list()));
  }

  function reset(): void {
    store.clear();
    setStatuses([]);
  }

  return { statuses, apply, reset };
}

/**
 * Subscribe to all plugin statuses. Returns a reactive accessor yielding the
 * retained, severity-sorted list. Warn/error transitions fire a toast once
 * (when a toast is provided); clearing a plugin forgets its toast keys. When
 * the bus transport is replaced, retained state from the old one is dropped.
 */
export function usePluginStatuses(
  opts?: { toast?: StatusToast },
): () => PluginStatus[] {
  const controller = createStatusController(opts?.toast);

  useServiceBus("status", () => "plugin", "+", controller.apply, {
    onResubscribe: controller.reset,
  });

  return controller.statuses;
}
