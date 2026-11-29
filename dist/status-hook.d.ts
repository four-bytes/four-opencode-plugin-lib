import { BusTui, MemoryBusTui } from "./bus-tui.js";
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
export interface StatusControllerOptions {
    /** Only accept statuses for this plugin id. */
    plugin?: string;
    /** Explicit opt-in to every plugin's status. */
    allPlugins?: boolean;
    /** Coalesce progress updates to at most one per interval (0 = immediate). */
    throttleMs?: number;
    /** Clock seam for tests. */
    now?: () => number;
    /** Called after retained state changed (used to schedule one repaint). */
    onChange?: () => void;
}
/**
 * Core of `usePluginStatuses`, split out so the toast wiring and store→signal
 * updates are testable without a Solid root or a live bus. Status objects keep
 * their identity per plugin; fields update in place behind getters.
 */
export declare function createStatusController(toast?: StatusToast, options?: StatusControllerOptions): StatusController;
/**
 * Subscribe to plugin statuses. Pass `plugin` to scope the subscription to one
 * plugin (the default for the slot bridge), or `allPlugins: true` to opt in to
 * every plugin's status explicitly. Without either option the historical
 * all-plugins behaviour is kept for this lower-level hook.
 */
export declare function usePluginStatuses(opts?: {
    toast?: StatusToast;
    plugin?: string;
    allPlugins?: boolean;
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
export interface SlotStatusBridgeConfig {
    /** Own plugin id: only this plugin's statuses are accepted. */
    plugin?: string;
    /** Explicit wildcard opt-in for a central all-plugins panel. */
    allPlugins?: boolean;
    /** Coalesce progress updates to at most one per interval (default 100ms). */
    throttleMs?: number;
    /** Repaint coalescing window (default 16ms ≈ one frame). */
    frameMs?: number;
    /** Clock seam for tests. */
    now?: () => number;
}
export interface SlotStatusBridgeInternalOptions extends SlotStatusBridgeConfig {
    /** Injectable bus connect (tests). Defaults to `BusTui.connect`. */
    connect?: StatusConnect;
    /** Optional HTTP poll endpoint (cross-process fallback). */
    pollEndpoint?: string;
    /** First reconnect delay (default 5s). */
    retryBaseMs?: number;
    /** Capped exponential backoff (default 60s). */
    maxRetryMs?: number;
    /** Test seam: the single in-process fallback instance factory. */
    fallbackFactory?: () => MemoryBusTui;
}
/**
 * Public hook options: the filter is mandatory in one of its two forms, so a
 * plugin can never accidentally subscribe to another plugin's status.
 */
export type SlotStatusBridgeOptions = (SlotStatusBridgeConfig & {
    plugin: string;
    allPlugins?: false;
}) | (SlotStatusBridgeConfig & {
    allPlugins: true;
    plugin?: string;
});
/**
 * The reactive core of the slot bridge, split out so it is testable without a
 * bus. Create it inside a renderer-owned component, not in a detached root.
 */
export declare function createSlotStatusBridge(renderer?: SlotRendererLike, options?: SlotStatusBridgeInternalOptions): SlotStatusBridge;
export type StatusConnect = () => Promise<BusTui>;
export interface StatusSubscriptionOptions {
    /**
     * Channel below `status/plugin/`: an encoded plugin id or `+` for the explicit
     * all-plugins opt-in. `null` creates no subscription at all.
     */
    channel: string | null;
    connect?: StatusConnect;
    pollEndpoint?: string;
    /** Called whenever the transport is replaced so retained state is dropped. */
    onResubscribe?: () => void;
    retryBaseMs?: number;
    maxRetryMs?: number;
    /** Test seam: the single in-process fallback instance factory. */
    fallbackFactory?: () => MemoryBusTui;
}
/**
 * One bus subscription for a status filter, independent of component lifetime.
 * When the Go bus is unreachable, exactly ONE `MemoryBusTui` is created and
 * reused for the whole lifetime of the subscription; reconnect attempts back
 * off exponentially to a bounded interval (never a new fallback per retry).
 */
export declare function startStatusSubscription(onPayload: (payload: unknown) => void, options: StatusSubscriptionOptions): () => void;
interface SharedSlotStatusBridge extends SlotStatusBridge {
    dispose: () => void;
    addRenderer: (renderer?: SlotRendererLike) => void;
}
/**
 * Registry-backed bridge. Repeated calls with the same filter return the same
 * instance, so home and sidebar share one store and one bus subscription.
 */
export declare function createSharedSlotStatusBridge(renderer?: SlotRendererLike, options?: SlotStatusBridgeInternalOptions): SharedSlotStatusBridge;
/** Test seam: drop every shared bridge and its subscription. */
export declare function __resetSharedSlotStatusBridges(): void;
/**
 * Slot-safe status bridge. Call ONCE inside a component mounted by the slot
 * renderer:
 *
 *   const Home = () => {
 *     const bridge = useSlotStatusBridge(api.renderer, { plugin: "brain" });
 *     return <StatusPanel statuses={bridge.statuses} />;
 *   };
 *   api.slots.register({ slots: { home_bottom: () => <Home /> } });
 *
 * The filter is mandatory: a plugin subscribes to its own status only. The
 * wildcard is available only via `{ allPlugins: true }` for a dedicated
 * all-plugins panel. Home and sidebar get the same shared bridge.
 */
export declare function useSlotStatusBridge(renderer: SlotRendererLike | undefined, options: SlotStatusBridgeOptions): SlotStatusBridge;
export {};
