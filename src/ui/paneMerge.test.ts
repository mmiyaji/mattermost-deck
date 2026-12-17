import { describe, expect, test } from "vitest";
import type { DeckColumn } from "./layout";
import { mergeChannelPanes, planPaneMerge, splitChannelPanes } from "./paneMerge";

const pane = (id: string, channelId = id): DeckColumn => ({ id, type: "channelWatch", channelId, teamId: "team" });
const watch = (id: string, ...channelIds: string[]): DeckColumn => ({ id, type: "mergedWatch", channelIds, teamId: "team" });

describe("channel pane merge", () => {
  test("keeps the target slot, width, lock, and custom title; lifts the source out", () => {
    const source = { ...pane("source", "incoming"), row: 0 as const, width: 390 };
    const destination: DeckColumn = { ...pane("target", "existing"), row: 1, width: 250, autoWidthLock: 280,
      autoWidthLockGeneration: "c78525e5-d7e1-4aa1-b601-dd8f3e99b993", customTitle: "Watch", teamId: "team",
      teamLabel: "Old team", channelLabel: "Old channel", unreadOnly: true };
    const unrelated = { ...pane("elsewhere"), row: 0 as const };
    const original = [source, unrelated, destination];
    const after = mergeChannelPanes(original, source.id, destination.id);
    expect(after[0]).toBe(unrelated);
    expect(after[1]).toEqual({
      id: destination.id, type: "mergedWatch", channelIds: ["existing", "incoming"],
      row: 1, width: 250, autoWidthLock: 280, autoWidthLockGeneration: destination.autoWidthLockGeneration, customTitle: "Watch",
      teamId: "team", teamLabel: "Old team",
    });
    expect(original).toEqual([source, unrelated, destination]);
  });
  test("deduplicates in destination order and supports an existing merged watch", () => {
    expect(planPaneMerge(watch("source", "b", "c", "d"), watch("target", "a", "b", "e")))
      .toEqual(["a", "b", "e", "c", "d"]);
  });
  test("does not hide merge overflow or erase a duplicate-only or unsupported pane", () => {
    const five = watch("target", "a", "b", "c", "d", "e");
    expect(planPaneMerge(pane("source", "f"), five)).toBeNull();
    expect(planPaneMerge(watch("source", "a", "b"), five)).toBeNull();
    expect(planPaneMerge(watch("source", "a", "b", "c", "d", "e", "f"), watch("target", "a"))).toBeNull();
    expect(planPaneMerge(pane("source", "invalid / id"), five)).toBeNull();
    expect(planPaneMerge({ id: "source", type: "channelWatch", teamId: "team" }, five)).toBeNull();
    expect(planPaneMerge({ id: "source", type: "dmWatch", channelId: "dm", teamId: "team" }, five)).toBeNull();
    expect(planPaneMerge(five, five)).toBeNull();
    expect(planPaneMerge({ ...pane("source", "f"), teamId: "another-team" }, watch("target", "a"))).toBeNull();
    expect(planPaneMerge({ ...pane("source", "f"), teamId: undefined }, watch("target", "a"))).toBeNull();
    const columns = [five, pane("source", "a")];
    expect(mergeChannelPanes(columns, "source", five.id)).toBe(columns);
  });
});

describe("splitting merged-watch sources", () => {
  const labels = new Map([["a", "Alpha"], ["b", "Bravo"], ["c", "Charlie"]]);
  const originalWatch = { ...watch("merged", "c", "b", "a"), row: 1 as const, width: 360, fullHeight: true as const,
    autoWidthLock: 440, teamLabel: "Team", customTitle: "Watch" };
  test("keeps all other sources watched, original settings, and independent ID", () => {
    const columns = [pane("first"), originalWatch, pane("last")];
    const [first, retained, detached, last] = splitChannelPanes(columns, "merged", "b", labels, true);
    expect(first).toEqual({ ...columns[0], row: 0 });
    expect(last).toEqual({ ...columns[2], row: 1 });
    expect(retained).toEqual({ ...originalWatch, channelIds: ["c", "a"] });
    expect(detached).toEqual({ id: expect.not.stringMatching(/^merged$/), type: "channelWatch", channelId: "b",
      channelLabel: "Bravo", teamId: "team", teamLabel: "Team", width: 360, row: 1 });
    expect(originalWatch.channelIds).toEqual(["c", "b", "a"]);
  });
  test("split all retains the first source in the original slot, keeps ordered unique IDs", () => {
    const result = splitChannelPanes([originalWatch], "merged", "all", labels, true);
    expect(result.map(column => column.channelId)).toEqual(["c", "b", "a"]);
    expect(result[0]).toMatchObject({ id: "merged", channelLabel: "Charlie", fullHeight: true, autoWidthLock: 440, customTitle: "Watch" });
    expect(result.every(column => column.type === "channelWatch" && !column.channelIds)).toBe(true);
    expect(new Set(result.map(column => column.id)).size).toBe(3);
    expect(result.filter(column => column.fullHeight).length).toBe(1);
  });
  test("converts the original when only one verified source is left", () => {
    const result = splitChannelPanes([watch("merged", "a", "b")], "merged", "a", labels, false);
    expect(result[0]).toEqual({ id: "merged", type: "channelWatch", channelId: "b", channelLabel: "Bravo", teamId: "team" });
    expect(result[1]?.channelId).toBe("a");
  });
  test("never strips unverifiable, oversized or duplicate sources from saved configuration", () => {
    const columns = [originalWatch];
    expect(splitChannelPanes(columns, "merged", "a", new Map([["a", "Alpha"]]), false)).toBe(columns);
    expect(splitChannelPanes(columns, "merged", "unknown", labels, false)).toBe(columns);
    for (const list of [["a"], ["a", "b", "a"], ["a", "b", "c", "d", "e", "f"]]) {
      const invalid = [watch("merged", ...list)];
      expect(splitChannelPanes(invalid, "merged", "all", labels, false)).toBe(invalid);
    }
  });
});
