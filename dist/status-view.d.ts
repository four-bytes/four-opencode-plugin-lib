import type { PluginStatus, PluginStatusState, StatusProgress } from "./status.js";
/**
 * A plain array is a one-shot snapshot. An accessor (a signal, or the `statuses`
 * accessor returned by `useSlotStatusBridge`) is read inside the component's
 * memo, so updates reconcile in place and repaint a TUI slot.
 */
export type StatusSource = readonly PluginStatus[] | (() => readonly PluginStatus[]);
export declare function readStatuses(source: StatusSource): readonly PluginStatus[];
export declare const STATUS_SYMBOLS: Record<PluginStatusState, string>;
export declare function statusSymbol(state: PluginStatusState): string;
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
export declare const DEFAULT_STATUS_THEME: Required<StatusTheme>;
export declare function statusColor(state: PluginStatusState, theme?: StatusTheme): string;
export declare function statusTrackColor(theme?: StatusTheme): string;
export declare function statusMutedColor(theme?: StatusTheme): string;
export declare function hasProgress(progress?: StatusProgress): progress is StatusProgress;
export declare function formatProgress(progress: StatusProgress): string;
export declare function isStatusLineVisible(state: PluginStatusState): boolean;
export declare function compareStatuses(a: PluginStatus, b: PluginStatus): number;
export declare function sortStatuses(statuses: readonly PluginStatus[]): PluginStatus[];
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
export declare function buildStatusRow(status: PluginStatus): StatusRow;
export declare function buildStatusRows(statuses: readonly PluginStatus[], opts?: {
    lineOnly?: boolean;
}): StatusRow[];
export declare function renderStatusRowText(row: StatusRow): string;
