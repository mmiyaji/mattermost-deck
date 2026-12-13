import { describe, expect, it } from "vitest";
import { DECK_PANE_GAPS, getFullHeightAutoColumnWidth, normaliseAutoColumnWidth, normaliseDeckPaneGap, shouldScrollFullHeightWorkspace } from "./columnWidth";

describe("the pane-spacing preference", () => {
  it.each(DECK_PANE_GAPS)("accepts the numeric or persisted %ipx spacing", gap => {
    expect(normaliseDeckPaneGap(gap)).toBe(gap);
    expect(normaliseDeckPaneGap(String(gap))).toBe(gap);
  });

  it.each([undefined, null, NaN, 3, 7.5, 13, "", "13", "12px", "08"])("uses 6px for an unset or unknown value (%s)", gap => {
    expect(normaliseDeckPaneGap(gap)).toBe(6);
  });
});

describe("the full-height pane workspace", () => {
  it.each(DECK_PANE_GAPS)("uses the %ipx pane gap and both 6px outer gutters for the right-hand width", gap => {
    const threshold = 300 + 300 + 12 + gap;
    expect(shouldScrollFullHeightWorkspace(threshold - 1, 300, gap)).toBe(true);
    expect(shouldScrollFullHeightWorkspace(threshold, 300, gap)).toBe(false);
  });
});

describe("automatic widths", () => {
  it("divides the widest full-height row after reserving gutters and gaps without the 800px cap", () => {
    expect(getFullHeightAutoColumnWidth(1_440, 2, 6)).toBe(472);
    expect(getFullHeightAutoColumnWidth(2_700, 2, 9)).toBe(890);
    expect(getFullHeightAutoColumnWidth(360, 3, 6)).toBe(200);
    expect(normaliseAutoColumnWidth(911.5)).toBe(912);
  });
});
