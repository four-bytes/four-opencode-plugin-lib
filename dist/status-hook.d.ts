import { type StatusToast } from "./status-toast.js";
import type { PluginStatus } from "./status.js";
/**
 * Subscribe to all plugin statuses. Returns a reactive accessor yielding the
 * retained, severity-sorted list. Warn/error transitions fire a toast once
 * (when a toast is provided); clearing a plugin forgets its toast keys.
 */
export declare function usePluginStatuses(opts?: {
    toast?: StatusToast;
}): () => PluginStatus[];
