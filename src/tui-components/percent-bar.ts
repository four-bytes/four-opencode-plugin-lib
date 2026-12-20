import { For, jsx } from "../opentui-runtime.js";
import { statusTrackColor, type StatusTheme } from "../status-view.js";
import {
  clampPercent,
  formatPercent,
  meterColor,
  percentTone,
  type MeterTone,
} from "../usage-view.js";
import { centerText, readableTextColor } from "./progress-bar.js";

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
export function PercentBar(props: PercentBarProps) {
  const barWidth = () => props.barWidth ?? 10;
  const percent = () => clampPercent(props.percent);
  // Below 100 % the bar never fills every cell: `99.6` renders the label `99`,
  // so the last cell must stay track-coloured. Only `percent >= 100` is full.
  const filled = () => {
    const value = percent();
    const cells = Math.round((value / 100) * barWidth());
    return value >= 100 ? barWidth() : Math.min(cells, barWidth() - 1);
  };
  const fillBg = () => meterColor(props.tone ?? percentTone(percent()), props.theme);
  const trackBg = () => statusTrackColor(props.theme);
  const fillFg = () => readableTextColor(fillBg());
  const trackFg = () => readableTextColor(trackBg());
  const label = () => (props.showLabel === false ? "" : formatPercent(percent()));
  const paceIndex = () => {
    const pace = props.pace;
    const width = barWidth();
    if (pace === undefined || !Number.isFinite(pace) || width <= 0) return -1;
    const cell = Math.round((pace / 100) * width);
    return Math.max(0, Math.min(width - 1, cell));
  };
  const cells = () => {
    const chars = Array.from(centerText(label(), barWidth()));
    const index = paceIndex();
    // The tick never overwrites a label digit: only a space is replaced.
    if (index >= 0 && chars[index] === " ") {
      chars[index] = props.paceChar ?? "│";
    }
    return chars;
  };

  return jsx("box", {
    flexDirection: "row",
    get width() {
      return props.width ?? "auto";
    },
    get children() {
      // Getter `each`: a percent change reconciles the cells instead of
      // remounting the bar.
      return jsx(For, {
        get each() {
          return cells();
        },
        get children() {
          return (char: string, i: () => number) =>
            jsx("box", {
              get backgroundColor() {
                return i() < filled() ? fillBg() : trackBg();
              },
              get children() {
                return [
                  jsx("text", {
                    get fg() {
                      return i() < filled() ? fillFg() : trackFg();
                    },
                    get children() {
                      return char;
                    },
                  }),
                ];
              },
            });
        },
      });
    },
  });
}
