// ---------------------------------------------------------------------------
// Pure usage/meter view model — shared by the meter components and tests.
// No solid imports, no virtual-module imports, no node imports.
// ---------------------------------------------------------------------------

import { statusColor, type StatusTheme } from "./status-view.js";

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

export function readMeterItems(source: MeterSource): readonly MeterItem[] {
  return typeof source === "function" ? source() : source;
}

/** Clamps to `0..100`; non-finite input (NaN, ±Infinity) becomes `0`. */
export function clampPercent(p: number): number {
  if (!Number.isFinite(p)) return 0;
  return Math.max(0, Math.min(100, p));
}

/**
 * Display value: whole percent. A meter that is not used up never renders
 * `100` — same rule as go-meter's `displayPercent` (`99.6` → `99`).
 */
export function formatPercent(p: number): string {
  const clamped = clampPercent(p);
  const rounded = Math.round(clamped);
  return String(rounded === 100 && clamped < 100 ? 99 : rounded);
}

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

export function percentTone(
  percent: number,
  opts?: PercentToneOptions,
): MeterTone {
  // Clamp first: `clampPercent` maps non-finite input to 0, and the tone must
  // agree with what the bar and label show (Infinity used to read "error" on a
  // `0%` bar).
  const value = clampPercent(percent);
  const warnAt = opts?.warnAt ?? 80;
  const criticalAt = opts?.criticalAt ?? 100;
  if (value >= criticalAt) return opts?.extraUsage ? "warn" : "error";
  if (value >= warnAt) return "warn";
  return "ok";
}

/**
 * Expected usage share for a window that resets at `resetsAt`: the percent
 * that would be spent if usage were spread evenly over `windowMs`.
 * Returns `undefined` for a missing/invalid date, `windowMs` or `now`.
 */
export function paceFromWindow(
  resetsAt: string | Date | null | undefined,
  windowMs: number,
  now = Date.now(),
): number | undefined {
  if (!Number.isFinite(windowMs) || windowMs <= 0) return undefined;
  if (!Number.isFinite(now)) return undefined;
  const resetMs =
    resetsAt instanceof Date
      ? resetsAt.getTime()
      : typeof resetsAt === "string" && resetsAt.trim() !== ""
        ? Date.parse(resetsAt)
        : Number.NaN;
  if (!Number.isFinite(resetMs)) return undefined;
  const remaining = resetMs - now;
  return clampPercent(100 * (1 - remaining / windowMs));
}

/** Theme colour for a meter tone, falling back to the default theme. */
export function meterColor(tone: MeterTone, theme?: StatusTheme): string {
  return statusColor(tone, theme);
}
