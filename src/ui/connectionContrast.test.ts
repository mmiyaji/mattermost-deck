import { describe, expect, it } from "vitest";
import { chooseHealthyIconColor } from "./connectionContrast";
import { contrastRatio, parseCssColor } from "./mattermostTheme";

describe("healthy connection icon contrast", () => {
  it("keeps the success tint when it is legible", () => {
    expect(chooseHealthyIconColor([23, 63, 49], [41, 78, 65], [244, 255, 249], [60, 193, 132])).toBe("rgb(143, 221, 185)");
  });

  it("uses the header text color on the reported bright green palette", () => {
    expect(chooseHealthyIconColor([123, 203, 97], [115, 190, 91], [23, 43, 21], [133, 220, 109])).toBe("rgb(23, 43, 21)");
  });

  it("takes hover into account, even if the tint passes on the resting background", () => {
    const color = chooseHealthyIconColor([24, 30, 32], [42, 48, 50], [245, 245, 245], [0, 0, 0]);
    expect(color).toBe("rgb(245, 245, 245)");
  });

  it("falls back to dark or light on unreadable custom theme text", () => {
    const dark = chooseHealthyIconColor([24, 30, 32], [24, 30, 32], [24, 30, 32], [24, 30, 32]);
    const light = chooseHealthyIconColor([235, 240, 241], [235, 240, 241], [235, 240, 241], [235, 240, 241]);
    expect(dark).toBe("rgb(255, 255, 255)");
    expect(light).toBe("rgb(0, 0, 0)");
  });

  it("handles hex colors containing mixed digits and letters correctly", () => {
    expect(parseCssColor("#a1f2b3")).toEqual([161, 242, 179]);
    expect(contrastRatio("#fff", "#a1f2b3")).toBeCloseTo(contrastRatio("rgb(255, 255, 255)", "rgb(161, 242, 179)"));
  });
});
