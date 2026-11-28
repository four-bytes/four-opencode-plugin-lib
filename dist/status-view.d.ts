import type { PluginStatus, PluginStatusState, StatusProgress } from "./status.js";
export declare const STATUS_SYMBOLS: Record<PluginStatusState, string>;
export declare function statusSymbol(state: PluginStatusState): string;
export interface StatusTheme {
    ok?: string;
    warn?: string;
    error?: string;
    busy?: string;
    muted?: string;
}
export declare const DEFAULT_STATUS_THEME: Required<StatusTheme>;
export declare function statusColor(state: PluginStatusState, theme?: StatusTheme): string;
export declare function statusMutedColor(theme?: StatusTheme): string;
export declare function hasProgress(progress?: StatusProgress): progress is StatusProgress;
export declare function formatProgress(progress: StatusProgress): string;
export declare function isStatusLineVisible(state: PluginStatusState): boolean;
export declare function compareStatuses(a: PluginStatus, b: PluginStatus): number;
export declare function sortStatuses(statuses: PluginStatus[]): PluginStatus[];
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
export declare function buildStatusRow(status: PluginStatus): StatusRow;
export declare function buildStatusRows(statuses: PluginStatus[], opts?: {
    lineOnly?: boolean;
}): StatusRow[];
export declare function renderStatusRowText(row: StatusRow): string;
