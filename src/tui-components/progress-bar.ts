import { DEFAULT_STATUS_THEME } from "../status-view.js";
import {
  For,
  createMemo,
  jsx,
  jsxs,
} from "../opentui-runtime.js";

export interface ProgressBarProps {
  current: number;
  total: number;
  width?: number | "auto" | `${number}%`;
  barWidth?: number;
  showLabel?: boolean;
  rightAlign?: boolean;
  fillFg?: string;
  fillBg?: string;
  unfillFg?: string;
  unfillBg?: string;
}

export function centerText(s: string, width: number): string {
  if (s.length >= width) return s.slice(0, width);
  const left = Math.floor((width - s.length) / 2);
  return " ".repeat(left) + s + " ".repeat(Math.max(0, width - s.length - left));
}

function formatNum(n: number): string {
  return n.toLocaleString("en-US");
}

function linearChannel(value: number): number {
  const channel = value / 255;
  return channel <= 0.03928
    ? channel / 12.92
    : ((channel + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(color: string): number {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!match) return 0;
  const hex =
    match[1].length === 3
      ? match[1]
          .split("")
          .map((part) => part + part)
          .join("")
      : match[1];
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  return (
    0.2126 * linearChannel(r) +
    0.7152 * linearChannel(g) +
    0.0722 * linearChannel(b)
  );
}

function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Black or white, whichever has the higher WCAG contrast on `background`.
 * Used for the label inside the bar so it stays readable on the filled and
 * the unfilled part — never a fixed grey.
 */
export function readableTextColor(background: string): string {
  return contrastRatio("#000000", background) >=
    contrastRatio("#ffffff", background)
    ? "#000000"
    : "#ffffff";
}

export function ProgressBar(props: ProgressBarProps) {
  const pct = createMemo(() => (props.total > 0 ? (props.current / props.total) * 100 : 0));
  const w = createMemo(() => props.barWidth ?? 10);
  const filledCount = createMemo(() => Math.round((props.current / props.total) * w()));
  const fillBg = createMemo(() => props.fillBg ?? DEFAULT_STATUS_THEME.ok);
  const unfillBg = createMemo(() => props.unfillBg ?? DEFAULT_STATUS_THEME.track);
  const fillFg = createMemo(
    () => props.fillFg ?? readableTextColor(fillBg()),
  );
  const unfillFg = createMemo(
    () => props.unfillFg ?? readableTextColor(unfillBg()),
  );
  const text = createMemo(() => centerText(` ${pct().toFixed(1)}% `, w()));
  const showLabel = createMemo(() => props.showLabel !== false);
  const rightAlign = createMemo(() => props.rightAlign === true);
  const justify = createMemo(() => (rightAlign() ? "flex-end" : "flex-start"));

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
        showLabel()
          ? jsx("text", {
              get children() {
                return `${formatNum(props.current)}/${formatNum(props.total)} `;
              },
            })
          : null,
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
                  return (char: string, i: () => number) =>
                    jsxs("box", {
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
                            },
                          }),
                        ];
                      },
                    });
                },
              }),
            ];
          },
        }),
      ];
    },
  });
}
