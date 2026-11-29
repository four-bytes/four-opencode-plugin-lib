import { type StatusRowProgress, type StatusTheme } from "../status-view.js";
import type { PluginStatusState } from "../status.js";
export interface StatusProgressViewProps {
    state: PluginStatusState;
    progress: StatusRowProgress;
    theme?: StatusTheme;
    barWidth?: number;
}
/**
 * The one shared progress element: the `ProgressBar` with its centred
 * `xx.x%` label inside the bar, filled with the row's state tone colour.
 * The count label stays in front of it where it fits.
 */
export declare function StatusProgressView(props: StatusProgressViewProps): any;
