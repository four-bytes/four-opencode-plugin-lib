import { type StatusTheme } from "../status-view.js";
import type { MeterItem } from "../usage-view.js";
export interface MeterRowProps {
    item: MeterItem;
    barWidth?: number;
    /** Label column width, padded with `padEnd`. Default 3. */
    labelWidth?: number;
    theme?: StatusTheme;
    /** Passed to `PercentBar` as `showLabel`. */
    showPercent?: boolean;
}
/**
 * One meter row: `<label> <PercentBar>` on the left, the item's `trailing`
 * text (e.g. the reset time) on the right. Slot-safe: getters only.
 */
export declare function MeterRow(props: MeterRowProps): any;
