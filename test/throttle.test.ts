import { describe, expect, test } from "bun:test";
import { createThrottle } from "../src/throttle";

describe("createThrottle — interval mode", () => {
  test("first allow true, second immediately false, true at exactly intervalMs", () => {
    let t = 0;
    const now = () => t;
    const throttle = createThrottle({ now });

    expect(throttle.allow("k", { intervalMs: 1_000 })).toBe(true);
    expect(throttle.allow("k", { intervalMs: 1_000 })).toBe(false);

    t = 999;
    expect(throttle.allow("k", { intervalMs: 1_000 })).toBe(false);

    t = 1_000;
    expect(throttle.allow("k", { intervalMs: 1_000 })).toBe(true);
  });

  test("denied calls are not recorded", () => {
    let t = 0;
    const now = () => t;
    const throttle = createThrottle({ now });
    const rule = { intervalMs: 1_000 };

    expect(throttle.allow("k", rule)).toBe(true);
    expect(throttle.allow("k", rule)).toBe(false);
    expect(throttle.allow("k", rule)).toBe(false);
    expect(throttle.allow("k", rule)).toBe(false);

    t = 1_000;
    // The three denials did not occupy the window: exactly one call passes now.
    expect(throttle.allow("k", rule)).toBe(true);
    expect(throttle.allow("k", rule)).toBe(false);
  });
});

describe("createThrottle — per key", () => {
  test("keys are isolated", () => {
    let t = 0;
    const now = () => t;
    const throttle = createThrottle({ now });
    const rule = { intervalMs: 1_000 };

    expect(throttle.allow("a", rule)).toBe(true);
    expect(throttle.allow("a", rule)).toBe(false);
    // "b" is untouched by "a" being blocked.
    expect(throttle.allow("b", rule)).toBe(true);
    expect(throttle.allow("b", rule)).toBe(false);
  });

  test("two instances do not share state", () => {
    let t = 0;
    const now = () => t;
    const a = createThrottle({ now });
    const b = createThrottle({ now });
    const rule = { intervalMs: 1_000 };

    expect(a.allow("k", rule)).toBe(true);
    expect(a.allow("k", rule)).toBe(false);
    expect(b.allow("k", rule)).toBe(true);
  });
});

describe("createThrottle — windowed mode", () => {
  test("limit 3 allows 3, blocks the 4th", () => {
    let t = 0;
    const now = () => t;
    const throttle = createThrottle({ now });
    const rule = { limit: 3, windowMs: 60_000 };

    expect(throttle.allow("k", rule)).toBe(true);
    expect(throttle.allow("k", rule)).toBe(true);
    expect(throttle.allow("k", rule)).toBe(true);
    expect(throttle.allow("k", rule)).toBe(false);
  });

  test("window slides: hits at 0,1,2 leave the 60s window by t=61 except the last", () => {
    let t = 0;
    const now = () => t;
    const throttle = createThrottle({ now });
    const rule = { limit: 3, windowMs: 60 };

    expect(throttle.allow("k", rule)).toBe(true);
    t = 1;
    expect(throttle.allow("k", rule)).toBe(true);
    t = 2;
    expect(throttle.allow("k", rule)).toBe(true);

    t = 61;
    // cutoff = 1, so t=0 and t=1 are expired and only t=2 is live.
    expect(throttle.count("k", 60)).toBe(1);
    expect(throttle.allow("k", rule)).toBe(true);
  });

  test("count is live-only and does not record", () => {
    let t = 0;
    const now = () => t;
    const throttle = createThrottle({ now });
    const rule = { limit: 3, windowMs: 60_000 };

    expect(throttle.allow("k", rule)).toBe(true);
    // Calling count twice must not consume budget.
    expect(throttle.count("k", 60_000)).toBe(1);
    expect(throttle.count("k", 60_000)).toBe(1);
    expect(throttle.allow("k", rule)).toBe(true);
  });

  test("count with a smaller window drops older hits", () => {
    let t = 0;
    const now = () => t;
    const throttle = createThrottle({ now });

    expect(throttle.allow("k", { limit: 2, windowMs: 60_000 })).toBe(true);
    t = 50;
    expect(throttle.allow("k", { limit: 2, windowMs: 60_000 })).toBe(true);
    expect(throttle.count("k", 60_000)).toBe(2);

    // A 10ms window at t=50 keeps only the hit at t=50.
    expect(throttle.count("k", 10)).toBe(1);
    // The older hit was pruned from state.
    expect(throttle.count("k", 60_000)).toBe(1);
  });

  test("reset(key) clears one key, reset() clears all", () => {
    let t = 0;
    const now = () => t;
    const throttle = createThrottle({ now });
    const rule = { limit: 1, windowMs: 60_000 };

    expect(throttle.allow("a", rule)).toBe(true);
    expect(throttle.allow("b", rule)).toBe(true);

    throttle.reset("a");
    expect(throttle.count("a", 60_000)).toBe(0);
    expect(throttle.count("b", 60_000)).toBe(1);
    expect(throttle.allow("a", rule)).toBe(true);

    throttle.reset();
    expect(throttle.count("a", 60_000)).toBe(0);
    expect(throttle.count("b", 60_000)).toBe(0);
  });

  test("injected clock is used (no wall clock)", () => {
    let t = 5_000;
    const now = () => t;
    const throttle = createThrottle({ now });
    const rule = { intervalMs: 1_000 };

    expect(throttle.allow("k", rule)).toBe(true);
    expect(throttle.allow("k", rule)).toBe(false);

    t += 1_000;
    expect(throttle.allow("k", rule)).toBe(true);
  });

  test("state stays bounded by the rejected budget", () => {
    let t = 0;
    const now = () => t;
    const throttle = createThrottle({ now });
    const rule = { limit: 2, windowMs: 60_000 };

    expect(throttle.allow("k", rule)).toBe(true);
    expect(throttle.allow("k", rule)).toBe(true);

    for (let i = 0; i < 100; i++) {
      expect(throttle.allow("k", rule)).toBe(false);
    }
    // Denied attempts are never recorded.
    expect(throttle.count("k", 60_000)).toBe(2);
  });
});

describe("createThrottle — invalid rules", () => {
  test("intervalMs: 0 throws TypeError", () => {
    const throttle = createThrottle();
    expect(() => throttle.allow("k", { intervalMs: 0 })).toThrow(TypeError);
  });

  test("intervalMs: -1 throws TypeError", () => {
    const throttle = createThrottle();
    expect(() => throttle.allow("k", { intervalMs: -1 })).toThrow(TypeError);
  });

  test("intervalMs: NaN throws TypeError", () => {
    const throttle = createThrottle();
    expect(() => throttle.allow("k", { intervalMs: Number.NaN })).toThrow(TypeError);
  });

  test("limit: 0 throws TypeError", () => {
    const throttle = createThrottle();
    expect(() => throttle.allow("k", { limit: 0, windowMs: 1_000 })).toThrow(
      TypeError,
    );
  });

  test("limit: 1.5 throws TypeError", () => {
    const throttle = createThrottle();
    expect(() => throttle.allow("k", { limit: 1.5, windowMs: 1_000 })).toThrow(
      TypeError,
    );
  });

  test("windowMs: 0 throws TypeError", () => {
    const throttle = createThrottle();
    expect(() => throttle.allow("k", { limit: 1, windowMs: 0 })).toThrow(TypeError);
  });

  test("count rejects windowMs: 0", () => {
    const throttle = createThrottle();
    expect(() => throttle.count("k", 0)).toThrow(TypeError);
  });
});
