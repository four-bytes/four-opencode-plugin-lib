import { beforeEach, describe, expect, it } from "bun:test";
import { createStatusController } from "../src/status-hook";
import { resetStatusToastState } from "../src/status-toast";
import type { ToastVariant } from "../src/toast";

type Call = { message: string; variant?: ToastVariant };

describe("createStatusController", () => {
  beforeEach(() => resetStatusToastState());

  it("tracks statuses in severity order", () => {
    const controller = createStatusController();
    controller.apply({ plugin: "a", state: "ok", summary: "fine", ts: 1 });
    controller.apply({ plugin: "b", state: "error", summary: "down", ts: 2 });

    expect(controller.statuses().map((s) => s.plugin)).toEqual(["b", "a"]);
  });

  it("toasts warn/error once only when a toast is provided", () => {
    const silent = createStatusController();
    silent.apply({ plugin: "p", state: "warn", summary: "s", ts: 1 });

    const calls: Call[] = [];
    const controller = createStatusController((message, variant) => {
      calls.push({ message, variant });
    });

    controller.apply({ plugin: "p", state: "warn", summary: "s", ts: 1 });
    controller.apply({ plugin: "p", state: "warn", summary: "s", ts: 2 });

    expect(calls).toEqual([{ message: "p: s", variant: "warning" }]);
  });

  it("forgets toast keys on clear and re-toasts afterwards", () => {
    const calls: Call[] = [];
    const controller = createStatusController((message, variant) => {
      calls.push({ message, variant });
    });

    controller.apply({ plugin: "p", state: "error", summary: "x", ts: 1 });
    controller.apply({ plugin: "p", cleared: true, ts: 2 });
    expect(controller.statuses()).toEqual([]);

    controller.apply({ plugin: "p", state: "error", summary: "x", ts: 3 });
    expect(calls).toHaveLength(2);
  });

  it("re-arms after an ok status", () => {
    const calls: Call[] = [];
    const controller = createStatusController((message, variant) => {
      calls.push({ message, variant });
    });

    controller.apply({ plugin: "p", state: "warn", summary: "same", ts: 1 });
    controller.apply({ plugin: "p", state: "ok", summary: "recovered", ts: 2 });
    controller.apply({ plugin: "p", state: "warn", summary: "same", ts: 3 });

    expect(calls).toHaveLength(2);
  });

  it("resets retained state when the transport changes", () => {
    const controller = createStatusController();
    controller.apply({ plugin: "p", state: "ok", summary: "fine", ts: 1 });
    expect(controller.statuses()).toHaveLength(1);

    controller.reset();
    expect(controller.statuses()).toEqual([]);
  });

  it("ignores malformed payloads", () => {
    const controller = createStatusController();
    controller.apply(null);
    controller.apply({ plugin: "p", state: "bogus", summary: "s" });
    expect(controller.statuses()).toEqual([]);
  });
});
