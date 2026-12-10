import {
  For,
  Show,
  createMemo,
  jsx,
  jsxs,
} from "../opentui-runtime.js";
import { StatusProgressView } from "./status-progress.js";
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
  /**
   * `center` (default): the panel is centred as one block, the rows inside it
   * stay left-aligned so several plugins stack consistently (#96).
   * `start`: left-aligned, the previous behaviour.
   */
  align?: "center" | "start";
}

export function StatusPanel(props: StatusPanelProps) {
  // Slot-safe: no onMount and no signal write. Claiming a render guard from
  // onMount invalidated the slot in opencode 1.19.6 and caused a mount loop.
  // The rows memo is the only reactive read, so a status change reconciles the
  // rows in place instead of remounting the panel.
  const rows = createMemo(() => buildStatusRows(readStatuses(props.statuses)));
  // Cheap string only — `rows()` must stay read inside the `Show` getter.
  const emptyLabel = createMemo(() => props.emptyText ?? "No plugin status");

  // Outer box spans the slot and centres; the inner column sizes to its rows,
  // so the block is centred while the rows inside it line up on the left.
  return jsx("box", {
    flexDirection: "column",
    get width() {
      return props.width ?? "100%";
    },
    get alignItems() {
      return props.align === "start" ? "flex-start" : "center";
    },
    get children() {
      return jsxs("box", {
        flexDirection: "column",
        // Rows stay left-aligned inside the centred block; under
        // `align: "start"` the column keeps the full width as before (#96).
        alignItems: "flex-start",
        get width() {
          return props.align === "start" ? "100%" : undefined;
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
                // An empty label must not emit a `<text>` at all: the host
                // renderer cannot render an empty text node and kills the slot
                // (#91).
                return rows().length === 0 && emptyLabel().length > 0;
              },
              get children() {
                return jsx("text", {
                  get fg() {
                    return statusMutedColor(props.theme);
                  },
                  get children() {
                    return emptyLabel();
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

                      // Reactive `Show` + getter props: the progress view mounts
                      // once and updates in place on every throttled tick.
                      items.push(
                        jsx(Show, {
                          get when() {
                            return row.progress;
                          },
                          get children() {
                            return jsx(StatusProgressView, {
                              get state() {
                                return row.state;
                              },
                              get progress() {
                                return row.progress!;
                              },
                              get theme() {
                                return props.theme;
                              },
                              get barWidth() {
                                return props.barWidth ?? 10;
                              },
                            });
                          },
                        }),
                      );

                      return items;
                    },
                  });
              },
            }),
          );

          return children;
        },
      });
    },
  });
}
