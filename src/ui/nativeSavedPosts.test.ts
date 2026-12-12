import { describe, expect, it, vi } from "vitest";
import { parseSavedPostIds, parseSavedPostPreferenceEvent } from "../mattermost/savedPostPreferences";
import { createNativeSavedPosts } from "./nativeSavedPosts";

const me = "u".repeat(26), other = "v".repeat(26);
const a = "a".repeat(26), b = "b".repeat(26);
const row = (user_id = me, name = a, value = "true") => ({ user_id, category: "flagged_post", name, value });
const deferred = <T>() => { let done!: (value: T) => void; const promise = new Promise<T>(resolve => { done = resolve; }); return { promise, done }; };

describe("native private saved preferences", () => {
  it("uses a complete scoped preference response, rejecting malformed or other-user rows", () => {
    expect(parseSavedPostIds([row(), row(me, b, "false")], me)).toEqual(new Set([a]));
    expect(parseSavedPostIds([], me)).toEqual(new Set());
    expect(() => parseSavedPostIds([row(other)], me)).toThrow();
    expect(() => parseSavedPostIds({ error: "missing" }, me)).toThrow();
  });

  it("filters WS rows by the actual account, category, and post ID", () => {
    const parts = { preferences: JSON.stringify([row(), row(other), { ...row(), category: "display_settings" }, row(me, "bad-id")]) };
    expect(parseSavedPostPreferenceEvent("preferences_changed", parts, me, me)).toEqual([{ postId: a, saved: true }]);
    expect(parseSavedPostPreferenceEvent("preferences_deleted", parts, me, me)).toEqual([{ postId: a, saved: false }]);
    expect(parseSavedPostPreferenceEvent("preferences_changed", parts, me, other)).toEqual([]);
    expect(parseSavedPostPreferenceEvent("preferences_changed", { preferences: "invalid event" }, me)).toEqual([]);
  });

  it("coalesces explicit checks; a slow snapshot cannot overwrite a newer native deletion", async () => {
    const result = deferred<Set<string>>();
    const read = vi.fn(() => result.promise);
    const store = createNativeSavedPosts({ current: () => true, read, write: vi.fn() });
    expect(store.status(a)).toBe("unknown");
    const pending = store.revalidate();
    expect(store.revalidate()).toBe(pending);
    store.receive([{ postId: a, saved: false }]);
    store.receive([{ postId: a, saved: false }]);
    result.done(new Set([a, b]));
    await pending;
    expect(read).toHaveBeenCalledTimes(1);
    expect(store.status(a)).toBe("unsaved");
    expect(store.status(b)).toBe("saved");
    expect(store.getListRevision()).toBe(1);
  });

  it("serializes same-post changes, and the write plus its WS echo refresh Saved only once", async () => {
    const mutation = deferred<void>();
    const write = vi.fn(() => mutation.promise);
    const store = createNativeSavedPosts({ current: () => true, read: async () => new Set(), write });
    const update = vi.fn();
    store.subscribeList(update);
    await store.revalidate();
    const confirmed = vi.fn(() => expect(update).not.toHaveBeenCalled());
    const pending = store.toggle(a, false, confirmed);
    expect(store.status(a)).toBe("pending");
    expect(await store.toggle(a, false)).toBe("ignored");
    store.receive([{ postId: a, saved: true }]);
    expect(store.status(a)).toBe("pending");
    expect(store.getListRevision()).toBe(0);
    mutation.done(undefined);
    expect(await pending).toBe("updated");
    expect(store.status(a)).toBe("saved");
    expect(write).toHaveBeenCalledExactlyOnceWith(a, true);
    expect(confirmed).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("does not report or reissue a failed write; a signed-out scope cannot apply it", async () => {
    const result = deferred<void>();
    let current = true;
    const write = vi.fn().mockRejectedValueOnce(Error("failed")).mockReturnValue(result.promise);
    const store = createNativeSavedPosts({ current: () => current, read: async () => new Set([a]), write });
    await store.revalidate();
    expect(await store.toggle(a, true)).toBe("failed");
    expect(store.status(a)).toBe("retry");
    expect(store.getListRevision()).toBe(0);
    expect(write).toHaveBeenCalledTimes(1);
    await store.revalidate();
    const pending = store.toggle(a, true);
    current = false;
    result.done(undefined);
    expect(await pending).toBe("ignored");
    store.receive([{ postId: a, saved: false }]);
    expect(store.status(a)).toBe("unknown");
    expect(store.getListRevision()).toBe(0);
  });
});
