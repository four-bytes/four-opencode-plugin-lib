import {
  For,
  Show,
  createMemo,
  createSignal,
  onMount,
  onCleanup,
  jsx,
  jsxs,
} from "../opentui-runtime.js";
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
  let stopGuard: (() => void) | undefined;

  onMount(() => {
    const sync = () => setActive(statusLineGuard.claim(instanceId));
    sync();
    // A denied instance re-claims when the owning instance unmounts.
    stopGuard = statusLineGuard.onChange(sync);
  });
  onCleanup(() => {
    stopGuard?.();
    statusLineGuard.release(instanceId);
  });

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
