import { beforeEach, describe, expect, it } from "bun:test";
import { createToast, type ToastVariant } from "../src/toast";
import {
  forgetStatusToasts,
  notifyStatus,
  resetStatusToastState,
  shouldToastStatus,
  statusToastKey,
} from "../src/status-toast";
import type { PluginStatus, PluginStatusState } from "../src/status";

function st(
  plugin: string,
  state: PluginStatusState,
  summary: string,
  ts = 1,
): PluginStatus {
  return { plugin, state, summary, ts };
}

type Call = { message: string; variant?: ToastVariant; title?: string };

function recordingToast(calls: Call[]): (message: string, variant?: ToastVariant, title?: string) => void {
  return (message, variant, title) => {
    calls.push({ message, variant, title });
  };
}

describe("status toast policy", () => {
  beforeEach(() => {
    resetStatusToastState();
  });

  it("toasts a warn exactly once for the same key", () => {
    const calls: Call[] = [];
    const toast = recordingToast(calls);
    const status = st("p", "warn", "s");

    notifyStatus(toast, status);
    notifyStatus(toast, status);

    expect(calls).toEqual([
      { message: "p: s", variant: "warning", title: undefined },
    ]);
  });

  it("does not toast ok or busy states", () => {
    const calls: Call[] = [];
    const toast = recordingToast(calls);

    notifyStatus(toast, st("p", "ok", "s"));
    notifyStatus(toast, st("p", "busy", "s"));

    expect(calls).toEqual([]);
    expect(shouldToastStatus(st("p", "ok", "s"))).toBe(false);
    expect(shouldToastStatus(st("p", "busy", "s"))).toBe(false);
  });

  it("toasts errors with the error variant", () => {
    const calls: Call[] = [];
    notifyStatus(recordingToast(calls), st("p", "error", "down"));
    expect(calls).toEqual([
      { message: "p: down", variant: "error", title: undefined },
    ]);
  });

  it("toasts again when the summary changes", () => {
    const calls: Call[] = [];
    const toast = recordingToast(calls);

    notifyStatus(toast, st("p", "warn", "one"));
    notifyStatus(toast, st("p", "warn", "two"));

    expect(calls).toHaveLength(2);
  });

  it("forgetStatusToasts allows re-toasting", () => {
    const calls: Call[] = [];
    const toast = recordingToast(calls);
    const status = st("p", "error", "x");

    notifyStatus(toast, status);
    forgetStatusToasts("p");
    notifyStatus(toast, status);

    expect(calls).toHaveLength(2);
  });

  it("marks a warn/error key as seen only the first time", () => {
    const status = st("p", "error", "x");
    expect(shouldToastStatus(status)).toBe(true);
    expect(shouldToastStatus(status)).toBe(false);
  });

  it("builds a unique key per plugin/state/summary", () => {
    expect(statusToastKey(st("p", "warn", "a"))).not.toBe(
      statusToastKey(st("p", "warn", "b")),
    );
    expect(statusToastKey(st("p", "warn", "a"))).toContain("\u0000");
  });
});

describe("createToast", () => {
  it("uses ui.toast for a TUI plugin api", () => {
    const calls: Call[] = [];
    const target = {
      ui: {
        toast: (input: Call) => {
          calls.push(input);
        },
      },
    };

    const toast = createToast(target, "Default");
    toast("hi", "success");

    expect(calls).toEqual([
      { message: "hi", variant: "success", title: "Default" },
    ]);
  });

  it("uses tui.showToast for a server client", () => {
    const bodies: Call[] = [];
    const target = {
      tui: {
        showToast: (input: { body: Call }) => {
          bodies.push(input.body);
          return Promise.resolve(true);
        },
      },
    };

    const toast = createToast(target, "Default");
    toast("hi", "error", "Custom");

    expect(bodies).toEqual([
      { message: "hi", variant: "error", title: "Custom" },
    ]);
  });

  it("silently swallows failures", () => {
    const target = {
      tui: {
        showToast: () => {
          throw new Error("nope");
        },
      },
    };
    const toast = createToast(target, "T");
    expect(() => toast("hi")).not.toThrow();
  });

  it("falls back to the default title when none is given", () => {
    const calls: Call[] = [];
    const target = {
      ui: {
        toast: (input: Call) => {
          calls.push(input);
        },
      },
    };

    createToast(target, "Fallback")("msg");
    expect(calls[0]!.title).toBe("Fallback");
  });
});
