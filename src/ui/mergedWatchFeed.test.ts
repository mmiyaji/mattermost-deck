import { describe, expect, it, vi } from "vitest";
import type { MattermostPost } from "../mattermost/api";
import { combineMergedWatchPosts, createMergedWatchSourceRegistry, mergedWatchSourceKey, type MergedWatchFeedResult } from "./mergedWatchFeed";
import { normaliseMergedWatchChannels } from "./mergedWatchSelection";
import { normaliseColumns } from "./storage";
import { shouldGroupAdjacentPosts } from "./postGrouping";

const row = (id: string, channel: string, create_at: number, update_at?: number): MattermostPost =>
  ({ id, channel_id: channel, user_id: "writer", message: id, create_at, update_at });

describe("merged watch layout", () => {
  it("restores only unique, bounded, safe selected IDs in its own pane", () => {
    expect(normaliseMergedWatchChannels(["1", "1", "../outside", "", false, "2", "3", "4", "5", "6"]))
      .toEqual(["1", "2", "3", "4", "5"]);
    const layout = normaliseColumns({ columns: [
      { id: "combined", type: "mergedWatch", teamId: "team", channelId: "ignored", channelIds: ["incident", "release", "release"] },
      { id: "single", type: "channelWatch", teamId: "team", channelId: "release", channelIds: ["ignored"] },
      { id: "unset", type: "mergedWatch", channelIds: ["never-fetch-without-team"] },
    ] });
    expect(layout[0]).toMatchObject({ id: "combined", type: "mergedWatch", teamId: "team", channelIds: ["incident", "release"] });
    expect(layout[0].channelId).toBeUndefined();
    expect(layout[1].channelIds).toBeUndefined();
    expect(layout[2].channelIds).toBeUndefined();
    expect(normaliseColumns(JSON.parse(JSON.stringify(layout)))).toEqual(layout);
  });
});

describe("shared source registry", () => {
  it("delegates refresh to one visible owner, shares bounded rows and forgets the final lease", () => {
    const feeds = createMergedWatchSourceRegistry();
    const key = mergedWatchSourceKey("http://test/", "user", "ops");
    const sameChannelOtherAccount = mergedWatchSourceKey("http://test/", "another-user", "ops");
    const observe = vi.fn();
    const first = vi.fn();
    const second = vi.fn();
    const stopObserving = feeds.subscribe(key, observe);
    const forgetA = feeds.registerProducer(key, first);
    const forgetB = feeds.registerProducer(key, second);
    expect(feeds.refreshProducer(key)).toBe(true);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
    expect(feeds.hasProducer(sameChannelOtherAccount)).toBe(false);
    feeds.publish(key, { status: "ready", posts: Array.from({ length: 32 }, (_, i) => row(String(i), "ops", i)), startedAt: 1 });
    expect(observe.mock.lastCall?.[1].posts).toHaveLength(20);
    expect(feeds.hasWindow(sameChannelOtherAccount)).toBe(false);
    forgetA();
    expect(feeds.refreshProducer(key)).toBe(true);
    expect(second).toHaveBeenCalledOnce();
    forgetB();
    expect(observe.mock.lastCall).toEqual(["owner"]);
    expect(feeds.refreshProducer(key)).toBe(false);
    stopObserving();
    const inherited = vi.fn();
    feeds.subscribe(key, inherited)();
    expect(inherited).not.toHaveBeenCalled();
  });
  it("revokes a window and disallows an older response from reopening it", () => {
    const feeds = createMergedWatchSourceRegistry();
    const observe = vi.fn();
    const key = mergedWatchSourceKey("http://test/", "user", "ops");
    feeds.subscribe(key, observe);
    feeds.publish(key, { status: "ready", posts: [row("prior", "ops", 1)], startedAt: 1 });
    feeds.publish(key, { status: "unavailable", startedAt: 3 });
    feeds.publish(key, { status: "ready", posts: [row("late", "ops", 2)], startedAt: 2 });
    expect(observe.mock.lastCall).toEqual(["posts", { status: "unavailable", startedAt: 3 }]);
    expect(feeds.hasWindow(key)).toBe(false);
  });
});

describe("combined feed", () => {
  it("preserves latest-first and canonical row revision, excludes removed sources, deletions and old socket-only rows", () => {
    const a = row("a", "ops", 16, 18);
    const b = row("b", "release", 20, 21);
    const missing = row("secret", "restricted", 25);
    const removed = row("removed", "release", 21);
    const events = [
      { post: row("a", "ops", 16, 17), receivedAt: 28 },
      { post: row("new", "ops", 23), receivedAt: 26 },
      { post: row("old", "ops", 9), receivedAt: 10 },
      { post: row("foreign", "unselected", 30), receivedAt: 30 },
      { post: row("secret-2", "restricted", 30), receivedAt: 30 },
    ];
    const sources = new Map([
      ["ops", { posts: [a, missing], startedAt: 24 }],
      ["release", { posts: [b, removed], startedAt: 24 }],
      ["restricted", { posts: [missing], startedAt: 24 }],
    ]);
    const posts = combineMergedWatchPosts(sources, events, new Set(["removed"]), new Set(["restricted"]));
    expect(posts.map(p => p.id)).toEqual(["new", "b", "a"]);
    expect(posts.at(-1)).toBe(a);
    expect(shouldGroupAdjacentPosts({ ...a, root_id: "invalid-cross-channel" },
      { ...b, root_id: "invalid-cross-channel" })).toBe(false);
  });
  it("bounds history both per source and overall", () => {
    const sources = new Map(Array.from({ length: 5 }, (_, i) => [
      String(i), { startedAt: 0, posts: Array.from({ length: 48 }, (_, j) => row(i + "-" + j, String(i), i * 100 + j)) },
    ]));
    const posts = combineMergedWatchPosts(sources, [], new Set(), new Set());
    expect(posts).toHaveLength(80);
    expect(posts.filter(post => post.channel_id === "4")).toHaveLength(20);
    expect(posts[0].id).toBe("4-47");
  });
});


describe("fallback fetch lease", () => {
  const scope = "same-team-account-epoch";
  const key = mergedWatchSourceKey("https://example.test/", "viewer", "ops");
  const result = (id: string, startedAt: number): MergedWatchFeedResult => ({ status: "ready", posts: [row(id, "ops", startedAt)], startedAt });

  it("shares in-flight and completed fetches between offset watchers, then admits one next refresh", async () => {
    let now = 0;
    const feeds = createMergedWatchSourceRegistry(() => now);
    const first = vi.fn();
    const second = vi.fn();
    feeds.subscribe(key, first, scope);
    const load = vi.fn(async () => result("release", 1));
    const firstFetch = feeds.requestFallback(key, scope, 45_000, false, load);
    feeds.subscribe(key, second, scope);
    const parallel = feeds.requestFallback(key, scope, 45_000, false, load);
    expect(parallel).toBe(firstFetch);
    await parallel;
    now = 22_500;
    await feeds.requestFallback(key, scope, 45_000, false, load);
    expect(load).toHaveBeenCalledOnce();
    expect(first.mock.lastCall?.[1].posts.map((p: MattermostPost) => p.id)).toEqual(["release"]);
    expect(second.mock.lastCall).toEqual(first.mock.lastCall);
    now = 45_000;
    await feeds.requestFallback(key, scope, 45_000, false, load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("manual refresh bypasses a recent window and failure cooldown; denial remains visible", async () => {
    let now = 0;
    const feeds = createMergedWatchSourceRegistry(() => now);
    const observe = vi.fn();
    feeds.subscribe(key, observe, scope);
    const load = vi.fn<() => Promise<MergedWatchFeedResult | null>>()
      .mockResolvedValueOnce(result("release", 10))
      .mockResolvedValueOnce({ status: "unavailable", startedAt: 20 })
      .mockRejectedValueOnce(new Error("temporary network failure"))
      .mockResolvedValueOnce(result("newer", 30));
    await feeds.requestFallback(key, scope, 45_000, false, load);
    await feeds.requestFallback(key, scope, 45_000, true, load);
    expect(observe.mock.lastCall).toEqual(["posts", { status: "unavailable", startedAt: 20 }]);
    expect(feeds.hasWindow(key, scope)).toBe(false);
    now = 1000;
    await feeds.requestFallback(key, scope, 45_000, false, load);
    expect(load).toHaveBeenCalledTimes(2);
    await feeds.requestFallback(key, scope, 45_000, true, load);
    await feeds.requestFallback(key, scope, 45_000, false, load);
    expect(load).toHaveBeenCalledTimes(3);
    await feeds.requestFallback(key, scope, 45_000, true, load);
    expect(load).toHaveBeenCalledTimes(4);
    expect(observe.mock.lastCall?.[1].posts.map((p: MattermostPost) => p.id)).toEqual(["newer"]);
  });

  it("drops late responses after owner takeover, disconnect, and a permission epoch change", async () => {
    const feeds = createMergedWatchSourceRegistry(() => 0);
    const oldWatch = vi.fn();
    const stopOldWatch = feeds.subscribe(key, oldWatch, scope);
    let resolve!: (value: MergedWatchFeedResult) => void;
    const pending = () => new Promise<MergedWatchFeedResult>(done => { resolve = done; });
    const takeover = feeds.requestFallback(key, scope, 45_000, false, pending);
    await Promise.resolve();
    const stopOwner = feeds.registerProducer(key, vi.fn());
    resolve(result("stale-direct-fetch", 10));
    await takeover;
    expect(oldWatch.mock.calls.filter(args => args[0] === "posts")).toEqual([]);
    stopOwner();
    const disconnected = feeds.requestFallback(key, scope, 45_000, false, pending);
    await Promise.resolve();
    const newerScope = "new-permission-epoch";
    const newerWatch = vi.fn();
    const stopNewerWatch = feeds.subscribe(key, newerWatch, newerScope);
    resolve(result("stale-permission", 20));
    await disconnected;
    expect(newerWatch).not.toHaveBeenCalled();
    expect(oldWatch.mock.calls.filter(args => args[0] === "posts")).toEqual([]);
    stopOldWatch();

    const closed = feeds.requestFallback(key, newerScope, 45_000, false, pending);
    await Promise.resolve();
    stopNewerWatch();
    resolve(result("stale-after-close", 30));
    await closed;
    expect(newerWatch).not.toHaveBeenCalled();
    expect(feeds.hasWindow(key, newerScope)).toBe(false);
  });
});
