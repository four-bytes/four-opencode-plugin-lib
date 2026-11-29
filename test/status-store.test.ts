import { describe, expect, it } from "bun:test";
import { StatusStore } from "../src/status-store";
import {
  STATUS_SYMBOLS,
  buildStatusRow,
  buildStatusRows,
  formatProgress,
  isStatusLineVisible,
  renderStatusRowText,
  sortStatuses,
  statusSymbol,
} from "../src/status-view";
import type { PluginStatus } from "../src/status";

function status(
  plugin: string,
  state: PluginStatus["state"],
  summary = "s",
): PluginStatus {
  return { plugin, state, summary, ts: 1 };
}

describe("StatusStore", () => {
  it("applies a status payload and exposes it", () => {
    const store = new StatusStore();
    const update = store.apply({
      plugin: "a",
      state: "ok",
      summary: "fine",
      ts: 1,
    });

    expect(update).toEqual({
      kind: "status",
      status: { plugin: "a", state: "ok", summary: "fine", ts: 1 },
    });
    expect(store.get("a")).toEqual(status("a", "ok", "fine"));
    expect(store.list()).toEqual([status("a", "ok", "fine")]);
  });

  it("unwraps a bus envelope defensively", () => {
    const store = new StatusStore();
    store.apply({
      channel: "status/plugin/b",
      ts: 9,
      payload: { plugin: "b", state: "warn", summary: "slow", ts: 2 },
    });

    expect(store.get("b")).toEqual({
      plugin: "b",
      state: "warn",
      summary: "slow",
      ts: 2,
    });
  });

  it("ignores malformed payloads", () => {
    const store = new StatusStore();

    expect(store.apply(null)).toBeNull();
    expect(store.apply(undefined)).toBeNull();
    expect(store.apply("nope")).toBeNull();
    expect(store.apply(42)).toBeNull();
    expect(store.apply({})).toBeNull();
    expect(store.apply({ plugin: "" })).toBeNull();
    expect(store.apply({ plugin: "c", state: "bogus", summary: "s" })).toBeNull();
    expect(store.apply({ plugin: "c", state: "ok" })).toBeNull();

    expect(store.list()).toEqual([]);
  });

  it("normalizes progress only for finite numbers and total > 0", () => {
    const store = new StatusStore();

    store.apply({
      plugin: "valid",
      state: "busy",
      summary: "s",
      progress: { current: 3, total: 10 },
    });
    expect(store.get("valid")?.progress).toEqual({ current: 3, total: 10 });

    store.apply({
      plugin: "zero-total",
      state: "busy",
      summary: "s",
      progress: { current: 3, total: 0 },
    });
    expect(store.get("zero-total")?.progress).toBeUndefined();

    store.apply({
      plugin: "nan",
      state: "busy",
      summary: "s",
      progress: { current: Number.NaN, total: 10 },
    });
    expect(store.get("nan")?.progress).toBeUndefined();

    store.apply({
      plugin: "stringy",
      state: "busy",
      summary: "s",
      progress: { current: "3", total: 10 },
    });
    expect(store.get("stringy")?.progress).toBeUndefined();
  });

  it("clamps out-of-range progress values", () => {
    const store = new StatusStore();

    store.apply({
      plugin: "over",
      state: "busy",
      summary: "s",
      progress: { current: 12, total: 10 },
    });
    expect(store.get("over")?.progress).toEqual({ current: 10, total: 10 });

    store.apply({
      plugin: "under",
      state: "busy",
      summary: "s",
      progress: { current: -3, total: 10 },
    });
    expect(store.get("under")?.progress).toEqual({ current: 0, total: 10 });
  });

  it("collapses whitespace in summaries", () => {
    const store = new StatusStore();
    store.apply({
      plugin: "nl",
      state: "error",
      summary: "  line one\n  line two\t",
    });

    expect(store.get("nl")?.summary).toBe("line one line two");
  });

  it("replaces an existing plugin status", () => {
    const store = new StatusStore();
    store.apply({ plugin: "a", state: "warn", summary: "first", ts: 1 });
    store.apply({ plugin: "a", state: "ok", summary: "second", ts: 2 });

    expect(store.list()).toEqual([
      { plugin: "a", state: "ok", summary: "second", ts: 2 },
    ]);
  });

  it("removes statuses on cleared payloads", () => {
    const store = new StatusStore();
    store.apply({ plugin: "a", state: "ok", summary: "fine", ts: 1 });

    const update = store.apply({ plugin: "a", cleared: true, ts: 2 });
    expect(update).toEqual({ kind: "cleared", plugin: "a" });
    expect(store.get("a")).toBeUndefined();
    expect(store.list()).toEqual([]);
  });

  it("clears every retained status", () => {
    const store = new StatusStore();
    store.apply({ plugin: "a", state: "ok", summary: "fine", ts: 1 });
    store.apply({ plugin: "b", state: "warn", summary: "slow", ts: 1 });

    store.clear();
    expect(store.list()).toEqual([]);
  });
});

describe("status view model", () => {
  it("has a symbol per state", () => {
    expect(STATUS_SYMBOLS.ok).toBe("✓");
    expect(STATUS_SYMBOLS.warn).toBe("⚠");
    expect(STATUS_SYMBOLS.error).toBe("✗");
    expect(STATUS_SYMBOLS.busy).toBe("⟳");

    expect(statusSymbol("ok")).toBe("✓");
    expect(statusSymbol("warn")).toBe("⚠");
    expect(statusSymbol("error")).toBe("✗");
    expect(statusSymbol("busy")).toBe("⟳");
  });

  it("formats progress locale-stably", () => {
    expect(formatProgress({ current: 3, total: 10 })).toBe("3/10");
  });

  it("sorts by severity then plugin name", () => {
    const sorted = sortStatuses([
      status("a", "ok"),
      status("b", "busy"),
      status("c", "warn"),
      status("d", "error"),
    ]);
    expect(sorted.map((s) => s.state)).toEqual(["busy", "error", "warn", "ok"]);

    const ties = sortStatuses([status("b", "ok"), status("a", "ok")]);
    expect(ties.map((s) => s.plugin)).toEqual(["a", "b"]);
  });

  it("marks only non-ok states as line-visible", () => {
    expect(isStatusLineVisible("ok")).toBe(false);
    expect(isStatusLineVisible("warn")).toBe(true);
    expect(isStatusLineVisible("error")).toBe(true);
    expect(isStatusLineVisible("busy")).toBe(true);
  });

  it("builds rows and filters ok for line mode", () => {
    const statuses = [
      status("a", "ok"),
      status("b", "warn"),
      status("c", "error"),
    ];

    const rows = buildStatusRows(statuses, { lineOnly: true });
    expect(rows.map((row) => row.plugin)).toEqual(["c", "b"]);
    expect(rows.map((row) => row.state)).toEqual(["error", "warn"]);
  });

  it("renders a row with progress", () => {
    const row = buildStatusRow({
      plugin: "mail",
      state: "warn",
      summary: "sync failed",
      progress: { current: 3, total: 10 },
      ts: 1,
    });

    expect(row.progress).toEqual({ current: 3, total: 10, label: "3/10" });
    expect(renderStatusRowText(row)).toBe("⚠ mail: sync failed 3/10");
  });

  it("retains the plugin version from the payload", () => {
    const store = new StatusStore();
    store.apply({
      plugin: "brain",
      state: "ok",
      summary: "ready",
      version: " 1.8.23 ",
      ts: 1,
    });

    expect(store.get("brain")?.version).toBe("1.8.23");
  });

  it("renders a row without progress", () => {
    const row = buildStatusRow(status("mail", "error", "down"));
    expect(row.progress).toBeUndefined();
    expect(renderStatusRowText(row)).toBe("✗ mail: down");
  });
});
