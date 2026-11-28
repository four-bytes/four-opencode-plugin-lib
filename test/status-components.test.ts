import { afterEach, describe, expect, it, mock } from "bun:test";
import type { PluginStatus } from "../src/status";

// Mock the single indirection module the components import, so the tests do
// not need the OpenCode TUI runtime (the `opentui:runtime-module:*` ids only
// exist inside the TUI process). The mock renders the component tree as plain
// `{ type, props }` objects that the helpers below can inspect.
const cleanups: Array<() => void> = [];

mock.module("../src/opentui-runtime.js", () => {
  function createSignal<T>(
    initial: T,
  ): [() => T, (next: T | ((prev: T) => T)) => void] {
    let value = initial;
    return [
      () => value,
      (next) => {
        value =
          typeof next === "function"
            ? (next as (prev: T) => T)(value)
            : (next as T);
      },
    ];
  }

  return {
    For: (props: {
      each: unknown[];
      children: (item: unknown, index: () => number) => unknown;
    }) =>
      props.each.map((item, index) => props.children(item, () => index)),
    Show: (props: { when: unknown; children: unknown }) =>
      props.when ? props.children : null,
    createMemo: <T>(fn: () => T) => fn,
    createSignal,
    onMount: (fn: () => void) => fn(),
    onCleanup: (fn: () => void) => {
      cleanups.push(fn);
    },
    jsx: (type: unknown, props: unknown) => ({ type, props }),
    jsxs: (type: unknown, props: unknown) => ({ type, props }),
  };
});

const { StatusPanel } = await import("../src/tui-components/status-panel");
const { StatusLine } = await import("../src/tui-components/status-line");
const { ProgressBar } = await import("../src/tui-components/progress-bar");
const { statusPanelGuard, statusLineGuard } = await import(
  "../src/status-guard"
);

function status(
  plugin: string,
  state: PluginStatus["state"],
  summary = "s",
  progress?: PluginStatus["progress"],
): PluginStatus {
  return { plugin, state, summary, ts: 1, ...(progress ? { progress } : {}) };
}

function attach(panel: unknown) {
  const panelOwner = statusPanelGuard.owner();
  if (panelOwner) statusPanelGuard.release(panelOwner);
  const lineOwner = statusLineGuard.owner();
  if (lineOwner) statusLineGuard.release(lineOwner);
  return panel;
}

function resolve(node: unknown): unknown {
  if (node === null || node === undefined || node === false) return null;
  if (typeof node !== "object") return node;
  if (Array.isArray(node)) {
    return node.map(resolve).filter((child) => child !== null);
  }
  const { type, props } = node as { type: unknown; props: any };
  if (typeof type === "function") return resolve(type(props));
  return node;
}

function text(node: unknown): string {
  const out: string[] = [];
  const visit = (current: unknown): void => {
    if (current === null || current === undefined || current === false) return;
    if (typeof current === "string" || typeof current === "number") {
      out.push(String(current));
      return;
    }
    if (Array.isArray(current)) {
      current.forEach(visit);
      return;
    }
    if (typeof current !== "object") return;
    const { type, props } = current as { type: unknown; props: any };
    // The bar renders its own percentage text; the row renders the label.
    if (type === ProgressBar) return;
    if (typeof type === "function") {
      visit(type(props));
      return;
    }
    const children = props?.children;
    visit(typeof children === "function" ? children() : children);
  };
  visit(node);
  return out.join("");
}

function findBar(node: unknown): any | undefined {
  let found: any;
  const visit = (current: unknown): void => {
    if (found !== undefined) return;
    if (current === null || current === undefined || typeof current !== "object") {
      return;
    }
    if (Array.isArray(current)) {
      current.forEach(visit);
      return;
    }
    const { type, props } = current as { type: unknown; props: any };
    if (type === ProgressBar) {
      found = current;
      return;
    }
    if (typeof type === "function") {
      visit(type(props));
      return;
    }
    const children = props?.children;
    visit(typeof children === "function" ? children() : children);
  };
  visit(node);
  return found;
}

afterEach(() => {
  while (cleanups.length > 0) {
    try {
      cleanups.pop()!();
    } catch {
      // ignore cleanup errors
    }
  }
  attach(null);
});

describe("StatusPanel", () => {
  it("renders one line per plugin with a symbol per state", () => {
    const rendered = resolve(
      StatusPanel({
        statuses: [
          status("okp", "ok", "ready"),
          status("warnp", "warn", "slow"),
          status("errp", "error", "down"),
          status("busyp", "busy", "working"),
        ],
      }),
    );
    const out = text(rendered);

    expect(out).toContain("✓ okp: ready");
    expect(out).toContain("⚠ warnp: slow");
    expect(out).toContain("✗ errp: down");
    expect(out).toContain("⟳ busyp: working");
  });

  it("renders the progress label and a bar in the row colour", () => {
    const rendered = resolve(
      StatusPanel({
        statuses: [
          status("mail", "error", "sync failed", { current: 3, total: 10 }),
        ],
        theme: { error: "#123456" },
      }),
    );

    expect(text(rendered)).toContain("3/10");

    const bar = findBar(rendered);
    expect(bar).toBeDefined();
    expect(bar.props.fillBg).toBe("#123456");
    expect(bar.props.current).toBe(3);
    expect(bar.props.total).toBe(10);
  });

  it("renders the empty state", () => {
    expect(text(resolve(StatusPanel({ statuses: [] })))).toContain(
      "No plugin status",
    );
  });

  it("honours a custom title and empty text", () => {
    const out = text(
      resolve(
        StatusPanel({ statuses: [], title: "Plugins", emptyText: "nothing" }),
      ),
    );
    expect(out).toContain("Plugins");
    expect(out).toContain("nothing");
  });

  it("only lets one panel render at a time", () => {
    const first = resolve(
      StatusPanel({ statuses: [status("a", "ok", "one")] }),
    );
    const second = resolve(
      StatusPanel({ statuses: [status("b", "ok", "two")] }),
    );

    expect(text(first)).toContain("one");
    expect(text(second)).toBe("");
  });
});

describe("StatusLine", () => {
  it("hides ok and shows warn/error/busy only", () => {
    const out = text(
      resolve(
        StatusLine({
          statuses: [
            status("okp", "ok", "ready"),
            status("warnp", "warn", "slow"),
            status("errp", "error", "down"),
            status("busyp", "busy", "working"),
          ],
        }),
      ),
    );

    expect(out).not.toContain("okp");
    expect(out).toContain("⚠ warnp: slow");
    expect(out).toContain("✗ errp: down");
    expect(out).toContain("⟳ busyp: working");
  });

  it("includes the progress label", () => {
    const out = text(
      resolve(
        StatusLine({
          statuses: [status("mail", "busy", "sync", { current: 3, total: 10 })],
        }),
      ),
    );
    expect(out).toContain("⟳ mail: sync 3/10");
  });

  it("renders nothing when only ok statuses exist", () => {
    expect(
      text(resolve(StatusLine({ statuses: [status("okp", "ok", "fine")] }))),
    ).toBe("");
  });

  it("only lets one status line render at a time", () => {
    const first = resolve(
      StatusLine({ statuses: [status("a", "warn", "one")] }),
    );
    const second = resolve(
      StatusLine({ statuses: [status("b", "warn", "two")] }),
    );

    expect(text(first)).toContain("one");
    expect(text(second)).toBe("");
  });
});
