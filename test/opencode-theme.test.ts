import { describe, expect, it } from "bun:test";
import { statusThemeFromOpencode, toHexColor, type OpencodeThemeColors } from "../src/opencode-theme";
import { DEFAULT_STATUS_THEME } from "../src/status-view";

const rgba = (r: number, g: number, b: number) => ({ toInts: () => [r, g, b, 255] as [number, number, number, number] });

describe("toHexColor", () => {
  it("converts an opentui RGBA to #rrggbb", () => {
    expect(toHexColor(rgba(127, 216, 143), "#000000")).toBe("#7fd88f");
  });
  it("passes hex strings through and falls back when missing or unreadable", () => {
    expect(toHexColor("#abcdef", "#000000")).toBe("#abcdef");
    expect(toHexColor(undefined, "#111111")).toBe("#111111");
    expect(toHexColor({ toInts: () => { throw new Error("x"); } }, "#222222")).toBe("#222222");
    expect(toHexColor({ toInts: () => [] }, "#333333")).toBe("#333333");
  });
  it("rejects non-hex strings", () => {
    expect(toHexColor("transparent", "#444444")).toBe("#444444");
    expect(toHexColor("#12345", "#444444")).toBe("#444444");
  });
  it("clamps and rounds channels", () => {
    expect(toHexColor(rgba(300, -1, 127.6), "#000000")).toBe("#ff0080");
  });
});

describe("statusThemeFromOpencode", () => {
  it("maps the six opencode tokens", () => {
    expect(
      statusThemeFromOpencode({
        success: rgba(1, 2, 3),
        warning: "#040506",
        error: rgba(7, 8, 9),
        info: rgba(10, 11, 12),
        textMuted: "#0d0e0f",
        backgroundElement: rgba(16, 17, 18),
      }),
    ).toEqual({
      ok: "#010203",
      warn: "#040506",
      error: "#070809",
      busy: "#0a0b0c",
      muted: "#0d0e0f",
      track: "#101112",
      accent: "#8caaee",
    });
  });
  it("falls back per token to the opencode default theme", () => {
    expect(statusThemeFromOpencode(undefined)).toEqual(DEFAULT_STATUS_THEME);
    expect(statusThemeFromOpencode({ error: "#ff0000" })).toEqual({ ...DEFAULT_STATUS_THEME, error: "#ff0000" });
  });
  it("defaults are the opencode default theme (dark)", () => {
    expect(DEFAULT_STATUS_THEME).toEqual({
      ok: "#7fd88f",
      warn: "#f5a742",
      error: "#e06c75",
      busy: "#56b6c2",
      muted: "#808080",
      track: "#1e1e1e",
      accent: "#8caaee",
    });
  });

  it("resolves every field from nested V2 tokens", () => {
    expect(
      statusThemeFromOpencode({
        text: {
          muted: "#0d0e0f",
          feedback: {
            success: { base: rgba(1, 2, 3) },
            warning: { base: "#040506" },
            error: { base: rgba(7, 8, 9) },
            info: { base: rgba(10, 11, 12) },
          },
        },
        border: { base: rgba(16, 17, 18) },
        hue: { accent: { 500: rgba(140, 170, 238) } },
      }),
    ).toEqual({
      ok: "#010203",
      warn: "#040506",
      error: "#070809",
      busy: "#0a0b0c",
      muted: "#0d0e0f",
      track: "#101112",
      accent: "#8caaee",
    });
  });

  it("prefers flat V1 tokens over nested V2 tokens for the same field", () => {
    expect(
      statusThemeFromOpencode({
        success: "#ffffff",
        textMuted: "#a1a1a1",
        text: {
          muted: "#0d0e0f",
          feedback: { success: { base: "#010101" }, warning: { base: "#020202" } },
        },
        border: { base: "#030303" },
      }),
    ).toEqual({
      ...DEFAULT_STATUS_THEME,
      ok: "#ffffff",
      warn: "#020202",
      muted: "#a1a1a1",
      track: "#030303",
    });
  });

  it("accepts the accent 500 step as both a numeric and a string key", () => {
    const expected = { ...DEFAULT_STATUS_THEME, accent: "#010203" };
    expect(statusThemeFromOpencode({ hue: { accent: { 500: rgba(1, 2, 3) } } })).toEqual(expected);
    expect(statusThemeFromOpencode({ hue: { accent: { "500": rgba(1, 2, 3) } } })).toEqual(expected);
  });

  it("falls back to the default theme for empty or missing input", () => {
    expect(statusThemeFromOpencode({})).toEqual(DEFAULT_STATUS_THEME);
    expect(statusThemeFromOpencode(null)).toEqual(DEFAULT_STATUS_THEME);
    expect(statusThemeFromOpencode({ text: {}, border: {}, hue: { accent: {} } })).toEqual(
      DEFAULT_STATUS_THEME,
    );
  });

  it("converts RGBA-like nested tokens to #rrggbb", () => {
    const resolved = statusThemeFromOpencode({
      text: { feedback: { success: { base: rgba(127, 216, 143) } } },
      border: { base: rgba(30, 30, 30) },
      hue: { accent: { 500: rgba(140, 170, 238) } },
    });
    expect(resolved.ok).toBe("#7fd88f");
    expect(resolved.track).toBe("#1e1e1e");
    expect(resolved.accent).toBe("#8caaee");
  });

  it("falls back per field when a nested token is not a hex string", () => {
    expect(
      statusThemeFromOpencode({
        text: { muted: "transparent", feedback: { error: { base: "currentColor" } } },
      }),
    ).toEqual(DEFAULT_STATUS_THEME);
  });

  // Flat → nested → default must mean "first convertible", not "first non-null".
  const conflicts: { field: keyof typeof DEFAULT_STATUS_THEME; theme: OpencodeThemeColors; flat: string }[] = [
    {
      field: "ok",
      theme: { success: "#010101", text: { feedback: { success: { base: "#020202" } } } },
      flat: "#010101",
    },
    {
      field: "warn",
      theme: { warning: "#030303", text: { feedback: { warning: { base: "#040404" } } } },
      flat: "#030303",
    },
    {
      field: "error",
      theme: { error: "#050505", text: { feedback: { error: { base: "#060606" } } } },
      flat: "#050505",
    },
    {
      field: "busy",
      theme: { info: "#070707", text: { feedback: { info: { base: "#080808" } } } },
      flat: "#070707",
    },
    { field: "muted", theme: { textMuted: "#090909", text: { muted: "#0a0a0a" } }, flat: "#090909" },
    { field: "track", theme: { backgroundElement: "#0b0b0b", border: { base: "#0c0c0c" } }, flat: "#0b0b0b" },
    {
      field: "accent",
      theme: { accent: "#0d0d0d", primary: "#0e0e0e", hue: { accent: { 500: "#0f0f0f" } } },
      flat: "#0d0d0d",
    },
  ];

  for (const { field, theme, flat } of conflicts) {
    it(`prefers the flat token over a different nested token for ${field}`, () => {
      const resolved = statusThemeFromOpencode(theme);
      expect(resolved[field]).toBe(flat);
      expect(resolved).toEqual({ ...DEFAULT_STATUS_THEME, [field]: flat });
    });
  }

  it("skips an unusable accent and keeps the deeper accent fallbacks", () => {
    expect(statusThemeFromOpencode({ accent: "transparent", primary: "#112233" }).accent).toBe("#112233");
    expect(
      statusThemeFromOpencode({ primary: "transparent", hue: { accent: { 500: "#445566" } } }).accent,
    ).toBe("#445566");
    expect(statusThemeFromOpencode({ accent: "", primary: "#112233" }).accent).toBe("#112233");
    expect(
      statusThemeFromOpencode({
        accent: { toInts: () => { throw new Error("unreadable"); } },
        primary: "#112233",
      }).accent,
    ).toBe("#112233");
  });

  it("skips an unreadable RGBA for a status field in favour of the nested token", () => {
    expect(
      statusThemeFromOpencode({
        success: { toInts: () => { throw new Error("unreadable"); } },
        text: { feedback: { success: { base: "#010203" } } },
      }).ok,
    ).toBe("#010203");
    expect(statusThemeFromOpencode({ error: { toInts: () => [NaN, 1, 2, 255] }, text: {} }).error).toBe(
      DEFAULT_STATUS_THEME.error,
    );
  });

  it("falls back only for the invalid field and keeps valid siblings", () => {
    expect(
      statusThemeFromOpencode({
        success: "#010203",
        warning: "transparent",
        text: {
          muted: "#0d0e0f",
          feedback: { error: { base: rgba(7, 8, 9) }, warning: { base: "" } },
        },
        border: { base: rgba(16, 17, 18) },
        accent: "",
      }),
    ).toEqual({
      ok: "#010203",
      warn: DEFAULT_STATUS_THEME.warn,
      error: "#070809",
      busy: DEFAULT_STATUS_THEME.busy,
      muted: "#0d0e0f",
      track: "#101112",
      accent: DEFAULT_STATUS_THEME.accent,
    });
  });
});
