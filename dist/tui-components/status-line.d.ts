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
    /** Shown instead of the status' `plugin` id on row 1, e.g. `Brain` (#96). */
    label?: string;
    /**
     * Muted text shown after `label` when no `warn` / `error` / `busy` status is
     * visible, e.g. `🧠 1.12.3` — an identity row instead of nothing, so a
     * consumer needs no own reactive switch between header and status (#96).
     * Empty or unset: the line renders nothing when idle, as before.
     */
    idleText?: string;
    /** Colour of `label` (e.g. the host's base text token); bold either way. */
    labelColor?: string | object;
}
export declare function StatusLine(props: StatusLineProps): any;
