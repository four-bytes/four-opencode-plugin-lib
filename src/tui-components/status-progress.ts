import { createMemo, jsx, jsxs } from "../opentui-runtime.js";
import { ProgressBar } from "./progress-bar.js";
import { statusColor, type StatusRowProgress, type StatusTheme } from "../status-view.js";
import type { PluginStatusState } from "../status.js";

export interface StatusProgressViewProps {
  state: PluginStatusState;
  progress: StatusRowProgress;
  theme?: StatusTheme;
  barWidth?: number;
}

/** Shared progress element: `current/total` label + bar, tinted with the row's state colour. */
export function StatusProgressView(props: StatusProgressViewProps) {
  const label = createMemo(() => ` ${props.progress.label}`);
  const fillBg = createMemo(() => statusColor(props.state, props.theme));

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
          get showLabel() {
            return false;
          },
          get fillBg() {
            return fillBg();
          },
        }),
      ];
    },
  });
}
