import { type StatusTheme } from "./status-view.js";
/** Tone of a meter row: same token names as the status colours. */
export type MeterTone = "ok" | "warn" | "error";
export interface MeterItem {
    label: string;
    /** Usage in percent, 0–100 (unrounded). */
    percent: number;
    /** Overrides the tone derived from `percent`. */
    tone?: MeterTone;
    /** Right-aligned text, e.g. the reset time. */
    trailing?: string;
}
/**
 * A plain array is a one-shot snapshot. An accessor (a signal) is read inside
 * the component's memo, so updates reconcile in place and repaint a TUI slot.
 */
export type MeterSource = readonly MeterItem[] | (() => readonly MeterItem[]);
export declare function readMeterItems(source: MeterSource): readonly MeterItem[];
/** Clamps to `0..100`; non-finite input (NaN, ±Infinity) becomes `0`. */
export declare function clampPercent(p: number): number;
/**
 * Display value: whole percent. A meter that is not used up never renders
 * `100` — same rule as go-meter's `displayPercent` (`99.6` → `99`).
 */
export declare function formatPercent(p: number): string;
export interface PercentToneOptions {
    /** Percent at or above which the tone becomes `warn`. Default 80. */
    warnAt?: number;
    /** Percent at or above which the tone becomes `error`. Default 100. */
    criticalAt?: number;
    /**
     * The account keeps working past its limit (billed as extra usage), so a
     * used-up meter warns instead of erroring.
     */
    extraUsage?: boolean;
}
export declare function percentTone(percent: number, opts?: PercentToneOptions): MeterTone;
/**
 * Expected usage share for a window that resets at `resetsAt`: the percent
 * that would be spent if usage were spread evenly over `windowMs`.
 * Returns `undefined` for a missing/invalid date, `windowMs` or `now`.
 */
export declare function paceFromWindow(resetsAt: string | Date | null | undefined, windowMs: number, now?: number): number | undefined;
/** Theme colour for a meter tone, falling back to the default theme. */
export declare function meterColor(tone: MeterTone, theme?: StatusTheme): string;
