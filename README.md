# @four-bytes/opencode-plugin-lib

[![npm](https://img.shields.io/npm/v/@four-bytes/opencode-plugin-lib)](https://www.npmjs.com/package/@four-bytes/opencode-plugin-lib)
[![license](https://img.shields.io/badge/license-Apache%202.0-blue)](LICENSE)
[![bun](https://img.shields.io/badge/runtime-bun-orange)](https://bun.sh)

Shared utilities for [opencode](https://opencode.ai) plugins.

## Install

```bash
npm install @four-bytes/opencode-plugin-lib
```

## Usage

```ts
import { createToast } from "@four-bytes/opencode-plugin-lib";
import type { PluginInput } from "@opencode-ai/plugin";

const _serverPlugin = async (input: PluginInput) => {
  const toast = createToast(input.client, "My Plugin 🚀");
  toast("Operation complete", "success");
};
```

## API

### `createToast(clientOrApi, defaultTitle)`

Creates a toast function bound to a plugin. Accepts either a server plugin client
(`client.tui.showToast`) or a TUI plugin api (`api.ui.toast`). Silently swallows all
errors — never breaks plugin operation on UI failure. An empty title falls back to
`defaultTitle`.

```ts
// server plugin
const toast = createToast(input.client, "My Plugin 🚀");

// TUI plugin
const toast = createToast(api, "My Plugin 🚀");
```

Returns: `(message: string, variant?: "info" | "success" | "warning" | "error", title?: string) => void`

### `createJsonlLogger(pluginName, options?)`

Writes one JSON line per event to `~/.cache/opencode/<pluginName>/debug-YYYY-MM-DD.jsonl`.
No-op unless `CC_DEBUG=true`. Never throws.

`options.scope?: () => string | undefined` is evaluated on every write and appends a
suffix: `debug-<scope>-YYYY-MM-DD.jsonl` (characters outside `[A-Za-z0-9._-]` become `_`).
Use it for per-session logs.

### `createThrottle({ now? })`

Keyed throttle — returns `{ allow(key, rule), count(key, windowMs), reset(key?) }`. State
is tracked per key, so different keys never share a budget. The rule is passed per call,
so config-driven limits work without rebuilding the throttle.

```ts
import { createThrottle } from "@four-bytes/opencode-plugin-lib";

const throttle = createThrottle();

if (throttle.allow("embeddings", { limit: 3, windowMs: 60_000 })) {
  // at most 3 calls for "embeddings" per minute
}

throttle.count("embeddings", 60_000); // live hits in the last minute
throttle.reset("embeddings"); // or reset() for all keys
```

Interval mode is just `{ intervalMs }` (limit 1) — at most one call per key per
`intervalMs`.

`count(key, windowMs)` prunes stale entries as a side effect, so call it with the same
window as the governing `allow` rule (or a larger one).

### `reportStatus(input)` / `clearStatus(plugin)`

Publishes a **retained** plugin status over the plugin bus (`status/plugin/<plugin>`),
so a TUI that attaches later still sees the current state. Falls back to the in-memory
bus when the Go bus is unavailable — that fallback is **process-local**, so a TUI in a
different process only sees statuses once the real bus is reachable. `detail` is written
to the JSONL logger only — the API never writes to stdout/stderr. Publishing never throws.

```ts
import {
  createStatusReporter,
  createJsonlLogger,
} from "@four-bytes/opencode-plugin-lib";

const status = createStatusReporter({
  logger: createJsonlLogger("my-plugin"),
});

await status.reportStatus({
  plugin: "mail",
  state: "busy", // "ok" | "warn" | "error" | "busy"
  summary: "Syncing inbox",
  version: "1.8.23", // shown by StatusPanel, retained on later statuses
  detail: "UIDVALIDITY changed", // JSONL log only
  progress: { current: 3, total: 10 },
});

await status.reportStatus({
  plugin: "mail",
  state: "ok",
  summary: "Inbox synced",
});

await status.clearStatus("mail");
```

`createStatusReporter` accepts an optional `publisher` (anything with
`publish(channel, payload)`) and `logger`; the module-level `reportStatus` /
`clearStatus` exports use a lazily created default reporter.

`version` is set once per plugin (pass your package version, a build-time
constant). The reporter remembers it and attaches it to every later status, so
`StatusPanel` can always show `plugin version` information. It is optional and
`StatusLine` omits it.

### TUI: `StatusPanel` / `StatusLine` in slots

`StatusPanel` and `StatusLine` are slot-safe for the opencode 1.19.6+ TUI slot
renderer: they have no `onMount` side effects and never write a signal during
mount, so mounting them cannot re-trigger the slot. Pass a **status accessor**
(not a snapshot array) and they repaint in place when it changes.

Reactive state must live in a component mounted by the slot renderer. Hooks
called in the slot renderer function itself or in a detached `createRoot` never
subscribe in opencode 1.19.6, and a plugin-owned signal there behaves like a
snapshot.

```tsx
import { useSlotStatusBridge } from "@four-bytes/opencode-plugin-lib/tui";
import {
  StatusPanel,
  StatusLine,
} from "@four-bytes/opencode-plugin-lib/tui-components";
import { createToast } from "@four-bytes/opencode-plugin-lib";

// A component, not the slot renderer, owns the status signal and the bus
// subscription. `api.renderer` is the host re-render handle. Pass YOUR plugin
// id: the bridge subscribes to `status/plugin/<plugin>` only.
const HomeStatus = (props: { api: any }) => {
  const bridge = useSlotStatusBridge(props.api.renderer, { plugin: "brain" });
  return <StatusPanel statuses={bridge.statuses} title="Plugins" />;
};

const SidebarStatus = (props: { api: any }) => {
  // Same filter → the SAME shared bridge, store and subscription as above.
  const bridge = useSlotStatusBridge(props.api.renderer, { plugin: "brain" });
  return <StatusLine statuses={bridge.statuses} />;
};

const tui = (api) => {
  // warn/error toasts are separate from the panel components.
  const toast = createToast(api, "Status");
  api.slots.register({
    slots: {
      home_bottom: () => <HomeStatus api={api} />,
      sidebar_content: () => <SidebarStatus api={api} />,
    },
  });
};
```

- `useSlotStatusBridge(api.renderer, { plugin })` returns a status bridge.
  The filter is mandatory: the bridge subscribes to `status/plugin/<plugin>`
  only, ignores foreign payloads, and all `useSlotStatusBridge` calls with the
  same plugin share ONE store and ONE bus subscription (home + sidebar). The
  all-plugins wildcard is an explicit `{ allPlugins: true }` opt-in for a
  dedicated central panel — plugins never show each other's status by default.
- Updates coalesce: progress is throttled to at most one per 100 ms per plugin
  (trailing edge keeps the final value) and `requestRender()` is scheduled at
  most once per frame. Status and row objects keep their identity, so rows,
  `Spinner` and `ProgressBar` update in place instead of remounting.
  `createSlotStatusBridge()` is the bus-free core for custom wiring and tests.
  When the Go bus is unreachable, one `MemoryBusTui` fallback is reused and
  reconnect attempts back off to 60 s (no new fallback per retry).
- `StatusPanel`: one line per plugin — `<symbol> <plugin> [<version>]: <summary>`,
  centred as one block in the slot by default (rows stay left-aligned inside
  it, so several plugins stack consistently); `align: "start"` left-aligns it
  with `✓` ok, `⚠` warn, `✗` error, `⟳` busy. It shows the version and renders
  the shared progress element when a status has progress: the `ProgressBar`
  with its centred `xx.x%` label inside the bar, filled with the state tone
  colour and a black/white label picked for contrast.
- `StatusLine`: sidebar variant with the same shared progress element and tone
  colours as `StatusPanel`, but only `warn` / `error` / `busy`; it omits the
  version. Default `layout: "stacked"` renders up to two rows per status — row 1
  `<symbol> <plugin> … [count + bar]` (count and bar flush right), row 2 the
  summary at full width, omitted for an empty summary — so a
  long summary never pushes the bar onto a second line in a narrow sidebar.
  `layout: "inline"` keeps the single row `<symbol> <plugin>: <summary> [bar]`.
  `label` replaces the plugin id (e.g. `Brain`) and renders bold, in
  `labelColor` when given; `idleText` renders an identity row (`<label>
  <idleText>`, only the idle text muted) while no `warn` / `error` / `busy`
  status is visible, so a sidebar needs no own switch between header and status.
- `StatusPanel` props include `emptyText`. `emptyText: ""` means "no
  empty-state line": the node is omitted entirely, not rendered empty (an
  empty `<text>` crashes the host renderer, #91). `StatusLine` renders nothing
  when no `warn` / `error` / `busy` status exists, unless `idleText` is set.
- **Colours follow the opencode theme.** Pass
  `theme={statusThemeFromOpencode(api.theme.current)}` to `StatusPanel` /
  `StatusLine`, or use its fields for a bare `ProgressBar`
  (`fillBg={t.ok} unfillBg={t.track}`). Mapping: `ok` → `success`, `warn` →
  `warning`, `error` → `error`, `busy` → `info`, `muted` → `textMuted`,
  `track` → `backgroundElement`.
  Both host shapes can be passed unchanged: V1 `api.theme.current` (flat
  tokens) and V2 `context.theme` (`text.feedback.*.base`, `text.muted`,
  `border.base`, `hue.accent[500]`) — a flat token wins over its nested
  counterpart, per field. opentui `RGBA` values are converted to hex
  (`toHexColor`). Without a theme the opencode default theme (dark) is used:
  `#7fd88f` / `#f5a742` / `#e06c75` / `#56b6c2` / `#808080`, track `#1e1e1e`.
- A plain array still works for static/test rendering, but it is a one-shot
  snapshot — it will not repaint.
- `warn` / `error` statuses toast once per distinct `plugin + state + summary`. An `ok`
  status (or `clearStatus`) forgets them, so a later failure with the same summary
  toasts again; `ok` / `busy` never toast.

### TUI components: one bundle for both hosts

The `./tui-components` bundle serves V1 and V2. It imports the host's
`opentui:runtime-module:*` virtual ids, and a V2 host resolves those as well —
measured in an isolated V2 host, where this bundle loaded, rendered, and shared
one Solid instance with the host, even from under `node_modules`.

| Entry | Runtime imports | Host |
| --- | --- | --- |
| `./tui-components` | `opentui:runtime-module:*` virtual ids | V1 `api.theme.current` / `api.slots.register` and V2 `context.theme` / `context.ui.slot` |
| package root (`.`) | none | pure helpers such as `statusThemeFromOpencode` / `toHexColor` |

A plugin may import components from `./tui-components` and pure helpers from
the package root. Never build a second bundle against plain `@opentui/solid`:
such a bundle resolves a renderer from the consumer's own `node_modules`, finds
none at runtime, and crashes the slot with `No renderer found` — that is what
happened to `go-meter`. `bun run build` guards the shipped bundle: it must
import `opentui:runtime-module:solid-js` and must not import plain `solid-js`.

`UsageMeter` renders a titled meter panel: an optional bold accent title, an
optional status on the right, one `MeterRow` per item and an empty state.

```tsx
import {
  UsageMeter,
  statusThemeFromOpencode,
} from "@four-bytes/opencode-plugin-lib/tui-components";
import type { MeterItem } from "@four-bytes/opencode-plugin-lib/tui-components";

// `items` is an accessor: changes update the mounted meter instead of
// remounting it. Keep the item objects stable (e.g. from a memo) so `For`
// reuses individual rows instead of remounting them.
const Usage = (props: { context: any; items: () => readonly MeterItem[] }) => (
  <UsageMeter
    title="Go usage"
    items={props.items}
    theme={statusThemeFromOpencode(props.context.theme)}
    status="extra usage"
    statusTone="warn"
  />
);

export const tui = (context: any) => {
  // `usageRows` is your accessor, e.g. () => meterRows(usage) — not a snapshot.
  context.ui.slot({
    append: "sidebar.content",
    render: () => <Usage context={context} items={usageRows} />,
  });
};
```

- `UsageMeter` props: `items` (array or accessor), `title`, `status`,
  `statusTone` (`"muted"` default, or `"ok"` / `"warn"` / `"error"`),
  `theme`, `barWidth`, `labelWidth`, `width`, `emptyText`. `emptyText: ""`
  means "no empty-state line": the node is omitted entirely, not rendered
  empty (an empty `<text>` crashes the host renderer, #91).
- `MeterRow` is one row — label, bar, optional `trailing` text (e.g. the reset
  time). Use it when you need a different layout than `UsageMeter`.
  `PercentBar` is the bare bar (`percent`, `barWidth`, `tone`, `showLabel`,
  `pace`, `paceChar`), a fixed-width analogue of `ProgressBar` for "used
  percent" rather than `current/total`. An optional `pace` (expected usage
  percent 0–100) draws a thin tick (default `│`, override with `paceChar`) at
  `round(pace / 100 × barWidth)`; it only replaces a space, never a label
  digit, and leaves the output unchanged when omitted.
- `usage-view.ts` is the pure model behind them:
  `clampPercent`, `formatPercent` (never `100` for an unused meter),
  `percentTone`, `meterColor`, `readMeterItems`, `paceFromWindow` (elapsed
  share of a window from a reset time, 0–100 or `undefined`), plus the
  `MeterItem` / `MeterTone` / `MeterSource` types.
- `StatusTheme.accent` (default `#8caaee`) is the heading colour.
  `statusThemeFromOpencode` resolves it as `accent` → `primary` →
  `hue.accent[500]` → default, which covers V1 `api.theme.current` and V2
  `context.theme`.

## License

Apache-2.0

---

> If this plugin saves you tokens, consider leaving a ⭐ on [GitHub](https://github.com/four-bytes/four-opencode-plugin-lib).

## Bus Architecture

**Port:** Fixed port `4099` — no port discovery, no `port.json`.

**Transport:** Unix-domain socket for local same-process; TCP `localhost:4099` for cross-process (requires `four-local-bus` binary).

```
~/.local/bin/four-local-bus   # Go binary (statically linked)
```

**Channel convention:** Session-scoped channels for per-session communication:

```
{plugin}/{sessionID}
```

**Server side:** Capture sessionID from hook callbacks (`chat.message.input.sessionID`, `event.properties.sessionID`).

**TUI side:** Receive sessionID from slot props (`sidebar_content.props.session_id`).

**Wildcard:** TUI can subscribe to `{plugin}/+` for all sessions.
