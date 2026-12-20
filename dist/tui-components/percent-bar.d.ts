import { type StatusTheme } from "../status-view.js";
import { type MeterTone } from "../usage-view.js";
export interface PercentBarProps {
    /** Usage in percent, 0–100. */
    percent: number;
    /** Number of cells. Default 10. */
    barWidth?: number;
    /** Defaults to `percentTone(percent)`. */
    tone?: MeterTone;
    theme?: StatusTheme;
    /** Centred percent label across the cells. Default true. */
    showLabel?: boolean;
    /** Expected usage percent 0–100; draws a pace tick. */
    pace?: number;
    /** Tick character for `pace`. Default `│`. */
    paceChar?: string;
    width?: number | "auto" | `${number}%`;
}
/**
 * A fixed-width, single-colour meter bar (`PercentBar`) — unlike `ProgressBar`
 * it is not `current/total` and its fill is a tone colour. Slot-safe: plain
 * getters only, no signals, no mount side effects.
 */
export declare function PercentBar(props: PercentBarProps): any;
