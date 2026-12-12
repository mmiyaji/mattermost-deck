import { createContext } from "react";
import { MATTERMOST_SAVED_POST_ID, type SavedPreferenceChange } from "../mattermost/savedPostPreferences";
import type { MattermostPost } from "../mattermost/api";

export function canOfferNativeSave(post: Pick<MattermostPost, "id" | "type" | "delete_at">): boolean {
  return MATTERMOST_SAVED_POST_ID.test(post.id) && !post.delete_at && !post.type?.startsWith("system_") &&
    post.type !== "burn_on_read";
}

export type NativeSaveStatus = "unknown" | "reading" | "retry" | "pending" | "saved" | "unsaved";
type Listener = () => void;

/** One memory-only store for the authenticated Mattermost server/account. */
export function createNativeSavedPosts(access: {
  current: () => boolean;
  read: () => Promise<Set<string>>;
  write: (postId: string, saved: boolean) => Promise<void>;
}) {
  let ids: Set<string> | null = null;
  let readFailed = false;
  let request: Promise<void> | null = null;
  let readOverrides: Map<string, boolean> | null = null;
  let listRevision = 0;
  let notificationPending = false;
  const recentUpdates = new Map<string, { saved: boolean; at: number }>();
  const nextWrites = new Map<string, { saved: boolean; conflicted: boolean; nativeState?: boolean }>();
  const listeners = new Set<Listener>();
  const refreshListeners = new Set<Listener>();
  const notify = () => { for (const listener of listeners) listener(); };
  const subscribeTo = (set: Set<Listener>, listener: Listener) => {
    set.add(listener);
    return () => { set.delete(listener); };
  };

  const status = (postId: string): NativeSaveStatus => {
    if (!access.current()) return "unknown";
    if (nextWrites.has(postId)) return "pending";
    if (request) return "reading";
    if (readFailed) return "retry";
    return ids ? (ids.has(postId) ? "saved" : "unsaved") : "unknown";
  };

  const revalidate = (): Promise<void> => {
    if (!access.current()) return Promise.resolve();
    if (request) return request;
    readFailed = false;
    const overrides = new Map<string, boolean>();
    readOverrides = overrides;
    const inFlight = Promise.resolve().then(() => access.read()).then(next => {
      if (!access.current()) return;
      // An event or completed write received while the snapshot was in flight
      // wins over that potentially older snapshot.
      for (const [postId, saved] of overrides) {
        if (saved) next.add(postId); else next.delete(postId);
      }
      for (const [postId, recent] of recentUpdates) {
        if (next.has(postId) !== recent.saved) recentUpdates.delete(postId);
      }
      ids = next;
    }, () => {
      if (!access.current()) return;
      ids = null;
      readFailed = true;
    }).finally(() => {
      if (request === inFlight) { request = null; readOverrides = null; }
      if (access.current()) notify();
    });
    request = inFlight;
    notify();
    return inFlight;
  };

  const refreshSavedPane = () => {
    if (notificationPending) return;
    notificationPending = true;
    listRevision++;
    queueMicrotask(() => {
      notificationPending = false;
      if (access.current()) for (const listener of refreshListeners) listener();
    });
  };

  const applyChanges = (changes: SavedPreferenceChange[], remote: boolean) => {
    if (!access.current()) return;
    let refresh = false;
    const now = performance.now();
    for (const { postId, saved } of changes) {
      const writing = nextWrites.get(postId);
      readOverrides?.set(postId, saved);
      if (saved) ids?.add(postId); else ids?.delete(postId);
      if (remote && writing) {
        writing.nativeState = saved;
        if (writing.saved !== saved) writing.conflicted = true;
        // The server can echo a change before its HTTP response. Let the
        // writer settle and return focus before removing its menu's row.
        continue;
      }
      const last = recentUpdates.get(postId);
      // Deduplicate local confirmation and its nearby WS echo, not a future
      // same-valued event after polling/reconnect may have seen another value.
      if (last?.saved === saved && now - last.at < 2000) continue;
      refresh = true;
      recentUpdates.delete(postId);
      recentUpdates.set(postId, { saved, at: now });
      if (recentUpdates.size > 128) recentUpdates.delete(recentUpdates.keys().next().value!);
    }
    if (refresh) refreshSavedPane();
    if (changes.length) notify();
  };

  const toggle = async (postId: string, previouslySaved: boolean,
    beforeRefresh?: () => void): Promise<"updated" | "failed" | "ignored"> => {
    if (!MATTERMOST_SAVED_POST_ID.test(postId) || status(postId) !== (previouslySaved ? "saved" : "unsaved")) return "ignored";
    const write = { saved: !previouslySaved, conflicted: false, nativeState: undefined as boolean | undefined };
    const confirm = () => { try { beforeRefresh?.(); } catch { /* Focus restoration cannot invalidate a confirmed save. */ } };
    nextWrites.set(postId, write);
    notify();
    try {
      await access.write(postId, write.saved);
      if (!access.current()) return "ignored";
      if (write.conflicted) {
        // An opposite native action may have raced this write. Read again only
        // after it settles; don't overwrite the observed state with a guess.
        await request;
        await revalidate();
        if (!access.current()) return "ignored";
        const updated = ids?.has(postId) === write.saved;
        if (updated) confirm();
        refreshSavedPane();
        return updated ? "updated" : "failed";
      }
      confirm();
      applyChanges([{ postId, saved: write.saved }], false);
      return "updated";
    } catch {
      if (!access.current()) return "ignored";
      // An ambiguous HTTP failure must not auto-repeat the write or report
      // success. A fresh status read on demand will reconcile it.
      ids = null;
      readFailed = true;
      if (write.nativeState !== undefined) refreshSavedPane();
      return "failed";
    } finally {
      nextWrites.delete(postId);
      if (access.current()) notify();
    }
  };

  return {
    status, revalidate, toggle,
    receive: (changes: SavedPreferenceChange[]) => applyChanges(changes, true),
    subscribe: (listener: Listener) => subscribeTo(listeners, listener),
    subscribeList: (listener: Listener) => subscribeTo(refreshListeners, listener),
    getListRevision: () => listRevision,
  };
}

export const NativeSavedPostsContext = createContext<ReturnType<typeof createNativeSavedPosts> | null>(null);
export const emptySavedListSubscription = () => () => {};
export const emptySavedListRevision = () => 0;
