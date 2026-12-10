import { createMemo, jsx, jsxs } from "../opentui-runtime.js";
import { ProgressBar } from "./progress-bar.js";
import { statusColor, statusTrackColor, type StatusRowProgress, type StatusTheme } from "../status-view.js";
import type { PluginStatusState } from "../status.js";

export interface StatusProgressViewProps {
  state: PluginStatusState;
  progress: StatusRowProgress;
  theme?: StatusTheme;
  barWidth?: number;
}

/**
 * The one shared progress element: the `ProgressBar` with its centred
 * `xx.x%` label inside the bar, filled with the row's state tone colour.
 * The count label stays in front of it where it fits.
 */
export function StatusProgressView(props: StatusProgressViewProps) {
  // Trailing space: keeps the count off the bar (#96).
  const label = createMemo(() => ` ${props.progress.label} `);
  const fillBg = createMemo(() => statusColor(props.state, props.theme));
  const unfillBg = createMemo(() => statusTrackColor(props.theme));

  return jsxs("box", {
    flexDirection: "row",
    get children() {
      return [
        jsx("text", {
          get children() {
            return label();
          },
        }),
        jsx(ProgressBar, {
          get current() {
            return props.progress.current;
          },
          get total() {
            return props.progress.total;
          },
          get width() {
            return "auto";
          },
          get barWidth() {
            return props.barWidth ?? 10;
          },
          // Suppress only the bar's own `current/total` prefix: the count
          // already sits in front of the bar, the centred percentage stays.
          get showLabel() {
            return false;
          },
          get fillBg() {
            return fillBg();
          },
          get unfillBg() {
            return unfillBg();
          },
        }),
      ];
    },
  });
}
