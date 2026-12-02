import { type StatusTheme } from "./status-view.js";
/**
 * A colour as opencode's `api.theme.current` hands it out: an @opentui `RGBA`
 * (`toInts()` → 0–255 channels) or already a CSS hex string.
 */
export type OpencodeColor = string | {
    toInts(): [number, number, number, number] | number[];
};
/** The subset of the host theme the status and meter components need. */
export interface OpencodeThemeColors {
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
    text?: {
        /** V2: base text colour. */
        base?: OpencodeColor;
        /** V2: muted text — the `muted` status colour. */
        muted?: OpencodeColor;
        /** V2: semantic feedback colours, e.g. `text.feedback.success.base`. */
        feedback?: Readonly<Partial<Record<"success" | "warning" | "error" | "info", {
            base?: OpencodeColor;
        }>>>;
    };
    /** V2: base border colour — the `track` colour. */
    border?: {
        base?: OpencodeColor;
    };
    /**
     * V2: hue scales, e.g. `context.theme.hue.accent[500]`.
     * The 500 step is the accent fallback when there is no flat accent colour.
     */
    hue?: {
        accent?: Readonly<Record<string | number, OpencodeColor>>;
    };
}
/**
 * Theme colour → `#rrggbb`. `ProgressBar` picks its label colour by WCAG
 * contrast from hex strings, so opentui `RGBA` values must be converted.
 * Missing or unreadable colours yield `fallback`.
 */
export declare function toHexColor(color: OpencodeColor | undefined | null, fallback: string): string;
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
export declare function statusThemeFromOpencode(theme: OpencodeThemeColors | undefined | null): Required<StatusTheme>;
