import {
  For,
  Show,
  createMemo,
  createSignal,
  onMount,
  onCleanup,
} from "opentui:runtime-module:solid-js";
import { jsx, jsxs } from "opentui:runtime-module:%40opentui%2Fsolid%2Fjsx-runtime";
import { statusLineGuard } from "../status-guard.js";
import {
  buildStatusRows,
  statusColor,
  type StatusRow,
  type StatusTheme,
} from "../status-view.js";
import type { PluginStatus } from "../status.js";

export interface StatusLineProps {
  statuses: PluginStatus[];
  theme?: StatusTheme;
  width?: number | "auto" | `${number}%`;
}

let instanceCounter = 0;

export function StatusLine(props: StatusLineProps) {
  const instanceId = `status-line-${++instanceCounter}-${Math.random()
    .toString(36)
    .slice(2)}`;
  const [active, setActive] = createSignal(false);

  onMount(() => {
    if (statusLineGuard.claim(instanceId)) setActive(true);
  });
  onCleanup(() => statusLineGuard.release(instanceId));

  const rows = createMemo(() =>
    buildStatusRows(props.statuses, { lineOnly: true }),
  );

  return jsx(Show, {
    get when() {
      return active() && rows().length > 0;
    },
    get children() {
      return jsx("box", {
        flexDirection: "column",
        get width() {
          return props.width ?? "100%";
        },
        get children() {
          return jsx(For, {
            get each() {
              return rows();
            },
            get children() {
              return (row: StatusRow) =>
                jsxs("box", {
                  flexDirection: "row",
                  get children() {
                    return [
                      jsx("text", {
                        get fg() {
                          return statusColor(row.state, props.theme);
                        },
                        get children() {
                          return row.symbol;
                        },
                      }),
                      jsx("text", {
                        get children() {
                          return ` ${row.plugin}: ${row.summary}`;
                        },
                      }),
                    ];
                  },
                });
            },
          });
        },
      });
    },
  });
}
