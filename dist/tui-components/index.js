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
  track: "#1e1e1e",
  accent: "#8caaee"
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
  jsxs,
  Fragment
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
function TokenMeter(props) {
  return jsx(Fragment, {
    get children() {
      return [
        jsxs("text", {
          get children() {
            return [jsx("b", { get children() {
              return "Tokens \uD83D\uDCCA";
            } })];
          }
        }),
        jsx(ProgressBar, {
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
var FRAMES = ["\u280B", "\u2819", "\u2839", "\u2838", "\u283C", "\u2834", "\u2826", "\u2827", "\u2807", "\u280F"];
var DEFAULT_INTERVAL = 80;
function Spinner(props) {
  const [frame, setFrame] = createSignal(0);
  onMount(() => {
    const timer = setInterval(() => setFrame((f) => (f + 1) % FRAMES.length), props.interval ?? DEFAULT_INTERVAL);
    onCleanup(() => clearInterval(timer));
  });
  return jsx("text", {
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
  const label = createMemo(() => ` ${props.progress.label} `);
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
  const emptyLabel = createMemo(() => props.emptyText ?? "No plugin status");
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
        alignItems: "flex-start",
        get width() {
          return props.align === "start" ? "100%" : undefined;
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
              return rows().length === 0 && emptyLabel().length > 0;
            },
            get children() {
              return jsx("text", {
                get fg() {
                  return statusMutedColor(props.theme);
                },
                get children() {
                  return emptyLabel();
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
  });
}
// src/tui-components/status-line.ts
function labelText(row, props, prefix) {
  if (!props.label) {
    return jsx("text", {
      get children() {
        return `${prefix}${row ? row.plugin : ""}`;
      }
    });
  }
  return jsx("text", {
    get fg() {
      return props.labelColor;
    },
    get children() {
      return [prefix, jsx("b", { children: props.label })];
    }
  });
}
function symbolText(row, props) {
  return jsx("text", {
    get fg() {
      return statusColor(row.state, props.theme);
    },
    get children() {
      return row.symbol;
    }
  });
}
function progressView(row, props) {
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
  });
}
function inlineRow(row, props) {
  return jsxs("box", {
    flexDirection: "row",
    get children() {
      return [
        symbolText(row, props),
        labelText(row, props, " "),
        jsx("text", {
          get children() {
            return `: ${row.summary}`;
          }
        }),
        progressView(row, props)
      ];
    }
  });
}
function stackedRow(row, props) {
  return jsxs("box", {
    flexDirection: "column",
    width: "100%",
    get children() {
      return [
        jsxs("box", {
          flexDirection: "row",
          width: "100%",
          get children() {
            return [
              symbolText(row, props),
              labelText(row, props, " "),
              jsx("box", { flexGrow: 1 }),
              progressView(row, props)
            ];
          }
        }),
        jsx(Show, {
          get when() {
            return row.summary.length > 0;
          },
          get children() {
            return jsx("text", {
              width: "100%",
              get children() {
                return row.summary;
              }
            });
          }
        })
      ];
    }
  });
}
function idleRow(props) {
  if (!props.idleText)
    return null;
  const items = [];
  if (props.label)
    items.push(labelText(null, props, ""));
  items.push(jsx("text", {
    get fg() {
      return statusMutedColor(props.theme);
    },
    get children() {
      return props.label ? ` ${props.idleText}` : props.idleText;
    }
  }));
  return jsxs("box", {
    flexDirection: "row",
    get width() {
      return props.width ?? "100%";
    },
    children: items
  });
}
function StatusLine(props) {
  const rows = createMemo(() => buildStatusRows(readStatuses(props.statuses), { lineOnly: true }));
  return jsx(Show, {
    get when() {
      return rows().length > 0;
    },
    get fallback() {
      return idleRow(props);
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
              return (row) => props.layout === "inline" ? inlineRow(row, props) : stackedRow(row, props);
            }
          });
        }
      });
    }
  });
}
// src/usage-view.ts
function readMeterItems(source) {
  return typeof source === "function" ? source() : source;
}
function clampPercent(p) {
  if (!Number.isFinite(p))
    return 0;
  return Math.max(0, Math.min(100, p));
}
function formatPercent(p) {
  const clamped = clampPercent(p);
  const rounded = Math.round(clamped);
  return String(rounded === 100 && clamped < 100 ? 99 : rounded);
}
function percentTone(percent, opts) {
  const value = clampPercent(percent);
  const warnAt = opts?.warnAt ?? 80;
  const criticalAt = opts?.criticalAt ?? 100;
  if (value >= criticalAt)
    return opts?.extraUsage ? "warn" : "error";
  if (value >= warnAt)
    return "warn";
  return "ok";
}
function paceFromWindow(resetsAt, windowMs, now = Date.now()) {
  if (!Number.isFinite(windowMs) || windowMs <= 0)
    return;
  if (!Number.isFinite(now))
    return;
  const resetMs = resetsAt instanceof Date ? resetsAt.getTime() : typeof resetsAt === "string" && resetsAt.trim() !== "" ? Date.parse(resetsAt) : Number.NaN;
  if (!Number.isFinite(resetMs))
    return;
  const remaining = resetMs - now;
  return clampPercent(100 * (1 - remaining / windowMs));
}
function meterColor(tone, theme) {
  return statusColor(tone, theme);
}

// src/tui-components/percent-bar.ts
function PercentBar(props) {
  const barWidth = () => props.barWidth ?? 10;
  const percent = () => clampPercent(props.percent);
  const filled = () => {
    const value = percent();
    const cells2 = Math.round(value / 100 * barWidth());
    return value >= 100 ? barWidth() : Math.min(cells2, barWidth() - 1);
  };
  const fillBg = () => meterColor(props.tone ?? percentTone(percent()), props.theme);
  const trackBg = () => statusTrackColor(props.theme);
  const fillFg = () => readableTextColor(fillBg());
  const trackFg = () => readableTextColor(trackBg());
  const label = () => props.showLabel === false ? "" : formatPercent(percent());
  const paceIndex = () => {
    const pace = props.pace;
    const width = barWidth();
    if (pace === undefined || !Number.isFinite(pace) || width <= 0)
      return -1;
    const cell = Math.round(pace / 100 * width);
    return Math.max(0, Math.min(width - 1, cell));
  };
  const cells = () => {
    const chars = Array.from(centerText(label(), barWidth()));
    const index = paceIndex();
    if (index >= 0 && chars[index] === " ") {
      chars[index] = props.paceChar ?? "\u2502";
    }
    return chars;
  };
  return jsx("box", {
    flexDirection: "row",
    get width() {
      return props.width ?? "auto";
    },
    get children() {
      return jsx(For, {
        get each() {
          return cells();
        },
        get children() {
          return (char, i) => jsx("box", {
            get backgroundColor() {
              return i() < filled() ? fillBg() : trackBg();
            },
            get children() {
              return [
                jsx("text", {
                  get fg() {
                    return i() < filled() ? fillFg() : trackFg();
                  },
                  get children() {
                    return char;
                  }
                })
              ];
            }
          });
        }
      });
    }
  });
}
// src/tui-components/meter-row.ts
function MeterRow(props) {
  return jsxs("box", {
    flexDirection: "row",
    justifyContent: "space-between",
    get children() {
      return [
        jsxs("box", {
          flexDirection: "row",
          get children() {
            return [
              jsx("text", {
                get children() {
                  return props.item.label.padEnd(props.labelWidth ?? 3);
                }
              }),
              jsx(PercentBar, {
                get percent() {
                  return props.item.percent;
                },
                get barWidth() {
                  return props.barWidth ?? 10;
                },
                get tone() {
                  return props.item.tone;
                },
                get theme() {
                  return props.theme;
                },
                get showLabel() {
                  return props.showPercent;
                }
              })
            ];
          }
        }),
        jsx(Show, {
          get when() {
            return props.item.trailing;
          },
          get children() {
            return jsx("text", {
              get fg() {
                return statusMutedColor(props.theme);
              },
              get children() {
                return props.item.trailing;
              }
            });
          }
        })
      ];
    }
  });
}
// src/tui-components/usage-meter.ts
function UsageMeter(props) {
  const rows = createMemo(() => readMeterItems(props.items));
  const emptyLabel = createMemo(() => props.emptyText ?? "no data");
  const accent = () => props.theme?.accent ?? DEFAULT_STATUS_THEME.accent;
  const statusColor2 = () => !props.statusTone || props.statusTone === "muted" ? statusMutedColor(props.theme) : meterColor(props.statusTone, props.theme);
  return jsxs("box", {
    flexDirection: "column",
    get width() {
      return props.width ?? "100%";
    },
    get children() {
      const children = [];
      children.push(jsx(Show, {
        get when() {
          return props.title || props.status;
        },
        get children() {
          return jsxs("box", {
            flexDirection: "row",
            justifyContent: "space-between",
            get children() {
              const header = [];
              if (props.title) {
                header.push(jsx("text", {
                  get fg() {
                    return accent();
                  },
                  get children() {
                    return jsx("b", {
                      get children() {
                        return props.title;
                      }
                    });
                  }
                }));
              }
              if (props.status) {
                header.push(jsx("text", {
                  get fg() {
                    return statusColor2();
                  },
                  get children() {
                    return props.status;
                  }
                }));
              }
              return header;
            }
          });
        }
      }));
      children.push(jsx(Show, {
        get when() {
          return rows().length === 0 && emptyLabel().length > 0;
        },
        get children() {
          return jsx("text", {
            get fg() {
              return statusMutedColor(props.theme);
            },
            get children() {
              return emptyLabel();
            }
          });
        }
      }), jsx(For, {
        get each() {
          return rows();
        },
        get children() {
          return (item) => jsx(MeterRow, {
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
            }
          });
        }
      }));
      return children;
    }
  });
}
// src/opencode-theme.ts
var hex2 = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
function hexOf(color) {
  if (!color)
    return;
  if (typeof color === "string") {
    const value = color.trim();
    return /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value) ? value : undefined;
  }
  try {
    const [r, g, b] = color.toInts();
    if (![r, g, b].every((c) => Number.isFinite(c)))
      return;
    return `#${hex2(r)}${hex2(g)}${hex2(b)}`;
  } catch {
    return;
  }
}
function toHexColor(color, fallback) {
  return hexOf(color) ?? fallback;
}
function firstHex(fallback, ...candidates) {
  for (const candidate of candidates) {
    const hex = hexOf(candidate);
    if (hex !== undefined)
      return hex;
  }
  return fallback;
}
function statusThemeFromOpencode(theme) {
  const d = DEFAULT_STATUS_THEME;
  const feedback = theme?.text?.feedback;
  return {
    ok: firstHex(d.ok, theme?.success, feedback?.success?.base),
    warn: firstHex(d.warn, theme?.warning, feedback?.warning?.base),
    error: firstHex(d.error, theme?.error, feedback?.error?.base),
    busy: firstHex(d.busy, theme?.info, feedback?.info?.base),
    muted: firstHex(d.muted, theme?.textMuted, theme?.text?.muted),
    track: firstHex(d.track, theme?.backgroundElement, theme?.border?.base),
    accent: firstHex(d.accent, theme?.accent, theme?.primary, theme?.hue?.accent?.[500], theme?.hue?.accent?.["500"])
  };
}
export {
  toHexColor,
  statusThemeFromOpencode,
  readMeterItems,
  percentTone,
  paceFromWindow,
  meterColor,
  formatPercent,
  clampPercent,
  UsageMeter,
  TokenMeter,
  StatusProgressView,
  StatusPanel,
  StatusLine,
  Spinner,
  ProgressBar,
  PercentBar,
  MeterRow,
  DEFAULT_STATUS_THEME
};
