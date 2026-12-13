import { describe, expect, it } from "vitest";
import { shouldScrollFullHeightWorkspace } from "./columnWidth";

describe("the full-height pane workspace", () => {
  it("uses the 8px pane gap and both 6px outer gutters for the right-hand width", () => {
    expect(shouldScrollFullHeightWorkspace(619, 300)).toBe(true);
    expect(shouldScrollFullHeightWorkspace(620, 300)).toBe(false);
  });
});
