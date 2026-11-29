import { type StatusRowProgress, type StatusTheme } from "../status-view.js";
import type { PluginStatusState } from "../status.js";
export interface StatusProgressViewProps {
    state: PluginStatusState;
    progress: StatusRowProgress;
    theme?: StatusTheme;
    barWidth?: number;
}
/** Shared progress element: `current/total` label + bar, tinted with the row's state colour. */
export declare function StatusProgressView(props: StatusProgressViewProps): any;
