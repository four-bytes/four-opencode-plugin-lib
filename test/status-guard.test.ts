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
    const id = uniqueName("instance");

    expect(statusPanelGuard.claim(id)).toBe(true);
    expect(statusLineGuard.claim(id)).toBe(true);

    statusPanelGuard.release(id);
    statusLineGuard.release(id);
  });
});
