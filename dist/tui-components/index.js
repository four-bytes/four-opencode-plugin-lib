// @bun
// src/status-view.ts
function readStatuses(source) {
  return typeof source === "function" ? source() : source;
}
var STATUS_SYMBOLS = {
  ok: "\u2713",
  warn: "\u26A0",
  error: "\u2717",
  busy: "\u27F3"
};
function statusSymbol(state) {
  return STATUS_SYMBOLS[state];
}
var DEFAULT_STATUS_THEME = {
  ok: "#7fd88f",
  warn: "#f5a742",
  error: "#e06c75",
  busy: "#56b6c2",
  muted: "#808080",
  track: "#1e1e1e"
};
function statusColor(state, theme) {
  return theme?.[state] ?? DEFAULT_STATUS_THEME[state];
}
function statusTrackColor(theme) {
  return theme?.track ?? DEFAULT_STATUS_THEME.track;
}
function statusMutedColor(theme) {
  return theme?.muted ?? DEFAULT_STATUS_THEME.muted;
}
function hasProgress(progress) {
  return !!progress && Number.isFinite(progress.current) && Number.isFinite(progress.total) && progress.total > 0;
}
function formatProgress(progress) {
  return `${String(progress.current)}/${String(progress.total)}`;
}
function isStatusLineVisible(state) {
  return state !== "ok";
}
var SEVERITY = {
  busy: 0,
  error: 1,
  warn: 2,
  ok: 3
};
function compareStatuses(a, b) {
  const bySeverity = SEVERITY[a.state] - SEVERITY[b.state];
  if (bySeverity !== 0)
    return bySeverity;
  if (a.plugin < b.plugin)
    return -1;
  if (a.plugin > b.plugin)
    return 1;
  return 0;
}
function sortStatuses(statuses) {
  return [...statuses].sort(compareStatuses);
}
var ROW_CACHE = new WeakMap;
function buildStatusRow(status) {
  const cached = ROW_CACHE.get(status);
  if (cached)
    return cached;
  const row = {
    get plugin() {
      return status.plugin;
    },
    get state() {
      return status.state;
    },
    get symbol() {
      return statusSymbol(status.state);
    },
    get summary() {
      return status.summary;
    },
    get version() {
      return status.version;
    },
    get progress() {
      const progress = status.progress;
      if (!hasProgress(progress))
        return;
      return {
        current: progress.current,
        total: progress.total,
        label: formatProgress(progress)
      };
    }
  };
  ROW_CACHE.set(status, row);
  return row;
}
function buildStatusRows(statuses, opts) {
  let rows = sortStatuses(statuses).map(buildStatusRow);
  if (opts?.lineOnly) {
    rows = rows.filter((row) => isStatusLineVisible(row.state));
  }
  return rows;
}

// src/opentui-runtime.ts
import {
  For,
  Show,
  createEffect,
  createMemo,
  createSignal,
  onMount,
  onCleanup
} from "opentui:runtime-module:solid-js";
import {
  jsx,
  jsxs
} from "opentui:runtime-module:%40opentui%2Fsolid%2Fjsx-runtime";

// src/tui-components/progress-bar.ts
function centerText(s, width) {
  if (s.length >= width)
    return s.slice(0, width);
  const left = Math.floor((width - s.length) / 2);
  return " ".repeat(left) + s + " ".repeat(Math.max(0, width - s.length - left));
}
function formatNum(n) {
  return n.toLocaleString("en-US");
}
function linearChannel(value) {
  const channel = value / 255;
  return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}
function relativeLuminance(color) {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!match)
    return 0;
  const hex = match[1].length === 3 ? match[1].split("").map((part) => part + part).join("") : match[1];
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  return 0.2126 * linearChannel(r) + 0.7152 * linearChannel(g) + 0.0722 * linearChannel(b);
}
function contrastRatio(a, b) {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}
function readableTextColor(background) {
  return contrastRatio("#000000", background) >= contrastRatio("#ffffff", background) ? "#000000" : "#ffffff";
}
function ProgressBar(props) {
  const pct = createMemo(() => props.total > 0 ? props.current / props.total * 100 : 0);
  const w = createMemo(() => props.barWidth ?? 10);
  const filledCount = createMemo(() => Math.round(props.current / props.total * w()));
  const fillBg = createMemo(() => props.fillBg ?? DEFAULT_STATUS_THEME.ok);
  const unfillBg = createMemo(() => props.unfillBg ?? DEFAULT_STATUS_THEME.track);
  const fillFg = createMemo(() => props.fillFg ?? readableTextColor(fillBg()));
  const unfillFg = createMemo(() => props.unfillFg ?? readableTextColor(unfillBg()));
  const text = createMemo(() => centerText(` ${pct().toFixed(1)}% `, w()));
  const showLabel = createMemo(() => props.showLabel !== false);
  const rightAlign = createMemo(() => props.rightAlign === true);
  const justify = createMemo(() => rightAlign() ? "flex-end" : "flex-start");
  return jsxs("box", {
    flexDirection: "row",
    get width() {
      return props.width ?? "100%";
    },
    get justifyContent() {
      return justify();
    },
    get children() {
      return [
        showLabel() ? jsx("text", {
          get children() {
            return `${formatNum(props.current)}/${formatNum(props.total)} `;
          }
        }) : null,
        jsxs("box", {
          flexDirection: "row",
          get justifyContent() {
            return justify();
          },
          get children() {
            return [
              jsx(For, {
                get each() {
                  return Array.from(text());
                },
                get children() {
                  return (char, i) => jsxs("box", {
                    get backgroundColor() {
                      return i() < filledCount() ? fillBg() : unfillBg();
                    },
                    get children() {
                      return [
                        jsx("text", {
                          get fg() {
                            return i() < filledCount() ? fillFg() : unfillFg();
                          },
                          get children() {
                            return char;
                          }
                        })
                      ];
                    }
                  });
                }
              })
            ];
          }
        })
      ];
    }
  });
}
// src/tui-components/token-meter.ts
import { Fragment, jsx as jsx2, jsxs as jsxs2 } from "opentui:runtime-module:%40opentui%2Fsolid%2Fjsx-runtime";
function TokenMeter(props) {
  return jsx2(Fragment, {
    get children() {
      return [
        jsxs2("text", {
          get children() {
            return [jsx2("b", { get children() {
              return "Tokens \uD83D\uDCCA";
            } })];
          }
        }),
        jsx2(ProgressBar, {
          get current() {
            return props.tokens;
          },
          get total() {
            return props.softLimit;
          }
        })
      ];
    }
  });
}
// src/tui-components/spinner.ts
import { createSignal as createSignal2, onMount as onMount2, onCleanup as onCleanup2 } from "opentui:runtime-module:solid-js";
import { jsx as jsx3 } from "opentui:runtime-module:%40opentui%2Fsolid%2Fjsx-runtime";
var FRAMES = ["\u280B", "\u2819", "\u2839", "\u2838", "\u283C", "\u2834", "\u2826", "\u2827", "\u2807", "\u280F"];
var DEFAULT_INTERVAL = 80;
function Spinner(props) {
  const [frame, setFrame] = createSignal2(0);
  onMount2(() => {
    const timer = setInterval(() => setFrame((f) => (f + 1) % FRAMES.length), props.interval ?? DEFAULT_INTERVAL);
    onCleanup2(() => clearInterval(timer));
  });
  return jsx3("text", {
    get fg() {
      return props.fg;
    },
    get children() {
      return FRAMES[frame()];
    }
  });
}
// src/tui-components/status-progress.ts
function StatusProgressView(props) {
  const label = createMemo(() => ` ${props.progress.label}`);
  const fillBg = createMemo(() => statusColor(props.state, props.theme));
  const unfillBg = createMemo(() => statusTrackColor(props.theme));
  return jsxs("box", {
    flexDirection: "row",
    get children() {
      return [
        jsx("text", {
          get children() {
            return label();
          }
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
          get unfillBg() {
            return unfillBg();
          }
        })
      ];
    }
  });
}
// src/tui-components/status-panel.ts
function StatusPanel(props) {
  const rows = createMemo(() => buildStatusRows(readStatuses(props.statuses)));
  return jsxs("box", {
    flexDirection: "column",
    get width() {
      return props.width ?? "100%";
    },
    get children() {
      const children = [];
      if (props.title) {
        children.push(jsx("text", {
          get children() {
            return props.title;
          }
        }));
      }
      children.push(jsx(Show, {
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
            }
          });
        }
      }), jsx(For, {
        get each() {
          return rows();
        },
        get children() {
          return (row) => jsxs("box", {
            flexDirection: "row",
            get children() {
              const items = [
                jsx("text", {
                  get fg() {
                    return statusColor(row.state, props.theme);
                  },
                  get children() {
                    return row.symbol;
                  }
                }),
                jsx("text", {
                  get children() {
                    return ` ${row.plugin}${row.version ? ` ${row.version}` : ""}`;
                  }
                }),
                jsx("text", {
                  get children() {
                    return `: ${row.summary}`;
                  }
                })
              ];
              items.push(jsx(Show, {
                get when() {
                  return row.progress;
                },
                get children() {
                  return jsx(StatusProgressView, {
                    get state() {
                      return row.state;
                    },
                    get progress() {
                      return row.progress;
                    },
                    get theme() {
                      return props.theme;
                    },
                    get barWidth() {
                      return props.barWidth ?? 10;
                    }
                  });
                }
              }));
              return items;
            }
          });
        }
      }));
      return children;
    }
  });
}
// src/tui-components/status-line.ts
function StatusLine(props) {
  const rows = createMemo(() => buildStatusRows(readStatuses(props.statuses), { lineOnly: true }));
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
              return (row) => jsxs("box", {
                flexDirection: "row",
                get children() {
                  const items = [
                    jsx("text", {
                      get fg() {
                        return statusColor(row.state, props.theme);
                      },
                      get children() {
                        return row.symbol;
                      }
                    }),
                    jsx("text", {
                      get children() {
                        return ` ${row.plugin}: ${row.summary}`;
                      }
                    })
                  ];
                  items.push(jsx(Show, {
                    get when() {
                      return row.progress;
                    },
                    get children() {
                      return jsx(StatusProgressView, {
                        get state() {
                          return row.state;
                        },
                        get progress() {
                          return row.progress;
                        },
                        get theme() {
                          return props.theme;
                        },
                        get barWidth() {
                          return props.barWidth ?? 10;
                        }
                      });
                    }
                  }));
                  return items;
                }
              });
            }
          });
        }
      });
    }
  });
}
// src/opencode-theme.ts
var hex2 = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
function toHexColor(color, fallback) {
  if (!color)
    return fallback;
  if (typeof color === "string")
    return /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(color.trim()) ? color.trim() : fallback;
  try {
    const [r, g, b] = color.toInts();
    if (![r, g, b].every((c) => Number.isFinite(c)))
      return fallback;
    return `#${hex2(r)}${hex2(g)}${hex2(b)}`;
  } catch {
    return fallback;
  }
}
function statusThemeFromOpencode(theme) {
  const d = DEFAULT_STATUS_THEME;
  return {
    ok: toHexColor(theme?.success, d.ok),
    warn: toHexColor(theme?.warning, d.warn),
    error: toHexColor(theme?.error, d.error),
    busy: toHexColor(theme?.info, d.busy),
    muted: toHexColor(theme?.textMuted, d.muted),
    track: toHexColor(theme?.backgroundElement, d.track)
  };
}
export {
  toHexColor,
  statusThemeFromOpencode,
  TokenMeter,
  StatusProgressView,
  StatusPanel,
  StatusLine,
  Spinner,
  ProgressBar,
  DEFAULT_STATUS_THEME
};
