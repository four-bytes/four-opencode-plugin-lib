import { type StatusTheme } from "./status-view.js";
/**
 * A colour as opencode's `api.theme.current` hands it out: an @opentui `RGBA`
 * (`toInts()` → 0–255 channels) or already a CSS hex string.
 */
export type OpencodeColor = string | {
    toInts(): [number, number, number, number] | number[];
};
/** The subset of `api.theme.current` the status components need. */
export interface OpencodeThemeColors {
    success?: OpencodeColor;
    warning?: OpencodeColor;
    error?: OpencodeColor;
    info?: OpencodeColor;
    textMuted?: OpencodeColor;
    backgroundElement?: OpencodeColor;
}
/**
 * Theme colour → `#rrggbb`. `ProgressBar` picks its label colour by WCAG
 * contrast from hex strings, so opentui `RGBA` values must be converted.
 * Missing or unreadable colours yield `fallback`.
 */
export declare function toHexColor(color: OpencodeColor | undefined | null, fallback: string): string;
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
export declare function statusThemeFromOpencode(theme: OpencodeThemeColors | undefined | null): Required<StatusTheme>;
