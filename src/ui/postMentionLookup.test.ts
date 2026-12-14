import { afterEach, describe, expect, it, vi } from "vitest";
import { createPostMentionLookup } from "./postMentionLookup";
import type { MattermostUser } from "../mattermost/api";
import { MattermostApiError } from "../mattermost/errors";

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

  it("retries transient failures once and coalesces new visible handles into the same batch", async () => {
    vi.useFakeTimers();
    const fetchUsers = vi.fn(async (names: string[]) => names.map(name => ({ id: name, username: name })))
      .mockRejectedValueOnce(new MattermostApiError("POST", "/users/usernames", 502));
    const publish = vi.fn();
    const lookup = createPostMentionLookup({known: () => false, fetchUsers, publish, current: () => true});
    lookup.resolve("__@sam__");
    await vi.advanceTimersByTimeAsync(100);
    expect(fetchUsers.mock.calls).toEqual([[["sam"]]]);
    lookup.resolve("@sam @later");
    lookup.resolve("@later @sam");
    await vi.advanceTimersByTimeAsync(20_000);
    expect(fetchUsers).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetchUsers.mock.calls).toEqual([[["sam"]], [["sam", "later"]]]);
    expect(publish).toHaveBeenCalledWith([{id: "sam", username: "sam"}, {id: "later", username: "later"}]);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(fetchUsers).toHaveBeenCalledTimes(2);
  });

  it.each([403, 502])("stops after a permanent failure or the single retry (%s)", async status => {
    vi.useFakeTimers();
    const fetchUsers = vi.fn(async (_names: string[]) => { throw new MattermostApiError("POST", "/users/usernames", status); });
    const lookup = createPostMentionLookup({known: () => false, fetchUsers, publish: vi.fn(), current: () => true});
    lookup.resolve("@sam");
    await vi.advanceTimersByTimeAsync(100);
    lookup.resolve(Array.from({length: 65}, (_, index) => "@new" + index).join(" "));
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(fetchUsers).toHaveBeenCalledTimes(status === 502 ? 2 : 1);
    expect(fetchUsers.mock.calls.every(([names]) => names.length <= 32)).toBe(true);
  });

  it("cancels a scheduled retry on reset", async () => {
    vi.useFakeTimers();
    const fetchUsers = vi.fn(async (_names: string[]) => { throw new MattermostApiError("POST", "/users/usernames", 502); });
    const lookup = createPostMentionLookup({known: () => false, fetchUsers, publish: vi.fn(), current: () => true});
    lookup.resolve("@sam");
    await vi.advanceTimersByTimeAsync(100);
    lookup.reset();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetchUsers).toHaveBeenCalledTimes(1);
  });

  it("fails open at the queue cap and accepts the handle on a later visibility event", async () => {
    vi.useFakeTimers();
    const fetchUsers = vi.fn(async (_names: string[]) => []);
    const lookup = createPostMentionLookup({known: () => false, fetchUsers, publish: vi.fn(), current: () => true});
    for (let page = 0; page < 4; page++) {
      lookup.resolve(Array.from({length: 32}, (_, index) => "@unique" + (32 * page + index)).join(" "));
    }
    lookup.resolve("@overflow");
    await vi.advanceTimersByTimeAsync(400);
    expect(fetchUsers.mock.calls.map(([names]) => names.length)).toEqual([32, 32, 32, 32]);
    lookup.resolve("@overflow");
    await vi.advanceTimersByTimeAsync(100);
    expect(fetchUsers).toHaveBeenLastCalledWith(["overflow"]);
  });
});
