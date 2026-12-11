import { describe, expect, it, vi } from "vitest";
import { colorMixFallback, contrastRatio, darkenRgb, extractMattermostThemeStyle, lightenRgb, parseCssColor, rgbaFromRgb } from "./mattermostTheme";

describe("Mattermost theme color conversion", () => {
  it("keeps the actual RGB channels when a CSS hex value contains several runs of digits", () => {
    expect(parseCssColor("#1c58d9")).toEqual([28, 88, 217]);
    expect(parseCssColor("#1c58d980")).toEqual([28, 88, 217]);
    expect(parseCssColor("#f74")).toEqual([255, 119, 68]);
    expect(parseCssColor("#f748")).toEqual([255, 119, 68]);
  });

  it("accepts computed CSS colors, variable RGB triplets and modern RGB syntax", () => {
    expect(parseCssColor("rgb(28, 88, 217)")).toEqual([28, 88, 217]);
    expect(parseCssColor("rgba(28, 88, 217, 0.8)")).toEqual([28, 88, 217]);
    expect(parseCssColor("28, 88, 217")).toEqual([28, 88, 217]);
    expect(parseCssColor("rgb(100% 0% 50% / 40%)")).toEqual([255, 0, 127.5]);
    expect(parseCssColor("var(--blue-1-2-3)")).toBeNull();
  });

  it("keeps derived styles and contrast consistent across hex and rgb source forms", () => {
    const hex = "#1c58d9";
    const rgb = "rgb(28, 88, 217)";
    expect(rgbaFromRgb(hex, .14)).toBe("rgba(28, 88, 217, 0.14)");
    expect(lightenRgb(hex, .03)).toBe(lightenRgb(rgb, .03));
    expect(darkenRgb(hex, .08)).toBe(darkenRgb(rgb, .08));
    expect(colorMixFallback(hex, "#ffffff", .1)).toBe(colorMixFallback(rgb, "rgb(255, 255, 255)", .1));
    expect(contrastRatio(hex, "#ffffff")).toBeCloseTo(contrastRatio(rgb, "rgb(255, 255, 255)"), 10);
  });
});

describe("Mattermost header theme extraction", () => {
  it.each([["", "rgba(255, 255, 255, 0.8)"], ["rgb(207, 221, 246)", "rgb(207, 221, 246)"]])(
    "uses sidebar-based secondary text (explicit override: %s)", (softColor, expected) => {
      vi.stubGlobal("document", { documentElement: {}, querySelector: () => null });
      vi.stubGlobal("getComputedStyle", () => ({
        color: "rgb(20, 24, 32)", backgroundColor: "rgba(0, 0, 0, 0)",
        getPropertyValue: (name: string) => ({
          "--sidebar-bg": "#163875", "--sidebar-text": "#fff", "--sidebar-text-80": softColor,
          "--center-channel-bg": "#fff", "--center-channel-color": "#141820",
        } as Record<string, string>)[name] ?? "",
      }));
      try {
        const extracted = extractMattermostThemeStyle();
        expect(extracted["--deck-topbar-text"]).toBe("#fff");
        expect(extracted["--deck-topbar-text-soft"]).toBe(expected);
      } finally { vi.unstubAllGlobals(); }
    },
  );
});

describe("Mattermost pane checkbox color scheme", () => {
  it.each([
    ["#ffffff", "#3f4350", "light"],
    ["#151923", "#dce1eb", "dark"],
    ["transparent", "#3f4350", "light"],
    ["transparent", "#dce1eb", "dark"],
  ])("uses the readable pane surface independently of the dark global header (%s, %s)", (panel, ink, expected) => {
    vi.stubGlobal("document", { documentElement: {}, querySelector: () => null });
    vi.stubGlobal("getComputedStyle", () => ({
      color: ink,
      backgroundColor: panel,
      getPropertyValue: (name: string) => ({
        "--sidebar-teambar-bg": "#162545",
        "--center-channel-bg": panel,
        "--center-channel-color": ink,
      } as Record<string, string>)[name] ?? "",
    }));
    try {
      expect(extractMattermostThemeStyle()["--deck-pane-control-scheme"]).toBe(expected);
    } finally { vi.unstubAllGlobals(); }
  });
});
