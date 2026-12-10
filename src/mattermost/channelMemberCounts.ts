// Counts are not membership: a missing or denied result is unknown.
type ReadCounts = (ids: string[]) => Promise<unknown>;

interface PendingCount {
  promise: Promise<number | null>;
  finish: (value: number | null) => void;
}

export function createChannelMemberCountBatcher(read: ReadCounts) {
  const cache = new Map<string, number | null>();
  const pending = new Map<string, PendingCount>();
  const queue = new Set<string>();
  const listeners = new Map<string, Set<() => void>>();
  let generation = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  const batchLimit = 50;
  const maxCache = 200;

  function publish(id: string) {
    for (const notify of listeners.get(id) ?? []) notify();
  }

  function schedule() {
    if (timer === undefined && !running && queue.size) timer = setTimeout(() => void flush(), 80);
  }

  async function flush() {
    timer = undefined;
    running = true;
    const scope = generation;
    const ids = [...queue].sort().slice(0, batchLimit);
    ids.forEach(id => queue.delete(id));
    let payload: Record<string, unknown> | null = null;
    try {
      const response = await read(ids);
      if (typeof response === "object" && response !== null && !Array.isArray(response)) {
        payload = response as Record<string, unknown>;
      }
    } catch {
      // Some servers deny a whole batch. Do not retry individual channels.
    } finally {
      if (scope === generation) {
        for (const id of ids) {
          const value = payload && Object.hasOwn(payload, id) ? payload[id] : null;
          const count = typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
          pending.get(id)?.finish(count);
          pending.delete(id);
          cache.set(id, count);
          publish(id);
        }
        while (cache.size > maxCache) {
          const unobserved = [...cache.keys()].find(id => !listeners.has(id));
          if (unobserved === undefined) break;
          cache.delete(unobserved);
        }
        running = false;
        schedule();
      }
    }
  }

  return {
    get(id: string) {
      if (cache.has(id)) return Promise.resolve(cache.get(id)!);
      const existing = pending.get(id);
      if (existing) return existing.promise;
      let complete!: PendingCount["finish"];
      const promise = new Promise<number | null>(resolve => { complete = resolve; });
      pending.set(id, { promise, finish: complete });
      queue.add(id);
      schedule();
      return promise;
    },
    snapshot(id: string) { return cache.get(id) ?? null; },
    subscribe(id: string, notify: () => void) {
      const entries = listeners.get(id) ?? new Set();
      entries.add(notify);
      listeners.set(id, entries);
      return () => {
        entries.delete(notify);
        if (!entries.size) listeners.delete(id);
      };
    },
    invalidate(id: string) { if (cache.delete(id)) publish(id); },
    clear() {
      generation++;
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      running = false;
      for (const request of pending.values()) request.finish(null);
      pending.clear();
      queue.clear();
      cache.clear();
      for (const id of listeners.keys()) publish(id);
    },
  };
}
