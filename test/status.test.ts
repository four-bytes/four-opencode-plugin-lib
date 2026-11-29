import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createStatusReporter,
  reportStatus as reportStatusModule,
  statusChannel,
  STATUS_CHANNEL_PREFIX,
  type StatusPublisher,
} from "../src/status";
import { memoryBus } from "../src/memory-bus";
import { MemoryBusTui } from "../src/bus-tui";
import { StatusStore } from "../src/status-store";
import type { JsonlLogger } from "../src/logger";

type Event = Record<string, unknown>;

function recordingLogger(events: Event[]): JsonlLogger {
  return (type: string, payload: Record<string, unknown> = {}) => {
    events.push({ type, ...payload });
  };
}

const silentLogger: JsonlLogger = () => {};

function findEvent(events: Event[], type: string): Event | undefined {
  return events.find((event) => event.type === type);
}

describe("status reporter", () => {
  beforeEach(() => {
    memoryBus.clear();
  });

  afterEach(() => {
    memoryBus.clear();
  });

  it("publishes to the status channel and omits detail from the payload", async () => {
    const published: Array<{ channel: string; payload: unknown }> = [];
    const publisher: StatusPublisher = {
      publish(channel, payload) {
        published.push({ channel, payload });
      },
    };
    const events: Event[] = [];
    const reporter = createStatusReporter({
      publisher,
      logger: recordingLogger(events),
      now: () => 1000,
    });

    await reporter.reportStatus({
      plugin: "mail",
      state: "warn",
      summary: "sync failed",
      detail: "line 3",
      progress: { current: 3, total: 10 },
    });

    expect(published).toEqual([
      {
        channel: `${STATUS_CHANNEL_PREFIX}/mail`,
        payload: {
          plugin: "mail",
          state: "warn",
          summary: "sync failed",
          progress: { current: 3, total: 10 },
          ts: 1000,
        },
      },
    ]);
    expect(statusChannel("mail")).toBe("status/plugin/mail");

    const log = findEvent(events, "status");
    expect(log?.detail).toBe("line 3");
    expect((published[0]!.payload as Event).detail).toBeUndefined();
  });

  it("encodes plugin ids so distinct names never share a channel", () => {
    expect(statusChannel("a/b")).toBe("status/plugin/a%2Fb");
    expect(statusChannel("a_b")).toBe("status/plugin/a_b");
    expect(statusChannel("a/b")).not.toBe(statusChannel("a_b"));
  });

  it("publishes a cleared tombstone and logs status-clear", async () => {
    const published: Array<{ channel: string; payload: unknown }> = [];
    const events: Event[] = [];
    const reporter = createStatusReporter({
      publisher: {
        publish(channel, payload) {
          published.push({ channel, payload });
        },
      },
      logger: recordingLogger(events),
      now: () => 42,
    });

    await reporter.clearStatus("mail");

    expect(published).toEqual([
      {
        channel: statusChannel("mail"),
        payload: { plugin: "mail", cleared: true, ts: 42 },
      },
    ]);
    expect(findEvent(events, "status-clear")?.plugin).toBe("mail");
  });

  it("swallows and logs publish failures", async () => {
    const events: Event[] = [];
    const reporter = createStatusReporter({
      publisher: {
        publish() {
          throw new Error("boom");
        },
      },
      logger: recordingLogger(events),
      now: () => 7,
    });

    await expect(
      reporter.reportStatus({ plugin: "p", state: "ok", summary: "fine" }),
    ).resolves.toBeUndefined();

    const errorEvent = findEvent(events, "status-publish-error");
    expect(errorEvent?.plugin).toBe("p");
    expect(errorEvent?.error).toBe("boom");
  });

  it("accepts a promise publisher", async () => {
    const published: Array<{ channel: string; payload: unknown }> = [];
    const reporter = createStatusReporter({
      publisher: Promise.resolve({
        publish(channel: string, payload: unknown) {
          published.push({ channel, payload });
        },
      }),
      logger: silentLogger,
      now: () => 1,
    });

    await reporter.reportStatus({ plugin: "async", state: "ok", summary: "ok" });
    expect(published[0]!.channel).toBe(statusChannel("async"));
  });

  it("serializes concurrent publishes in call order", async () => {
    const order: string[] = [];
    let releaseFirst: (() => void) | undefined;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    const reporter = createStatusReporter({
      publisher: {
        async publish(_channel, payload) {
          const summary = (payload as { summary: string }).summary;
          if (summary === "first") await firstGate;
          order.push(summary);
        },
      },
      logger: silentLogger,
      now: () => 1,
    });

    const first = reporter.reportStatus({
      plugin: "q",
      state: "busy",
      summary: "first",
    });
    const second = reporter.reportStatus({
      plugin: "q",
      state: "ok",
      summary: "second",
    });

    releaseFirst?.();
    await Promise.all([first, second]);

    expect(order).toEqual(["first", "second"]);
  });

  it("keeps the latest progress when a status is updated", async () => {
    const plugin = "prog-replace";
    const store = new StatusStore();
    const tui = new MemoryBusTui();
    const unsub = tui.subscribe(statusChannel(plugin), (msg) => {
      store.apply(msg);
    });

    const reporter = createStatusReporter({
      publisher: memoryBus,
      logger: silentLogger,
      now: () => 5,
    });

    await reporter.reportStatus({
      plugin,
      state: "busy",
      summary: "working",
      progress: { current: 1, total: 10 },
    });
    await reporter.reportStatus({
      plugin,
      state: "busy",
      summary: "working",
      progress: { current: 5, total: 10 },
    });

    expect(store.list()).toHaveLength(1);
    expect(store.get(plugin)?.progress).toEqual({ current: 5, total: 10 });

    unsub();
    tui.close();
  });

  it("clears a retained status", async () => {
    const plugin = "clear-me";
    const store = new StatusStore();
    const tui = new MemoryBusTui();
    const unsub = tui.subscribe(statusChannel(plugin), (msg) => {
      store.apply(msg);
    });
    const reporter = createStatusReporter({
      publisher: memoryBus,
      logger: silentLogger,
      now: () => 1,
    });

    await reporter.reportStatus({ plugin, state: "warn", summary: "x" });
    expect(store.get(plugin)).toBeDefined();

    await reporter.clearStatus(plugin);
    expect(store.get(plugin)).toBeUndefined();

    unsub();
    tui.close();
  });

  it("delivers retained state to a late exact-channel subscriber", async () => {
    const plugin = "retained-late";
    const reporter = createStatusReporter({
      publisher: memoryBus,
      logger: silentLogger,
      now: () => 1,
    });

    await reporter.reportStatus({ plugin, state: "ok", summary: "ready" });

    const store = new StatusStore();
    const tui = new MemoryBusTui();
    const unsub = tui.subscribe(statusChannel(plugin), (msg) => {
      store.apply(msg);
    });

    expect(store.get(plugin)?.summary).toBe("ready");

    unsub();
    tui.close();
  });

  it("supports wildcard subscriptions and retained replay on memoryBus", async () => {
    const plugin = "wild-card";
    const reporter = createStatusReporter({
      publisher: memoryBus,
      logger: silentLogger,
      now: () => 1,
    });

    const tui = new MemoryBusTui();
    const seen: unknown[] = [];
    const unsub = tui.subscribe("status/plugin/+", (msg) => seen.push(msg.payload));

    await reporter.reportStatus({ plugin, state: "ok", summary: "hi" });
    expect(
      seen.some((payload) => (payload as Event).plugin === plugin),
    ).toBe(true);

    unsub();
    tui.close();

    const lateSeen: unknown[] = [];
    const lateTui = new MemoryBusTui();
    const lateUnsub = lateTui.subscribe("status/plugin/+", (msg) =>
      lateSeen.push(msg.payload),
    );
    expect(
      lateSeen.some((payload) => (payload as Event).plugin === plugin),
    ).toBe(true);

    lateUnsub();
    lateTui.close();
  });
});

describe("module-level reportStatus", () => {
  const originalHome = process.env.HOME;
  const originalDebug = process.env.CC_DEBUG;
  let home: string | null = null;
  let logs: string[] = [];
  const originalLog = console.log;
  const originalWarn = console.warn;
  const originalError = console.error;
  const originalOutWrite = process.stdout.write;
  const originalErrWrite = process.stderr.write;

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), "status-module-"));
    process.env.HOME = home;
    process.env.CC_DEBUG = "true";
    logs = [];

    console.log = (...args: unknown[]) => {
      logs.push(args.map(String).join(" "));
    };
    console.warn = (...args: unknown[]) => {
      logs.push(args.map(String).join(" "));
    };
    console.error = (...args: unknown[]) => {
      logs.push(args.map(String).join(" "));
    };
    (process.stdout as unknown as { write: (chunk: unknown) => boolean }).write =
      (chunk: unknown) => {
        logs.push(String(chunk));
        return true;
      };
    (process.stderr as unknown as { write: (chunk: unknown) => boolean }).write =
      (chunk: unknown) => {
        logs.push(String(chunk));
        return true;
      };
  });

  afterEach(() => {
    console.log = originalLog;
    console.warn = originalWarn;
    console.error = originalError;
    process.stdout.write = originalOutWrite;
    process.stderr.write = originalErrWrite;

    if (originalHome === undefined) delete process.env.HOME;
    else process.env.HOME = originalHome;
    if (originalDebug === undefined) delete process.env.CC_DEBUG;
    else process.env.CC_DEBUG = originalDebug;

    if (home) rmSync(home, { recursive: true, force: true });
    home = null;
  });

  it("writes nothing to stdout or stderr but does log the status", async () => {
    await reportStatusModule({
      plugin: "module-level",
      state: "ok",
      summary: "fine",
    });
    expect(logs).toEqual([]);

    // Prove the call actually did work (published/logged), not just stayed quiet.
    const dir = join(home!, ".cache", "opencode", "plugin-status");
    const files = readdirSync(dir);
    const lines = files
      .map((file) => readFileSync(join(dir, file), "utf-8"))
      .join("");
    expect(lines).toContain('"type":"status"');
    expect(lines).toContain('"plugin":"module-level"');
  });

  it("retains a version set once and attaches it to later statuses", async () => {
    const published: Array<Record<string, unknown>> = [];
    const reporter = createStatusReporter({
      publisher: {
        publish(_channel, payload) {
          published.push(payload as Record<string, unknown>);
        },
      },
      logger: silentLogger,
      now: () => 1,
    });

    await reporter.reportStatus({
      plugin: "mail",
      state: "busy",
      summary: "Syncing",
      version: "1.2.3",
    });
    await reporter.reportStatus({
      plugin: "mail",
      state: "ok",
      summary: "Synced",
    });

    expect(published[0]?.version).toBe("1.2.3");
    expect(published[1]?.version).toBe("1.2.3");
  });
});
