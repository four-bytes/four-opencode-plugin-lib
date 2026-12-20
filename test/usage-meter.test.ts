import { describe, expect, it, mock } from "bun:test";
import type * as Solid from "solid-js";
import type { MeterItem } from "../src/usage-view";

// Bun resolves the bare `solid-js` specifier to the SSR build, which has no
// reactive graph (setters notify nobody). Load the real client build directly,
// same harness as test/status-components.test.ts.
const solid = (await import(
  new URL("../node_modules/solid-js/dist/solid.js", import.meta.url).href
)) as typeof Solid;
const { createMemo, createRenderEffect, createRoot, createSignal, onCleanup, onMount } =
  solid;

// Mock the single indirection module the components import. The reactive
// primitives are the real Solid ones, so the slot harness below can mount once
// and observe in-place repaints; `For`/`Show`/`jsx`/`jsxs` render plain
// `{ type, props }` objects the helpers can inspect.
mock.module("../src/opentui-runtime.js", () => {
  return {
    For: (props: {
      each: readonly unknown[];
      children: (item: unknown, index: () => number) => unknown;
    }) => props.each.map((item, index) => props.children(item, () => index)),
    Show: (props: { when: unknown; children: unknown }) =>
      props.when ? props.children : null,
    createEffect: solid.createEffect,
    createMemo,
    createSignal,
    onMount,
    onCleanup,
    Fragment: (props: { children?: unknown }) => props.children,
    jsx: (type: unknown, props: unknown) => ({ type, props }),
    jsxs: (type: unknown, props: unknown) => ({ type, props }),
  };
});

const { PercentBar } = await import("../src/tui-components/percent-bar");
const { MeterRow } = await import("../src/tui-components/meter-row");
const { UsageMeter } = await import("../src/tui-components/usage-meter");
const { clampPercent, formatPercent, meterColor, paceFromWindow, percentTone, readMeterItems } =
  await import("../src/usage-view");
const { DEFAULT_STATUS_THEME } = await import("../src/status-view");
const { statusThemeFromOpencode } = await import("../src/opencode-theme");

const rgba = (r: number, g: number, b: number) => ({
  toInts: () => [r, g, b, 255] as [number, number, number, number],
});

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

/** Every string in the tree, including the per-cell bar characters. */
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

/** Every node whose `type` is `type` (component instances, not resolved). */
function findAll(node: unknown, type: unknown): any[] {
  const found: any[] = [];
  const visit = (current: unknown): void => {
    if (current === null || current === undefined || typeof current !== "object") {
      return;
    }
    if (Array.isArray(current)) {
      current.forEach(visit);
      return;
    }
    const { type: nodeType, props } = current as { type: unknown; props: any };
    if (nodeType === type) found.push(current);
    // Expand wrapper components (`For` / `Show`) and component instances so
    // their children stay visible.
    if (typeof nodeType === "function") {
      visit(nodeType(props));
      return;
    }
    const children = props?.children;
    visit(typeof children === "function" ? children() : children);
  };
  visit(node);
  return found;
}

/** First `text` node carrying a `fg` colour. */
function findTextFg(node: unknown): string | undefined {
  let fg: string | undefined;
  const visit = (current: unknown): void => {
    if (fg !== undefined) return;
    if (current === null || current === undefined || typeof current !== "object") {
      return;
    }
    if (Array.isArray(current)) {
      current.forEach(visit);
      return;
    }
    const { type: nodeType, props } = current as { type: unknown; props: any };
    if (nodeType === "text" && typeof props?.fg === "string") {
      fg = props.fg;
      return;
    }
    if (typeof nodeType === "function") {
      visit(nodeType(props));
      return;
    }
    const children = props?.children;
    visit(typeof children === "function" ? children() : children);
  };
  visit(node);
  return fg;
}

interface BarCell {
  char: string;
  fg: string;
  bg: string;
}

/** Resolve any node into the per-character cells of every bar in it. */
function barCells(node: unknown): BarCell[] {
  const cells: BarCell[] = [];
  const visit = (current: unknown): void => {
    if (current === null || current === undefined || typeof current !== "object") {
      return;
    }
    if (Array.isArray(current)) {
      current.forEach(visit);
      return;
    }
    const { type, props } = current as { type: unknown; props: any };
    if (typeof type === "function") {
      visit(type(props));
      return;
    }
    if (type === "box" && typeof props?.backgroundColor === "string") {
      const raw =
        typeof props.children === "function" ? props.children() : props.children;
      const child = Array.isArray(raw) ? raw[0] : raw;
      const childProps = (child as any)?.props;
      const char =
        typeof childProps?.children === "function"
          ? childProps.children()
          : childProps?.children;
      cells.push({
        char: String(char ?? ""),
        fg: String(childProps?.fg ?? ""),
        bg: props.backgroundColor,
      });
      return;
    }
    const children = props?.children;
    visit(typeof children === "function" ? children() : children);
  };
  visit(node);
  return cells;
}

function barLabel(node: unknown): string {
  return barCells(node).map((cell) => cell.char).join("");
}

function mt(label: string, percent: number, rest: Partial<MeterItem> = {}): MeterItem {
  return { label, percent, ...rest };
}

type SlotComponent = (props: { items: () => readonly MeterItem[] }) => unknown;

/**
 * Mount the slot once and let an accessor drive it.
 *
 * This harness has no component instances: the mocked `For` above is a plain
 * `.map`, and `text()`/`resolve()` re-invoke every component function on each
 * resolve. Mount/construct counters therefore measure the harness, not the
 * component — a counting `MeterRow` delegate reports 1 construct after mount and
 * 3 after a two-item update even though `UsageMeter` never changed, and the
 * `onCleanup` it registers is owned by the render effect below (measured during
 * review of #86). Do not assert mount counts here; this helper can only prove
 * that the component reads `items` reactively instead of snapshotting it.
 */
function mountSlot(
  component: SlotComponent,
  getItems: () => readonly MeterItem[],
) {
  let output = "";
  const dispose = createRoot((disposeRoot) => {
    const tree = component({ items: getItems });
    createRenderEffect(() => {
      output = text(resolve(tree));
    });
    return disposeRoot;
  });
  return { dispose, output: () => output };
}

describe("usage-view", () => {
  it("clampPercent bounds to 0..100 and maps non-finite to 0", () => {
    expect(clampPercent(-5)).toBe(0);
    expect(clampPercent(150)).toBe(100);
    expect(clampPercent(Number.NaN)).toBe(0);
    expect(clampPercent(Number.POSITIVE_INFINITY)).toBe(0);
    expect(clampPercent(42.5)).toBe(42.5);
  });

  it("formatPercent rounds but never shows 100 for an unused meter", () => {
    expect(formatPercent(99.6)).toBe("99");
    expect(formatPercent(42.4)).toBe("42");
    expect(formatPercent(100)).toBe("100");
    expect(formatPercent(0)).toBe("0");
  });

  it("percentTone maps the thresholds", () => {
    expect(percentTone(0)).toBe("ok");
    expect(percentTone(79)).toBe("ok");
    expect(percentTone(80)).toBe("warn");
    expect(percentTone(99)).toBe("warn");
    expect(percentTone(100)).toBe("error");
    expect(percentTone(100, { extraUsage: true })).toBe("warn");
    expect(percentTone(90, { warnAt: 90, criticalAt: 95 })).toBe("warn");
    expect(percentTone(95, { warnAt: 90, criticalAt: 95 })).toBe("error");
  });

  it("percentTone clamps like clampPercent, so non-finite input is ok", () => {
    // Infinity used to read "error" while the bar and label showed 0 %.
    expect(percentTone(Number.POSITIVE_INFINITY)).toBe("ok");
    expect(percentTone(Number.NaN)).toBe("ok");
    expect(percentTone(Number.NEGATIVE_INFINITY)).toBe("ok");
    expect(percentTone(-5)).toBe("ok");
  });

  it("readMeterItems accepts an array and an accessor", () => {
    const items = [mt("5h", 30)];
    expect(readMeterItems(items)).toBe(items);
    expect(readMeterItems(() => items)).toBe(items);
  });

  it("meterColor uses the theme and falls back to the default theme", () => {
    expect(meterColor("warn", { warn: "#123456" })).toBe("#123456");
    expect(meterColor("ok")).toBe(DEFAULT_STATUS_THEME.ok);
    expect(meterColor("error", {})).toBe(DEFAULT_STATUS_THEME.error);
  });

  it("paceFromWindow computes the elapsed share for ISO and Date input", () => {
    const now = Date.UTC(2026, 11, 20, 12, 0, 0);
    const windowMs = 5 * 60 * 60 * 1000;
    const halfRemaining = new Date(now + windowMs / 2);
    expect(paceFromWindow(halfRemaining, windowMs, now)).toBeCloseTo(50, 10);
    expect(paceFromWindow(halfRemaining.toISOString(), windowMs, now)).toBeCloseTo(50, 10);
    expect(
      paceFromWindow(new Date(now + (windowMs * 3) / 4), windowMs, now),
    ).toBeCloseTo(25, 10);
  });

  it("paceFromWindow clamps past and beyond-window resets", () => {
    const now = 1_000_000;
    const windowMs = 10_000;
    expect(paceFromWindow(new Date(now - 5_000), windowMs, now)).toBe(100);
    expect(paceFromWindow(new Date(now), windowMs, now)).toBe(100);
    expect(paceFromWindow(new Date(now + windowMs), windowMs, now)).toBe(0);
    expect(paceFromWindow(new Date(now + windowMs * 2), windowMs, now)).toBe(0);
  });

  it("paceFromWindow returns undefined for invalid inputs", () => {
    const now = 1_000_000;
    const windowMs = 10_000;
    const reset = new Date(now + 5_000);
    expect(paceFromWindow(undefined, windowMs, now)).toBeUndefined();
    expect(paceFromWindow(null, windowMs, now)).toBeUndefined();
    expect(paceFromWindow("", windowMs, now)).toBeUndefined();
    expect(paceFromWindow("   ", windowMs, now)).toBeUndefined();
    expect(paceFromWindow("not-a-date", windowMs, now)).toBeUndefined();
    expect(paceFromWindow(new Date("invalid"), windowMs, now)).toBeUndefined();
    expect(paceFromWindow(reset, 0, now)).toBeUndefined();
    expect(paceFromWindow(reset, -1, now)).toBeUndefined();
    expect(paceFromWindow(reset, Number.NaN, now)).toBeUndefined();
    expect(paceFromWindow(reset, Number.POSITIVE_INFINITY, now)).toBeUndefined();
    expect(paceFromWindow(reset, windowMs, Number.NaN)).toBeUndefined();
    expect(paceFromWindow(reset, windowMs, Number.POSITIVE_INFINITY)).toBeUndefined();
  });

  it("exports paceFromWindow from the package root", async () => {
    const root = await import("../src/index");
    expect(typeof root.paceFromWindow).toBe("function");
    const now = 1_000_000;
    expect(root.paceFromWindow(new Date(now + 5_000), 10_000, now)).toBeCloseTo(50, 10);
  });
});

describe("PercentBar", () => {
  it("fills the rounded share of the cells for 0 / 50 / 100 percent", () => {
    const cases: Array<{ percent: number; filled: number }> = [
      { percent: 0, filled: 0 },
      { percent: 50, filled: 5 },
      { percent: 100, filled: 10 },
    ];

    for (const { percent, filled } of cases) {
      const cells = barCells(resolve(PercentBar({ percent })));
      expect(cells).toHaveLength(10);
      const tone = percentTone(percent);
      const fillBg = meterColor(tone);
      expect(cells.filter((cell) => cell.bg === fillBg)).toHaveLength(filled);
      expect(
        cells.filter((cell) => cell.bg === DEFAULT_STATUS_THEME.track),
      ).toHaveLength(10 - filled);
    }
  });

  it("keeps the last cell empty below 100 % but fills it at 100 %", () => {
    // 99.6 % renders the label "99", so the bar must not look used up.
    const almost = barCells(resolve(PercentBar({ percent: 99.6 })));
    expect(barLabel(resolve(PercentBar({ percent: 99.6 })))).toBe("    99    ");
    expect(almost).toHaveLength(10);
    expect(
      almost.filter((cell) => cell.bg === DEFAULT_STATUS_THEME.warn),
    ).toHaveLength(9);
    expect(almost[9]!.bg).toBe(DEFAULT_STATUS_THEME.track);

    const full = barCells(resolve(PercentBar({ percent: 100 })));
    expect(full).toHaveLength(10);
    expect(full.every((cell) => cell.bg === DEFAULT_STATUS_THEME.error)).toBe(true);
  });

  it("centres the percent label across the cells", () => {
    expect(barLabel(resolve(PercentBar({ percent: 50 })))).toBe("    50    ");
    expect(barLabel(resolve(PercentBar({ percent: 0 })))).toBe("    0     ");
    expect(barLabel(resolve(PercentBar({ percent: 100 })))).toBe("   100    ");
    expect(
      barLabel(resolve(PercentBar({ percent: 50, barWidth: 6 }))),
    ).toBe("  50  ");
  });

  it("emits spaces when the label is hidden and honours a tone override", () => {
    const hidden = barCells(
      resolve(PercentBar({ percent: 50, showLabel: false })),
    );
    expect(hidden.map((cell) => cell.char).join("")).toBe("          ");
    expect(hidden.filter((cell) => cell.bg === DEFAULT_STATUS_THEME.ok)).toHaveLength(5);

    const warnCells = barCells(
      resolve(PercentBar({ percent: 30, tone: "warn", theme: { warn: "#abcdef" } })),
    );
    expect(warnCells.slice(0, 3).every((cell) => cell.bg === "#abcdef")).toBe(true);
  });

  it("picks a readable label colour per cell", () => {
    const cells = barCells(resolve(PercentBar({ percent: 50 })));
    // ok green is light → dark label; default track is dark → light label.
    expect(cells.slice(0, 5).every((cell) => cell.fg === "#000000")).toBe(true);
    expect(cells.slice(5).every((cell) => cell.fg === "#ffffff")).toBe(true);
  });

  it("places the pace tick at the expected cell for 0 / 50 / 99.9 / 100 and out-of-range paces", () => {
    const cases: Array<{ pace: number; tick: number }> = [
      { pace: 0, tick: 0 },
      { pace: 50, tick: 5 },
      { pace: 99.9, tick: 9 },
      { pace: 100, tick: 9 },
      { pace: -25, tick: 0 },
      { pace: 150, tick: 9 },
    ];

    for (const { pace, tick } of cases) {
      const label = barLabel(
        resolve(PercentBar({ percent: 50, pace, showLabel: false })),
      );
      expect(label).toHaveLength(10);
      expect([...label].filter((char) => char === "│")).toHaveLength(1);
      expect([...label].findIndex((char) => char === "│")).toBe(tick);
    }
  });

  it("keeps label digits over the tick and places the tick in a free cell", () => {
    expect(barLabel(resolve(PercentBar({ percent: 50, pace: 50 })))).toBe(
      "    50    ",
    );
    expect(barLabel(resolve(PercentBar({ percent: 50, pace: 20 })))).toBe(
      "  │ 50    ",
    );
  });

  it("emits no tick when pace is absent", () => {
    const withLabel = barLabel(resolve(PercentBar({ percent: 50 })));
    expect(withLabel).toBe("    50    ");
    expect(withLabel).not.toContain("│");

    const hidden = barLabel(
      resolve(PercentBar({ percent: 50, showLabel: false })),
    );
    expect(hidden).toBe("          ");
    expect(hidden).not.toContain("│");
  });

  it("honours paceChar", () => {
    const label = barLabel(
      resolve(
        PercentBar({
          percent: 50,
          pace: 20,
          showLabel: false,
          paceChar: "^",
        }),
      ),
    );
    expect(label).toBe("  ^       ");
  });

  it("colours the tick with the readable text colour for its cell", () => {
    const fillCells = barCells(
      resolve(PercentBar({ percent: 50, pace: 20, showLabel: false })),
    );
    expect(fillCells[2]!.char).toBe("│");
    expect(fillCells[2]!.fg).toBe("#000000");

    const trackCells = barCells(
      resolve(PercentBar({ percent: 50, pace: 80, showLabel: false })),
    );
    expect(trackCells[8]!.char).toBe("│");
    expect(trackCells[8]!.fg).toBe("#ffffff");
  });
});

describe("UsageMeter", () => {
  it("renders the title, status and one row per item", () => {
    const rendered = resolve(
      UsageMeter({
        title: "Go usage",
        status: "extra usage",
        items: [mt("5h", 30), mt("wk", 85), mt("mo", 100)],
      }),
    );
    const out = text(rendered);

    expect(out).toContain("Go usage");
    expect(out).toContain("extra usage");
    expect(findAll(rendered, MeterRow)).toHaveLength(3);
    expect(out).toContain("5h ");
    expect(out).toContain("wk ");
    expect(out).toContain("mo ");
  });

  it("keeps the rows when only the status text changes", () => {
    // The header sits in its own `Show`: the outer children getter must not
    // read `title`/`status`, or every status tick rebuilds all `MeterRow`s.
    const [status, setStatus] = createSignal("extra usage");
    const tree = UsageMeter({
      items: [mt("5h", 30), mt("wk", 85)],
      get status() {
        return status();
      },
    }) as any;

    let outerRuns = 0;
    const dispose = createRoot((disposeRoot) => {
      createRenderEffect(() => {
        outerRuns += 1;
        // Read the outer children getter in a tracked scope.
        tree.props.children;
      });
      return disposeRoot;
    });

    expect(outerRuns).toBe(1);
    const rowsBefore = findAll(tree, MeterRow).length;
    expect(rowsBefore).toBe(2);

    setStatus("limited");

    // Status text is not a dependency of the outer getter: no row rebuild.
    expect(outerRuns).toBe(1);
    expect(findAll(tree, MeterRow)).toHaveLength(rowsBefore);

    const rendered = text(resolve(tree));
    expect(rendered).toContain("limited");
    expect(rendered).not.toContain("extra usage");

    dispose();
  });

  it("renders the trailing text only when an item has one", () => {
    const withTrailing = text(
      resolve(
        UsageMeter({ items: [mt("5h", 30, { trailing: "resets in 2h 10m" })] }),
      ),
    );
    expect(withTrailing).toContain("resets in 2h 10m");

    const without = text(resolve(UsageMeter({ items: [mt("5h", 30)] })));
    expect(without).not.toContain("resets in");
  });

  it("renders the empty state", () => {
    expect(text(resolve(UsageMeter({ items: [] })))).toContain("no data");
    expect(
      text(resolve(UsageMeter({ items: [], emptyText: "nothing to show" }))),
    ).toContain("nothing to show");
    expect(text(resolve(UsageMeter({ items: [] })))).not.toContain("5h");
  });

  it("omits the empty-state node for emptyText: ''", () => {
    // #91: an empty `<text>` crashes the host renderer ("no renderer found").
    const rendered = resolve(UsageMeter({ items: [], emptyText: "" }));

    expect(findAll(rendered, "text")).toHaveLength(0);
    expect(text(rendered)).toBe("");
  });

  it("still renders the default empty state when emptyText is omitted", () => {
    const rendered = resolve(UsageMeter({ items: [] }));

    expect(findAll(rendered, "text")).toHaveLength(1);
    expect(text(rendered)).toBe("no data");
  });

  it("renders the rows and no empty-state node for emptyText: ''", () => {
    const rendered = resolve(
      UsageMeter({ items: [mt("5h", 30), mt("wk", 85)], emptyText: "" }),
    );

    expect(findAll(rendered, MeterRow)).toHaveLength(2);
    expect(text(rendered)).toContain("5h ");
    expect(text(rendered)).not.toContain("no data");
    // Only `MeterRow` text nodes remain — no empty-state `<text>`.
    const labels = findAll(rendered, "text").map((node) => text(node));
    expect(labels).not.toContain("");
  });

  it("colours the title with the theme accent and the status by tone", () => {
    const titleFg = findTextFg(
      resolve(
        UsageMeter({
          title: "Usage",
          theme: { accent: "#123456" },
          items: [mt("5h", 30)],
        }),
      ),
    );
    expect(titleFg).toBe("#123456");

    // Default status tone is muted; an explicit tone uses the meter colour.
    const muted = findTextFg(
      resolve(UsageMeter({ status: "extra", items: [mt("5h", 30)] })),
    );
    expect(muted).toBe(DEFAULT_STATUS_THEME.muted);

    const errorTone = findTextFg(
      resolve(
        UsageMeter({ status: "limited", statusTone: "error", items: [mt("5h", 100)] }),
      ),
    );
    expect(errorTone).toBe(DEFAULT_STATUS_THEME.error);
  });

  it("pads labels to labelWidth", () => {
    const out = text(
      resolve(UsageMeter({ items: [mt("5h", 30)], labelWidth: 5 })),
    );
    expect(out).toContain("5h   ");
  });

  it("repaints the resolved output when the items accessor changes", () => {
    // Scope: reactivity of the `items` source, not component identity — see the
    // `mountSlot` comment (review of #86: the old mount counter was bumped by
    // the harness root, so it could never observe a remount).
    const [items, setItems] = createSignal<MeterItem[]>([mt("5h", 30)]);
    const host = mountSlot(UsageMeter, items);

    expect(host.output()).toContain("5h ");
    expect(host.output()).toContain("    30    ");

    // Same row count; the row's `percent` and `trailing` changed.
    setItems([mt("5h", 95, { trailing: "resets in 2h 10m" })]);

    expect(host.output()).toContain("5h ");
    expect(host.output()).toContain("    95    ");
    expect(host.output()).toContain("resets in 2h 10m");
    expect(host.output()).not.toContain("    30    ");

    // And a row count change renders the added row.
    setItems([mt("5h", 95), mt("wk", 12)]);

    expect(host.output()).toContain("wk ");
    expect(host.output()).toContain("    12    ");
    expect(host.output()).not.toContain("resets in 2h 10m");

    host.dispose();
  });
});

describe("accent resolution", () => {
  it("prefers an explicit accent colour", () => {
    expect(
      statusThemeFromOpencode({ success: rgba(1, 2, 3), accent: "#112233" }).accent,
    ).toBe("#112233");
  });

  it("falls back to primary", () => {
    expect(statusThemeFromOpencode({ primary: "#445566" }).accent).toBe("#445566");
  });

  it("falls back to the V2 hue accent at step 500", () => {
    expect(
      statusThemeFromOpencode({ hue: { accent: { 500: rgba(7, 8, 9) } } }).accent,
    ).toBe("#070809");
  });

  it("keeps the precedence accent → primary → hue.accent[500]", () => {
    expect(
      statusThemeFromOpencode({
        accent: "#010203",
        primary: "#040506",
        hue: { accent: { 500: "#070809" } },
      }).accent,
    ).toBe("#010203");
    expect(
      statusThemeFromOpencode({
        primary: "#040506",
        hue: { accent: { 500: "#070809" } },
      }).accent,
    ).toBe("#040506");
  });

  it("uses the default accent when the theme has none", () => {
    expect(statusThemeFromOpencode(undefined).accent).toBe(
      DEFAULT_STATUS_THEME.accent,
    );
    expect(statusThemeFromOpencode({ success: "#7fd88f" }).accent).toBe(
      DEFAULT_STATUS_THEME.accent,
    );
  });
});
