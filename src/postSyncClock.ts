import { bodyCachePrivacyEpoch } from "./bodyCachePrivacyClient";

// One in-memory measurement per tab. Reading diagnostics does not fetch or
// keep a history, and a post request from a prior account cannot update it.
let last: { epoch: number; timestamp: number } | null = null;
const listeners = new Set<() => void>();

export function isSuccessfulPostFeedPayload(path: string, method: string, payload: unknown): boolean {
  const route = path.split("?")[0].replace(/^\/api\/v4/, "");
  const feeds = method === "GET" && (/^\/channels\/[^/]+\/posts$/.test(route) || route === "/users/me/posts/flagged")
    || method === "POST" && /^\/teams\/[^/]+\/posts\/search$/.test(route);
  if (!feeds || !payload || typeof payload !== "object") return false;
  const { order, posts } = payload as { order?: unknown; posts?: unknown };
  return Array.isArray(order) && posts !== null && typeof posts === "object" && !Array.isArray(posts);
}

export function recordPostSyncSuccess(epoch: number, timestamp = Date.now()): void {
  if (epoch !== bodyCachePrivacyEpoch() || !Number.isFinite(timestamp) || timestamp <= 0) return;
  if (last?.epoch === epoch && last.timestamp === timestamp) return;
  last = { epoch, timestamp };
  for (const listener of listeners) listener();
}

export function lastPostSyncSuccess(): number | null {
  return last && last.epoch === bodyCachePrivacyEpoch() ? last.timestamp : null;
}

export function subscribePostSyncSuccess(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
