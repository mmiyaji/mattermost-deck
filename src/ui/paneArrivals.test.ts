import { describe, expect, it, vi } from "vitest";
import { createPaneArrivals, detectPaneArrivals } from "./paneArrivals";
import { insertArrivalSeparator, type PostListEntry } from "./postHelpers";

describe("pane arrival tracking", () => {
  it("counts only previously unseen posts at the newest edge, not older pages or edits", () => {
    const before = [{ id: "before", create_at: 10 }, { id: "old", create_at: 6 }];
    const sameTime = { id: "same-time", create_at: 10 };
    const newest = { id: "newest", create_at: 15 };
    const edited = { ...before[0], message: "edit" };
    expect(detectPaneArrivals(before, [newest, edited, sameTime, before[1], { id: "page", create_at: 2 }])).toEqual([newest, sameTime]);
    expect(detectPaneArrivals([], [newest])).toEqual([newest]);
  });

  it("keeps independent notices per pane and emits only real changes", () => {
    const registry = createPaneArrivals();
    const listener = vi.fn();
    const dispose = registry.subscribe(listener);
    const first = { id: "first", title: "Dev", subtitle: "Team A", count: 4, jump: vi.fn() };
    registry.put(first);
    registry.put({ ...first });
    registry.put({ ...first, id: "second", subtitle: "Team B", count: 1 });
    expect(registry.snapshot().map(({ id, count }) => ({ id, count }))).toEqual([{ id: "first", count: 4 }, { id: "second", count: 1 }]);
    registry.clear("first");
    registry.clear("first");
    expect(registry.snapshot()).toEqual([{ ...first, id: "second", subtitle: "Team B", count: 1 }]);
    expect(listener).toHaveBeenCalledTimes(3);
    dispose();
    registry.clear("second");
    expect(listener).toHaveBeenCalledTimes(3);
  });
});

describe("Deck-only new-post divider", () => {
  const post = (id: string): PostListEntry => ({ type: "post", key: id, post: { id } as Extract<PostListEntry, { type: "post" }>["post"] });
  const newest = post("newest"), boundary = post("boundary"), older = post("older");
  const date: PostListEntry = { type: "separator", key: "date", label: "Yesterday" };
  const unread: PostListEntry = { type: "unread-separator", key: "unread-separator" };
  it("inserts between old and new (including when the renderer reverses the entries)", () => {
    const list = [newest, boundary, older];
    expect(insertArrivalSeparator(list, "boundary").map(x => x.key)).toEqual(["newest", "boundary", "arrival-separator", "older"]);
    expect(insertArrivalSeparator(list, "removed")).toBe(list);
    expect(insertArrivalSeparator(list)).toBe(list);
  });
  it("keeps an existing unread line when it marks the same boundary even across a date", () => {
    const same = [newest, boundary, date, unread, older];
    expect(insertArrivalSeparator(same, "boundary")).toBe(same);
    expect(insertArrivalSeparator([newest, unread, boundary, older], "boundary").map(x => x.key)).toEqual(["newest", "unread-separator", "boundary", "arrival-separator", "older"]);
  });
});
