import { Show, jsx, jsxs } from "../opentui-runtime.js";
import { statusMutedColor, type StatusTheme } from "../status-view.js";
import type { MeterItem } from "../usage-view.js";
import { PercentBar } from "./percent-bar.js";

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
export function MeterRow(props: MeterRowProps) {
  return jsxs("box", {
    flexDirection: "row",
    justifyContent: "space-between",
    get children() {
      return [
        jsxs("box", {
          flexDirection: "row",
          get children() {
            return [
              jsx("text", {
                get children() {
                  return props.item.label.padEnd(props.labelWidth ?? 3);
                },
              }),
              jsx(PercentBar, {
                get percent() {
                  return props.item.percent;
                },
                get barWidth() {
                  return props.barWidth ?? 10;
                },
                get tone() {
                  return props.item.tone;
                },
                get theme() {
                  return props.theme;
                },
                get showLabel() {
                  return props.showPercent;
                },
              }),
            ];
          },
        }),
        jsx(Show, {
          get when() {
            return props.item.trailing;
          },
          get children() {
            return jsx("text", {
              get fg() {
                return statusMutedColor(props.theme);
              },
              get children() {
                return props.item.trailing;
              },
            });
          },
        }),
      ];
    },
  });
}
