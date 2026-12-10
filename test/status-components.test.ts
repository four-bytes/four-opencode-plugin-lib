import { describe, expect, it, mock } from "bun:test";
import type * as Solid from "solid-js";
import type { PluginStatus } from "../src/status";

// Bun resolves the bare `solid-js` specifier to the SSR build, which has no
// reactive graph (setters notify nobody). Load the real client build directly
// so the slot-host harness can observe in-place repaints.
const solid = (await import(
  new URL("../node_modules/solid-js/dist/solid.js", import.meta.url).href
)) as typeof Solid;
const {
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  onCleanup,
  onMount,
} = solid;

// Mock the single indirection module the components import, so the tests do
// not need the OpenCode TUI runtime (the `opentui:runtime-module:*` ids only
// exist inside the TUI process). The reactive primitives are the real Solid
// ones so the tests can reproduce a slot host: mount once, then update a
// signal and observe in-place repaints. The JSX helpers render the tree as
// plain `{ type, props }` objects that the helpers below can inspect.
mock.module("../src/opentui-runtime.js", () => {
  return {
    For: (props: {
      each: readonly unknown[];
      children: (item: unknown, index: () => number) => unknown;
    }) => props.each.map((item, index) => props.children(item, () => index)),
    Show: (props: { when: unknown; children: unknown; fallback?: unknown }) =>
      props.when ? props.children : (props.fallback ?? null),
    createEffect: solid.createEffect,
    createMemo,
    createSignal,
    onMount,
    onCleanup,
    jsx: (type: unknown, props: unknown) => ({ type, props }),
    jsxs: (type: unknown, props: unknown) => ({ type, props }),
  };
});

const { StatusPanel } = await import("../src/tui-components/status-panel");
const { StatusLine } = await import("../src/tui-components/status-line");
const { StatusProgressView } = await import(
  "../src/tui-components/status-progress"
);
const { ProgressBar } = await import("../src/tui-components/progress-bar");
const { statusColor } = await import("../src/status-view");
const { createSlotStatusBridge } = await import("../src/status-hook");

function status(
  plugin: string,
  state: PluginStatus["state"],
  summary = "s",
  progress?: PluginStatus["progress"],
  version?: string,
): PluginStatus {
  return {
    plugin,
    state,
    summary,
    ts: 1,
    ...(progress ? { progress } : {}),
    ...(version ? { version } : {}),
  };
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

function findComponent(node: unknown, type: unknown): any | undefined {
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
    const { type: nodeType, props } = current as { type: unknown; props: any };
    if (nodeType === type) {
      found = current;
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
  return found;
}

/** First `text` node carrying a `fg` colour — the row symbol indicator. */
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

/** Every node of `type` in the resolved tree, `Show`/`For` expanded. */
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

interface BarCell {
  char: string;
  fg: string;
  bg: string;
}

/** Resolve a `ProgressBar` node into its per-character label cells. */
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

type SlotComponent = (props: {
  statuses: () => readonly PluginStatus[];
}) => unknown;

/**
 * Reproduce a slot host: mount the component exactly once, then track every
 * repaint in a render effect. A status signal write must repaint in place
 * (one component mount) instead of remounting the component.
 */
function mountSlot(
  component: SlotComponent,
  getStatuses: () => readonly PluginStatus[],
) {
  let tree: unknown;
  let mounts = 0;
  let paints = 0;
  let output = "";
  const dispose = createRoot((disposeRoot) => {
    mounts += 1;
    tree = component({ statuses: getStatuses });
    createRenderEffect(() => {
      paints += 1;
      output = text(resolve(tree));
    });
    return disposeRoot;
  });
  return {
    dispose,
    mounts: () => mounts,
    paints: () => paints,
    output: () => output,
  };
}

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
    // The percentage label lives inside the bar, one cell per character.
    expect(barLabel(bar)).toBe("  30.0%   ");
    expect(barCells(bar)).toHaveLength(10);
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

  it("omits the empty-state node for emptyText: ''", () => {
    // #91: an empty `<text>` crashes the host renderer ("no renderer found").
    const rendered = resolve(StatusPanel({ statuses: [], emptyText: "" }));

    expect(findAll(rendered, "text")).toHaveLength(0);
    expect(text(rendered)).toBe("");
  });

  it("still renders the default empty state when emptyText is omitted", () => {
    const rendered = resolve(StatusPanel({ statuses: [] }));

    expect(findAll(rendered, "text")).toHaveLength(1);
    expect(text(rendered)).toBe("No plugin status");
  });

  it("renders the rows and no empty-state node for emptyText: ''", () => {
    const rendered = resolve(
      StatusPanel({
        statuses: [status("brain", "ok", "Indexed"), status("mail", "warn", "slow")],
        emptyText: "",
      }),
    );

    expect(text(rendered)).toContain("✓ brain: Indexed");
    expect(text(rendered)).toContain("⚠ mail: slow");
    expect(text(rendered)).not.toContain("No plugin status");
    // Only the per-row text nodes remain — no empty-state `<text>`.
    expect(findAll(rendered, "text").every((node) => text(node) !== "")).toBe(true);
  });

  it("mounts once in a slot and repaints in place when statuses change", () => {
    const [statuses, setStatuses] = createSignal<PluginStatus[]>([
      status("brain", "busy", "Indexing"),
    ]);
    const host = mountSlot(StatusPanel, statuses);

    expect(host.mounts()).toBe(1);
    expect(host.output()).toContain("Indexing");

    const paintsBefore = host.paints();
    setStatuses([status("brain", "ok", "Indexed 1500 files")]);

    expect(host.mounts()).toBe(1);
    expect(host.paints()).toBeGreaterThan(paintsBefore);
    expect(host.output()).toContain("Indexed 1500 files");
    host.dispose();
  });

  it("does not loop when several plugins mount the panel", () => {
    const [statuses, setStatuses] = createSignal<PluginStatus[]>([
      status("a", "ok", "one"),
    ]);
    let mounts = 0;
    let paints = 0;

    const dispose = createRoot((disposeRoot) => {
      for (let i = 0; i < 3; i += 1) {
        mounts += 1;
        const tree = StatusPanel({ statuses });
        createRenderEffect(() => {
          paints += 1;
          text(resolve(tree));
        });
      }
      return disposeRoot;
    });

    const paintsAfterMount = paints;
    setStatuses([status("a", "warn", "two")]);
    setStatuses([status("a", "error", "three")]);

    // Three mounts, one repaint per mount and update — never a mount loop.
    expect(mounts).toBe(3);
    expect(paints).toBeLessThanOrEqual(paintsAfterMount + 6);
    dispose();
  });

  it("shows the plugin version in the row", () => {
    const out = text(
      resolve(
        StatusPanel({
          statuses: [
            status("brain", "ok", "Indexed 1500 files", undefined, "1.8.23"),
          ],
        }),
      ),
    );

    expect(out).toContain("brain 1.8.23");
    expect(out).toContain("Indexed 1500 files");
  });
});

describe("shared status progress", () => {
  it("home and sidebar use the same shared progress element", () => {
    const progress = { current: 3, total: 10 };
    const theme = { busy: "#123456" };

    const home = resolve(
      StatusPanel({
        statuses: [status("mail", "busy", "sync", progress)],
        theme,
      }),
    );
    const sidebar = resolve(
      StatusLine({
        statuses: [status("mail", "busy", "sync", progress)],
        theme,
      }),
    );

    const homeProgress = findComponent(home, StatusProgressView);
    const sideProgress = findComponent(sidebar, StatusProgressView);
    expect(homeProgress).toBeDefined();
    expect(sideProgress).toBeDefined();

    expect(text(homeProgress)).toBe(" 3/10 ");
    expect(text(sideProgress)).toBe(" 3/10 ");
    expect(text(sideProgress)).toBe(text(homeProgress));

    const homeBar = findBar(home);
    const sideBar = findBar(sidebar);
    for (const bar of [homeBar, sideBar]) {
      expect(bar.props.barWidth).toBe(10);
      // `showLabel` only suppresses the bar's own current/total prefix; the
      // centred percent label inside the bar is always rendered.
      expect(bar.props.showLabel).toBe(false);
      expect(bar.props.fillBg).toBe("#123456");
      expect(bar.props.current).toBe(3);
      expect(bar.props.total).toBe(10);
    }

    // Same centred percent label inside the bar on both surfaces.
    expect(barLabel(homeBar)).toBe("  30.0%   ");
    expect(barLabel(sideBar)).toBe(barLabel(homeBar));

    // Tone fill on the first three cells, default track on the rest; the label
    // is picked for contrast (white on #123456) — never the old fixed grey.
    const homeCells = barCells(homeBar);
    expect(homeCells.slice(0, 3).every((cell) => cell.bg === "#123456")).toBe(
      true,
    );
    expect(homeCells.slice(3).some((cell) => cell.bg === "#123456")).toBe(false);
    expect(homeCells.every((cell) => cell.fg === "#ffffff")).toBe(true);
    expect(homeCells.map((cell) => cell.fg)).not.toContain("#888");
    expect(homeCells.map((cell) => cell.fg)).not.toContain("#aaa");
    expect(homeBar.props.fillBg).not.toBe("#4caf50");
    expect(barCells(sideBar)).toEqual(homeCells);
  });

  it("keeps the percent label readable on the filled and unfilled part", () => {
    const progress = { current: 3, total: 10 };
    const theme = { warn: "#ffb300" };

    const homeBar = findBar(
      resolve(
        StatusPanel({
          statuses: [status("p", "warn", "s", progress)],
          theme,
        }),
      ),
    );
    const sideBar = findBar(
      resolve(
        StatusLine({
          statuses: [status("p", "warn", "s", progress)],
          theme,
        }),
      ),
    );

    for (const bar of [homeBar, sideBar]) {
      expect(barLabel(bar)).toContain("30.0%");
    }

    const homeCells = barCells(homeBar);
    // Bright tone fill → dark label; dark track → light label.
    expect(homeCells.slice(0, 3).every((cell) => cell.fg === "#000000")).toBe(
      true,
    );
    expect(homeCells.slice(3).every((cell) => cell.fg === "#ffffff")).toBe(true);
    expect(barCells(sideBar)).toEqual(homeCells);
  });

  it("renders the track in theme.track on both surfaces", () => {
    const progress = { current: 3, total: 10 };
    const theme = { warn: "#f5a742", track: "#f5f5f5" };
    for (const node of [
      StatusPanel({ statuses: [status("p", "warn", "s", progress)], theme }),
      StatusLine({ statuses: [status("p", "warn", "s", progress)], theme }),
    ]) {
      const cells = barCells(findBar(resolve(node)));
      expect(cells.slice(0, 3).every((cell) => cell.bg === "#f5a742")).toBe(true);
      expect(cells.slice(3).every((cell) => cell.bg === "#f5f5f5")).toBe(true);
      // light track (light theme) → dark label
      expect(cells.slice(3).every((cell) => cell.fg === "#000000")).toBe(true);
    }
  });

  it("uses the default track when the theme has none", () => {
    const cells = barCells(
      findBar(resolve(StatusPanel({ statuses: [status("p", "warn", "s", { current: 3, total: 10 })], theme: { warn: "#f5a742" } }))),
    );
    expect(cells.slice(3).every((cell) => cell.bg === "#1e1e1e")).toBe(true);
  });

  it("uses the home tone colours for the sidebar progress and indicator", () => {
    const cases: Array<{
      state: PluginStatus["state"];
      theme: Record<string, string>;
    }> = [
      { state: "busy", theme: { busy: "#111111" } },
      { state: "warn", theme: { warn: "#222222" } },
      { state: "error", theme: { error: "#333333" } },
    ];

    for (const { state, theme } of cases) {
      const progress = { current: 4, total: 8 };
      const home = resolve(
        StatusPanel({
          statuses: [status("p", state, "s", progress)],
          theme,
        }),
      );
      const sidebar = resolve(
        StatusLine({
          statuses: [status("p", state, "s", progress)],
          theme,
        }),
      );

      const expected = statusColor(state, theme);

      expect(findBar(home).props.fillBg).toBe(expected);
      expect(findTextFg(home)).toBe(expected);
      expect(findBar(sidebar).props.fillBg).toBe(expected);
      expect(findTextFg(sidebar)).toBe(expected);
    }
  });
});

describe("slot bridge under the host runtime", () => {
  it("repaints a mounted StatusPanel when a bridge update arrives", async () => {
    let repaints = 0;
    const bridge = createSlotStatusBridge(
      {
        requestRender: () => {
          repaints += 1;
        },
      },
      { frameMs: 1 },
    );
    const host = mountSlot(StatusPanel, bridge.statuses);

    expect(host.output()).toContain("No plugin status");

    const paintsBefore = host.paints();
    bridge.apply({
      plugin: "brain",
      state: "ok",
      summary: "Indexed 1500 files",
      version: "1.8.23",
      ts: 1,
    });

    // Bridge signal and StatusPanel memo come from the same host runtime, so
    // the update reaches the panel without a remount. With two Solid runtimes
    // this stays on "No plugin status" and never repaints (#79).
    expect(host.mounts()).toBe(1);
    expect(host.paints()).toBeGreaterThan(paintsBefore);
    expect(host.output()).toContain("brain 1.8.23: Indexed 1500 files");
    // Repaints are coalesced to one per frame.
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(repaints).toBe(1);
    host.dispose();
  });
});

describe("StatusPanel alignment (#96)", () => {
  it("centres the panel block by default", () => {
    const tree: any = StatusPanel({ statuses: [status("p", "ok", "fine")] });
    expect(tree.props.alignItems).toBe("center");
    expect(tree.props.width).toBe("100%");
  });

  it("left-aligns with align start", () => {
    const tree: any = StatusPanel({ statuses: [status("p", "ok", "fine")], align: "start" });
    expect(tree.props.alignItems).toBe("flex-start");
    // The inner column keeps the full width, as before the centred block.
    expect(tree.props.children.props.width).toBe("100%");
  });

  it("keeps the rows inside the centred block", () => {
    const out = text(resolve(StatusPanel({ statuses: [status("p", "ok", "fine", undefined, "1.2.3")] })));
    expect(out).toContain("p 1.2.3");
    expect(out).toContain(": fine");
    const tree: any = StatusPanel({ statuses: [status("p", "ok", "fine")] });
    const inner = tree.props.children;
    expect(inner.type).toBe("box");
    expect(inner.props.flexDirection).toBe("column");
    expect(inner.props.width).toBeUndefined();
    // Rows stay left-aligned inside the centred block.
    expect(inner.props.alignItems).toBe("flex-start");
  });
});

describe("StatusLine idle and inline styling (#96)", () => {
  it("gives the idle row the same width as the active rows", () => {
    const tree: any = resolve(StatusLine({ statuses: [], idleText: "🧠 1.0.0", width: 30 }));
    const row = findAll(tree, "box").find((b: any) => b.props.flexDirection === "row");
    expect(row.props.width).toBe(30);
  });

  it("renders the inline label bold in labelColor", () => {
    const tree: any = resolve(
      StatusLine({
        statuses: [status("mail", "busy", "sync")],
        layout: "inline",
        label: "Mail",
        labelColor: "#abcdef",
      }),
    );
    const bold = findAll(tree, "text").find((t: any) => t.props.fg === "#abcdef");
    expect(bold).toBeDefined();
    expect(text(tree)).toContain("⟳ Mail: sync");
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
    // stacked layout: `<symbol> <plugin>` on row 1, the summary on row 2
    expect(out).toContain("⚠ warnpslow");
    expect(out).toContain("✗ errpdown");
    expect(out).toContain("⟳ busypworking");
  });

  it("includes the progress label", () => {
    const out = text(
      resolve(
        StatusLine({
          statuses: [status("mail", "busy", "sync", { current: 3, total: 10 })],
        }),
      ),
    );
    expect(out).toContain("⟳ mail 3/10");
    expect(out).toContain("sync");
  });

  it("stacks symbol + plugin + bar on row 1 and the summary on row 2 (#96)", () => {
    const rendered = resolve(
      StatusLine({
        statuses: [
          status("brain", "busy", "Indexing session-sw6 — 1 204 of 9 403 files", {
            current: 3,
            total: 10,
          }),
        ],
      }),
    );
    const rowBox = findAll(rendered, "box").find(
      (box: any) => box.props.flexDirection === "column" && box.props.width === "100%" &&
        Array.isArray(box.props.children) && box.props.children.length === 2,
    );
    expect(rowBox).toBeDefined();
    const [first, second] = rowBox.props.children;
    expect(text(resolve(first))).toContain("⟳ brain");
    expect(findBar(resolve(first))).toBeDefined();
    expect(text(resolve(first))).not.toContain("Indexing");
    expect(text(resolve(second))).toBe("Indexing session-sw6 — 1 204 of 9 403 files");
    expect(findBar(resolve(second))).toBeUndefined();

    // Row 1 spans the width; a flex-grow spacer sits right before the
    // progress view, so count + bar end flush right (#96).
    const row1 = resolve(first);
    expect(row1.props.width).toBe("100%");
    const kids = row1.props.children;
    const spacerIndex = kids.findIndex((k: any) => k?.props?.flexGrow === 1);
    expect(spacerIndex).toBe(kids.length - 2);
  });

  it("emits no summary text node for an empty summary (#91)", () => {
    const rendered = resolve(StatusLine({ statuses: [status("p", "warn", "")] }));
    const texts = findAll(rendered, "text").map((node: any) => text(node));
    expect(texts.every((t: string) => t.length > 0)).toBe(true);
    expect(text(rendered)).toBe("⚠ p");
  });

  it("shows label instead of the plugin id on row 1 (#96)", () => {
    const out = text(
      resolve(
        StatusLine({
          statuses: [status("brain", "busy", "Indexing", { current: 1, total: 4 })],
          label: "Brain",
        }),
      ),
    );
    expect(out).toContain("⟳ Brain 1/4");
    expect(out).not.toContain("brain");
  });

  it("renders the idle row when nothing is visible and idleText is set (#96)", () => {
    const rendered = resolve(
      StatusLine({
        statuses: [status("brain", "ok", "ready")],
        label: "Brain",
        idleText: "🧠 1.12.3",
      }),
    );
    expect(text(rendered)).toBe("Brain 🧠 1.12.3");
    const texts = findAll(rendered, "text").map((node: any) => text(node));
    expect(texts.every((t: string) => t.length > 0)).toBe(true);
  });

  it("paints the label bold in labelColor (#96)", () => {
    const rendered = resolve(
      StatusLine({ statuses: [], label: "Brain", idleText: "🧠 v", labelColor: "#fafafa" }),
    );
    const label = findAll(rendered, "text").find((node: any) => node.props.fg === "#fafafa");
    expect(label).toBeDefined();
    expect(findAll(label, "b")).toHaveLength(1);
    expect(text(label)).toBe("Brain");
  });

  it("switches from the idle row to the status rows in a slot (#96)", () => {
    const [statuses, setStatuses] = createSignal<PluginStatus[]>([status("brain", "ok", "ready")]);
    const host = mountSlot(
      (props: { statuses: unknown }) =>
        StatusLine({ statuses: props.statuses as any, label: "Brain", idleText: "🧠 v" }),
      statuses,
    );
    expect(host.output()).toContain("Brain 🧠 v");
    setStatuses([status("brain", "busy", "Indexing", { current: 2, total: 4 })]);
    expect(host.output()).toContain("⟳ Brain");
    expect(host.output()).toContain("Indexing");
    expect(host.output()).not.toContain("🧠 v");
    host.dispose();
  });

  it("keeps the single-row form with layout inline", () => {
    const out = text(
      resolve(
        StatusLine({
          statuses: [status("mail", "busy", "sync", { current: 3, total: 10 })],
          layout: "inline",
        }),
      ),
    );
    expect(out).toContain("⟳ mail: sync 3/10");
  });

  it("renders nothing when only ok statuses exist", () => {
    const rendered = resolve(StatusLine({ statuses: [status("okp", "ok", "fine")] }));
    // No rows, no empty state: the line must not emit a text node at all
    // (#91). Every row template is non-empty by construction (symbol + plugin
    // + `: ` + summary), so this is the only path to an empty text node.
    expect(findAll(rendered, "text")).toHaveLength(0);
    expect(text(rendered)).toBe("");
  });

  it("repaints in place in a slot when statuses change", () => {
    const [statuses, setStatuses] = createSignal<PluginStatus[]>([
      status("mail", "busy", "Syncing"),
    ]);
    const host = mountSlot(StatusLine, statuses);

    expect(host.output()).toContain("Syncing");
    setStatuses([status("mail", "warn", "Slow", { current: 3, total: 10 })]);

    expect(host.mounts()).toBe(1);
    expect(host.output()).toContain("3/10");
    expect(host.output()).toContain("Slow");
    host.dispose();
  });
});
