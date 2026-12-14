import type { MattermostUser } from "../mattermost/api";
import { unresolvedPostMentionUsernames } from "./postDisclosureText";

const LOOKUP_BATCH = 32;
const LOOKUP_QUEUE = 128;
const LOOKUP_DELAY_MS = 70;
const LOOKUP_CACHE_LIMIT = 2_000;
const NEGATIVE_TTL_MS = 5 * 60_000;
const RETRY_DELAY_MS = 30_000;

/** One bounded, coalesced background lookup for the visible rows across all panes. */
export function createPostMentionLookup({
  known, fetchUsers, publish, current,
}: {
  known: (username: string) => boolean;
  fetchUsers: (usernames: string[]) => Promise<MattermostUser[]>;
  publish: (users: MattermostUser[]) => void;
  current: () => boolean;
}) {
  const queue = new Set<string>();
  const pending = new Set<string>();
  const misses = new Map<string, number>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let epoch = 0;
  let backoffUntil = 0;

  const shouldLookup = (name: string) => !known(name) && !queue.has(name) && !pending.has(name) &&
    (misses.get(name) ?? 0) <= Date.now();
  function schedule() {
    if (!current() || timer !== undefined || pending.size || !queue.size) return;
    timer = setTimeout(() => void flush(), Math.max(LOOKUP_DELAY_MS, backoffUntil - Date.now()));
  }
  async function flush() {
    timer = undefined;
    if (!current()) return;
    const run = epoch;
    const batch: string[] = [];
    for (const name of queue) {
      queue.delete(name);
      if (shouldLookup(name)) batch.push(name);
      if (batch.length === LOOKUP_BATCH) break;
    }
    if (!batch.length) return;
    batch.forEach(name => pending.add(name));
    try {
      const users = await fetchUsers(batch);
      if (run !== epoch || !current()) return;
      const returned = new Set(users.map(user => user.username.toLowerCase()));
      for (const name of batch) {
        if (returned.has(name)) misses.delete(name);
        else {
          misses.delete(name);
          misses.set(name, Date.now() + NEGATIVE_TTL_MS);
        }
      }
      while (misses.size > LOOKUP_CACHE_LIMIT) misses.delete(misses.keys().next().value!);
      if (users.length) publish(users);
    } catch {
      // Avoid request bursts during an outage. Revisit failed names only if they
      // become visible again; they are not treated as nonexistent.
      if (run === epoch) backoffUntil = Date.now() + RETRY_DELAY_MS;
    } finally {
      if (run === epoch) {
        pending.clear();
        schedule();
      }
    }
  }
  return {
    resolve(message: string) {
      if (!current() || queue.size >= LOOKUP_QUEUE || Date.now() < backoffUntil) return;
      const capacity = Math.min(LOOKUP_BATCH, LOOKUP_QUEUE - queue.size);
      for (const name of unresolvedPostMentionUsernames(message, shouldLookup, capacity)) queue.add(name);
      schedule();
    },
    reset() {
      epoch++;
      clearTimeout(timer);
      timer = undefined;
      queue.clear();
      pending.clear();
      misses.clear();
      backoffUntil = 0;
    },
  };
}
