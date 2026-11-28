// ---------------------------------------------------------------------------
// Keyed throttle — min-interval or N-per-window, per key
// ---------------------------------------------------------------------------

export type ThrottleOptions =
  | { intervalMs: number; now?: () => number }
  | { limit: number; windowMs: number; now?: () => number };

export interface Throttle {
  allow(key?: string): boolean;
  count(key?: string): number;
  reset(key?: string): void;
}

const DEFAULT_KEY = "default";

function assertPositive(value: number, name: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new TypeError(`${name} must be a finite number > 0`);
  }
}

export function createThrottle(options: ThrottleOptions): Throttle {
  const now = options.now ?? Date.now;

  let limit: number;
  let windowMs: number;

  if ("intervalMs" in options) {
    assertPositive(options.intervalMs, "intervalMs");
    limit = 1;
    windowMs = options.intervalMs;
  } else {
    assertPositive(options.windowMs, "windowMs");
    if (!Number.isInteger(options.limit) || options.limit < 1) {
      throw new TypeError("limit must be an integer >= 1");
    }
    limit = options.limit;
    windowMs = options.windowMs;
  }

  const hits = new Map<string, number[]>();

  function live(key: string, at: number): number[] {
    const timestamps = hits.get(key);
    if (!timestamps) return [];
    const cutoff = at - windowMs;
    const kept = timestamps.filter((ts) => ts > cutoff);
    if (kept.length === 0) hits.delete(key);
    else hits.set(key, kept);
    return kept;
  }

  return {
    allow(key = DEFAULT_KEY): boolean {
      const at = now();
      const timestamps = live(key, at);
      if (timestamps.length >= limit) return false;
      timestamps.push(at);
      hits.set(key, timestamps);
      return true;
    },
    count(key = DEFAULT_KEY): number {
      return live(key, now()).length;
    },
    reset(key?: string): void {
      if (key === undefined) hits.clear();
      else hits.delete(key);
    },
  };
}
