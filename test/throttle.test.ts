import { describe, expect, test } from "bun:test";
import { createThrottle } from "../src/throttle";

describe("createThrottle — interval mode", () => {
  test("first allow true, second immediately false, true at exactly intervalMs", () => {
    let t = 0;
    const now = () => t;
    const throttle = createThrottle({ intervalMs: 1_000, now });

    expect(throttle.allow()).toBe(true);
    expect(throttle.allow()).toBe(false);

    t = 999;
    expect(throttle.allow()).toBe(false);

    t = 1_000;
    expect(throttle.allow()).toBe(true);
  });

  test("denied calls are not recorded", () => {
    let t = 0;
    const now = () => t;
    const throttle = createThrottle({ intervalMs: 1_000, now });

    expect(throttle.allow()).toBe(true);
    expect(throttle.allow()).toBe(false);
    expect(throttle.allow()).toBe(false);
    expect(throttle.allow()).toBe(false);

    t = 1_000;
    expect(throttle.allow()).toBe(true);
    // The three denials did not occupy the window: the next call is blocked.
    expect(throttle.allow()).toBe(false);
  });

  test("per-key isolation", () => {
    let t = 0;
    const now = () => t;
    const throttle = createThrottle({ intervalMs: 1_000, now });

    expect(throttle.allow("a")).toBe(true);
    expect(throttle.allow("b")).toBe(true);
    expect(throttle.allow("a")).toBe(false);
    expect(throttle.allow("b")).toBe(false);
  });
});

describe("createThrottle — windowed mode", () => {
  test("limit 3 allows 3, blocks the 4th", () => {
    let t = 0;
    const now = () => t;
    const throttle = createThrottle({ limit: 3, windowMs: 60_000, now });

    expect(throttle.allow()).toBe(true);
    expect(throttle.allow()).toBe(true);
    expect(throttle.allow()).toBe(true);
    expect(throttle.allow()).toBe(false);
  });

  test("window slides partially", () => {
    let t = 0;
    const now = () => t;
    const throttle = createThrottle({ limit: 3, windowMs: 60, now });

    expect(throttle.allow()).toBe(true);
    t = 1;
    expect(throttle.allow()).toBe(true);
    t = 2;
    expect(throttle.allow()).toBe(true);

    t = 61;
    // With cutoff = 1 the entries at t=0 and t=1 leave the window; t=2 remains,
    // so the budget has room for exactly one more call.
    expect(throttle.count()).toBe(1);
    expect(throttle.allow()).toBe(true);
  });

  test("count() reflects only the live window", () => {
    let t = 0;
    const now = () => t;
    const throttle = createThrottle({ limit: 3, windowMs: 60_000, now });

    throttle.allow();
    t = 10;
    throttle.allow();
    t = 20;
    throttle.allow();
    expect(throttle.count()).toBe(3);

    t = 60_020;
    // cutoff = 20, so every timestamp has left the window.
    expect(throttle.count()).toBe(0);

    t = 60_021;
    throttle.allow();
    expect(throttle.count()).toBe(1);
  });

  test("key defaults to \"default\"", () => {
    let t = 0;
    const now = () => t;
    const throttle = createThrottle({ limit: 2, windowMs: 60_000, now });

    expect(throttle.allow()).toBe(true);
    expect(throttle.count()).toBe(1);
    expect(throttle.count("default")).toBe(1);
    expect(throttle.allow("default")).toBe(true);
    expect(throttle.allow()).toBe(false);
  });

  test('reset("a") clears one key, reset() clears all', () => {
    let t = 0;
    const now = () => t;
    const throttle = createThrottle({ limit: 1, windowMs: 60_000, now });

    expect(throttle.allow("a")).toBe(true);
    expect(throttle.allow("b")).toBe(true);

    throttle.reset("a");
    expect(throttle.count("a")).toBe(0);
    expect(throttle.count("b")).toBe(1);
    expect(throttle.allow("a")).toBe(true);

    throttle.reset();
    expect(throttle.count("a")).toBe(0);
    expect(throttle.count("b")).toBe(0);
  });

  test("injected clock is used (no wall clock)", () => {
    let t = 5_000;
    const now = () => t;
    const throttle = createThrottle({ intervalMs: 1_000, now });

    expect(throttle.allow()).toBe(true);
    expect(throttle.allow()).toBe(false);

    t += 1_000;
    expect(throttle.allow()).toBe(true);
  });
});

describe("createThrottle — invalid options", () => {
  test("intervalMs: 0 throws TypeError", () => {
    expect(() => createThrottle({ intervalMs: 0 })).toThrow(TypeError);
  });

  test("intervalMs: -1 throws TypeError", () => {
    expect(() => createThrottle({ intervalMs: -1 })).toThrow(TypeError);
  });

  test("intervalMs: NaN throws TypeError", () => {
    expect(() => createThrottle({ intervalMs: Number.NaN })).toThrow(TypeError);
  });

  test("limit: 0 throws TypeError", () => {
    expect(() => createThrottle({ limit: 0, windowMs: 1_000 })).toThrow(TypeError);
  });

  test("limit: 1.5 throws TypeError", () => {
    expect(() => createThrottle({ limit: 1.5, windowMs: 1_000 })).toThrow(TypeError);
  });

  test("windowMs: 0 throws TypeError", () => {
    expect(() => createThrottle({ limit: 1, windowMs: 0 })).toThrow(TypeError);
  });
});
