import {
  For,
  Show,
  createMemo,
  createSignal,
  onMount,
  onCleanup,
} from "opentui:runtime-module:solid-js";
import { jsx, jsxs } from "opentui:runtime-module:%40opentui%2Fsolid%2Fjsx-runtime";
import { ProgressBar } from "./progress-bar";
import { statusPanelGuard } from "../status-guard.js";
import {
  buildStatusRows,
  statusColor,
  statusMutedColor,
  type StatusRow,
  type StatusTheme,
} from "../status-view.js";
import type { PluginStatus } from "../status.js";

export interface StatusPanelProps {
  statuses: PluginStatus[];
  theme?: StatusTheme;
  barWidth?: number;
  width?: number | "auto" | `${number}%`;
  title?: string;
  emptyText?: string;
}

let instanceCounter = 0;

export function StatusPanel(props: StatusPanelProps) {
  const instanceId = `status-panel-${++instanceCounter}-${Math.random()
    .toString(36)
    .slice(2)}`;
  const [active, setActive] = createSignal(false);

  onMount(() => {
    if (statusPanelGuard.claim(instanceId)) setActive(true);
  });
  onCleanup(() => statusPanelGuard.release(instanceId));

  const rows = createMemo(() => buildStatusRows(props.statuses));

  return jsx(Show, {
    get when() {
      return active();
    },
    get children() {
      return jsxs("box", {
        flexDirection: "column",
        get width() {
          return props.width ?? "100%";
        },
        get children() {
          const list = rows();
          const children: any[] = [];

          if (props.title) {
            children.push(
              jsx("text", {
                get children() {
                  return props.title;
                },
              }),
            );
          }

          if (list.length === 0) {
            children.push(
              jsx("text", {
                get fg() {
                  return statusMutedColor(props.theme);
                },
                get children() {
                  return props.emptyText ?? "No plugin status";
                },
              }),
            );
          } else {
            children.push(
              jsx(For, {
                get each() {
                  return list;
                },
                get children() {
                  return (row: StatusRow) =>
                    jsxs("box", {
                      flexDirection: "row",
                      get children() {
                        const items: any[] = [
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
                              return ` ${row.plugin}`;
                            },
                          }),
                          jsx("text", {
                            get children() {
                              return `: ${row.summary}`;
                            },
                          }),
                        ];

                        if (row.progress) {
                          const progress = row.progress;
                          items.push(
                            jsx("text", {
                              get children() {
                                return ` ${progress.label}`;
                              },
                            }),
                            jsx(ProgressBar, {
                              get current() {
                                return progress.current;
                              },
                              get total() {
                                return progress.total;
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
                            }),
                          );
                        }

                        return items;
                      },
                    });
                },
              }),
            );
          }

          return children;
        },
      });
    },
  });
}
