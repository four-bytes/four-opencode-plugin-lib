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

### TUI: `usePluginStatuses` + `StatusPanel` / `StatusLine`

```tsx
import { usePluginStatuses } from "@four-bytes/opencode-plugin-lib/tui";
import { StatusPanel, StatusLine } from "@four-bytes/opencode-plugin-lib/tui-components";
import { createToast } from "@four-bytes/opencode-plugin-lib";

const tui = (api) => {
  const toast = createToast(api, "Status");
  const statuses = usePluginStatuses({ toast }); // warn/error toast once
  api.slots.register({
    slots: {
      home_bottom: () => <StatusPanel statuses={statuses()} />,
      sidebar_content: () => <StatusLine statuses={statuses()} />,
    },
  });
};
```

- `StatusPanel`: one line per plugin — `<symbol> <plugin>: <summary>` with `✓` ok,
  `⚠` warn, `✗` error, `⟳` busy, plus an optional progress label and bar.
- `StatusLine`: sidebar variant, same format (including the progress label) but only
  `warn` / `error` / `busy`.
- Only one mounted `StatusPanel` and one mounted `StatusLine` render — each has its own
  global render guard (a denied instance re-claims when the owner unmounts).
- `warn` / `error` statuses toast once per distinct `plugin + state + summary`. An `ok`
  status (or `clearStatus`) forgets them, so a later failure with the same summary
  toasts again; `ok` / `busy` never toast.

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
