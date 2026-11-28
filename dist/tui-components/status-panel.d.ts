import { type StatusTheme } from "../status-view.js";
import type { PluginStatus } from "../status.js";
export interface StatusPanelProps {
    statuses: PluginStatus[];
    theme?: StatusTheme;
    barWidth?: number;
    width?: number | "auto" | `${number}%`;
    title?: string;
    emptyText?: string;
}
export declare function StatusPanel(props: StatusPanelProps): any;
