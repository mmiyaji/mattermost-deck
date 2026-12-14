import type { MattermostUser } from "../mattermost/api";
import { isTransientMattermostFailure } from "../mattermost/errors";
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
  let retry: Set<string> | undefined;

  const eligible = (name: string) => !known(name) && (misses.get(name) ?? 0) <= Date.now();
  const shouldLookup = (name: string) => !queue.has(name) && !pending.has(name) && !retry?.has(name) && eligible(name);
  function schedule() {
    if (!current() || timer !== undefined || pending.size || (!queue.size && !retry?.size)) return;
    timer = setTimeout(() => void flush(), Math.max(LOOKUP_DELAY_MS, backoffUntil - Date.now()));
  }
  async function flush() {
    timer = undefined;
    if (!current()) return;
    const run = epoch;
    const retrying = retry;
    retry = undefined;
    const batch = retrying ? [...retrying].filter(eligible) : [];
    for (const name of queue) {
      if (batch.length === LOOKUP_BATCH) break;
      queue.delete(name);
      if (eligible(name)) batch.push(name);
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
    } catch (error) {
      if (run !== epoch || !current()) return;
      backoffUntil = Date.now() + RETRY_DELAY_MS;
      if (!retrying && isTransientMattermostFailure(error)) retry = new Set(batch);
      else queue.clear(); // Stop during an outage or permanent failure; never poll.
    } finally {
      if (run === epoch) {
        pending.clear();
        schedule();
      }
    }
  }
  return {
    resolve(message: string) {
      // Fail open at capacity. A subsequent visibility change can offer these
      // handles again without retaining post bodies or growing the queue.
      if (!current() || queue.size >= LOOKUP_QUEUE || (!retry && Date.now() < backoffUntil)) return;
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
      retry = undefined;
      misses.clear();
      backoffUntil = 0;
    },
  };
}
