// ---------------------------------------------------------------------------
// opencode theme → StatusTheme. Pure: no solid, no virtual-module, no node imports.
// ---------------------------------------------------------------------------

import { DEFAULT_STATUS_THEME, type StatusTheme } from "./status-view.js";

/**
 * A colour as opencode's `api.theme.current` hands it out: an @opentui `RGBA`
 * (`toInts()` → 0–255 channels) or already a CSS hex string.
 */
export type OpencodeColor = string | { toInts(): [number, number, number, number] | number[] };

/** The subset of the host theme the status and meter components need. */
export interface OpencodeThemeColors {
  // V1 flat tokens (`api.theme.current`) — unchanged.
  success?: OpencodeColor;
  warning?: OpencodeColor;
  error?: OpencodeColor;
  info?: OpencodeColor;
  textMuted?: OpencodeColor;
  backgroundElement?: OpencodeColor;
  /** V1: explicit accent colour. */
  accent?: OpencodeColor;
  /** V1: older themes only carry `primary`; used as the accent fallback. */
  primary?: OpencodeColor;
  // V2 nested tokens (@opencode/theme `ResolvedThemeTokens`, `context.theme`).
  text?: {
    /** V2: base text colour. */
    base?: OpencodeColor;
    /** V2: muted text — the `muted` status colour. */
    muted?: OpencodeColor;
    /** V2: semantic feedback colours, e.g. `text.feedback.success.base`. */
    feedback?: Readonly<
      Partial<Record<"success" | "warning" | "error" | "info", { base?: OpencodeColor }>>
    >;
  };
  /** V2: base border colour — the `track` colour. */
  border?: { base?: OpencodeColor };
  /**
   * V2: hue scales, e.g. `context.theme.hue.accent[500]`.
   * The 500 step is the accent fallback when there is no flat accent colour.
   */
  hue?: { accent?: Readonly<Record<string | number, OpencodeColor>> };
}

const hex2 = (n: number) =>
  Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");

/**
 * Theme colour → `#rrggbb`, or `undefined` when it cannot be represented as
 * hex. The single conversion routine: everything else builds on it.
 */
function hexOf(color: OpencodeColor | undefined | null): string | undefined {
  if (!color) return undefined;
  // only hex strings: ProgressBar computes label contrast from them
  if (typeof color === "string") {
    const value = color.trim();
    return /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value) ? value : undefined;
  }
  try {
    const [r, g, b] = color.toInts();
    if (![r, g, b].every((c) => Number.isFinite(c))) return undefined;
    return `#${hex2(r!)}${hex2(g!)}${hex2(b!)}`;
  } catch {
    return undefined;
  }
}

/**
 * Theme colour → `#rrggbb`. `ProgressBar` picks its label colour by WCAG
 * contrast from hex strings, so opentui `RGBA` values must be converted.
 * Missing or unreadable colours yield `fallback`.
 */
export function toHexColor(color: OpencodeColor | undefined | null, fallback: string): string {
  return hexOf(color) ?? fallback;
}

/**
 * Resolves a fallback chain: the first candidate that converts to hex wins, so
 * an unusable earlier candidate (`"transparent"`, `""`, an RGBA whose
 * `toInts()` throws or yields non-numbers) never masks a valid later one.
 * Exhausting the chain yields `fallback`.
 */
function firstHex(
  fallback: string,
  ...candidates: (OpencodeColor | undefined | null)[]
): string {
  for (const candidate of candidates) {
    const hex = hexOf(candidate);
    if (hex !== undefined) return hex;
  }
  return fallback;
}

/**
 * Maps the active host theme onto the status colours:
 * ok → success, warn → warning, error → error, busy → info,
 * muted → textMuted, track → backgroundElement,
 * accent: opencode `accent` → `primary` → `hue.accent[500]` → default.
 *
 * Each field resolves flat V1 token → nested V2 token → opencode default theme
 * (dark), taking the first candidate that is actually convertible to hex — a
 * token that exists but is unusable (e.g. `"transparent"`) does not stop the
 * chain. So both hosts can be passed as-is: V1 `api.theme.current` and V2
 * `context.theme` share one chain.
 *
 * ```tsx
 * // V1
 * <StatusPanel statuses={statuses} theme={statusThemeFromOpencode(api.theme.current)} />
 * // V2
 * <UsageMeter items={rows()} theme={statusThemeFromOpencode(context.theme)} />
 * ```
 */
export function statusThemeFromOpencode(
  theme: OpencodeThemeColors | undefined | null,
): Required<StatusTheme> {
  const d = DEFAULT_STATUS_THEME;
  const feedback = theme?.text?.feedback;
  return {
    ok: firstHex(d.ok, theme?.success, feedback?.success?.base),
    warn: firstHex(d.warn, theme?.warning, feedback?.warning?.base),
    error: firstHex(d.error, theme?.error, feedback?.error?.base),
    busy: firstHex(d.busy, theme?.info, feedback?.info?.base),
    muted: firstHex(d.muted, theme?.textMuted, theme?.text?.muted),
    track: firstHex(d.track, theme?.backgroundElement, theme?.border?.base),
    accent: firstHex(
      d.accent,
      theme?.accent,
      theme?.primary,
      theme?.hue?.accent?.[500],
      theme?.hue?.accent?.["500"],
    ),
  };
}
