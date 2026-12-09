import { type StatusSource, type StatusTheme } from "../status-view.js";
export interface StatusLineProps {
    statuses: StatusSource;
    theme?: StatusTheme;
    barWidth?: number;
    width?: number | "auto" | `${number}%`;
    /**
     * `stacked` (default): row 1 = symbol + plugin + progress bar, row 2 = the
     * summary on its own full-width line, so a long summary never pushes the
     * bar onto a second line in a narrow sidebar (#96).
     * `inline`: the previous single row `symbol plugin: summary [bar]`.
     * Read once per row when it mounts — a static config prop, not reactive.
     */
    layout?: "stacked" | "inline";
}
export declare function StatusLine(props: StatusLineProps): any;
