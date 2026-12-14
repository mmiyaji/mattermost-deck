import { afterEach, describe, expect, it, vi } from "vitest";
import { createPostMentionLookup } from "./postMentionLookup";
import type { MattermostUser } from "../mattermost/api";

afterEach(() => vi.useRealTimers());

describe("background post mention lookup", () => {
  it("shares one request across visible posts, skips existing names and remembers misses", async () => {
    vi.useFakeTimers();
    const fetchUsers = vi.fn(async (names: string[]) =>
      names.filter(name => name === "sam").map(name => ({id: name, username: name})));
    const publish = vi.fn();
    const lookup = createPostMentionLookup({known: name => name === "known", fetchUsers, publish, current: () => true});
    lookup.resolve("@known @sam @missing");
    lookup.resolve("another pane: @sam @missing");
    expect(fetchUsers).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(fetchUsers.mock.calls).toEqual([[["sam", "missing"]]]);
    expect(publish).toHaveBeenCalledWith([{id: "sam", username: "sam"}]);
    lookup.resolve("@missing");
    await vi.advanceTimersByTimeAsync(100);
    expect(fetchUsers).toHaveBeenCalledTimes(1);
    lookup.reset();
  });

  it("drops in-flight results when the account changes and clears scheduled work on reset", async () => {
    vi.useFakeTimers();
    let complete: (users: MattermostUser[]) => void = () => undefined;
    const fetchUsers = vi.fn(() => new Promise<MattermostUser[]>(resolve => { complete = resolve; }));
    const publish = vi.fn();
    let current = true;
    const lookup = createPostMentionLookup({known: () => false, fetchUsers, publish, current: () => current});
    lookup.resolve("@sam");
    await vi.advanceTimersByTimeAsync(100);
    lookup.resolve("@queued");
    current = false;
    complete([{id: "sam", username: "sam"}]);
    await vi.advanceTimersByTimeAsync(100);
    expect(fetchUsers).toHaveBeenCalledTimes(1);
    expect(publish).not.toHaveBeenCalled();
    current = true;
    lookup.resolve("@new");
    lookup.reset();
    await vi.advanceTimersByTimeAsync(200);
    expect(fetchUsers).toHaveBeenCalledTimes(1);
  });
});
