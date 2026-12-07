import { expect, it } from "vitest";
import { boundDeckRowHeight, normaliseDeckRowHeights } from "./rowHeights";

it("bounds imported heights and accepts only up to four slots", () => {
  expect(normaliseDeckRowHeights([1, 280.6, 99999, 370, 480])).toEqual([248, 281, 1600, 370]);
  expect(boundDeckRowHeight(Number.POSITIVE_INFINITY)).toBe(248);
});
it("retains holes but ignores invalid or trailing empty heights", () => {
  expect(normaliseDeckRowHeights([undefined, 270, null, "400"])).toEqual([null, 270]);
  expect(normaliseDeckRowHeights({ 0: 300 })).toEqual([]);
});
