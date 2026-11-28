# Change History

Entries from 0.12.0 onwards. Earlier releases are documented in the git history.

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
