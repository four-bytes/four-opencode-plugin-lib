import {
  For,
  Show,
  createMemo,
  jsx,
  jsxs,
} from "../opentui-runtime.js";
import { ProgressBar } from "./progress-bar.js";
import {
  buildStatusRows,
  readStatuses,
  statusColor,
  statusMutedColor,
  type StatusRow,
  type StatusSource,
  type StatusTheme,
} from "../status-view.js";

export interface StatusPanelProps {
  statuses: StatusSource;
  theme?: StatusTheme;
  barWidth?: number;
  width?: number | "auto" | `${number}%`;
  title?: string;
  emptyText?: string;
}

export function StatusPanel(props: StatusPanelProps) {
  // Slot-safe: no onMount and no signal write. Claiming a render guard from
  // onMount invalidated the slot in opencode 1.19.6 and caused a mount loop.
  // The rows memo is the only reactive read, so a status change reconciles the
  // rows in place instead of remounting the panel.
  const rows = createMemo(() => buildStatusRows(readStatuses(props.statuses)));

  return jsxs("box", {
    flexDirection: "column",
    get width() {
      return props.width ?? "100%";
    },
    get children() {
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

      // Keep rows() reads inside Show/For getters so a status change only
      // reconciles the rows instead of rebuilding the whole panel.
      children.push(
        jsx(Show, {
          get when() {
            return rows().length === 0;
          },
          get children() {
            return jsx("text", {
              get fg() {
                return statusMutedColor(props.theme);
              },
              get children() {
                return props.emptyText ?? "No plugin status";
              },
            });
          },
        }),
        jsx(For, {
          get each() {
            return rows();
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
                        return ` ${row.plugin}${
                          row.version ? ` ${row.version}` : ""
                        }`;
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
                        // Match the row symbol colour instead of the default green.
                        get fillBg() {
                          return statusColor(row.state, props.theme);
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

      return children;
    },
  });
}
