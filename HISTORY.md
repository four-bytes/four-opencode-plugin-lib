# Change History

Entries from 0.12.0 onwards. Earlier releases are documented in the git history.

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
