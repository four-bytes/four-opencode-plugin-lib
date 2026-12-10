import { type StatusSource, type StatusTheme } from "../status-view.js";
export interface StatusPanelProps {
    statuses: StatusSource;
    theme?: StatusTheme;
    barWidth?: number;
    width?: number | "auto" | `${number}%`;
    title?: string;
    emptyText?: string;
    /**
     * `center` (default): the panel is centred as one block, the rows inside it
     * stay left-aligned so several plugins stack consistently (#96).
     * `start`: left-aligned, the previous behaviour.
     */
    align?: "center" | "start";
}
export declare function StatusPanel(props: StatusPanelProps): any;
