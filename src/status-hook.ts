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

/**
 * Subscribe to all plugin statuses. Returns a reactive accessor yielding the
 * retained, severity-sorted list. Warn/error transitions fire a toast once
 * (when a toast is provided); clearing a plugin forgets its toast keys.
 */
export function usePluginStatuses(
  opts?: { toast?: StatusToast },
): () => PluginStatus[] {
  const store = new StatusStore();
  const [statuses, setStatuses] = createSignal<PluginStatus[]>([]);
  const toast = opts?.toast;

  useServiceBus("status", () => "plugin", "+", (payload) => {
    const update = store.apply(payload);
    if (!update) return;

    if (update.kind === "status") {
      notifyStatus(toast, update.status);
    } else {
      forgetStatusToasts(update.plugin);
    }

    setStatuses(sortStatuses(store.list()));
  });

  return statuses;
}
