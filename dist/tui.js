// @bun
// src/event-bus.ts
class EventBus {
  listeners = new Map;
  latest = new Map;
  on(event, listener) {
    if (!this.listeners.has(event))
      this.listeners.set(event, new Set);
    this.listeners.get(event).add(listener);
    if (this.latest.has(event))
      listener(this.latest.get(event));
    return () => this.listeners.get(event)?.delete(listener);
  }
  emit(event, payload) {
    this.latest.set(event, payload);
    this.listeners.get(event)?.forEach((fn) => fn(payload));
  }
  clear() {
    this.listeners.clear();
    this.latest.clear();
  }
}

// src/memory-bus.ts
class MemoryBus {
  static instance = null;
  bus;
  constructor() {
    this.bus = new EventBus;
  }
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
    this.bus.emit(channel, envelope);
  }
  subscribe(pattern, callback) {
    const listener = (data) => {
      if (matchPattern(pattern, data.channel)) {
        callback(data);
      }
    };
    return this.bus.on(pattern, listener);
  }
  clear() {
    this.bus.clear();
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
  static async connect(_timeoutMs) {
    const port = BUS_PORT;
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
// src/tui-hooks.ts
import { createSignal, createEffect, onMount, onCleanup } from "solid-js";
function useServiceBus(service, sessionId, channel, onMessage, opts) {
  const [busTui, setBusTui] = createSignal(null);
  let pingTimer = null;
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
// src/tui.ts
function useProjectBus(service, directory, channel, onMessage) {
  const projectId = deriveProjectId(directory);
  useServiceBus(service, () => projectId, channel, onMessage);
}
export {
  useServiceBus,
  useProjectBus,
  deriveProjectId,
  MemoryBusTui,
  BusTui
};
