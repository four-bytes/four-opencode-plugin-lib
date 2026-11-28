import type { BusEnvelope, BusCallback, Unsubscribe } from "./types.js";

/**
 * In-memory fallback for BusClient and BusTui.
 *
 * Works within the same process only — no cross-process IPC. Wildcard
 * patterns (`+`) are supported and the latest envelope per channel is
 * replayed to new subscribers (retained), matching the Go bus closely
 * enough for status subscriptions.
 */
class MemoryBus {
  private static instance: MemoryBus | null = null;
  private listeners = new Map<string, Set<BusCallback>>();
  private latest = new Map<string, BusEnvelope>();

  static getInstance(): MemoryBus {
    if (!MemoryBus.instance) {
      MemoryBus.instance = new MemoryBus();
    }
    return MemoryBus.instance;
  }

  publish(channel: string, payload: unknown): void {
    const envelope: BusEnvelope = {
      channel,
      payload,
      ts: Date.now(),
    };
    this.latest.set(channel, envelope);
    for (const [pattern, callbacks] of this.listeners) {
      if (!matchPattern(pattern, channel)) continue;
      for (const callback of callbacks) callback(envelope);
    }
  }

  subscribe(pattern: string, callback: BusCallback): Unsubscribe {
    let callbacks = this.listeners.get(pattern);
    if (!callbacks) {
      callbacks = new Set();
      this.listeners.set(pattern, callbacks);
    }
    callbacks.add(callback);

    // Retained replay: deliver the latest envelope for every matching channel.
    for (const [channel, envelope] of this.latest) {
      if (matchPattern(pattern, channel)) callback(envelope);
    }

    return () => {
      const current = this.listeners.get(pattern);
      if (!current) return;
      current.delete(callback);
      if (current.size === 0) this.listeners.delete(pattern);
    };
  }

  clear(): void {
    this.listeners.clear();
    this.latest.clear();
  }
}

/**
 * Match a channel name against a pattern.
 * `+` matches exactly one path segment.
 */
function matchPattern(pattern: string, channel: string): boolean {
  const patSegs = pattern.split("/");
  const chanSegs = channel.split("/");

  if (patSegs.length !== chanSegs.length) return false;

  for (let i = 0; i < patSegs.length; i++) {
    if (patSegs[i] === "+") continue;
    if (patSegs[i].toLowerCase() !== chanSegs[i].toLowerCase()) return false;
  }
  return true;
}

export const memoryBus = MemoryBus.getInstance();
