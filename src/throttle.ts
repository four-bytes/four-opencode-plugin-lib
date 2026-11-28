// ---------------------------------------------------------------------------
// Keyed throttle — min-interval or N-per-window, rule supplied per call
// ---------------------------------------------------------------------------

export type ThrottleRule =
  | { intervalMs: number }
  | { limit: number; windowMs: number };

export interface Throttle {
  allow(key: string, rule: ThrottleRule): boolean;
  count(key: string, windowMs: number): number;
  reset(key?: string): void;
}

function assertPositive(value: number, name: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new TypeError(`${name} must be a finite number > 0`);
  }
}

function resolve(rule: ThrottleRule): { limit: number; windowMs: number } {
  if ("intervalMs" in rule) {
    assertPositive(rule.intervalMs, "intervalMs");
    return { limit: 1, windowMs: rule.intervalMs };
  }
  assertPositive(rule.windowMs, "windowMs");
  if (!Number.isInteger(rule.limit) || rule.limit < 1) {
    throw new TypeError("limit must be an integer >= 1");
  }
  return { limit: rule.limit, windowMs: rule.windowMs };
}

export function createThrottle(options: { now?: () => number } = {}): Throttle {
  const now = options.now ?? Date.now;
  const hits = new Map<string, number[]>();

  function live(key: string, at: number, windowMs: number): number[] {
    const timestamps = hits.get(key);
    if (!timestamps) return [];
    const cutoff = at - windowMs;
    const kept = timestamps.filter((ts) => ts > cutoff);
    if (kept.length === 0) hits.delete(key);
    else hits.set(key, kept);
    return kept;
  }

  return {
    allow(key, rule) {
      const { limit, windowMs } = resolve(rule);
      const at = now();
      const timestamps = live(key, at, windowMs);
      if (timestamps.length >= limit) return false;
      timestamps.push(at);
      hits.set(key, timestamps);
      return true;
    },
    count(key, windowMs) {
      assertPositive(windowMs, "windowMs");
      return live(key, now(), windowMs).length;
    },
    reset(key) {
      if (key === undefined) hits.clear();
      else hits.delete(key);
    },
  };
}
