# Change History

Entries from 0.12.0 onwards. Earlier releases are documented in the git history.

## [0.18.0] - 2026-12-20

### Added
- **`PercentBar` pace marker and `paceFromWindow` helper (#175).**
  `PercentBar` takes an optional `pace` (expected usage percent 0–100) and
  `paceChar` (default `│`) and draws a thin vertical tick at
  `round(pace / 100 × barWidth)`, clamped to `[0, barWidth - 1]`. The tick
  only replaces a space and never a label digit, keeps the readable per-cell
  text colour, and output is byte-identical when `pace` is omitted.
  `paceFromWindow(resetsAt, windowMs, now?)` returns the elapsed share of the
  window (`100 * (1 - remaining / windowMs)`, clamped to 0–100) for a reset
  time, or `undefined` for an invalid/missing date, window or `now`. Exported
  from the package root and `./tui-components`.

### Tests
- `test/usage-meter.test.ts`: tick positions (0 / 50 / 99.9 / 100 and
  out-of-range paces), label-digit collision, absent `pace`, `paceChar`
  override, readable tick colour on fill and track, `paceFromWindow` edge
  cases and the root export.

## [0.17.0] - 2026-12-09

### Added
- **`StatusLine` `label`, `labelColor` and `idleText` (#96).** `label`
  replaces the plugin id (bold, in `labelColor` when given); `idleText` shows a muted identity row while nothing is visible,
  so consumers need no own reactive switch (brain's #262 guards forbid one).

### Changed
- **`StatusLine` renders two rows per status by default (#96).** Row 1:
  symbol, plugin and the progress count + bar; row 2: the summary at full
  width. In the narrow sidebar a long summary used to push the bar onto a
  second line. `layout: "inline"` restores the single-row form. An empty
  summary emits no second row (no empty `<text>`, #91).
- **Count and bar end flush right on row 1 (#96).** A flex-grow spacer
  pushes them to the right edge (stacked layout only); a trailing space keeps
  the count off the bar (`StatusProgressView`, both layouts).
- **`StatusPanel` is centred as one block by default (#96).** The rows inside
  stay left-aligned so several plugins stack consistently on the home screen.
  `align: "start"` restores left alignment.

## [0.16.0] - 2026-12-02

### Removed
- **`./tui-components-v2` subpath.** The export is gone from `package.json`,
  together with its build target, the `onResolve` rewrite and
  `src/opentui-runtime-v2.ts`. One bundle now serves both hosts: the V2 host
  resolves the `opentui:runtime-module:*` virtual ids even for code under
  `node_modules`, so the V1 `./tui-components` bundle loads, renders and shares
  a single Solid instance there as well (verified in an isolated V2 host).
  The second bundle — plain `solid-js` + `@opentui/solid` — was therefore
  unnecessary and actively unsafe: it resolved a renderer from the consumer's
  own `node_modules`, found none, and crashed the slot with `No renderer
  found` (this broke `go-meter`). Consumers import components from
  `./tui-components` and pure helpers (`statusThemeFromOpencode`, `toHexColor`)
  from the package root.
- `src/opentui-runtime-v2.ts` and the V2 build guard. The V1 guard stays:
  `dist/tui-components/index.js` must import `opentui:runtime-module:solid-js`
  and must not import plain `solid-js`.

### Changed
- Removing a published subpath is breaking: `0.16.0`.
- `README.md` documents the one-bundle rule instead of the dual build.

## [0.15.1] - 2026-12-02

### Fixed
- `UsageMeter` and `StatusPanel` no longer emit an empty `<text>` node for
  `emptyText: ""` (#91). Both rendered their empty state unconditionally, so
  an empty label produced a `<text>` with an empty string; the host renderer
  has nothing to draw for that node, finds no renderer for it and kills the
  whole slot bar with "no renderer found". In `UsageMeter` this hit the first
  frame, before the first fetch resolved, which made it look transient; in
  `StatusPanel` it hit whenever the consumer's header already carried the
  status and it passed `""` to suppress the line. Both empty states are now
  gated the same way — on the resolved label as well as the row count
  (`rows().length === 0 && emptyLabel().length > 0`) — so an empty label skips
  the node entirely instead of rendering one with an empty string. `emptyText`
  stays optional; the defaults `"no data"` / `"No plugin status"` are
  unchanged, and `rows()` is still read inside the `Show` getter (only the
  cheap string is memoized), so slot safety is unaffected.
- `StatusLine` was verified to have no empty state at all: it has no
  `emptyText` prop, its whole subtree sits inside `Show when={rows().length >
  0}`, and every row template is non-empty by construction (symbol from
  `STATUS_SYMBOLS`, plus ` <plugin>: <summary>`). It needed no change and is
  now covered by a test asserting the zero-rows path emits no `text` node.

### Tests
- `test/usage-meter.test.ts`: `emptyText: ""` with zero items resolves to a
  tree with no `text` node at all; the omitted default still renders exactly
  one `no data` node; `emptyText: ""` with items renders the rows and no
  empty-state node.
- `test/status-components.test.ts`: the same three cases for `StatusPanel`
  (no `text` node for `emptyText: ""` and zero statuses, exactly one
  `No plugin status` node for the omitted default, rows only for `emptyText:
  ""` with statuses), plus a `StatusLine` assertion that a status set with no
  visible `warn` / `error` / `busy` row resolves to no `text` node.

## [0.15.0] - 2026-12-02

### Fixed
- `statusThemeFromOpencode` resolves the V2 nested theme tokens (#88).
  0.14.0 already resolved the flat tokens and `hue.accent[500]` (covered by
  `test/usage-meter.test.ts`), but not the nested `text.muted`,
  `text.feedback.*.base` and `border.base` tokens, and it had no flat → nested
  precedence. Each field now resolves flat V1 token → nested V2 token → default:
  `success` → `text.feedback.success.base` (same for `warning` / `error` /
  `info`), `textMuted` → `text.muted`, `backgroundElement` → `border.base`,
  accent `accent` → `primary` → `hue.accent[500]` → default. Resolution lives in
  one `firstHex()` helper that converts each candidate via `hexOf()` and takes
  the first one that actually converts, so a token that exists but is unusable
  (`"transparent"`, `""`, an RGBA whose `toInts()` throws) yields to the next
  candidate instead of masking it.

### Changed
- `OpencodeThemeColors` gains the optional V2 nested shape (`text.base`,
  `text.muted`, `text.feedback.*.base`, `border.base`, `hue.accent`) — additive
  only, all V1 flat fields unchanged. `api.theme.current` (V1) and
  `context.theme` (V2) can both be passed as-is.

### Tests
- `test/opencode-theme.test.ts`: nested V2 resolution for all seven fields, a
  flat-over-nested conflict case for every field, unusable earlier candidates
  (`"transparent"`, `""`, throwing and non-finite RGBA) in the accent and status
  chains, per-field fallback that keeps valid siblings, `hue.accent` with
  numeric and string `500`, empty / `null` input and a non-hex nested token
  falling back per field.

## [0.14.0] - 2026-12-02

### Added
- **V2 dual build.** `./tui-components-v2` ships the same components bound to
  the V2 host runtime (plain `solid-js` + `@opentui/solid`) instead of the V1
  `opentui:runtime-module:*` virtual ids (#86). `src/opentui-runtime-v2.ts` is
  the V2 counterpart of `opentui-runtime.ts`; the V2 build rewrites the
  components' single runtime indirection with a Bun `onResolve` plugin, so no
  source knows which host it runs on. `bun run build` fails if a V2 bundle
  references a V1 virtual id, and still fails if a V1 bundle loses one.
- `UsageMeter`, `MeterRow`, `PercentBar`: a titled usage panel with one row per
  meter (label, bar, optional trailing text) and an empty state. All slot-safe
  (no `onMount`, no signal writes, getter props only).
- `src/usage-view.ts` (pure): `readMeterItems`, `clampPercent`,
  `formatPercent` (`99.6` → `99`; an unused meter never reads `100`),
  `percentTone` (80 warn / 100 error, `extraUsage` downgrades to warn) and
  `meterColor`, plus the `MeterItem` / `MeterTone` / `MeterSource` types.
- `StatusTheme.accent` (default `#8caaee`) and the heading colour for
  `UsageMeter`. `statusThemeFromOpencode` resolves it as `accent` → `primary` →
  `hue.accent[500]` → default, covering V1 `api.theme.current` and V2
  `context.theme`.

### Changed
- `Spinner` and `TokenMeter` import their primitives through
  `opentui-runtime.ts` instead of the virtual ids directly, so the V2 bundle is
  free of V1 ids; `opentui-runtime.ts` / `opentui-runtime-v2.ts` also re-export
  `Fragment`. No behaviour change.
- `ProgressBar` exports its `centerText` helper for the new `PercentBar`.
- Peers widened: `@opentui/core >=0.4.1`, `@opentui/solid >=0.4.5`,
  `solid-js >=1.9.0` (still optional).

### Tests
- `test/usage-meter.test.ts`: clamp/format/tone/read helpers, row and empty
  state rendering, `trailing` present/absent, `PercentBar` fill counts for
  0/50/100 and label centring, per-cell readable label colour, one-mount slot
  repaint, and the accent resolution order (`accent`, `primary`,
  `hue.accent[500]`, default).

## [0.13.0] - 2026-11-30

### Changed
- Status colours follow the opencode theme instead of fixed Material colours
  (#83). `DEFAULT_STATUS_THEME` and the `ProgressBar` defaults are now the
  opencode default theme (dark): ok `#7fd88f`, warn `#f5a742`, error
  `#e06c75`, busy `#56b6c2`, muted `#808080`, track `#1e1e1e` (was `#4caf50`,
  `#ffb300`, `#ef5350`, `#42a5f5`, `#888`, `#2a2a2a`).

### Added
- `statusThemeFromOpencode(api.theme.current)` maps the active theme onto
  `StatusTheme`: ok → `success`, warn → `warning`, error → `error`,
  busy → `info`, muted → `textMuted`, track → `backgroundElement`; each missing
  token falls back to the default. `toHexColor` converts opentui `RGBA` to hex.
  Exported from `.` and `./tui-components`.
- `StatusTheme.track`: the unfilled part of the progress bar in `StatusPanel` /
  `StatusLine` (light themes no longer get a dark track).

### Tests
- Token mapping, RGBA/hex conversion, per-token fallback, defaults; the track
  colour on both surfaces with a readable label on a light track.

## [0.12.6] - 2026-11-29

### Fixed
- The slot status bridge no longer saturates the TUI during a long progress
  stream (brain #262, all TUIs froze with 20–45 % CPU after #261):
  - **Own plugin only:** `useSlotStatusBridge(renderer, { plugin: "brain" })`
    subscribes to `status/plugin/brain`. The all-plugins wildcard is an explicit
    `{ allPlugins: true }` opt-in; a foreign plugin payload is ignored even on a
    shared transport. Plugins stay independent of each other.
  - **One shared store + subscription:** repeated `useSlotStatusBridge` calls
    with the same filter (home + sidebar) return the same bridge. There is no
    second `BusTui` and no second signal.
  - **Stable rows:** status and row objects keep their identity per plugin;
    fields are getters into per-field signals. `For` sees the same row reference,
    so a progress tick updates the mounted row in place instead of remounting
    the row, its `Spinner` and its `ProgressBar`.
  - **Throttled progress:** progress updates are coalesced to at most one per
    100 ms per plugin (trailing edge keeps the final value).
  - **Coalesced repaint:** `renderer.requestRender()` is scheduled at most once
    per frame (16 ms) instead of twice per bus message.
  - **Single fallback:** when the Go bus is unreachable, one `MemoryBusTui` is
    created and reused; reconnect attempts use capped exponential backoff
    (5 s → 60 s). `useServiceBus` no longer creates a new fallback every 5 s.

### Tests
- Load test: 1000 progress ticks keep status/row identity stable and bound the
  repaints (`<= 12`).
- Filter test: a foreign plugin's status/clear is ignored; the subscription
  channel is the own plugin id, `+` only with `allPlugins: true`.
- Shared-subscription test: home + sidebar get the same bridge and exactly one
  bus connect.
- Fallback test: repeated connect failures create exactly one `MemoryBusTui`
  and retry with bounded backoff.

## [0.12.5] - 2026-11-29

### Changed
- The shared progress element is the `ProgressBar` itself with its centred
  `xx.x%` label inside the bar (the previous brain sidebar look), used by both
  `StatusPanel` and `StatusLine`. The bar is filled with the `StatusPanel` tone
  colour of the row state; the label text is black or white, whichever has the
  higher WCAG contrast on the filled and on the unfilled part — no fixed grey
  label and no green fill.
- `ProgressBar` derives its label colour from the effective fill / track colour
  when `fillFg` / `unfillFg` are omitted.

### Tests
- Both components assert the centred percent label, the tone fill and a
  readable label colour on both bar parts.

## [0.12.4] - 2026-11-29

### Changed
- `StatusPanel` and `StatusLine` now render one shared progress element
  (`StatusProgressView`: `current/total` label + bar) instead of two
  implementations; both use the `StatusPanel` tone colours (state
  `statusColor`, theme override) for the row indicator and the progress fill.

### Unchanged
- Slot safety, the single host Solid runtime and the `StatusPanel` version
  display (the sidebar still omits the version).

### Tests
- Both components render identical progress output and tone colours.

## [0.12.3] - 2026-11-29

### Fixed
- One Solid runtime in the TUI entry: `useServiceBus`, `usePluginStatuses` and
  the slot status bridge now import their primitives through
  `opentui:runtime-module:solid-js`, the same module `tui-components` uses.
  Previously `dist/tui.js` imported plain `solid-js`, so a bridge status update
  never notified a `StatusPanel` / `StatusLine` effect and the panel stayed on
  `No plugin status` (brain #261).
- Build guard: `bun run build` fails when any shipped TUI bundle imports plain
  `solid-js`, or when `dist/tui.js` no longer references the host runtime module.

### Added
- Regression test: a `createSlotStatusBridge` update repaints a mounted
  `StatusPanel` in place when both resolve Solid from the host runtime.

## [0.12.2] - 2026-11-29

### Fixed
- `StatusPanel` / `StatusLine` are slot-safe for the opencode 1.19.6+ TUI slot
  renderer: the `onMount` render-guard claim (which invalidated the slot and
  caused a mount loop — 10,850 mounts in 713 ms in brain) is gone. The
  components have no mount side effects and accept a status accessor, so a
  status change reconciles the rows in place instead of remounting.
- Slot repaint path: `useSlotStatusBridge(api.renderer)` keeps the status signal
  in a renderer-owned component, applies retained bus payloads and calls
  `api.renderer.requestRender()` after each update. `createSlotStatusBridge()`
  is the bus-free core. Hooks in a detached `createRoot` never subscribe, so the
  README now documents mounting via a component and gives a slot example.

### Added
- `reportStatus({ ..., version })`: the plugin version is set once per plugin,
  retained with every later status, and shown by `StatusPanel`
  (`<symbol> <plugin> <version>: <summary>`). `StatusLine` omits it.
- Tests: slot-hosted panel mounts exactly once and repaints on status change,
  several mounting plugins cause no loop, and the version is shown.

## [0.12.1] - 2026-11-28

### Fixed
- `./tui-components` now resolves to compiled `dist/tui-components/index.js`
  plus the `.d.ts` declarations, instead of exporting the raw TypeScript
  source. Consumers no longer type-check library internals, so the `paths`
  override in brain's `tsconfig.tui.json` can be removed.
- Relative imports inside the TUI components use explicit `.js` extensions so
  the emitted declarations also resolve under `nodenext`.

### Added
- `check:tui-consumer` gate: the fixture in `fixtures/tui-components-consumer/`
  imports the subpath from a fresh consumer and runs `tsc --noEmit` without a
  `paths` override.

## [0.12.0] - 2026-11-28

### Added
- `reportStatus({ plugin, state, summary, detail?, progress? })` and `clearStatus(plugin)`
  (`createStatusReporter` for injected bus/logger). States: `ok`, `warn`, `error`, `busy`.
- Retained publishing on `status/plugin/<plugin>` over the plugin bus; in-memory fallback
  with wildcard + retained replay. `detail` goes to the JSONL logger only.
- `StatusPanel` (home: one line per plugin, symbol, summary, optional progress bar) and
  `StatusLine` (sidebar: only warn/error/busy) TUI components.
- `usePluginStatuses` TUI hook; single-render guard for both components; warn/error toast
  once after the TUI attaches.
- `createToast` now also accepts a TUI plugin api (`api.ui.toast`).
