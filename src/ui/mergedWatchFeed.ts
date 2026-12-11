import type { MattermostPost } from "../mattermost/api";
import { MERGED_WATCH_MAX_POSTS, MERGED_WATCH_POSTS_PER_CHANNEL } from "./mergedWatchSelection";

export type MergedWatchFeedResult =
  | { status: "ready"; posts: MattermostPost[]; startedAt: number }
  | { status: "unavailable" | "error"; startedAt: number };
type FeedListener = (change: "posts" | "owner", result?: MergedWatchFeedResult) => void;
interface FallbackLease {
  scope: string;
  nextAutoAt: number;
  pending?: Promise<void>;
}
interface Entry {
  producers: Set<() => void>;
  listeners: Map<FeedListener, string | undefined>;
  last?: MergedWatchFeedResult;
  lastScope?: string;
  activeScope?: string;
  fallback?: FallbackLease;
}

// A mounted ChannelWatch owns the normal refresh. The merged pane listens
// to that source instead of inventing a second timer for the same channel.
// This store keeps no channel payload after the final consumer leaves.
export function createMergedWatchSourceRegistry(now: () => number = () => performance.now()) {
  const entries = new Map<string, Entry>();
  const open = (key: string) => {
    let entry = entries.get(key);
    if (!entry) {
      entry = { producers: new Set(), listeners: new Map() };
      entries.set(key, entry);
    }
    return entry;
  };
  const dispose = (key: string, entry: Entry) => {
    if (!entry.producers.size && !entry.listeners.size && entries.get(key) === entry) entries.delete(key);
  };
  const hasScope = (entry: Entry, scope: string) => [...entry.listeners.values()].some(active => active === scope);
  const publish = (entry: Entry, result: MergedWatchFeedResult, scope?: string) => {
    const last = scope === undefined || entry.lastScope === undefined || entry.lastScope === scope ? entry.last : undefined;
    if (last && (last.startedAt > result.startedAt ||
      last.startedAt === result.startedAt && last.status === "unavailable" && result.status === "ready")) return;
    const bounded = result.status === "ready" ? {
      ...result, posts: result.posts.slice(0, MERGED_WATCH_POSTS_PER_CHANNEL),
    } : result;
    entry.last = bounded;
    entry.lastScope = scope;
    entry.listeners.forEach((listenerScope, listener) => {
      if (scope === undefined || scope === listenerScope) listener("posts", bounded);
    });
  };
  return {
    registerProducer(key: string, refresh: () => void): () => void {
      const entry = open(key);
      const becameOwned = entry.producers.size === 0;
      entry.producers.add(refresh);
      if (becameOwned) {
        entry.fallback = undefined;
        entry.listeners.forEach((_scope, listener) => listener("owner"));
      }
      return () => {
        if (!entry.producers.delete(refresh)) return;
        if (!entry.producers.size) entry.listeners.forEach((_scope, listener) => listener("owner"));
        dispose(key, entry);
      };
    },
    subscribe(key: string, listener: FeedListener, scope?: string): () => void {
      const entry = open(key);
      entry.listeners.set(listener, scope);
      if (scope !== undefined && entry.activeScope !== scope) {
        entry.activeScope = scope;
        entry.fallback = undefined;
      }
      if (entry.last && (entry.lastScope === undefined || entry.lastScope === scope)) listener("posts", entry.last);
      return () => {
        entry.listeners.delete(listener);
        dispose(key, entry);
      };
    },
    hasProducer(key: string): boolean {
      return !!entries.get(key)?.producers.size;
    },
    hasWindow(key: string, scope?: string): boolean {
      const entry = entries.get(key);
      return entry?.last?.status === "ready" && (scope === undefined || entry.lastScope === undefined || entry.lastScope === scope);
    },
    refreshProducer(key: string): boolean {
      const refresh = entries.get(key)?.producers.values().next().value;
      if (!refresh) return false;
      refresh();
      return true;
    },
    publish(key: string, result: MergedWatchFeedResult): void {
      const entry = entries.get(key);
      if (entry) publish(entry, result);
    },
    requestFallback(key: string, scope: string, interval: number, manual: boolean,
      load: () => Promise<MergedWatchFeedResult | null>): Promise<void> {
      const entry = entries.get(key);
      if (!entry || entry.producers.size || entry.activeScope !== scope || !hasScope(entry, scope)) return Promise.resolve();
      let lease = entry.fallback;
      if (!lease || lease.scope !== scope) {
        lease = { scope, nextAutoAt: -Infinity };
        entry.fallback = lease;
      }
      if (lease.pending) return lease.pending;
      if (!manual && now() < lease.nextAutoAt) return Promise.resolve();

      const current = lease;
      const active = () => entries.get(key) === entry && entry.fallback === current &&
        !entry.producers.size && hasScope(entry, scope);
      const backoff = Math.min(5000, interval);
      // The pane keeps its existing timer. Only the first consumer passing
      // the monotonic deadline performs I/O; the others already share the window.
      current.pending = Promise.resolve().then(async () => {
        if (!active()) return;
        try {
          const result = await load();
          if (!active()) return;
          current.nextAutoAt = now() + (result?.status === "ready" ? interval : backoff);
          if (result) publish(entry, result, scope);
        } catch {
          if (active()) current.nextAutoAt = now() + backoff;
        }
      }).finally(() => {
        current.pending = undefined;
      });
      return current.pending;
    },
  };
}

export const mergedWatchSources = createMergedWatchSourceRegistry();
export const mergedWatchSourceKey = (base: string, account: string, channel: string): string =>
  JSON.stringify([base, account, channel]);

export function combineMergedWatchPosts(
  sources: ReadonlyMap<string, { posts: readonly MattermostPost[]; startedAt: number }>,
  events: readonly { post: MattermostPost; receivedAt?: number }[],
  deleted: ReadonlySet<string>,
  blocked: ReadonlySet<string>,
): MattermostPost[] {
  const posts = new Map<string, MattermostPost>();
  const countBySource = new Map<string, number>();
  const revision = (post: MattermostPost) => Math.max(post.create_at, post.update_at ?? 0, post.edit_at ?? 0);
  const add = (post: MattermostPost) => {
    if (post.delete_at || deleted.has(post.id)) return;
    const old = posts.get(post.id);
    if (!old || revision(old) < revision(post)) posts.set(post.id, post);
  };
  for (const [channelId, source] of sources) {
    if (blocked.has(channelId)) continue;
    for (const post of source.posts) if (post.channel_id === channelId) add(post);
  }
  for (const event of events) {
    const post = event.post;
    const source = sources.get(post.channel_id);
    // The REST window is authoritative except for a newer version of a current
    // row or an event that came in while a refresh request was in flight.
    if (!source || blocked.has(post.channel_id)) continue;
    if (!posts.has(post.id) && (event.receivedAt ?? revision(post)) < source.startedAt) continue;
    add(post);
  }
  const result: MattermostPost[] = [];
  for (const post of [...posts.values()].sort((a, b) => b.create_at - a.create_at || a.id.localeCompare(b.id))) {
    const count = countBySource.get(post.channel_id) ?? 0;
    if (count >= MERGED_WATCH_POSTS_PER_CHANNEL) continue;
    countBySource.set(post.channel_id, count + 1);
    result.push(post);
    if (result.length >= MERGED_WATCH_MAX_POSTS) break;
  }
  return result;
}
