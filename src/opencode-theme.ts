// ---------------------------------------------------------------------------
// opencode theme → StatusTheme. Pure: no solid, no virtual-module, no node imports.
// ---------------------------------------------------------------------------

import { DEFAULT_STATUS_THEME, type StatusTheme } from "./status-view.js";

/**
 * A colour as opencode's `api.theme.current` hands it out: an @opentui `RGBA`
 * (`toInts()` → 0–255 channels) or already a CSS hex string.
 */
export type OpencodeColor = string | { toInts(): [number, number, number, number] | number[] };

/** The subset of `api.theme.current` the status components need. */
export interface OpencodeThemeColors {
  success?: OpencodeColor;
  warning?: OpencodeColor;
  error?: OpencodeColor;
  info?: OpencodeColor;
  textMuted?: OpencodeColor;
  backgroundElement?: OpencodeColor;
}

const hex2 = (n: number) =>
  Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");

/**
 * Theme colour → `#rrggbb`. `ProgressBar` picks its label colour by WCAG
 * contrast from hex strings, so opentui `RGBA` values must be converted.
 * Missing or unreadable colours yield `fallback`.
 */
export function toHexColor(color: OpencodeColor | undefined | null, fallback: string): string {
  if (!color) return fallback;
  // only hex strings: ProgressBar computes label contrast from them
  if (typeof color === "string") return /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(color.trim()) ? color.trim() : fallback;
  try {
    const [r, g, b] = color.toInts();
    if (![r, g, b].every((c) => Number.isFinite(c))) return fallback;
    return `#${hex2(r!)}${hex2(g!)}${hex2(b!)}`;
  } catch {
    return fallback;
  }
}

/**
 * Maps the active opencode theme onto the status colours:
 * ok → success, warn → warning, error → error, busy → info,
 * muted → textMuted, track → backgroundElement.
 * Each missing token falls back to the opencode default theme (dark).
 *
 * ```tsx
 * <StatusPanel statuses={statuses} theme={statusThemeFromOpencode(api.theme.current)} />
 * ```
 */
export function statusThemeFromOpencode(
  theme: OpencodeThemeColors | undefined | null,
): Required<StatusTheme> {
  const d = DEFAULT_STATUS_THEME;
  return {
    ok: toHexColor(theme?.success, d.ok),
    warn: toHexColor(theme?.warning, d.warn),
    error: toHexColor(theme?.error, d.error),
    busy: toHexColor(theme?.info, d.busy),
    muted: toHexColor(theme?.textMuted, d.muted),
    track: toHexColor(theme?.backgroundElement, d.track),
  };
}
