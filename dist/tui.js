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
  jsxs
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
    const tryConnect = () => {
      BusTui.connect().then((b) => {
        if (disposed) {
          b.close();
          return;
        }
        const old = busTui();
        if (old)
          old.close();
        setBusTui(b);
      }).catch(() => {
        if (disposed)
          return;
        if (!opts?.pollEndpoint) {
          setBusTui(new MemoryBusTui);
        }
        if (retryTimeout === null) {
          retryTimeout = setTimeout(() => {
            retryTimeout = null;
            tryConnect();
          }, 5000);
        }
      });
    };
    tryConnect();
    onCleanup(() => {
      disposed = true;
      if (retryTimeout !== null)
        clearTimeout(retryTimeout);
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
function sortStatuses(statuses) {
  return [...statuses].sort(compareStatuses);
}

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
function createStatusController(toast) {
  const store = new StatusStore;
  const [statuses, setStatuses] = createSignal([]);
  function apply(payload) {
    const update = store.apply(payload);
    if (!update)
      return;
    if (update.kind === "status") {
      notifyStatus(toast, update.status);
    } else {
      forgetStatusToasts(update.plugin);
    }
    setStatuses(sortStatuses(store.list()));
  }
  function reset() {
    store.clear();
    setStatuses([]);
  }
  return { statuses, apply, reset };
}
function usePluginStatuses(opts) {
  const controller = createStatusController(opts?.toast);
  useServiceBus("status", () => "plugin", "+", controller.apply, {
    onResubscribe: controller.reset
  });
  return controller.statuses;
}
function requestRepaint(renderer) {
  try {
    renderer?.requestRender?.();
  } catch {}
}
function createSlotStatusBridge(renderer) {
  const controller = createStatusController();
  return {
    statuses: controller.statuses,
    apply(payload) {
      controller.apply(payload);
      requestRepaint(renderer);
    },
    reset() {
      controller.reset();
      requestRepaint(renderer);
    }
  };
}
function useSlotStatusBridge(renderer) {
  const bridge = createSlotStatusBridge(renderer);
  useServiceBus("status", () => "plugin", "+", bridge.apply, {
    onResubscribe: bridge.reset
  });
  return bridge;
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
  deriveProjectId,
  createStatusController,
  createSlotStatusBridge,
  MemoryBusTui,
  BusTui
};
