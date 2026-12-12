import { describe, expect, it, vi } from "vitest";
import type { MattermostPost } from "../mattermost/api";
import type { PostListEntry } from "./postHelpers";
import { initialWatchHistoryHeights } from "./initialPostHeights";
import { VirtualPostList } from "./VirtualPostList";

function post(index: number, overrides: Partial<MattermostPost> = {}): PostListEntry {
  const id = String(index);
  return { type: "post", key: id, post: {
    id, user_id: "sender", channel_id: "channel", create_at: index * 1000,
    message: "Short note", ...overrides,
  } };
}

describe("initial channel history sizing", () => {
  it("distinguishes an author header and a second text line", () => {
    const entries = Array.from({length: 42}, (_, i) => post(i));
    entries[2] = post(2, { message: "Short note\nSecond line" });
    const heights = initialWatchHistoryHeights(entries);
    expect(heights?.slice(0, 5)).toEqual([54, 28, 46, 28, 28]);
  });

  it("keeps full estimates for richer, longer, or decorated entries", () => {
    const entries = Array.from({length: 42}, (_, i) => post(i));
    entries[1] = post(1, { file_ids: ["1"] });
    entries[2] = post(2, { root_id: "r" });
    entries[3] = post(3, { message: "**A little markdown**" });
    entries[4] = post(4, { message: "あ".repeat(24) });
    entries[5] = post(5, { edit_at: 1 });
    entries[6] = post(6, { metadata: { priority: { priority: "urgent" } } });
    entries[7] = { type: "separator", key: "sep", label: "Today" };
    expect(initialWatchHistoryHeights(entries)?.slice(1, 8)).toEqual(Array(7).fill(128));
  });

  it("does not change the small or rich list's uniform estimate", () => {
    expect(initialWatchHistoryHeights([post(1)])).toBeUndefined();
    expect(initialWatchHistoryHeights(Array.from({length: 42}, (_, i) =>
      post(i, { message: "This is a much longer post. ".repeat(20) })))).toBeUndefined();
  });

  it("derives estimates once, on first nonempty data, and never on refresh", () => {
    const estimateInitialHeights = vi.fn(initialWatchHistoryHeights);
    const props = { entries: [] as PostListEntry[], estimateInitialHeights,
      viewport: {} as HTMLDivElement, compact: false, reversed: true, renderEntry: () => null };
    const initial = { initialHeights: undefined };
    expect(VirtualPostList.getDerivedStateFromProps(props, initial)).toBeNull();
    expect(estimateInitialHeights).not.toHaveBeenCalled();
    const entries = Array.from({length: 42}, (_, i) => post(i));
    const measured = VirtualPostList.getDerivedStateFromProps({ ...props, entries }, initial);
    expect(measured?.initialHeights).toHaveLength(42);
    expect(VirtualPostList.getDerivedStateFromProps({ ...props, entries: [...entries, post(42)] }, measured!)).toBeNull();
    expect(estimateInitialHeights).toHaveBeenCalledTimes(1);
  });
});
