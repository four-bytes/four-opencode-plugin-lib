import { type StatusTheme } from "../status-view.js";
import type { PluginStatus } from "../status.js";
export interface StatusLineProps {
    statuses: PluginStatus[];
    theme?: StatusTheme;
    width?: number | "auto" | `${number}%`;
}
export declare function StatusLine(props: StatusLineProps): any;
