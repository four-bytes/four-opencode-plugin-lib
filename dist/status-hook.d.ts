import { type StatusToast } from "./status-toast.js";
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
export declare function createStatusController(toast?: StatusToast): StatusController;
/**
 * Subscribe to all plugin statuses. Returns a reactive accessor yielding the
 * retained, severity-sorted list. Warn/error transitions fire a toast once
 * (when a toast is provided); clearing a plugin forgets its toast keys. When
 * the bus transport is replaced, retained state from the old one is dropped.
 */
export declare function usePluginStatuses(opts?: {
    toast?: StatusToast;
}): () => PluginStatus[];
