import { useCallback, useMemo, useSyncExternalStore } from "react";
import type { MattermostPost } from "../mattermost/api";
import { reviewStorageClient, usesReviewDatabase, REVIEW_CHANGED_MESSAGE } from "./reviewStorageClient";

export interface ReviewEntry { post: MattermostPost; confirmedAt: number | null }
interface Snapshot { values: Record<string, unknown>; ready: boolean; error: string | null }
interface Store { snapshot: Snapshot; listeners: Set<() => void>; loaded: Promise<void>; queue: Promise<void>; pending: Record<string, unknown> | null; activeWrite?: { keys: Set<string>; changed: Set<string> }; postKeys: Map<string, Set<string>>; legacyCompactionChecked: boolean; hydrating: boolean; unlisten: () => void; cleanup?: ReturnType<typeof setTimeout> }
const stores = new Map<string, Store>();
const EMPTY_REVIEW_SNAPSHOT: Snapshot = { values: {}, ready: false, error: null };
const EMPTY_REVIEW_ENTRIES: ReviewEntry[] = [];
const CONFIRMED_BODY_CAP = 200;
export const reviewPrefix = (server: string, user: string) => `mattermostDeck.mentionReview.v1:${encodeURIComponent(server)}:${encodeURIComponent(user)}:`;
// Mattermost counts being added to a channel as a mention. Joins, leaves and
// the other system messages are channel noise that a mention search can match
// by name, so refuse them on write and hide any a previous version stored.
export function isReviewableMentionPost(post: MattermostPost): boolean {
  return !post.type?.startsWith("system_") || post.type === "system_add_to_channel";
}
export const reviewScope = (team?: string) => encodeURIComponent(team ?? "*");
const storage = (prefix: string) => usesReviewDatabase() ? reviewStorageClient(prefix) : typeof chrome !== "undefined" && chrome.storage?.local ? chrome.storage.local : null;
const message = (error: unknown) => error instanceof Error ? error.message : String(error);
function publish(store: Store, snapshot: Snapshot) { store.snapshot = snapshot; store.listeners.forEach(listener => listener()); }

// Reading a scope used to scan every key in the store. The index groups post
// keys by scope so a read touches only its own rows. It belongs to the store
// rather than the snapshot: each publish replaces `values`, so the memo that
// reads it re-runs anyway, and no copy per publish is needed.
function postKeyScope(prefix: string, key: string): string | null {
  const start = `${prefix}post:`;
  if (!key.startsWith(start)) return null;
  const rest = key.slice(start.length);
  const end = rest.indexOf(":");
  return end < 0 ? null : rest.slice(0, end);
}
function postKeyId(key: string): string {
  return key.slice(key.lastIndexOf(":") + 1);
}
function canonicalBodyKey(prefix: string, id: string): string {
  return `${prefix}body:${id}`;
}
function indexPostKey(store: Store, prefix: string, key: string, present: boolean): void {
  const scope = postKeyScope(prefix, key);
  if (scope === null) return;
  const bucket = store.postKeys.get(scope);
  if (!present) { bucket?.delete(key); if (bucket && !bucket.size) store.postKeys.delete(scope); return; }
  if (bucket) bucket.add(key); else store.postKeys.set(scope, new Set([key]));
}
function rebuildPostKeys(store: Store, prefix: string, values: Record<string, unknown>): void {
  store.postKeys.clear();
  for (const key of Object.keys(values)) indexPostKey(store, prefix, key, true);
}
/** This scope's indexed post keys, empty while no store holds the prefix. */
export function reviewScopeIndex(prefix: string, scope: string): ReadonlySet<string> {
  return stores.get(prefix)?.postKeys.get(scope) ?? new Set();
}
function getStore(prefix: string): Store {
  const existing = stores.get(prefix);
  if (existing) return existing;
  const store: Store = { snapshot: { values: {}, ready: false, error: null }, listeners: new Set(), loaded: Promise.resolve(), queue: Promise.resolve(), pending: {}, postKeys: new Map(), legacyCompactionChecked: false, hydrating: false, unlisten: () => {} };
  stores.set(prefix, store);
  const accept = (changes: Record<string, unknown>) => {
    const relevant = Object.entries(changes).filter(([key]) => key.startsWith(prefix));
    if (!relevant.length) return;
    const values = { ...store.snapshot.values };
    for (const [key, value] of relevant) { if (store.activeWrite?.keys.has(key)) store.activeWrite.changed.add(key); if (store.pending) store.pending[key] = value; if (value == null) delete values[key]; else values[key] = value; indexPostKey(store, prefix, key, value != null); if (key.startsWith(`${prefix}post:`) && value !== null && typeof value === "object") store.legacyCompactionChecked = false; }
    publish(store, { ...store.snapshot, values });
  };
  const changed = (changes: Record<string, chrome.storage.StorageChange>, area: string) => { if (area === "local") accept(Object.fromEntries(Object.entries(changes).map(([key, change]) => [key, change.newValue]))); };
  const localChanged = (event: StorageEvent) => {
    if (event.storageArea !== localStorage || !event.key) return;
    try { accept({ [event.key]: event.newValue === null ? null : JSON.parse(event.newValue) }); } catch { accept({ [event.key]: null }); }
  };
  // Listen before reading so changes arriving during hydration win over its snapshot.
  if (usesReviewDatabase()) {
    const remoteChanged = (event: { type?: string; prefix?: string; changes?: Record<string, unknown> }) => {
      if (event?.type === REVIEW_CHANGED_MESSAGE && event.prefix === prefix && event.changes) accept(event.changes);
    };
    const event = chrome.runtime.onMessage;
    event.addListener(remoteChanged);
    store.unlisten = () => event.removeListener(remoteChanged);
  }
  else if (storage(prefix)) {
    const event = chrome.storage.onChanged;
    event?.addListener(changed);
    store.unlisten = () => event?.removeListener(changed);
  }
  else if (typeof window !== "undefined") { window.addEventListener("storage", localChanged); store.unlisten = () => window.removeEventListener("storage", localChanged); }
  hydrateReview(prefix, store);
  scheduleReviewCleanup(prefix, store);
  return store;
}

function scheduleReviewCleanup(prefix: string, store: Store): void {
  clearTimeout(store.cleanup);
  if (store.listeners.size) return;
  store.cleanup = setTimeout(() => {
    const { loaded, queue } = store;
    void Promise.allSettled([loaded, queue]).then(() => {
      if (store.listeners.size || stores.get(prefix) !== store) return;
      if (loaded !== store.loaded || queue !== store.queue) {
        scheduleReviewCleanup(prefix, store);
        return;
      }
      stores.delete(prefix);
      try { store.unlisten(); } catch { /* The extension world may already have been torn down. */ }
    });
  }, 1000);
}

export function subscribeToMentionReview(prefix: string | null, listener: () => void): () => void {
  if (!prefix) return () => {};
  const store = getStore(prefix);
  clearTimeout(store.cleanup);
  store.listeners.add(listener);
  return () => {
    store.listeners.delete(listener);
    scheduleReviewCleanup(prefix, store);
  };
}

function hydrateReview(prefix: string, store: Store): Promise<void> {
  if (store.hydrating) return store.loaded;
  store.hydrating = true;
  store.pending = {};
  const previouslyReady = store.snapshot.ready;
  publish(store, { ...store.snapshot, error: null });
  store.loaded = (async () => {
    try {
      const area = storage(prefix);
      const all = area ? await area.get(null) : Object.fromEntries(Object.keys(localStorage).filter(key => key.startsWith(prefix)).flatMap(key => {
        try { return [[key, JSON.parse(localStorage.getItem(key)!)]]; } catch { return []; }
      }));
      const values: Record<string, unknown> = { ...Object.fromEntries(Object.entries(all).filter(([key]) => key.startsWith(prefix))), ...store.pending };
      for (const key of Object.keys(values)) if (values[key] == null) delete values[key];
      rebuildPostKeys(store, prefix, values);
      publish(store, { values, ready: true, error: null });
    } catch (error) {
      // Failed reads are never an authoritative empty snapshot. Keep the last
      // good values (and live notifications) so a retry cannot reopen decisions.
      publish(store, { ...store.snapshot, ready: previouslyReady, error: message(error) });
    }
    finally { store.pending = null; store.hydrating = false; }
  })();
  return store.loaded;
}

/** Retry only the authoritative adapter; never switch a failed runtime to legacy storage. */
export function retryReview(prefix: string): Promise<void> {
  const store = getStore(prefix);
  return hydrateReview(prefix, store);
}

/** Read the current immutable snapshot without initiating a mutation. */
export function reviewSnapshot(prefix: string): Readonly<Snapshot> {
  return getStore(prefix).snapshot;
}

// Decisions outlive history bodies. Neither pending posts nor confirmation/deletion
// markers expire: old server results must never become pending again after cleanup.
function retainedConfirmedIds(prefix: string, values: Record<string, unknown>, limit: number): Set<string> {
  const start = `${prefix}confirmed:`;
  return new Set(Object.entries(values)
    .filter(([key, value]) => key.startsWith(start) && typeof value === "number")
    .sort((a, b) => (b[1] as number) - (a[1] as number))
    .slice(0, limit).map(([key]) => key.slice(start.length)));
}
function historyBodyRemovals(prefix: string, values: Record<string, unknown>, limit: number): string[] {
  const retained = retainedConfirmedIds(prefix, values, limit);
  const removeBodies = new Set<string>();
  const removeDeletedMemberships = new Set<string>();
  for (const key of Object.keys(values)) {
    if (key.startsWith(`${prefix}body:`)) {
      const id = key.slice(`${prefix}body:`.length);
      if (values[`${prefix}deleted:${id}`] ||
        (typeof values[`${prefix}confirmed:${id}`] === "number" && !retained.has(id))) {
        removeBodies.add(key);
      }
      continue;
    }
    if (!key.startsWith(`${prefix}post:`)) continue;
    const id = postKeyId(key);
    if (values[`${prefix}deleted:${id}`]) {
      // Deleted decisions remain as small tombstones, so scope membership can
      // be dropped along with any legacy duplicated body.
      removeDeletedMemberships.add(key);
      if (typeof values[key] === "object" && values[key] !== null) removeBodies.add(key);
    } else if (typeof values[`${prefix}confirmed:${id}`] === "number" && !retained.has(id) &&
      typeof values[key] === "object" && values[key] !== null) {
      removeBodies.add(key);
    }
  }
  return [...removeBodies, ...removeDeletedMemberships];
}

// Older releases copied a full post into every matching scope. Compact those
// duplicates in-place before a new write so the migration frees quota instead
// of temporarily requiring room for a second copy. Pending membership and all
// confirmation/deletion decisions remain durable.
function compactLegacyDuplicates(prefix: string, values: Record<string, unknown>): Record<string, unknown> {
  const byId = new Map<string, Array<{ key: string; post: MattermostPost }>>();
  for (const [key, value] of Object.entries(values)) {
    if (!key.startsWith(`${prefix}post:`) || !value || typeof value !== "object" || typeof (value as MattermostPost).message !== "string") continue;
    const id = postKeyId(key);
    const group = byId.get(id) ?? [];
    group.push({ key, post: value as MattermostPost });
    byId.set(id, group);
  }
  const updates: Record<string, unknown> = {};
  for (const [id, group] of byId) {
    if (group.length < 2) continue;
    const newest = group.reduce((latest, current) =>
      (current.post.update_at ?? current.post.create_at) > (latest.post.update_at ?? latest.post.create_at) ? current : latest,
    );
    const canonical = values[canonicalBodyKey(prefix, id)] as MattermostPost | undefined;
    updates[canonicalBodyKey(prefix, id)] = canonical && (canonical.update_at ?? canonical.create_at) > (newest.post.update_at ?? newest.post.create_at) ? canonical : newest.post;
    for (const { key } of group) updates[key] = true;
  }
  return updates;
}
// Storage events can carry a later remote write before an earlier local promise
// resolves. Only apply its result to keys that have received no event since then.
async function persistReview(prefix: string, store: Store, sets: Record<string, unknown>, removes: string[]): Promise<void> {
  const keys = [...Object.keys(sets), ...removes];
  if (!keys.length) return;
  // Per-store writes are serialized. Only notifications during this write
  // can supersede its local result; do not retain historical per-key revisions.
  const write = { keys: new Set(keys), changed: new Set<string>() };
  store.activeWrite = write;
  try {
    const area = storage(prefix);
    let blocked: Set<string> | undefined;
    if (area) {
      if (Object.keys(sets).length) {
        const result = await area.set(sets);
        if (Array.isArray(result) && result.length) blocked = new Set(result);
      }
      if (removes.length) await area.remove(removes);
    } else {
      for (const [key, value] of Object.entries(sets)) localStorage.setItem(key, JSON.stringify(value));
      for (const key of removes) localStorage.removeItem(key);
    }
    const values = { ...store.snapshot.values };
    for (const key of keys) {
      if (write.changed.has(key)) continue;
      const present = key in sets && !blocked?.has(key);
      if (present) values[key] = sets[key]; else delete values[key];
      indexPostKey(store, prefix, key, present);
    }
    publish(store, { ...store.snapshot, values });
  } finally {
    store.activeWrite = undefined;
  }
}
async function cleanHistoryBodies(prefix: string, store: Store, limit: number, reopening = new Set<string>()): Promise<number> {
  const keys = historyBodyRemovals(prefix, store.snapshot.values, limit)
    .filter(key => !reopening.has(key.slice(key.lastIndexOf(":") + 1)));
  await persistReview(prefix, store, {}, keys);
  return keys.length;
}

// Each membership, confirmation and deletion has its own key. An updater may
// return `undefined` to explicitly remove a key (for example, to reopen a post).
export async function writeReview(prefix: string, update: Record<string, unknown> | ((values: Record<string, unknown>) => Record<string, unknown>)): Promise<void> {
  const store = getStore(prefix);
  const operation = store.queue.catch(() => undefined).then(async () => {
    await store.loaded;
    try {
      if (!store.snapshot.ready) throw new Error(store.snapshot.error ?? "Review storage has not loaded");
      if (!store.legacyCompactionChecked) {
        store.legacyCompactionChecked = true;
        const legacyCompaction = compactLegacyDuplicates(prefix, store.snapshot.values);
        if (Object.keys(legacyCompaction).length) {
          try { await persistReview(prefix, store, legacyCompaction, []); }
          catch { store.legacyCompactionChecked = false; }
        }
      }
      const requested = typeof update === "function" ? update(store.snapshot.values) : update;
      if (!Object.keys(requested).length) return;
      const reopening = new Set(Object.entries(requested)
        .filter(([key, value]) => key.startsWith(`${prefix}confirmed:`) && value === undefined)
        .map(([key]) => key.slice(`${prefix}confirmed:`.length)));
      // Free already confirmed/deleted bodies before allocating new storage.
      // A newly requested confirmation is not eligible until its decision saves.
      await cleanHistoryBodies(prefix, store, CONFIRMED_BODY_CAP, reopening).catch(() => 0);
      const sets: Record<string, unknown> = {}, removes: string[] = [];
      for (const [key, value] of Object.entries(requested)) { if (value === undefined) removes.push(key); else sets[key] = value; }
      try {
        await persistReview(prefix, store, sets, []);
      } catch (error) {
        // Under storage pressure discard even recent confirmed bodies, but keep
        // every decision and every pending post. If none can be freed, surface it.
        if (!/quota|exceed/i.test(message(error)) || !await cleanHistoryBodies(prefix, store, 0, reopening).catch(() => 0)) throw error;
        await persistReview(prefix, store, sets, []);
      }
      await persistReview(prefix, store, {}, removes);
      await cleanHistoryBodies(prefix, store, CONFIRMED_BODY_CAP).catch(() => 0);
      if (store.snapshot.error !== null) publish(store, { ...store.snapshot, error: null });
    } catch (error) {
      publish(store, { ...store.snapshot, error: message(error) });
      throw error;
    }
  });
  store.queue = operation;
  return operation;
}
/** Resolve membership inside the write queue, not a render's stale snapshot. */
export async function removeKnownReviewPosts(prefix: string, ids: string[]): Promise<void> {
  await writeReview(prefix, values => {
    const known = new Set(Object.keys(values).filter(key => key.startsWith(`${prefix}post:`)).map(postKeyId));
    return Object.fromEntries(ids.filter(id => known.has(id) && !values[`${prefix}deleted:${id}`])
      .map(id => [`${prefix}deleted:${id}`, Date.now()]));
  });
}

/** Preserve proved deletions even when no Review pane is keeping a snapshot. */
export async function recordKnownReviewDeletions(prefix: string, ids: string[]): Promise<void> {
  if (!ids.length) return;
  if (!usesReviewDatabase()) return removeKnownReviewPosts(prefix, ids);
  const unique = [...new Set(ids)];
  const client = reviewStorageClient(prefix);
  // A capture queued before the delete may still be hydrating or writing.
  // Drain it without opening a store for an inactive Review.
  await stores.get(prefix)?.queue.catch(() => undefined);
  for (let index = 0; index < unique.length; index += 100) {
    await client.tombstone(unique.slice(index, index + 100));
  }
}

export async function ingestReview(
  prefix: string, scope: string, posts: MattermostPost[], stillPresent: (id: string) => boolean = () => true,
): Promise<void> {
  await writeReview(prefix, current => {
    const values: Record<string, unknown> = {};
    const retained = retainedConfirmedIds(prefix, current, CONFIRMED_BODY_CAP);
    for (const post of posts) {
      if (!post.id || !stillPresent(post.id) || post.delete_at || !isReviewableMentionPost(post) || current[`${prefix}deleted:${post.id}`]) continue;
      if (typeof current[`${prefix}confirmed:${post.id}`] === "number" && !retained.has(post.id)) continue;
      const key = `${prefix}post:${scope}:${post.id}`;
      const bodyKey = canonicalBodyKey(prefix, post.id);
      const legacy = current[key] && typeof current[key] === "object" ? current[key] as MattermostPost : undefined;
      const canonical = current[bodyKey] as MattermostPost | undefined;
      const previous = legacy && (!canonical || (legacy.update_at ?? legacy.create_at) > (canonical.update_at ?? canonical.create_at)) ? legacy : canonical;
      if (previous === legacy && legacy && canonical !== legacy) values[bodyKey] = legacy;
      if (!current[bodyKey]) {
        values[bodyKey] = previous && (post.update_at ?? post.create_at) < (previous.update_at ?? previous.create_at) ? previous : post;
      } else if (!previous || (post.update_at ?? post.create_at) >= (previous.update_at ?? previous.create_at)) {
        if (!previous || previous.update_at !== post.update_at || previous.edit_at !== post.edit_at || previous.delete_at !== post.delete_at || previous.message !== post.message) values[bodyKey] = post;
      }
      // A single canonical body serves team and all-team feeds. Scope rows are
      // small durable indexes; confirmation state remains keyed by post id.
      if (current[key] == null || (typeof current[key] === "object" && current[key] !== null)) values[key] = true;
    }
    return values;
  });
}
// `postKeys` is this scope's index. Without it every key in the store is
// scanned, which the exported pure form still allows for callers holding only
// a plain record.
export function selectReview(values: Record<string, unknown>, prefix: string, scope: string, postKeys?: ReadonlySet<string>): ReviewEntry[] {
  const start = `${prefix}post:${scope}:`;
  const candidates = postKeys
    ? Array.from(postKeys, (key): [string, unknown] => [key, values[key]])
    : Object.entries(values);
  return candidates.flatMap(([key, value]) => {
    if (!key.startsWith(start)) return [];
    const id = postKeyId(key);
    const post = value && typeof value === "object"
      ? value as MattermostPost // Legacy body kept readable during migration.
      : values[canonicalBodyKey(prefix, id)] as MattermostPost | undefined;
    if (!post || typeof post.id !== "string" || typeof post.message !== "string" || typeof post.create_at !== "number" || !Number.isFinite(post.create_at) || post.delete_at || !isReviewableMentionPost(post) || values[`${prefix}deleted:${post.id}`]) return [];
    const confirmedAt = values[`${prefix}confirmed:${post.id}`];
    return [{ post, confirmedAt: typeof confirmedAt === "number" ? confirmedAt : null }];
  }).sort((a, b) => b.post.create_at - a.post.create_at);
}
export function useMentionReview(prefix: string | null, team?: string) {
  const scope = reviewScope(team);
  const subscribe = useCallback((listener: () => void) => subscribeToMentionReview(prefix, listener), [prefix]);
  // Rendering ordinary Mentions never opens the Review store. Enabled panes
  // acquire it on subscription, rather than during a potentially abandoned render.
  const read = useCallback(() => prefix ? stores.get(prefix)?.snapshot ?? EMPTY_REVIEW_SNAPSHOT : EMPTY_REVIEW_SNAPSHOT, [prefix]);
  const snapshot = useSyncExternalStore(subscribe, read);
  return {
    ...snapshot,
    retry: () => prefix ? retryReview(prefix) : Promise.resolve(),
    entries: useMemo(() => prefix && snapshot.ready
      ? selectReview(snapshot.values, prefix, scope, reviewScopeIndex(prefix, scope))
      : EMPTY_REVIEW_ENTRIES, [snapshot.values, snapshot.ready, prefix, scope]),
    confirm: (id: string, confirmed: boolean) => prefix
      ? writeReview(prefix, { [prefix + "confirmed:" + id]: confirmed ? Date.now() : undefined })
      : Promise.resolve(),
  };
}
