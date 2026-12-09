import type { MattermostReaction } from "./api";

const POST_ID = /^[a-z0-9]{26}$/i;
const BATCH_SIZE = 16;
const COALESCE_MS = 40;
const MAX_PENDING = 256;
const MAX_CACHE = 512;
const SUCCESS_TTL_MS = 45_000;
const UNRESOLVED_TTL_MS = 10_000;

type Rows = MattermostReaction[] | undefined;
type Listener = () => void;
type Cached = { rows: Rows; expiresAt: number };
type Entry = { id: string; key: string; rows: Rows; listeners: Set<Listener> };

function readRows(payload: unknown, id: string): Rows {
  if (!payload || typeof payload !== "object" || Array.isArray(payload) || !Object.hasOwn(payload, id)) return;
  const rows = (payload as Record<string, unknown>)[id];
  // A missing/null/malformed entry is not evidence that the post has no reactions.
  if (Array.isArray(rows) && rows.every(row => row && row.post_id === id &&
    typeof row.user_id === "string" && POST_ID.test(row.user_id) && typeof row.emoji_name === "string")) return rows;
}

/** One per API context. Only subscribed, incomplete posts are eligible for the background read. */
export function createPostReactionFallbackBatcher(
  load: (getCurrentPostIds: () => string[]) => Promise<unknown>,
) {
  const watched = new Map<string, Entry>();
  const pending = new Set<Entry>();
  const cache = new Map<string, Cached>();
  let busy = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function keyFor(id: string, revision: number) { return id + ":" + revision; }
  function fromCache(key: string) {
    const saved = cache.get(key);
    return saved && saved.expiresAt > Date.now() ? saved : undefined;
  }
  function schedule() {
    if (busy || timer !== undefined || !pending.size) return;
    timer = setTimeout(() => {
      timer = undefined;
      void flush();
    }, COALESCE_MS);
  }
  async function flush() {
    const batch = [...pending].slice(0, BATCH_SIZE);
    if (!batch.length) return;
    for (const entry of batch) pending.delete(entry);
    busy = true;
    const current = (entry: Entry) => watched.get(entry.key) === entry;
    try {
      // Check again when the API scheduler actually starts the request: in the
      // meantime the rows can scroll away, the setting can turn off, or access can change.
      let started: Entry[] | undefined;
      const payload = await load(() => {
        started = batch.filter(current);
        return [...new Set(started.map(entry => entry.id))];
      }).catch(() => undefined);
      // Queue timeouts can fail before the scheduler prepares the batch;
      // give still-current subscribers the same backoff for that case.
      for (const entry of started ?? batch) {
        // Object identity rejects stale responses after unmount/re-enable or a context reset.
        if (!current(entry)) continue;
        const rows = readRows(payload, entry.id);
        entry.rows = rows;
        cache.delete(entry.key);
        cache.set(entry.key, { rows, expiresAt: Date.now() + (rows ? SUCCESS_TTL_MS : UNRESOLVED_TTL_MS) });
        if (cache.size > MAX_CACHE) {
          const oldest = cache.keys().next();
          if (!oldest.done) cache.delete(oldest.value);
        }
        for (const listener of entry.listeners) listener();
      }
    } finally {
      busy = false;
      schedule();
    }
  }

  return {
    getSnapshot(id: string, revision: number): Rows {
      const key = keyFor(id, revision);
      const entry = watched.get(key);
      return entry ? entry.rows : fromCache(key)?.rows;
    },
    subscribe(id: string, revision: number, listener: Listener): () => void {
      if (!POST_ID.test(id)) return () => {};
      const key = keyFor(id, revision);
      let entry = watched.get(key);
      if (!entry) {
        const saved = fromCache(key);
        // Avoid an unbounded remote work queue when many panes load at once.
        if (!saved && pending.size >= MAX_PENDING) return () => {};
        entry = { id, key, rows: saved?.rows, listeners: new Set() };
        watched.set(key, entry);
        if (saved) {
          cache.delete(key);
          cache.set(key, saved);
        } else {
          pending.add(entry);
          schedule();
        }
      }
      const listeners = entry.listeners;
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        const subscription = watched.get(key);
        if (listeners.size || subscription?.listeners !== listeners) return;
        watched.delete(key);
        pending.delete(subscription);
        if (!pending.size && timer !== undefined) {
          clearTimeout(timer);
          timer = undefined;
        }
      };
    },
    clear(reloadVisible = false): void {
      const previous = [...watched.values()];
      watched.clear();
      pending.clear();
      cache.clear();
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      if (reloadVisible) {
        // A same-account privacy clear requires fresh server authorization;
        // keep the subscription, but never accept a result for the old entry.
        for (const old of previous) {
          const entry: Entry = { ...old, rows: undefined };
          watched.set(entry.key, entry);
          if (pending.size < MAX_PENDING) pending.add(entry);
        }
        schedule();
      }
      for (const entry of previous) for (const listener of entry.listeners) listener();
    },
  };
}
