import { describe, expect, it } from "vitest";
import { effectiveAutoWidthLock, restorePaneWidths, snapshotPaneWidths } from "./layout";
import { paneWidthPreferenceKeys } from "./paneWidthPreferences";
import { normaliseColumns } from "./storage";

const generation = "405174e2-6005-4fe1-9d7c-d2d3b980a787";
const next = "3a4736cd-ca36-4aa9-b6a5-5141ce12fa80";
const pane = { id: "a", type: "mentions", width: 270, autoWidthLock: 420 } as const;

describe("pane width preferences", () => {
  it("retains both the legacy mode key and isolation between different layouts", () => {
    expect(paneWidthPreferenceKeys("mattermostDeck.layout.v1")).toEqual({
      mode: "mattermostDeck.autoFitPaneWidths.v1",
      generation: "mattermostDeck.autoFitPaneWidths.v1:lockGeneration",
    });
    expect(paneWidthPreferenceKeys("scoped-layout").generation).toBe("scoped-layout:autoFitPaneWidths:lockGeneration");
    expect(paneWidthPreferenceKeys("other-layout").mode).not.toBe(paneWidthPreferenceKeys("scoped-layout").mode);
  });

  it("reads old locks until the reset and keeps manual widths through later resets", () => {
    expect(effectiveAutoWidthLock(pane, undefined)).toBe(420);
    expect(effectiveAutoWidthLock(pane, generation)).toBeUndefined();
    const [locked] = normaliseColumns([{ ...pane, autoWidthLockGeneration: generation }]);
    expect(effectiveAutoWidthLock(locked, generation)).toBe(420);
    expect(effectiveAutoWidthLock(locked, next)).toBeUndefined();
    expect(locked.width).toBe(270);
  });

  it("exports only live locks and restores a saved lock in the destination generation", () => {
    const tagged = { ...pane, autoWidthLockGeneration: generation };
    expect(snapshotPaneWidths([tagged], generation)).toEqual([pane]);
    const [resetSnapshot] = snapshotPaneWidths([tagged], next);
    expect(resetSnapshot.autoWidthLock).toBeUndefined();
    expect(resetSnapshot).not.toHaveProperty("autoWidthLockGeneration");
    const [restored] = restorePaneWidths([pane], next);
    expect(effectiveAutoWidthLock(restored, next)).toBe(420);
    expect(effectiveAutoWidthLock(restored, generation)).toBeUndefined();
    expect(snapshotPaneWidths([restored], next)).toEqual([pane]);
  });
});
