import { describe, expect, it } from "vitest";
import { DECK_PANE_GAPS, getFullHeightAutoColumnWidth, normaliseAutoColumnWidth, normaliseDeckPaneGap, shouldScrollFullHeightWorkspace } from "./columnWidth";

describe("the pane-spacing preference", () => {
  it("covers every whole pixel from 2 through 15", () => {
    expect(DECK_PANE_GAPS).toEqual(Array.from({ length: 14 }, (_, index) => index + 2));
  });

  it.each(DECK_PANE_GAPS)("accepts the numeric or persisted %ipx spacing", gap => {
    expect(normaliseDeckPaneGap(gap)).toBe(gap);
    expect(normaliseDeckPaneGap(String(gap))).toBe(gap);
  });

  it.each([undefined, null, NaN, 1, 7.5, 16, "", "1", "16", "12px", "08"])("uses 6px for an unset or unknown value (%s)", gap => {
    expect(normaliseDeckPaneGap(gap)).toBe(6);
  });
});

describe("the full-height pane workspace", () => {
  it.each(DECK_PANE_GAPS)("uses the same %ipx gap between panes and on both sides", gap => {
    const threshold = 300 + 300 + 3 * gap;
    expect(shouldScrollFullHeightWorkspace(threshold - 1, 300, gap)).toBe(true);
    expect(shouldScrollFullHeightWorkspace(threshold, 300, gap)).toBe(false);
    expect(getFullHeightAutoColumnWidth(threshold, 1, gap)).toBe(300);
  });
});

describe("automatic widths", () => {
  it("divides the widest full-height row after reserving gutters and gaps without the 800px cap", () => {
    expect(getFullHeightAutoColumnWidth(1_440, 2, 6)).toBe(472);
    expect(getFullHeightAutoColumnWidth(2_700, 2, 9)).toBe(888);
    expect(getFullHeightAutoColumnWidth(360, 3, 6)).toBe(200);
    expect(normaliseAutoColumnWidth(911.5)).toBe(912);
  });
});
