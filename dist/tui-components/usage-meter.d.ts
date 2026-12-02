import { type StatusTheme } from "../status-view.js";
import { type MeterSource, type MeterTone } from "../usage-view.js";
export interface UsageMeterProps {
    items: MeterSource;
    /** Bold heading, coloured with the theme accent. */
    title?: string;
    /** Right side of the header row, e.g. "extra usage". */
    status?: string;
    /** Default "muted". */
    statusTone?: "muted" | MeterTone;
    theme?: StatusTheme;
    barWidth?: number;
    labelWidth?: number;
    width?: number | "auto" | `${number}%`;
    emptyText?: string;
}
/**
 * A compact usage panel: one `MeterRow` per item, an optional header
 * (`title` left, `status` right) and an empty state.
 *
 * Slot-safe: no `onMount`, no signal writes. `items` is read inside the memo
 * only — an accessor reconciles the rows in place instead of remounting the
 * panel (the `StatusPanel` reasoning).
 */
export declare function UsageMeter(props: UsageMeterProps): any;
