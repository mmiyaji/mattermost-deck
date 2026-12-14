import { describe, expect, it } from "vitest";
import { effectiveAutoWidthLock, restorePaneWidths, snapshotPaneWidths } from "./layout";
import { createPaneWidthPreferenceWriter, paneWidthPreferenceKeys } from "../paneWidthStorage";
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

describe("serialized pane width transitions", () => {
  const layoutKey = "mattermostDeck.layout.v1";
  const { mode, generation: generationKey } = paneWidthPreferenceKeys(layoutKey);
  const dismissed = "mattermostDeck.featureUpdateDismissed.v1:auto-pane-width";
  const fixture = (initial: Record<string, unknown> = {}) => {
    const stored: Record<string, unknown> = { ...initial };
    let calls = 0;
    const writer = createPaneWidthPreferenceWriter({
      get: async (keys: string[]) => Object.fromEntries(keys.map(key => [key, stored[key]])),
      set: async (next: Record<string, unknown>) => { Object.assign(stored, next); },
    } as Pick<typeof chrome.storage.local, "get" | "set">, () => [generation, next][calls++]);
    return { stored, writer };
  };

  it("does not retire another tab's new locks when a stale Keep races an Auto change", async () => {
    const { stored, writer } = fixture();
    const change = writer({ layoutKey, operation: "set", automatic: true, locks: "reset" });
    const keep = writer({ layoutKey, operation: "accept" });
    await expect(change).resolves.toBe(true);
    await expect(keep).resolves.toBe(false);
    expect(stored).toEqual({ [mode]: true, [generationKey]: generation });
  });

  it("honors an earlier dismissal and does not apply a stale preview", async () => {
    const { stored, writer } = fixture({ [generationKey]: generation });
    const close = writer({ layoutKey, operation: "dismiss" });
    const keep = writer({ layoutKey, operation: "accept", generation });
    await expect(close).resolves.toBe(true);
    await expect(keep).resolves.toBe(false);
    expect(stored).toEqual({ [generationKey]: generation, [dismissed]: true });
  });

  it("commits an eligible manual trial only once", async () => {
    const { stored, writer } = fixture();
    await expect(writer({ layoutKey, operation: "accept" })).resolves.toBe(true);
    await expect(writer({ layoutKey, operation: "accept" })).resolves.toBe(false);
    expect(stored).toEqual({ [mode]: true, [generationKey]: generation, [dismissed]: true });
  });
});
