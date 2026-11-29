import { type StatusSource, type StatusTheme } from "../status-view.js";
export interface StatusPanelProps {
    statuses: StatusSource;
    theme?: StatusTheme;
    barWidth?: number;
    width?: number | "auto" | `${number}%`;
    title?: string;
    emptyText?: string;
}
export declare function StatusPanel(props: StatusPanelProps): any;
