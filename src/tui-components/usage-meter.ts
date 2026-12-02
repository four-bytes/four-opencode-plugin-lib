import { For, Show, createMemo, jsx, jsxs } from "../opentui-runtime.js";
import {
  DEFAULT_STATUS_THEME,
  statusMutedColor,
  type StatusTheme,
} from "../status-view.js";
import {
  meterColor,
  readMeterItems,
  type MeterItem,
  type MeterSource,
  type MeterTone,
} from "../usage-view.js";
import { MeterRow } from "./meter-row.js";

export interface UsageMeterProps {
  items: MeterSource;
  /** Bold heading, coloured with the theme accent. */
  title?: string;
  /** Right side of the header row, e.g. "extra usage". */
  status?: string;
  /** Default "muted". */
  statusTone?: "muted" | MeterTone;
  theme?: StatusTheme;
  barWidth?: number;
  labelWidth?: number;
  width?: number | "auto" | `${number}%`;
  emptyText?: string;
}

/**
 * A compact usage panel: one `MeterRow` per item, an optional header
 * (`title` left, `status` right) and an empty state.
 *
 * Slot-safe: no `onMount`, no signal writes. `items` is read inside the memo
 * only — an accessor repaints the mounted panel instead of remounting it (the
 * `StatusPanel` reasoning).
 */
export function UsageMeter(props: UsageMeterProps) {
  const rows = createMemo(() => readMeterItems(props.items));
  // Cheap string only — `rows()` must stay read inside the `Show` getter.
  const emptyLabel = createMemo(() => props.emptyText ?? "no data");
  const accent = () => props.theme?.accent ?? DEFAULT_STATUS_THEME.accent;
  const statusColor = () =>
    !props.statusTone || props.statusTone === "muted"
      ? statusMutedColor(props.theme)
      : meterColor(props.statusTone, props.theme);

  return jsxs("box", {
    flexDirection: "column",
    get width() {
      return props.width ?? "100%";
    },
    get children() {
      const children: any[] = [];

      // No `props.title`/`props.status` read may live in this getter: `Show`
      // memoizes on truthiness only, so a status *text* change reconciles the
      // header in place instead of re-running this getter and rebuilding rows.
      children.push(
        jsx(Show, {
          get when() {
            return props.title || props.status;
          },
          get children() {
            return jsxs("box", {
              flexDirection: "row",
              justifyContent: "space-between",
              get children() {
                const header: any[] = [];

                if (props.title) {
                  header.push(
                    jsx("text", {
                      get fg() {
                        return accent();
                      },
                      get children() {
                        return jsx("b", {
                          get children() {
                            return props.title;
                          },
                        });
                      },
                    }),
                  );
                }

                if (props.status) {
                  header.push(
                    jsx("text", {
                      get fg() {
                        return statusColor();
                      },
                      get children() {
                        return props.status;
                      },
                    }),
                  );
                }

                return header;
              },
            });
          },
        }),
      );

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
            return (item: MeterItem) =>
              jsx(MeterRow, {
                get item() {
                  return item;
                },
                get barWidth() {
                  return props.barWidth;
                },
                get labelWidth() {
                  return props.labelWidth;
                },
                get theme() {
                  return props.theme;
                },
              });
          },
        }),
      );

      return children;
    },
  });
}
