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

  it("forgetting one plugin leaves other plugins' keys intact", () => {
    const calls: Call[] = [];
    const toast = recordingToast(calls);

    notifyStatus(toast, st("p", "warn", "a"));
    notifyStatus(toast, st("q", "warn", "a"));

    forgetStatusToasts("p");
    notifyStatus(toast, st("p", "warn", "a")); // re-armed
    notifyStatus(toast, st("q", "warn", "a")); // still suppressed

    expect(calls.map((call) => call.message)).toEqual([
      "p: a",
      "q: a",
      "p: a",
    ]);
  });

  it("re-arms a warn/error toast after an ok status", () => {
    const calls: Call[] = [];
    const toast = recordingToast(calls);

    notifyStatus(toast, st("p", "warn", "same"));
    notifyStatus(toast, st("p", "ok", "recovered"));
    notifyStatus(toast, st("p", "warn", "same"));

    expect(calls).toHaveLength(2);
  });

  it("marks a warn/error key as seen only the first time", () => {
    const status = st("p", "error", "x");
    expect(shouldToastStatus(status)).toBe(true);
    expect(shouldToastStatus(status)).toBe(false);
  });

  it("builds distinct keys even when values contain NUL", () => {
    expect(statusToastKey(st("p", "warn", "a"))).not.toBe(
      statusToastKey(st("p", "warn", "b")),
    );
    expect(
      statusToastKey(st("a\u0000warn", "warn", "c")),
    ).not.toBe(statusToastKey(st("a", "warn", "warn\u0000c")));
    expect(JSON.parse(statusToastKey(st("p", "warn", "a")))).toEqual([
      "p",
      "warn",
      "a",
    ]);
  });

  it("does not remember a toast that threw, so a retry can toast", () => {
    let fail = true;
    const calls: Call[] = [];
    const toast = (message: string, variant?: ToastVariant) => {
      if (fail) throw new Error("nope");
      calls.push({ message, variant });
    };

    notifyStatus(toast, st("p", "warn", "retry"));
    expect(calls).toEqual([]);

    fail = false;
    notifyStatus(toast, st("p", "warn", "retry"));
    expect(calls).toEqual([{ message: "p: retry", variant: "warning" }]);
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

  it("silently swallows synchronous failures", () => {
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

  it("silently swallows rejected showToast promises", async () => {
    const target = {
      tui: {
        showToast: () => Promise.reject(new Error("nope")),
      },
    };
    const toast = createToast(target, "T");
    expect(() => toast("hi")).not.toThrow();
    // Let the rejection settle; an unhandled rejection would fail the run.
    await new Promise((resolve) => setTimeout(resolve, 0));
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

  it("falls back to the default title for an empty title", () => {
    const calls: Call[] = [];
    const target = {
      ui: {
        toast: (input: Call) => {
          calls.push(input);
        },
      },
    };

    createToast(target, "Fallback")("msg", "info", "");
    expect(calls[0]!.title).toBe("Fallback");
  });
});
