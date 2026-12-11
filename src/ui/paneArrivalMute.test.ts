import { afterEach, describe, expect, it, vi } from "vitest";
import { createPaneArrivalMuteStore, getPaneArrivalMuteTargets } from "./paneArrivalMute";

afterEach(() => vi.useRealTimers());

describe("pane arrival mutes", () => {
  it("uses one deadline, isolates panes, and only notifies the pane that changed", () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const store = createPaneArrivalMuteStore();
    const a = vi.fn(), b = vi.fn();
    store.subscribe("a", a);
    store.subscribe("b", b);
    const stop = store.start();
    store.mute("a", "a-target", 15);
    store.mute("b", "b-target", 60);
    expect(vi.getTimerCount()).toBe(1);
    expect(store.read("a", "a-target")).toBe(900_000);
    expect(store.read("b", "b-target")).toBe(3_600_000);
    vi.advanceTimersByTime(900_000);
    expect(store.read("a", "a-target")).toBeNull();
    expect(store.read("b", "b-target")).toBe(3_600_000);
    expect(a).toHaveBeenCalledTimes(2);
    expect(b).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(1);
    stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("checks wall time when returning from sleep, and permits early release", () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const store = createPaneArrivalMuteStore();
    store.start();
    const changed = vi.fn();
    store.subscribe("a", changed);
    store.mute("a", "dev", 30);
    vi.setSystemTime(45 * 60_000);
    store.refresh();
    expect(store.read("a", "dev")).toBeNull();
    expect(changed).toHaveBeenCalledTimes(2);
    store.mute("a", "dev", 30);
    store.release("a", "different-target");
    expect(store.read("a", "dev")).not.toBeNull();
    store.release("a", "dev");
    expect(store.read("a", "dev")).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("retains layout moves, not removed/retargeted or different-account panes", () => {
    vi.useFakeTimers();
    const before = getPaneArrivalMuteTargets([
      { id: "a", type: "mentions", teamId: "dev" },
      { id: "review", type: "mentions", mentionReview: true },
      { id: "b", type: "channelWatch", teamId: "dev", channelId: "alpha" },
      { id: "draft", type: "channelWatch", channelId: "alpha" },
      { id: "c", type: "dmWatch", channelId: "dm" },
      { id: "merged", type: "mergedWatch", teamId: "dev", channelIds: ["alpha"] },
      { id: "search", type: "search", teamId: "dev", query: "hello" },
    ]);
    expect([...before.keys()]).toEqual(["a", "b", "c"]);
    const store = createPaneArrivalMuteStore();
    for (const [pane, target] of before.entries()) store.mute(pane, target, 30);
    const after = getPaneArrivalMuteTargets([
      { id: "b", type: "channelWatch", teamId: "dev", channelId: "beta" },
      { id: "a", type: "mentions", teamId: "dev", width: 300, row: 1, customTitle: "Moved" },
    ]);
    store.retain(after);
    expect(store.read("a", after.get("a")!)).not.toBeNull();
    expect(store.read("b", before.get("b")!)).toBeNull();
    expect(store.read("c", before.get("c")!)).toBeNull();
    expect(createPaneArrivalMuteStore().read("a", after.get("a")!)).toBeNull();
  });
});
