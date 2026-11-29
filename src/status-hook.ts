// ---------------------------------------------------------------------------
// Solid hook: retained plugin statuses. A bridge subscribes to its OWN plugin id
// only (`status/plugin/<plugin>`); the all-plugins wildcard is an explicit
// opt-in. One store + subscription is shared by every slot component that asks
// for the same plugin (home + sidebar), so there is no second bus / signal.
// ---------------------------------------------------------------------------

import { createSignal } from "./opentui-runtime.js";
import { useServiceBus } from "./tui-hooks.js";
import { BusTui, MemoryBusTui } from "./bus-tui.js";
import {
  StatusStore,
  statusPayloadHasProgress,
  statusPluginOf,
} from "./status-store.js";
import { compareStatuses } from "./status-view.js";
import {
  forgetStatusToasts,
  notifyStatus,
  type StatusToast,
} from "./status-toast.js";
import type {
  PluginStatus,
  PluginStatusState,
  StatusProgress,
} from "./status.js";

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

interface ReactiveEntry {
  plugin: string;
  state: () => PluginStatusState;
  setState: (value: PluginStatusState) => void;
  summary: () => string;
  setSummary: (value: string) => void;
  version: () => string | undefined;
  setVersion: (value: string | undefined) => void;
  progress: () => StatusProgress | undefined;
  setProgress: (value: StatusProgress | undefined) => void;
  ts: () => number;
  setTs: (value: number) => void;
  status: PluginStatus;
}

function createEntry(base: PluginStatus): ReactiveEntry {
  const [state, setState] = createSignal(base.state);
  const [summary, setSummary] = createSignal(base.summary);
  const [version, setVersion] = createSignal<string | undefined>(base.version);
  const [progress, setProgress] = createSignal<StatusProgress | undefined>(
    base.progress,
  );
  const [ts, setTs] = createSignal(base.ts);

  // Stable getter object: row components read the fields reactively, so a
  // progress tick updates the mounted row in place instead of remounting it.
  const status: PluginStatus = {
    get plugin() {
      return base.plugin;
    },
    get state() {
      return state();
    },
    get summary() {
      return summary();
    },
    get version() {
      return version();
    },
    get progress() {
      return progress();
    },
    get ts() {
      return ts();
    },
  };

  return {
    plugin: base.plugin,
    state,
    setState,
    summary,
    setSummary,
    version,
    setVersion,
    progress,
    setProgress,
    ts,
    setTs,
    status,
  };
}

function sameProgress(a?: StatusProgress, b?: StatusProgress): boolean {
  return a?.current === b?.current && a?.total === b?.total;
}

/**
 * Core of `usePluginStatuses`, split out so the toast wiring and store→signal
 * updates are testable without a Solid root or a live bus. Status objects keep
 * their identity per plugin; fields update in place behind getters.
 */
export function createStatusController(
  toast?: StatusToast,
  options: StatusControllerOptions = {},
): StatusController {
  const store = new StatusStore();
  const entries = new Map<string, ReactiveEntry>();
  const [statuses, setStatuses] = createSignal<PluginStatus[]>([]);
  const acceptAll = options.allPlugins === true;
  const only = options.plugin;
  const throttleMs = options.throttleMs ?? 0;
  const now = options.now ?? Date.now;

  let orderSignature = "";
  const lastAt = new Map<string, number>();
  const pending = new Map<string, unknown>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  function acceptable(plugin: string | undefined): boolean {
    if (acceptAll || !only) return true;
    return plugin === only;
  }

  function publishOrder(): void {
    const ordered = [...entries.values()].sort((a, b) =>
      compareStatuses(a.status, b.status),
    );
    const signature = ordered
      .map((entry) => `${entry.plugin}\u0000${entry.state()}`)
      .join("\u0001");
    if (signature === orderSignature) return;
    orderSignature = signature;
    setStatuses(ordered.map((entry) => entry.status));
  }

  function applyNow(payload: unknown): void {
    const update = store.apply(payload);
    if (!update) return;

    if (update.kind === "cleared") {
      entries.delete(update.plugin);
      forgetStatusToasts(update.plugin);
      publishOrder();
      return;
    }

    const status = update.status;
    let entry = entries.get(status.plugin);
    if (!entry) {
      entry = createEntry(status);
      entries.set(status.plugin, entry);
    } else {
      if (entry.state() !== status.state) entry.setState(status.state);
      if (entry.summary() !== status.summary) entry.setSummary(status.summary);
      if (entry.version() !== status.version) entry.setVersion(status.version);
      if (!sameProgress(entry.progress(), status.progress)) {
        entry.setProgress(status.progress);
      }
      if (entry.ts() !== status.ts) entry.setTs(status.ts);
    }

    notifyStatus(toast, status);
    publishOrder();
  }

  function clearTimer(plugin: string): void {
    const timer = timers.get(plugin);
    if (timer !== undefined) {
      clearTimeout(timer);
      timers.delete(plugin);
    }
    pending.delete(plugin);
  }

  function flush(plugin: string): void {
    const timer = timers.get(plugin);
    if (timer !== undefined) {
      clearTimeout(timer);
      timers.delete(plugin);
    }
    const payload = pending.get(plugin);
    pending.delete(plugin);
    if (payload === undefined) return;
    lastAt.set(plugin, now());
    applyNow(payload);
    options.onChange?.();
  }

  function schedule(payload: unknown, plugin: string): void {
    if (throttleMs <= 0 || !statusPayloadHasProgress(payload)) {
      clearTimer(plugin);
      lastAt.set(plugin, now());
      applyNow(payload);
      options.onChange?.();
      return;
    }

    const at = now();
    const previous = lastAt.get(plugin);
    if (previous === undefined || at - previous >= throttleMs) {
      lastAt.set(plugin, at);
      applyNow(payload);
      options.onChange?.();
      return;
    }

    // Trailing edge: keep only the latest tick, so the final progress value is
    // never lost when the stream stops inside the throttle window.
    pending.set(plugin, payload);
    if (!timers.has(plugin)) {
      const timer = setTimeout(
        () => flush(plugin),
        throttleMs - (at - previous),
      );
      (timer as unknown as { unref?: () => void })?.unref?.();
      timers.set(plugin, timer);
    }
  }

  function apply(payload: unknown): void {
    const plugin = statusPluginOf(payload);
    // Defense in depth: the subscription channel already filters, but a foreign
    // payload on a shared transport must never leak into this plugin's rows.
    if (!acceptable(plugin)) return;
    schedule(payload, plugin ?? "");
  }

  function reset(): void {
    for (const timer of timers.values()) clearTimeout(timer);
    timers.clear();
    pending.clear();
    lastAt.clear();
    entries.clear();
    store.clear();
    orderSignature = "";
    setStatuses([]);
    options.onChange?.();
  }

  return { statuses, apply, reset };
}

/**
 * Subscribe to plugin statuses. Pass `plugin` to scope the subscription to one
 * plugin (the default for the slot bridge), or `allPlugins: true` to opt in to
 * every plugin's status explicitly. Without either option the historical
 * all-plugins behaviour is kept for this lower-level hook.
 */
export function usePluginStatuses(opts?: {
  toast?: StatusToast;
  plugin?: string;
  allPlugins?: boolean;
}): () => PluginStatus[] {
  const controller = createStatusController(opts?.toast, {
    plugin: opts?.plugin,
    allPlugins: opts?.allPlugins,
  });
  const channel =
    opts?.plugin && opts.allPlugins !== true
      ? encodeURIComponent(opts.plugin)
      : "+";

  useServiceBus("status", () => "plugin", channel, controller.apply, {
    onResubscribe: controller.reset,
  });

  return controller.statuses;
}

// ---------------------------------------------------------------------------
// Slot-safe status bridge for opencode 1.19.6+ TUI slot renderers.
//
// A slot's content is rendered once and then updated through host-owned
// reactive primitives. Hooks created in a detached `createRoot` never
// subscribe, and a plugin-owned signal is a snapshot in some host versions.
// `useSlotStatusBridge` must therefore be called from a component that the
// slot renderer mounts (never from the slot renderer function itself). It
// keeps the signal in that renderer-owned root and asks the host renderer for
// the next frame after every update.
// ---------------------------------------------------------------------------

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
export type SlotStatusBridgeOptions =
  | (SlotStatusBridgeConfig & { plugin: string; allPlugins?: false })
  | (SlotStatusBridgeConfig & { allPlugins: true; plugin?: string });

const DEFAULT_THROTTLE_MS = 100;
const DEFAULT_FRAME_MS = 16;

function requestRepaint(renderer?: SlotRendererLike): void {
  try {
    renderer?.requestRender?.();
  } catch {
    // A destroyed renderer must never break status publication or the TUI.
  }
}

function unrefTimer(timer: { unref?: () => void } | null): void {
  timer?.unref?.();
}

function createBridgeCore(
  config: SlotStatusBridgeConfig | undefined,
  onChange: () => void,
): SlotStatusBridge {
  return createStatusController(undefined, {
    plugin: config?.plugin,
    allPlugins: config?.allPlugins,
    throttleMs: config?.throttleMs ?? DEFAULT_THROTTLE_MS,
    now: config?.now,
    onChange,
  });
}

interface CoalescedRepaint {
  schedule: () => void;
  stop: () => void;
}

/** At most one `requestRender` per frame, no matter how many updates arrive. */
function coalesceRepaint(
  renderers: () => readonly SlotRendererLike[],
  frameMs: number,
): CoalescedRepaint {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return {
    schedule() {
      if (timer !== null) return;
      timer = setTimeout(() => {
        timer = null;
        for (const renderer of renderers()) requestRepaint(renderer);
      }, frameMs);
      unrefTimer(timer as unknown as { unref?: () => void });
    },
    stop() {
      if (timer !== null) clearTimeout(timer);
      timer = null;
    },
  };
}

/**
 * The reactive core of the slot bridge, split out so it is testable without a
 * bus. Create it inside a renderer-owned component, not in a detached root.
 */
export function createSlotStatusBridge(
  renderer?: SlotRendererLike,
  options?: SlotStatusBridgeInternalOptions,
): SlotStatusBridge {
  const frameMs = options?.frameMs ?? DEFAULT_FRAME_MS;
  const repaint = coalesceRepaint(
    () => (renderer ? [renderer] : []),
    frameMs,
  );
  const controller = createBridgeCore(options, repaint.schedule);

  return {
    statuses: controller.statuses,
    apply: controller.apply,
    reset(): void {
      controller.reset();
      repaint.schedule();
    },
  };
}

// ---------------------------------------------------------------------------
// Shared subscription: one store + one bus subscription per plugin filter and
// opencode process. Home and sidebar both read the same bridge, so there is no
// second BusTui, no second signal and no per-tick remount of the rows.
// ---------------------------------------------------------------------------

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

const RETRY_BASE_MS = 5_000;
const RETRY_MAX_MS = 60_000;
const POLL_INTERVAL_MS = 2_000;
const PING_INTERVAL_MS = 2_000;

/**
 * One bus subscription for a status filter, independent of component lifetime.
 * When the Go bus is unreachable, exactly ONE `MemoryBusTui` is created and
 * reused for the whole lifetime of the subscription; reconnect attempts back
 * off exponentially to a bounded interval (never a new fallback per retry).
 */
export function startStatusSubscription(
  onPayload: (payload: unknown) => void,
  options: StatusSubscriptionOptions,
): () => void {
  if (options.channel === null) return () => {};
  const channel = options.channel;
  const connect = options.connect ?? (() => BusTui.connect());
  const retryBaseMs = options.retryBaseMs ?? RETRY_BASE_MS;
  const maxRetryMs = options.maxRetryMs ?? RETRY_MAX_MS;
  const fallbackFactory =
    options.fallbackFactory ?? (() => new MemoryBusTui());

  let disposed = false;
  let connecting = false;
  let fallback: MemoryBusTui | null = null;
  let active: BusTui | null = null;
  let unsubscribe: (() => void) | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let pingTimer: ReturnType<typeof setInterval> | null = null;
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let retryDelay = retryBaseMs;

  const stopPing = (): void => {
    if (pingTimer !== null) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
  };

  const detach = (): void => {
    stopPing();
    if (unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }
  };

  const startPolling = (): void => {
    if (disposed || !options.pollEndpoint || pollTimer !== null) return;
    const poll = async () => {
      try {
        const res = await fetch(`${options.pollEndpoint}/status`);
        if (res.ok) onPayload(await res.json());
      } catch {
        // endpoint not reachable — wait for the next poll
      }
    };
    pollTimer = setInterval(poll, POLL_INTERVAL_MS);
    unrefTimer(pollTimer as unknown as { unref?: () => void });
  };

  const attach = (bus: BusTui, isFallback: boolean): void => {
    detach();
    active = bus;
    // A replaced transport must not keep statuses that came from the old one.
    options.onResubscribe?.();
    const view = bus.forService("status").forSession("plugin");
    unsubscribe = view.subscribe(channel, (envelope) => {
      stopPing();
      onPayload(envelope.payload);
    });
    // The in-process fallback needs no WebSocket ping.
    if (!isFallback) {
      const ping = () => view.publish("ping", { ts: Date.now() });
      ping();
      pingTimer = setInterval(ping, PING_INTERVAL_MS);
      unrefTimer(pingTimer as unknown as { unref?: () => void });
    }
  };

  const scheduleRetry = (): void => {
    if (disposed || retryTimer !== null) return;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      void attempt();
    }, retryDelay);
    unrefTimer(retryTimer as unknown as { unref?: () => void });
    retryDelay = Math.min(retryDelay * 2, maxRetryMs);
  };

  const attempt = async (): Promise<void> => {
    if (disposed || connecting) return;
    connecting = true;
    try {
      const bus = await connect();
      if (disposed) {
        bus.close();
        return;
      }
      // A real transport arrived: retire the single fallback instance.
      if (fallback) {
        const old = fallback;
        fallback = null;
        if (active === old) detach();
        old.close();
      }
      if (pollTimer !== null) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
      retryDelay = retryBaseMs;
      attach(bus, false);
    } catch {
      if (disposed) return;
      if (!options.pollEndpoint) {
        if (!fallback) fallback = fallbackFactory();
        if (active !== fallback) attach(fallback, true);
      } else {
        startPolling();
      }
      scheduleRetry();
    } finally {
      connecting = false;
    }
  };

  void attempt();

  return () => {
    if (disposed) return;
    disposed = true;
    if (retryTimer !== null) clearTimeout(retryTimer);
    retryTimer = null;
    if (pollTimer !== null) clearInterval(pollTimer);
    pollTimer = null;
    detach();
    const bus = active;
    const wasFallback = bus === fallback;
    active = null;
    if (fallback) {
      fallback.close();
      fallback = null;
    }
    // Close the real transport once; the fallback was already closed above.
    if (bus && !wasFallback) bus.close();
  };
}

const SHARED_KEY = Symbol.for(
  "@four-bytes/opencode-plugin-lib/shared-slot-status-bridges",
);

interface SharedSlotStatusBridge extends SlotStatusBridge {
  dispose: () => void;
  addRenderer: (renderer?: SlotRendererLike) => void;
}

type SharedRegistry = Map<string, SharedSlotStatusBridge>;

function sharedRegistry(): SharedRegistry {
  const globalStore = globalThis as unknown as Record<PropertyKey, unknown>;
  let registry = globalStore[SHARED_KEY] as SharedRegistry | undefined;
  if (!registry) {
    registry = new Map();
    globalStore[SHARED_KEY] = registry;
  }
  return registry;
}

function sharedKey(options?: SlotStatusBridgeInternalOptions): string {
  if (options?.allPlugins) return "all";
  if (options?.plugin) return `plugin:${options.plugin}`;
  return "none";
}

/**
 * Registry-backed bridge. Repeated calls with the same filter return the same
 * instance, so home and sidebar share one store and one bus subscription.
 */
export function createSharedSlotStatusBridge(
  renderer?: SlotRendererLike,
  options?: SlotStatusBridgeInternalOptions,
): SharedSlotStatusBridge {
  const registry = sharedRegistry();
  const key = sharedKey(options);
  const existing = registry.get(key);
  if (existing) {
    existing.addRenderer(renderer);
    return existing;
  }

  const renderers = new Set<SlotRendererLike>();
  if (renderer) renderers.add(renderer);
  const frameMs = options?.frameMs ?? DEFAULT_FRAME_MS;
  const repaint = coalesceRepaint(() => [...renderers], frameMs);
  const controller = createBridgeCore(options, repaint.schedule);

  const channel = options?.allPlugins
    ? "+"
    : options?.plugin
      ? encodeURIComponent(options.plugin)
      : null;

  const stopSubscription = startStatusSubscription(
    (payload) => controller.apply(payload),
    {
      channel,
      connect: options?.connect,
      pollEndpoint: options?.pollEndpoint,
      onResubscribe: controller.reset,
      retryBaseMs: options?.retryBaseMs,
      maxRetryMs: options?.maxRetryMs,
      fallbackFactory: options?.fallbackFactory,
    },
  );

  const shared: SharedSlotStatusBridge = {
    statuses: controller.statuses,
    apply: controller.apply,
    reset(): void {
      controller.reset();
      repaint.schedule();
    },
    addRenderer(next): void {
      if (next) renderers.add(next);
    },
    dispose(): void {
      stopSubscription();
      repaint.stop();
      registry.delete(key);
    },
  };
  registry.set(key, shared);
  return shared;
}

/** Test seam: drop every shared bridge and its subscription. */
export function __resetSharedSlotStatusBridges(): void {
  const registry = sharedRegistry();
  for (const bridge of [...registry.values()]) bridge.dispose();
  registry.clear();
}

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
export function useSlotStatusBridge(
  renderer: SlotRendererLike | undefined,
  options: SlotStatusBridgeOptions,
): SlotStatusBridge {
  return createSharedSlotStatusBridge(renderer, options);
}
