import { type StatusSource, type StatusTheme } from "../status-view.js";
export interface StatusLineProps {
    statuses: StatusSource;
    theme?: StatusTheme;
    width?: number | "auto" | `${number}%`;
}
export declare function StatusLine(props: StatusLineProps): any;
