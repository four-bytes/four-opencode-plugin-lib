// @bun
// src/memory-bus.ts
class MemoryBus {
  static instance = null;
  listeners = new Map;
  latest = new Map;
  static getInstance() {
    if (!MemoryBus.instance) {
      MemoryBus.instance = new MemoryBus;
    }
    return MemoryBus.instance;
  }
  publish(channel, payload) {
    const envelope = {
      channel,
      payload,
      ts: Date.now()
    };
    this.latest.set(channel, envelope);
    for (const [pattern, callbacks] of [...this.listeners]) {
      if (!matchPattern(pattern, channel))
        continue;
      for (const callback of [...callbacks]) {
        if (!callbacks.has(callback))
          continue;
        try {
          callback(envelope);
        } catch {}
      }
    }
  }
  subscribe(pattern, callback) {
    let callbacks = this.listeners.get(pattern);
    if (!callbacks) {
      callbacks = new Set;
      this.listeners.set(pattern, callbacks);
    }
    const listener = (envelope) => callback(envelope);
    for (const [channel, envelope] of [...this.latest]) {
      if (!matchPattern(pattern, channel))
        continue;
      try {
        listener(envelope);
      } catch {}
    }
    callbacks.add(listener);
    return () => {
      const current = this.listeners.get(pattern);
      if (!current)
        return;
      current.delete(listener);
      if (current.size === 0)
        this.listeners.delete(pattern);
    };
  }
  clear() {
    this.listeners.clear();
    this.latest.clear();
  }
}
function matchPattern(pattern, channel) {
  const patSegs = pattern.split("/");
  const chanSegs = channel.split("/");
  if (patSegs.length !== chanSegs.length)
    return false;
  for (let i = 0;i < patSegs.length; i++) {
    if (patSegs[i] === "+")
      continue;
    if (patSegs[i].toLowerCase() !== chanSegs[i].toLowerCase())
      return false;
  }
  return true;
}
var memoryBus = MemoryBus.getInstance();

// src/types.ts
var BUS_PORT = 4099;

// src/bus-tui.ts
var WS_BASE = "ws://127.0.0.1";

class BusTui {
  port;
  ws = null;
  subs = [];
  reconnectTimer = null;
  reconnectDelay = 1000;
  maxReconnectDelay = 30000;
  closed = false;
  constructor(port) {
    this.port = port;
  }
  static async connect(_timeoutMs, opts) {
    const port = opts?.port ?? BUS_PORT;
    const bus = new BusTui(port);
    try {
      await bus.open();
    } catch (err) {
      bus.close();
      throw new Error(`[BusTui] failed to connect to Go bus on port ${port}: ${err.message}`);
    }
    return bus;
  }
  subscribe(pattern, callback) {
    const entry = { pattern, callback };
    this.subs.push(entry);
    this.updateSubscriptions();
    return () => {
      this.subs = this.subs.filter((s) => s !== entry);
      this.updateSubscriptions();
    };
  }
  publish(channel, payload) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return;
    }
    const envelope = {
      channel,
      payload,
      ts: Date.now()
    };
    this.ws.send(JSON.stringify(envelope));
  }
  close() {
    this.closed = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.subs = [];
  }
  forService(name) {
    return new ScopedBusTui(this, `${name}/`);
  }
  forSession(id) {
    return new ScopedBusTui(this, `${id}/`);
  }
  forProject(id) {
    return new ScopedBusTui(this, `${id}/`);
  }
  async open() {
    if (this.closed)
      return;
    const url = `${WS_BASE}:${this.port}/subscribe`;
    this.ws = new WebSocket(url);
    return new Promise((resolve, reject) => {
      if (!this.ws)
        return reject(new Error("Failed to create WebSocket"));
      this.ws.onopen = () => {
        this.reconnectDelay = 1000;
        this.updateSubscriptions();
        resolve();
      };
      this.ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          for (const sub of this.subs) {
            if (matchPattern2(sub.pattern, msg.channel)) {
              sub.callback(msg);
            }
          }
        } catch {}
      };
      this.ws.onclose = () => {
        this.ws = null;
        if (!this.closed) {
          this.scheduleReconnect();
        }
      };
      this.ws.onerror = () => {
        reject(new Error(`WebSocket connection failed to port ${this.port}`));
      };
    });
  }
  scheduleReconnect() {
    if (this.closed)
      return;
    this.reconnectTimer = setTimeout(async () => {
      try {
        await this.open();
      } catch {}
      this.reconnectDelay = Math.min(this.reconnectDelay * 2, this.maxReconnectDelay);
    }, this.reconnectDelay);
  }
  updateSubscriptions() {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN)
      return;
    const patterns = this.subs.map((s) => s.pattern).join(",");
    if (patterns) {
      this.ws.send(JSON.stringify({ subscribe: patterns }));
    }
  }
}

class ScopedBusTui extends BusTui {
  inner;
  prefix;
  constructor(inner, prefix) {
    super(0);
    this.inner = inner;
    this.prefix = prefix;
  }
  subscribe(pattern, callback) {
    return this.inner.subscribe(this.prefix + pattern, callback);
  }
  publish(channel, payload) {
    this.inner.publish(this.prefix + channel, payload);
  }
  close() {}
  forService(name) {
    return new ScopedBusTui(this.inner, this.prefix + name + "/");
  }
  forSession(id) {
    return new ScopedBusTui(this.inner, this.prefix + id + "/");
  }
  forProject(id) {
    return new ScopedBusTui(this.inner, this.prefix + id + "/");
  }
}

class MemoryBusTui extends BusTui {
  memorySubs = new Map;
  constructor() {
    super(0);
  }
  subscribe(pattern, callback) {
    const unsub = memoryBus.subscribe(pattern, callback);
    this.memorySubs.set(pattern, unsub);
    return unsub;
  }
  publish(channel, payload) {
    memoryBus.publish(channel, payload);
  }
  close() {
    for (const [, unsub] of this.memorySubs) {
      unsub();
    }
    this.memorySubs.clear();
  }
}
function matchPattern2(pattern, channel) {
  const patSegs = pattern.split("/");
  const chanSegs = channel.split("/");
  if (patSegs.length !== chanSegs.length)
    return false;
  for (let i = 0;i < patSegs.length; i++) {
    if (patSegs[i] === "+")
      continue;
    if (patSegs[i].toLowerCase() !== chanSegs[i].toLowerCase())
      return false;
  }
  return true;
}
// src/opentui-runtime.ts
import {
  For,
  Show,
  createEffect,
  createMemo,
  createSignal,
  onMount,
  onCleanup
} from "opentui:runtime-module:solid-js";
import {
  jsx,
  jsxs,
  Fragment
} from "opentui:runtime-module:%40opentui%2Fsolid%2Fjsx-runtime";

// src/tui-hooks.ts
function useServiceBus(service, sessionId, channel, onMessage, opts) {
  const [busTui, setBusTui] = createSignal(null);
  let pingTimer = null;
  let subscribedBus = null;
  const cancelPingRetry = () => {
    if (pingTimer !== null) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
  };
  onMount(() => {
    let retryTimeout = null;
    let disposed = false;
    let fallbackBus = null;
    let retryDelay = 5000;
    const MAX_RETRY_DELAY_MS = 60000;
    const tryConnect = () => {
      BusTui.connect().then((b) => {
        if (disposed) {
          b.close();
          return;
        }
        const old = busTui();
        if (old && old !== b)
          old.close();
        if (fallbackBus) {
          fallbackBus.close();
          fallbackBus = null;
        }
        retryDelay = 5000;
        setBusTui(b);
      }).catch(() => {
        if (disposed)
          return;
        if (!opts?.pollEndpoint) {
          if (!fallbackBus)
            fallbackBus = new MemoryBusTui;
          if (busTui() !== fallbackBus)
            setBusTui(fallbackBus);
        }
        if (retryTimeout === null) {
          retryTimeout = setTimeout(() => {
            retryTimeout = null;
            tryConnect();
          }, retryDelay);
          retryTimeout?.unref?.();
          retryDelay = Math.min(retryDelay * 2, MAX_RETRY_DELAY_MS);
        }
      });
    };
    tryConnect();
    onCleanup(() => {
      disposed = true;
      if (retryTimeout !== null)
        clearTimeout(retryTimeout);
      fallbackBus?.close();
      fallbackBus = null;
    });
  });
  createEffect(() => {
    const b = busTui();
    const sid = sessionId();
    cancelPingRetry();
    if (!b || !sid)
      return;
    if (b !== subscribedBus) {
      subscribedBus = b;
      opts?.onResubscribe?.();
    }
    const isMemoryBus = b instanceof MemoryBusTui;
    let confirmed = false;
    const unsub = b.forService(service).forSession(sid).subscribe(channel, (envelope) => {
      confirmed = true;
      cancelPingRetry();
      onMessage(envelope.payload);
    });
    if (!isMemoryBus) {
      const sendPing = () => b.forService(service).forSession(sid).publish("ping", { ts: Date.now() });
      sendPing();
      pingTimer = setInterval(() => {
        if (confirmed) {
          cancelPingRetry();
          return;
        }
        sendPing();
      }, 2000);
    }
    onCleanup(() => {
      cancelPingRetry();
      unsub?.();
    });
  });
  let pollInterval = null;
  let pollAbort = null;
  createEffect(() => {
    const b = busTui();
    const sid = sessionId();
    if (b && !(b instanceof MemoryBusTui)) {
      if (pollInterval !== null) {
        clearInterval(pollInterval);
        pollInterval = null;
      }
      return;
    }
    if (!sid || !opts?.pollEndpoint)
      return;
    if (pollInterval !== null)
      return;
    pollInterval = setInterval(async () => {
      pollAbort?.abort();
      pollAbort = new AbortController;
      try {
        const res = await fetch(`${opts.pollEndpoint}/status`, { signal: pollAbort.signal });
        if (res.ok) {
          const data = await res.json();
          onMessage(data);
        }
      } catch {}
    }, 2000);
    onCleanup(() => {
      pollAbort?.abort();
      pollAbort = null;
      if (pollInterval !== null) {
        clearInterval(pollInterval);
        pollInterval = null;
      }
    });
  });
  onCleanup(() => {
    cancelPingRetry();
    busTui()?.close();
  });
}
// src/derive-project-id.ts
function deriveProjectId(directory) {
  let h = 2166136261;
  for (let i = 0;i < directory.length; i++) {
    h ^= directory.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}
// src/status-store.ts
var STATES = new Set([
  "ok",
  "warn",
  "error",
  "busy"
]);
function isState(value) {
  return typeof value === "string" && STATES.has(value);
}
function unwrap(raw) {
  if (raw && typeof raw === "object" && "payload" in raw) {
    return raw.payload;
  }
  return raw;
}
function normalizeProgress(raw) {
  if (!raw || typeof raw !== "object")
    return;
  const { current, total } = raw;
  if (typeof current !== "number" || typeof total !== "number")
    return;
  if (!Number.isFinite(current) || !Number.isFinite(total))
    return;
  if (!(total > 0))
    return;
  return { current: Math.min(Math.max(current, 0), total), total };
}
function validPlugin(value) {
  return typeof value === "string" && value.length > 0;
}
function statusPluginOf(raw) {
  const payload = unwrap(raw);
  if (!payload || typeof payload !== "object")
    return;
  const plugin = payload.plugin;
  return validPlugin(plugin) ? plugin : undefined;
}
function statusPayloadHasProgress(raw) {
  const payload = unwrap(raw);
  if (!payload || typeof payload !== "object")
    return false;
  const progress = payload.progress;
  return !!progress && typeof progress === "object";
}

class StatusStore {
  byPlugin = new Map;
  apply(raw) {
    const payload = unwrap(raw);
    if (!payload || typeof payload !== "object")
      return null;
    const data = payload;
    if (data.cleared === true) {
      if (!validPlugin(data.plugin))
        return null;
      this.byPlugin.delete(data.plugin);
      return { kind: "cleared", plugin: data.plugin };
    }
    if (!validPlugin(data.plugin))
      return null;
    if (!isState(data.state))
      return null;
    if (typeof data.summary !== "string")
      return null;
    const version = typeof data.version === "string" && data.version.trim().length > 0 ? data.version.trim() : undefined;
    const status = {
      plugin: data.plugin,
      state: data.state,
      summary: data.summary.replace(/\s+/g, " ").trim(),
      ...version ? { version } : {},
      ts: typeof data.ts === "number" && Number.isFinite(data.ts) ? data.ts : Date.now()
    };
    const progress = normalizeProgress(data.progress);
    if (progress)
      status.progress = progress;
    this.byPlugin.set(status.plugin, status);
    return { kind: "status", status };
  }
  list() {
    return [...this.byPlugin.values()];
  }
  get(plugin) {
    return this.byPlugin.get(plugin);
  }
  clear() {
    this.byPlugin.clear();
  }
}

// src/status-view.ts
var SEVERITY = {
  busy: 0,
  error: 1,
  warn: 2,
  ok: 3
};
function compareStatuses(a, b) {
  const bySeverity = SEVERITY[a.state] - SEVERITY[b.state];
  if (bySeverity !== 0)
    return bySeverity;
  if (a.plugin < b.plugin)
    return -1;
  if (a.plugin > b.plugin)
    return 1;
  return 0;
}
var ROW_CACHE = new WeakMap;

// src/status-toast.ts
var REGISTRY_KEY = Symbol.for("@four-bytes/opencode-plugin-lib/status-toast");
function registry() {
  const globalStore = globalThis;
  let set = globalStore[REGISTRY_KEY];
  if (!set) {
    set = new Set;
    globalStore[REGISTRY_KEY] = set;
  }
  return set;
}
var MAX_TRACKED_TOASTS = 1000;
function statusToastKey(status) {
  return JSON.stringify([status.plugin, status.state, status.summary]);
}
function isToastingState(state) {
  return state === "warn" || state === "error";
}
function remember(key) {
  const set = registry();
  if (set.size >= MAX_TRACKED_TOASTS) {
    const oldest = set.values().next().value;
    if (oldest !== undefined)
      set.delete(oldest);
  }
  set.add(key);
}
function notifyStatus(toast, status) {
  if (status.state === "ok") {
    forgetStatusToasts(status.plugin);
    return;
  }
  if (!toast)
    return;
  if (!isToastingState(status.state))
    return;
  const set = registry();
  const key = statusToastKey(status);
  if (set.has(key))
    return;
  const variant = status.state === "error" ? "error" : "warning";
  try {
    toast(`${status.plugin}: ${status.summary}`, variant);
  } catch {
    return;
  }
  remember(key);
}
function forgetStatusToasts(plugin) {
  const set = registry();
  for (const key of [...set]) {
    try {
      const parsed = JSON.parse(key);
      if (Array.isArray(parsed) && parsed[0] === plugin)
        set.delete(key);
    } catch {}
  }
}

// src/status-hook.ts
function createEntry(base) {
  const [state, setState] = createSignal(base.state);
  const [summary, setSummary] = createSignal(base.summary);
  const [version, setVersion] = createSignal(base.version);
  const [progress, setProgress] = createSignal(base.progress);
  const [ts, setTs] = createSignal(base.ts);
  const status = {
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
    }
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
    status
  };
}
function sameProgress(a, b) {
  return a?.current === b?.current && a?.total === b?.total;
}
function createStatusController(toast, options = {}) {
  const store = new StatusStore;
  const entries = new Map;
  const [statuses, setStatuses] = createSignal([]);
  const acceptAll = options.allPlugins === true;
  const only = options.plugin;
  const throttleMs = options.throttleMs ?? 0;
  const now = options.now ?? Date.now;
  let orderSignature = "";
  const lastAt = new Map;
  const pending = new Map;
  const timers = new Map;
  function acceptable(plugin) {
    if (acceptAll || !only)
      return true;
    return plugin === only;
  }
  function publishOrder() {
    const ordered = [...entries.values()].sort((a, b) => compareStatuses(a.status, b.status));
    const signature = ordered.map((entry) => `${entry.plugin}\x00${entry.state()}`).join("\x01");
    if (signature === orderSignature)
      return;
    orderSignature = signature;
    setStatuses(ordered.map((entry) => entry.status));
  }
  function applyNow(payload) {
    const update = store.apply(payload);
    if (!update)
      return;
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
      if (entry.state() !== status.state)
        entry.setState(status.state);
      if (entry.summary() !== status.summary)
        entry.setSummary(status.summary);
      if (entry.version() !== status.version)
        entry.setVersion(status.version);
      if (!sameProgress(entry.progress(), status.progress)) {
        entry.setProgress(status.progress);
      }
      if (entry.ts() !== status.ts)
        entry.setTs(status.ts);
    }
    notifyStatus(toast, status);
    publishOrder();
  }
  function clearTimer(plugin) {
    const timer = timers.get(plugin);
    if (timer !== undefined) {
      clearTimeout(timer);
      timers.delete(plugin);
    }
    pending.delete(plugin);
  }
  function flush(plugin) {
    const timer = timers.get(plugin);
    if (timer !== undefined) {
      clearTimeout(timer);
      timers.delete(plugin);
    }
    const payload = pending.get(plugin);
    pending.delete(plugin);
    if (payload === undefined)
      return;
    lastAt.set(plugin, now());
    applyNow(payload);
    options.onChange?.();
  }
  function schedule(payload, plugin) {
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
    pending.set(plugin, payload);
    if (!timers.has(plugin)) {
      const timer = setTimeout(() => flush(plugin), throttleMs - (at - previous));
      timer?.unref?.();
      timers.set(plugin, timer);
    }
  }
  function apply(payload) {
    const plugin = statusPluginOf(payload);
    if (!acceptable(plugin))
      return;
    schedule(payload, plugin ?? "");
  }
  function reset() {
    for (const timer of timers.values())
      clearTimeout(timer);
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
function usePluginStatuses(opts) {
  const controller = createStatusController(opts?.toast, {
    plugin: opts?.plugin,
    allPlugins: opts?.allPlugins
  });
  const channel = opts?.plugin && opts.allPlugins !== true ? encodeURIComponent(opts.plugin) : "+";
  useServiceBus("status", () => "plugin", channel, controller.apply, {
    onResubscribe: controller.reset
  });
  return controller.statuses;
}
var DEFAULT_THROTTLE_MS = 100;
var DEFAULT_FRAME_MS = 16;
function requestRepaint(renderer) {
  try {
    renderer?.requestRender?.();
  } catch {}
}
function unrefTimer(timer) {
  timer?.unref?.();
}
function createBridgeCore(config, onChange) {
  return createStatusController(undefined, {
    plugin: config?.plugin,
    allPlugins: config?.allPlugins,
    throttleMs: config?.throttleMs ?? DEFAULT_THROTTLE_MS,
    now: config?.now,
    onChange
  });
}
function coalesceRepaint(renderers, frameMs) {
  let timer = null;
  return {
    schedule() {
      if (timer !== null)
        return;
      timer = setTimeout(() => {
        timer = null;
        for (const renderer of renderers())
          requestRepaint(renderer);
      }, frameMs);
      unrefTimer(timer);
    },
    stop() {
      if (timer !== null)
        clearTimeout(timer);
      timer = null;
    }
  };
}
function createSlotStatusBridge(renderer, options) {
  const frameMs = options?.frameMs ?? DEFAULT_FRAME_MS;
  const repaint = coalesceRepaint(() => renderer ? [renderer] : [], frameMs);
  const controller = createBridgeCore(options, repaint.schedule);
  return {
    statuses: controller.statuses,
    apply: controller.apply,
    reset() {
      controller.reset();
      repaint.schedule();
    }
  };
}
var RETRY_BASE_MS = 5000;
var RETRY_MAX_MS = 60000;
var POLL_INTERVAL_MS = 2000;
var PING_INTERVAL_MS = 2000;
function startStatusSubscription(onPayload, options) {
  if (options.channel === null)
    return () => {};
  const channel = options.channel;
  const connect = options.connect ?? (() => BusTui.connect());
  const retryBaseMs = options.retryBaseMs ?? RETRY_BASE_MS;
  const maxRetryMs = options.maxRetryMs ?? RETRY_MAX_MS;
  const fallbackFactory = options.fallbackFactory ?? (() => new MemoryBusTui);
  let disposed = false;
  let connecting = false;
  let fallback = null;
  let active = null;
  let unsubscribe = null;
  let retryTimer = null;
  let pingTimer = null;
  let pollTimer = null;
  let retryDelay = retryBaseMs;
  const stopPing = () => {
    if (pingTimer !== null) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
  };
  const detach = () => {
    stopPing();
    if (unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }
  };
  const startPolling = () => {
    if (disposed || !options.pollEndpoint || pollTimer !== null)
      return;
    const poll = async () => {
      try {
        const res = await fetch(`${options.pollEndpoint}/status`);
        if (res.ok)
          onPayload(await res.json());
      } catch {}
    };
    pollTimer = setInterval(poll, POLL_INTERVAL_MS);
    unrefTimer(pollTimer);
  };
  const attach = (bus, isFallback) => {
    detach();
    active = bus;
    options.onResubscribe?.();
    const view = bus.forService("status").forSession("plugin");
    unsubscribe = view.subscribe(channel, (envelope) => {
      stopPing();
      onPayload(envelope.payload);
    });
    if (!isFallback) {
      const ping = () => view.publish("ping", { ts: Date.now() });
      ping();
      pingTimer = setInterval(ping, PING_INTERVAL_MS);
      unrefTimer(pingTimer);
    }
  };
  const scheduleRetry = () => {
    if (disposed || retryTimer !== null)
      return;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      attempt();
    }, retryDelay);
    unrefTimer(retryTimer);
    retryDelay = Math.min(retryDelay * 2, maxRetryMs);
  };
  const attempt = async () => {
    if (disposed || connecting)
      return;
    connecting = true;
    try {
      const bus = await connect();
      if (disposed) {
        bus.close();
        return;
      }
      if (fallback) {
        const old = fallback;
        fallback = null;
        if (active === old)
          detach();
        old.close();
      }
      if (pollTimer !== null) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
      retryDelay = retryBaseMs;
      attach(bus, false);
    } catch {
      if (disposed)
        return;
      if (!options.pollEndpoint) {
        if (!fallback)
          fallback = fallbackFactory();
        if (active !== fallback)
          attach(fallback, true);
      } else {
        startPolling();
      }
      scheduleRetry();
    } finally {
      connecting = false;
    }
  };
  attempt();
  return () => {
    if (disposed)
      return;
    disposed = true;
    if (retryTimer !== null)
      clearTimeout(retryTimer);
    retryTimer = null;
    if (pollTimer !== null)
      clearInterval(pollTimer);
    pollTimer = null;
    detach();
    const bus = active;
    const wasFallback = bus === fallback;
    active = null;
    if (fallback) {
      fallback.close();
      fallback = null;
    }
    if (bus && !wasFallback)
      bus.close();
  };
}
var SHARED_KEY = Symbol.for("@four-bytes/opencode-plugin-lib/shared-slot-status-bridges");
function sharedRegistry() {
  const globalStore = globalThis;
  let registry2 = globalStore[SHARED_KEY];
  if (!registry2) {
    registry2 = new Map;
    globalStore[SHARED_KEY] = registry2;
  }
  return registry2;
}
function sharedKey(options) {
  if (options?.allPlugins)
    return "all";
  if (options?.plugin)
    return `plugin:${options.plugin}`;
  return "none";
}
function createSharedSlotStatusBridge(renderer, options) {
  const registry2 = sharedRegistry();
  const key = sharedKey(options);
  const existing = registry2.get(key);
  if (existing) {
    existing.addRenderer(renderer);
    return existing;
  }
  const renderers = new Set;
  if (renderer)
    renderers.add(renderer);
  const frameMs = options?.frameMs ?? DEFAULT_FRAME_MS;
  const repaint = coalesceRepaint(() => [...renderers], frameMs);
  const controller = createBridgeCore(options, repaint.schedule);
  const channel = options?.allPlugins ? "+" : options?.plugin ? encodeURIComponent(options.plugin) : null;
  const stopSubscription = startStatusSubscription((payload) => controller.apply(payload), {
    channel,
    connect: options?.connect,
    pollEndpoint: options?.pollEndpoint,
    onResubscribe: controller.reset,
    retryBaseMs: options?.retryBaseMs,
    maxRetryMs: options?.maxRetryMs,
    fallbackFactory: options?.fallbackFactory
  });
  const shared = {
    statuses: controller.statuses,
    apply: controller.apply,
    reset() {
      controller.reset();
      repaint.schedule();
    },
    addRenderer(next) {
      if (next)
        renderers.add(next);
    },
    dispose() {
      stopSubscription();
      repaint.stop();
      registry2.delete(key);
    }
  };
  registry2.set(key, shared);
  return shared;
}
function useSlotStatusBridge(renderer, options) {
  return createSharedSlotStatusBridge(renderer, options);
}
// src/tui.ts
function useProjectBus(service, directory, channel, onMessage) {
  const projectId = deriveProjectId(directory);
  useServiceBus(service, () => projectId, channel, onMessage);
}
export {
  useSlotStatusBridge,
  useServiceBus,
  useProjectBus,
  usePluginStatuses,
  startStatusSubscription,
  deriveProjectId,
  createStatusController,
  createSlotStatusBridge,
  createSharedSlotStatusBridge,
  MemoryBusTui,
  BusTui
};
