import { beforeEach, describe, expect, it, mock } from "bun:test";
import type * as Solid from "solid-js";
import { resetStatusToastState } from "../src/status-toast";
import type { ToastVariant } from "../src/toast";

// The hook imports Solid through the single host-runtime indirection. Bun
// resolves bare `solid-js` to the SSR build (no reactive graph), so load the
// real client build and mock the indirection with it — the same module the
// components resolve in the host.
const solid = (await import(
  new URL("../node_modules/solid-js/dist/solid.js", import.meta.url).href
)) as typeof Solid;

mock.module("../src/opentui-runtime.js", () => ({
  For: solid.For,
  Show: solid.Show,
  createEffect: solid.createEffect,
  createMemo: solid.createMemo,
  createSignal: solid.createSignal,
  onMount: solid.onMount,
  onCleanup: solid.onCleanup,
  jsx: () => null,
  jsxs: () => null,
}));

const {
  createStatusController,
  createSlotStatusBridge,
  createSharedSlotStatusBridge,
  startStatusSubscription,
  __resetSharedSlotStatusBridges,
} = await import("../src/status-hook");
const { buildStatusRows } = await import("../src/status-view");
const { MemoryBusTui } = await import("../src/bus-tui");

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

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

describe("createSlotStatusBridge", () => {
  it("keeps statuses reactive and asks the host renderer to repaint", async () => {
    let repaints = 0;
    const bridge = createSlotStatusBridge(
      {
        requestRender: () => {
          repaints += 1;
        },
      },
      { frameMs: 1 },
    );

    bridge.apply({
      plugin: "brain",
      state: "ok",
      summary: "Indexed 1500 files",
      version: "1.8.23",
      ts: 1,
    });

    // Repaints are coalesced to one per frame, never per message.
    expect(bridge.statuses()[0]?.version).toBe("1.8.23");
    await sleep(10);
    expect(repaints).toBe(1);

    bridge.reset();
    await sleep(10);
    expect(repaints).toBe(2);
    expect(bridge.statuses()).toEqual([]);
  });

  it("never lets a destroyed renderer break status handling", async () => {
    const bridge = createSlotStatusBridge(
      {
        requestRender: () => {
          throw new Error("renderer destroyed");
        },
      },
      { frameMs: 1 },
    );

    expect(() =>
      bridge.apply({ plugin: "p", state: "warn", summary: "s", ts: 1 }),
    ).not.toThrow();
    await sleep(10);
    expect(bridge.statuses()).toHaveLength(1);
  });
});

describe("slot status filter", () => {
  it("ignores statuses from a foreign plugin", () => {
    const bridge = createSlotStatusBridge(undefined, {
      plugin: "brain",
      throttleMs: 0,
    });

    bridge.apply({ plugin: "mail", state: "error", summary: "foreign", ts: 1 });
    expect(bridge.statuses()).toEqual([]);

    bridge.apply({ plugin: "brain", state: "ok", summary: "mine", ts: 2 });
    expect(bridge.statuses().map((s) => s.plugin)).toEqual(["brain"]);

    bridge.apply({ plugin: "mail", cleared: true, ts: 3 });
    expect(bridge.statuses().map((s) => s.plugin)).toEqual(["brain"]);
  });

  it("subscribes to its own plugin channel, wildcard only on explicit opt-in", async () => {
    const channels: string[] = [];
    const fake = {
      forService() {
        return this;
      },
      forSession() {
        return this;
      },
      subscribe(channel: string) {
        channels.push(channel);
        return () => {};
      },
      publish() {},
      close() {},
    };
    const connect = async () => fake as never;

    createSharedSlotStatusBridge(
      {},
      { plugin: "brain", connect, frameMs: 0 },
    );
    await Promise.resolve();
    expect(channels).toEqual(["brain"]);
    __resetSharedSlotStatusBridges();

    channels.length = 0;
    createSharedSlotStatusBridge(
      {},
      { allPlugins: true, connect, frameMs: 0 },
    );
    await Promise.resolve();
    expect(channels).toEqual(["+"]);

    __resetSharedSlotStatusBridges();
  });
});

describe("shared slot status bridge", () => {
  it("shares one bridge and one subscription between home and sidebar", async () => {
    let connects = 0;
    const fake = {
      forService() {
        return this;
      },
      forSession() {
        return this;
      },
      subscribe() {
        return () => {};
      },
      publish() {},
      close() {},
    };
    const renderer = {};
    const connect = async () => {
      connects += 1;
      return fake as never;
    };

    const home = createSharedSlotStatusBridge(renderer, {
      plugin: "brain",
      connect,
      frameMs: 0,
    });
    await Promise.resolve();
    const sidebar = createSharedSlotStatusBridge(renderer, {
      plugin: "brain",
      connect,
      frameMs: 0,
    });

    expect(sidebar).toBe(home);
    expect(connects).toBe(1);

    home.apply({ plugin: "brain", state: "busy", summary: "ingest", ts: 1 });
    expect(sidebar.statuses()).toBe(home.statuses());
    expect(sidebar.statuses().map((s) => s.plugin)).toEqual(["brain"]);

    __resetSharedSlotStatusBridges();
  });
});

describe("status bridge load", () => {
  it("keeps row identity stable and bounds repaints under 1000 progress ticks", async () => {
    let clock = 0;
    let repaints = 0;
    const bridge = createSlotStatusBridge(
      {
        requestRender: () => {
          repaints += 1;
        },
      },
      {
        plugin: "brain",
        throttleMs: 100,
        frameMs: 1,
        now: () => clock,
      },
    );

    bridge.apply({
      plugin: "brain",
      state: "busy",
      summary: "ingest",
      progress: { current: 0, total: 1000 },
      ts: 0,
    });
    const firstStatus = bridge.statuses()[0];
    const firstRow = buildStatusRows(bridge.statuses())[0];

    for (let i = 1; i <= 1000; i += 1) {
      clock += 1;
      bridge.apply({
        plugin: "brain",
        state: "busy",
        summary: "ingest",
        progress: { current: i, total: 1000 },
        ts: i,
      });
    }
    await sleep(30);

    expect(bridge.statuses()).toHaveLength(1);
    // Stable object identity is what prevents per-tick remounts of the row,
    // its Spinner and its ProgressBar inside <For>.
    expect(bridge.statuses()[0]).toBe(firstStatus);
    expect(buildStatusRows(bridge.statuses())[0]).toBe(firstRow);
    // The trailing edge keeps the final progress value.
    expect(bridge.statuses()[0]?.progress).toEqual({
      current: 1000,
      total: 1000,
    });

    expect(repaints).toBeGreaterThan(0);
    // 1000 ticks over 1000ms at a 100ms throttle and one repaint per frame.
    expect(repaints).toBeLessThanOrEqual(12);
  });
});

describe("status subscription fallback", () => {
  it("creates a single in-process fallback and retries with bounded backoff", async () => {
    let fallbacks = 0;
    let attempts = 0;
    const dispose = startStatusSubscription(() => {}, {
      channel: "brain",
      connect: () => {
        attempts += 1;
        return Promise.reject(new Error("no bus"));
      },
      retryBaseMs: 2,
      maxRetryMs: 4,
      fallbackFactory: () => {
        fallbacks += 1;
        return new MemoryBusTui();
      },
    });

    await sleep(40);
    expect(fallbacks).toBe(1);
    expect(attempts).toBeGreaterThan(1);
    expect(attempts).toBeLessThanOrEqual(12);
    dispose();
  });
});
