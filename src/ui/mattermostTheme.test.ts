import { describe, expect, it } from "vitest";
import { colorMixFallback, contrastRatio, darkenRgb, lightenRgb, parseCssColor, rgbaFromRgb } from "./mattermostTheme";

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
