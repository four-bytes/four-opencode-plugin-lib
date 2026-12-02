// ---------------------------------------------------------------------------
// Pure status view model — shared by TUI components and tests.
// No solid imports, no virtual-module imports, no node imports.
// ---------------------------------------------------------------------------

import type {
  PluginStatus,
  PluginStatusState,
  StatusProgress,
} from "./status.js";

/**
 * A plain array is a one-shot snapshot. An accessor (a signal, or the `statuses`
 * accessor returned by `useSlotStatusBridge`) is read inside the component's
 * memo, so updates reconcile in place and repaint a TUI slot.
 */
export type StatusSource =
  | readonly PluginStatus[]
  | (() => readonly PluginStatus[]);

export function readStatuses(source: StatusSource): readonly PluginStatus[] {
  return typeof source === "function" ? source() : source;
}

export const STATUS_SYMBOLS: Record<PluginStatusState, string> = {
  ok: "✓",
  warn: "⚠",
  error: "✗",
  busy: "⟳",
};

export function statusSymbol(state: PluginStatusState): string {
  return STATUS_SYMBOLS[state];
}

export interface StatusTheme {
  ok?: string;
  warn?: string;
  error?: string;
  busy?: string;
  muted?: string;
  /** Unfilled part of the progress bar. */
  track?: string;
  /** Highlight colour for headings (e.g. a meter title). */
  accent?: string;
}

/**
 * The opencode default theme ("opencode", dark) — used when a consumer passes
 * no theme. Pass `statusThemeFromOpencode(...)` to follow the active theme
 * instead (V1 `api.theme.current`, V2 `context.theme`). Token mapping:
 * ok → success, warn → warning, error → error, busy → info, muted → textMuted,
 * track → backgroundElement, accent: opencode `accent` → `primary` →
 * `hue.accent[500]` → default — one chain for both hosts.
 */
export const DEFAULT_STATUS_THEME: Required<StatusTheme> = {
  ok: "#7fd88f",
  warn: "#f5a742",
  error: "#e06c75",
  busy: "#56b6c2",
  muted: "#808080",
  track: "#1e1e1e",
  accent: "#8caaee",
};

export function statusColor(
  state: PluginStatusState,
  theme?: StatusTheme,
): string {
  return theme?.[state] ?? DEFAULT_STATUS_THEME[state];
}

export function statusTrackColor(theme?: StatusTheme): string {
  return theme?.track ?? DEFAULT_STATUS_THEME.track;
}

export function statusMutedColor(theme?: StatusTheme): string {
  return theme?.muted ?? DEFAULT_STATUS_THEME.muted;
}

export function hasProgress(
  progress?: StatusProgress,
): progress is StatusProgress {
  return (
    !!progress &&
    Number.isFinite(progress.current) &&
    Number.isFinite(progress.total) &&
    progress.total > 0
  );
}

export function formatProgress(progress: StatusProgress): string {
  return `${String(progress.current)}/${String(progress.total)}`;
}

export function isStatusLineVisible(state: PluginStatusState): boolean {
  return state !== "ok";
}

const SEVERITY: Record<PluginStatusState, number> = {
  busy: 0,
  error: 1,
  warn: 2,
  ok: 3,
};

export function compareStatuses(a: PluginStatus, b: PluginStatus): number {
  const bySeverity = SEVERITY[a.state] - SEVERITY[b.state];
  if (bySeverity !== 0) return bySeverity;
  if (a.plugin < b.plugin) return -1;
  if (a.plugin > b.plugin) return 1;
  return 0;
}

export function sortStatuses(
  statuses: readonly PluginStatus[],
): PluginStatus[] {
  return [...statuses].sort(compareStatuses);
}

export interface StatusRowProgress {
  current: number;
  total: number;
  label: string;
}

export interface StatusRow {
  plugin: string;
  state: PluginStatusState;
  symbol: string;
  summary: string;
  version?: string;
  progress?: StatusRowProgress;
}

// One stable row per status object. The fields are getters into the status
// (which in the TUI is itself signal-backed), so a progress tick updates the
// mounted row in place. `For` sees the same row reference and never remounts
// the row, its Spinner or its ProgressBar.
const ROW_CACHE = new WeakMap<PluginStatus, StatusRow>();

export function buildStatusRow(status: PluginStatus): StatusRow {
  const cached = ROW_CACHE.get(status);
  if (cached) return cached;

  const row: StatusRow = {
    get plugin() {
      return status.plugin;
    },
    get state() {
      return status.state;
    },
    get symbol() {
      return statusSymbol(status.state);
    },
    get summary() {
      return status.summary;
    },
    get version() {
      return status.version;
    },
    get progress() {
      const progress = status.progress;
      if (!hasProgress(progress)) return undefined;
      return {
        current: progress.current,
        total: progress.total,
        label: formatProgress(progress),
      };
    },
  };

  ROW_CACHE.set(status, row);
  return row;
}

export function buildStatusRows(
  statuses: readonly PluginStatus[],
  opts?: { lineOnly?: boolean },
): StatusRow[] {
  let rows = sortStatuses(statuses).map(buildStatusRow);
  if (opts?.lineOnly) {
    rows = rows.filter((row) => isStatusLineVisible(row.state));
  }
  return rows;
}

export function renderStatusRowText(row: StatusRow): string {
  const progress = row.progress ? ` ${row.progress.label}` : "";
  const version = row.version ? ` ${row.version}` : "";
  return `${row.symbol} ${row.plugin}${version}: ${row.summary}${progress}`;
}
