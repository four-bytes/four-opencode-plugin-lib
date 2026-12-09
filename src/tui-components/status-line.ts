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
  type StatusRow,
  type StatusSource,
  type StatusTheme,
} from "../status-view.js";

export interface StatusLineProps {
  statuses: StatusSource;
  theme?: StatusTheme;
  barWidth?: number;
  width?: number | "auto" | `${number}%`;
  /**
   * `stacked` (default): row 1 = symbol + plugin + progress bar, row 2 = the
   * summary on its own full-width line, so a long summary never pushes the
   * bar onto a second line in a narrow sidebar (#96).
   * `inline`: the previous single row `symbol plugin: summary [bar]`.
   * Read once per row when it mounts — a static config prop, not reactive.
   */
  layout?: "stacked" | "inline";
}

function symbolText(row: StatusRow, props: StatusLineProps) {
  return jsx("text", {
    get fg() {
      return statusColor(row.state, props.theme);
    },
    get children() {
      return row.symbol;
    },
  });
}

function progressView(row: StatusRow, props: StatusLineProps) {
  // Reactive `Show` + getter props: the progress view mounts once and updates
  // in place on every throttled tick.
  return jsx(Show, {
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
  });
}

function inlineRow(row: StatusRow, props: StatusLineProps) {
  return jsxs("box", {
    flexDirection: "row",
    get children() {
      return [
        symbolText(row, props),
        jsx("text", {
          get children() {
            return ` ${row.plugin}: ${row.summary}`;
          },
        }),
        progressView(row, props),
      ];
    },
  });
}

function stackedRow(row: StatusRow, props: StatusLineProps) {
  return jsxs("box", {
    flexDirection: "column",
    width: "100%",
    get children() {
      return [
        jsxs("box", {
          flexDirection: "row",
          get children() {
            return [
              symbolText(row, props),
              jsx("text", {
                get children() {
                  return ` ${row.plugin}`;
                },
              }),
              progressView(row, props),
            ];
          },
        }),
        // An empty summary must not emit a `<text>`: the host renderer kills
        // the slot on an empty text node (#91).
        jsx(Show, {
          get when() {
            return row.summary.length > 0;
          },
          get children() {
            return jsx("text", {
              width: "100%",
              get children() {
                return row.summary;
              },
            });
          },
        }),
      ];
    },
  });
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
                props.layout === "inline"
                  ? inlineRow(row, props)
                  : stackedRow(row, props);
            },
          });
        },
      });
    },
  });
}
