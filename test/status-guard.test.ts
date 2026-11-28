import { describe, expect, it } from "bun:test";
import {
  createRenderGuard,
  statusLineGuard,
  statusPanelGuard,
} from "../src/status-guard";

function uniqueName(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2)}`;
}

describe("createRenderGuard", () => {
  it("denies a second instance while the first holds the slot", () => {
    const guard = createRenderGuard(uniqueName("guard"));

    expect(guard.claim("a")).toBe(true);
    expect(guard.claim("b")).toBe(false);
    expect(guard.owner()).toBe("a");
  });

  it("is idempotent for the same instance id", () => {
    const guard = createRenderGuard(uniqueName("guard"));

    expect(guard.claim("a")).toBe(true);
    expect(guard.claim("a")).toBe(true);
    expect(guard.owner()).toBe("a");
  });

  it("allows a new owner after release", () => {
    const guard = createRenderGuard(uniqueName("guard"));

    guard.claim("a");
    guard.release("a");
    expect(guard.owner()).toBeUndefined();
    expect(guard.claim("b")).toBe(true);
    expect(guard.owner()).toBe("b");
  });

  it("does not release when the caller is not the owner", () => {
    const guard = createRenderGuard(uniqueName("guard"));

    guard.claim("a");
    guard.release("b");
    expect(guard.owner()).toBe("a");
  });

  it("keeps panel and line guards independent", () => {
    const panelId = uniqueName("panel");
    const lineId = uniqueName("line");

    expect(statusPanelGuard.claim(panelId)).toBe(true);
    expect(statusLineGuard.claim(lineId)).toBe(true);
    expect(statusPanelGuard.owner()).toBe(panelId);
    expect(statusLineGuard.owner()).toBe(lineId);

    statusPanelGuard.release(panelId);
    statusLineGuard.release(lineId);
  });

  it("notifies a denied instance when the owner releases", () => {
    const guard = createRenderGuard(uniqueName("guard"));
    let reClaimed = false;
    const stop = guard.onChange(() => {
      reClaimed = guard.claim("b");
    });

    expect(guard.claim("a")).toBe(true);
    expect(guard.claim("b")).toBe(false);

    guard.release("a");
    expect(reClaimed).toBe(true);
    expect(guard.owner()).toBe("b");

    stop();
    guard.release("b");
    expect(guard.owner()).toBeUndefined();
  });

  it("does not notify on a non-owner release", () => {
    const guard = createRenderGuard(uniqueName("guard"));
    let notified = 0;
    const stop = guard.onChange(() => {
      notified += 1;
    });

    guard.claim("a");
    guard.release("b");

    expect(notified).toBe(0);
    stop();
    guard.release("a");
  });
});
