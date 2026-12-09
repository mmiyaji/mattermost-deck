import type { MattermostReaction } from "./api";

export interface PostReactionWriteState {
  revision: number;
  status: "pending" | "success" | "failed";
  rows: MattermostReaction[];
}

export function createPostReactionWriteStore() {
  const states = new Map<string, PostReactionWriteState>();
  let generation = 0;
  const listeners = new Map<string, Set<() => void>>();
  const emit = (key: string) => { for (const fn of [...(listeners.get(key) ?? [])]) fn(); };
  const publish = (key: string, state: PostReactionWriteState) => {
    states.delete(key);
    states.set(key, state);
    if (states.size > 180) {
      for (const [candidate, previous] of states) {
        if (candidate !== key && !listeners.has(candidate) && previous.status !== "pending") {
          states.delete(candidate);
          if (states.size <= 180) break;
        }
      }
    }
    emit(key);
  };
  return {
    get: (key: string) => states.get(key),
    snapshot: (key: string): PostReactionWriteState | number => states.get(key) ?? generation,
    epoch: () => generation,
    subscribe(key: string, listener: () => void): () => void {
      const set = listeners.get(key) ?? new Set<() => void>();
      listeners.set(key, set);
      set.add(listener);
      return () => {
        set.delete(listener);
        if (!set.size && listeners.get(key) === set) listeners.delete(key);
      };
    },
    begin(key: string, revision: number, rows: MattermostReaction[]): PostReactionWriteState | undefined {
      if (states.get(key)?.status === "pending") return;
      const lease: PostReactionWriteState = { revision, status: "pending", rows };
      publish(key, lease);
      return lease;
    },
    finish(key: string, lease: PostReactionWriteState, status: "success" | "failed", rows: MattermostReaction[]) {
      if (states.get(key) === lease) publish(key, { revision: lease.revision, status, rows });
    },
    clear() {
      generation++;
      states.clear();
      for (const [key] of [...listeners]) emit(key);
    },
  };
}
