// ---------------------------------------------------------------------------
// Pure status view model — shared by TUI components and tests.
// No solid imports, no virtual-module imports, no node imports.
// ---------------------------------------------------------------------------

import type {
  PluginStatus,
  PluginStatusState,
  StatusProgress,
} from "./status.js";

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
}

export const DEFAULT_STATUS_THEME: Required<StatusTheme> = {
  ok: "#4caf50",
  warn: "#ffb300",
  error: "#ef5350",
  busy: "#42a5f5",
  muted: "#888",
};

export function statusColor(
  state: PluginStatusState,
  theme?: StatusTheme,
): string {
  return theme?.[state] ?? DEFAULT_STATUS_THEME[state];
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

export function sortStatuses(statuses: PluginStatus[]): PluginStatus[] {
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
  progress?: StatusRowProgress;
}

export function buildStatusRow(status: PluginStatus): StatusRow {
  const row: StatusRow = {
    plugin: status.plugin,
    state: status.state,
    symbol: statusSymbol(status.state),
    summary: status.summary,
  };
  if (hasProgress(status.progress)) {
    row.progress = {
      current: status.progress.current,
      total: status.progress.total,
      label: formatProgress(status.progress),
    };
  }
  return row;
}

export function buildStatusRows(
  statuses: PluginStatus[],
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
  return `${row.symbol} ${row.plugin}: ${row.summary}${progress}`;
}
