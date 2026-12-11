import { describe, expect, it, vi } from "vitest";
import { bodyCachePrivacyEpoch, invalidateBodyCacheMemory } from "./bodyCachePrivacyClient";
import { isSuccessfulPostFeedPayload, lastPostSyncSuccess, recordPostSyncSuccess, subscribePostSyncSuccess } from "./postSyncClock";

describe("diagnostic post sync clock", () => {
  const posts = { order: [], posts: {} };

  it("ignores health checks, write actions, and malformed success responses", () => {
    expect(isSuccessfulPostFeedPayload("/channels/channel/posts?page=0&per_page=20", "GET", posts)).toBe(true);
    expect(isSuccessfulPostFeedPayload("/api/v4/teams/team/posts/search", "POST", posts)).toBe(true);
    expect(isSuccessfulPostFeedPayload("/users/me/posts/flagged", "GET", posts)).toBe(true);
    expect(isSuccessfulPostFeedPayload("/users/me", "GET", posts)).toBe(false);
    expect(isSuccessfulPostFeedPayload("/posts", "POST", posts)).toBe(false);
    expect(isSuccessfulPostFeedPayload("/channels/channel/posts", "GET", { order: [] })).toBe(false);
    expect(isSuccessfulPostFeedPayload("/channels/channel/posts", "GET", { order: [], posts: [] })).toBe(false);
  });

  it("retains one valid success and rejects an earlier privacy epoch", () => {
    invalidateBodyCacheMemory();
    const before = bodyCachePrivacyEpoch();
    const update = vi.fn();
    const unsubscribe = subscribePostSyncSuccess(update);
    expect(lastPostSyncSuccess()).toBeNull();
    recordPostSyncSuccess(before, 100);
    recordPostSyncSuccess(before, 100);
    expect(lastPostSyncSuccess()).toBe(100);
    expect(update).toHaveBeenCalledTimes(1);
    invalidateBodyCacheMemory();
    recordPostSyncSuccess(before, 300);
    expect(lastPostSyncSuccess()).toBeNull();
    const current = bodyCachePrivacyEpoch();
    recordPostSyncSuccess(current, 90); // the wall clock can move backwards
    expect(lastPostSyncSuccess()).toBe(90);
    expect(update).toHaveBeenCalledTimes(2);
    unsubscribe();
    recordPostSyncSuccess(current, 200);
    expect(update).toHaveBeenCalledTimes(2);
  });
});
