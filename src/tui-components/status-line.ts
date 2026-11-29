import {
  For,
  Show,
  createMemo,
  jsx,
  jsxs,
} from "../opentui-runtime.js";
import {
  buildStatusRows,
  readStatuses,
  statusColor,
  type StatusRow,
  type StatusSource,
  type StatusTheme,
} from "../status-view.js";

export interface StatusLineProps {
  statuses: StatusSource;
  theme?: StatusTheme;
  width?: number | "auto" | `${number}%`;
}

export function StatusLine(props: StatusLineProps) {
  // Slot-safe: no onMount, no signal write. Reads go through the source
  // accessor inside the memo so a status change repaints the rows in place.
  const rows = createMemo(() =>
    buildStatusRows(readStatuses(props.statuses), { lineOnly: true }),
  );

  return jsx(Show, {
    get when() {
      return rows().length > 0;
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
                          return ` ${row.plugin}: ${row.summary}${
                            row.progress ? ` ${row.progress.label}` : ""
                          }`;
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
