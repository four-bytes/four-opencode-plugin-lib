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
/** Minimal structural shape of `api.renderer` (avoids an @opentui/core dep). */
export interface SlotRendererLike {
    requestRender?: () => void;
}
export interface SlotStatusBridge {
    /** Reactive, retained, severity-sorted statuses. Pass it to a component. */
    statuses: () => PluginStatus[];
    /** Apply one bus payload (status or cleared). */
    apply: (payload: unknown) => void;
    /** Drop all retained state (used when the transport is replaced). */
    reset: () => void;
}
/**
 * The reactive core of the slot bridge, split out so it is testable without a
 * bus. Create it inside a renderer-owned component, not in a detached root.
 */
export declare function createSlotStatusBridge(renderer?: SlotRendererLike): SlotStatusBridge;
/**
 * Slot-safe status bridge. Call ONCE inside a component mounted by the slot
 * renderer:
 *
 *   const Home = () => {
 *     const bridge = useSlotStatusBridge(api.renderer);
 *     return <StatusPanel statuses={bridge.statuses} />;
 *   };
 *   api.slots.register({ slots: { home_bottom: () => <Home /> } });
 *
 * Never call it in the slot renderer function itself or in a detached
 * `createRoot` — its effects would not be owned by the host renderer.
 */
export declare function useSlotStatusBridge(renderer?: SlotRendererLike): SlotStatusBridge;
