import { useEffect, useMemo, useRef, useState } from "react";
import { getChannelsForCurrentUser, getRecentPosts, type MattermostChannel, type MattermostPost } from "../mattermost/api";
import { getMattermostApiErrorStatus, isTransientMattermostFailure } from "../mattermost/errors";
import type { PostedEvent } from "../mattermost/websocket";
import { reuseUnchangedPosts } from "./postState";
import { combineMergedWatchPosts, mergedWatchSourceKey, mergedWatchSources, type MergedWatchFeedResult } from "./mergedWatchFeed";
import { MERGED_WATCH_POSTS_PER_CHANNEL } from "./mergedWatchSelection";

const emptyChannels: MattermostChannel[] = [];
const ROSTER_MAX_AGE_MS = 60_000;

export function useMergedWatchDocumentVisible(enabled: boolean): boolean {
  const [visible, setVisible] = useState(!document.hidden);
  useEffect(() => {
    if (!enabled) return;
    const sync = () => setVisible(!document.hidden);
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, [enabled]);
  return enabled && visible && !document.hidden;
}

export function isMergedWatchSourceUnavailable(error: unknown): boolean {
  const status = getMattermostApiErrorStatus(error);
  return status === 401 || status === 403 || status === 404;
}

interface Roster {
  scope: string;
  checkedAt: number;
  channels: MattermostChannel[];
  error?: unknown;
}

export function useMergedWatchFeed({
  baseUrl, accountId, teamId, selectedIds, visible, paused, manualRefresh, reconnectNonce, interval,
  events, deletedPostIds,
}: {
  baseUrl: string;
  accountId: string | null;
  teamId?: string;
  selectedIds: readonly string[];
  visible: boolean;
  paused: boolean;
  manualRefresh: number;
  reconnectNonce: number;
  interval: number;
  events: PostedEvent[];
  deletedPostIds: string[];
}) {
  const scope = JSON.stringify([baseUrl, accountId, teamId, reconnectNonce]);
  const [roster, setRoster] = useState<Roster>();
  const rosterRef = useRef<Roster | undefined>(undefined);
  const [resultWindow, setResultWindow] = useState<{
    scope: string; results: Map<string, MergedWatchFeedResult>;
  }>();
  const [refreshing, setRefreshing] = useState(false);
  const lastManual = useRef(manualRefresh);
  const latestComputed = useRef<{ scope: string; posts: MattermostPost[] } | undefined>(undefined);
  const capturedEvents = useRef<{ scope: string; times: Map<string, { revision: number; receivedAt: number }> } | undefined>(undefined);
  const authorised = roster?.scope === scope && !roster.error;
  const channels = authorised ? roster.channels : emptyChannels;

  useEffect(() => {
    // Keep only selected rows for the current account/permission epoch.
    const selected = new Set(selectedIds);
    setResultWindow(current => {
      if (!current || current.scope !== scope) return undefined;
      if ([...current.results.keys()].every(id => selected.has(id))) return current;
      return { scope, results: new Map([...current.results].filter(([id]) => selected.has(id))) };
    });
  }, [scope, selectedIds]);

  useEffect(() => {
    if (!visible || !accountId || !teamId) return;
    let disposed = false;
    let running = false;
    let queued = false;
    let timer: number | undefined;
    const selected = new Set(selectedIds);
    const manual = lastManual.current !== manualRefresh;
    lastManual.current = manualRefresh;
    let ownerRefresh = manual;

    const apply = (channelId: string, result: MergedWatchFeedResult) => {
      if (disposed || !selected.has(channelId)) return;
      setResultWindow(current => {
        const previous = current?.scope === scope ? current.results : new Map<string, MergedWatchFeedResult>();
        const old = previous.get(channelId);
        if (old === result || (old && old.startedAt > result.startedAt)) return current;
        const results = new Map(previous);
        // Remove channels which were unselected instead of retaining an old feed.
        for (const id of results.keys()) if (!selected.has(id)) results.delete(id);
        results.set(channelId, result);
        return { scope, results };
      });
    };

    const fetchRoster = async (requireFresh: boolean): Promise<Roster | undefined> => {
      const existing = rosterRef.current?.scope === scope ? rosterRef.current : undefined;
      const checkedAt = Date.now();
      if (existing && !existing.error && !requireFresh && checkedAt - existing.checkedAt < ROSTER_MAX_AGE_MS) return existing;
      try {
        const all = await getChannelsForCurrentUser(teamId, { fresh: requireFresh });
        if (disposed) return;
        const channels = all.filter(c => c.team_id === teamId && !c.delete_at && (c.type === "O" || c.type === "P"));
        const next = { scope, checkedAt, channels };
        rosterRef.current = next;
        setRoster(next);
        return next;
      } catch (error) {
        if (disposed) return;
        if (existing && !existing.error && isTransientMattermostFailure(error)) return existing;
        const next = { scope, checkedAt, channels: emptyChannels, error };
        rosterRef.current = next;
        setRoster(next);
      }
    };

    const fetchChannel = (id: string, requestOwner: boolean) => {
      const key = mergedWatchSourceKey(baseUrl, accountId, id);
      if (requestOwner && mergedWatchSources.refreshProducer(key)) return;
      return mergedWatchSources.requestFallback(key, scope, Math.max(5000, interval), requestOwner, async () => {
        const startedAt = Date.now();
        try {
          const posts = await getRecentPosts(id, 0, MERGED_WATCH_POSTS_PER_CHANNEL, "interactive");
          return { status: "ready", startedAt, posts: posts.filter(post => post.channel_id === id) };
        } catch (error) {
          if (isMergedWatchSourceUnavailable(error)) return { status: "unavailable", startedAt };
          if (!isTransientMattermostFailure(error) || !mergedWatchSources.hasWindow(key, scope)) return { status: "error", startedAt };
          return null;
        }
      });
    };

    const run = async () => {
      if (disposed || document.hidden) return;
      if (running) { queued = true; return; }
      running = true;
      window.clearTimeout(timer);
      const requestOwner = ownerRefresh;
      ownerRefresh = false;
      if (requestOwner) setRefreshing(true);
      try {
        const confirmed = await fetchRoster(requestOwner || (!rosterRef.current || rosterRef.current.scope !== scope) && reconnectNonce !== 0);
        if (!disposed && confirmed && (!paused || requestOwner)) {
          const allowed = confirmed.channels.filter(channel => selected.has(channel.id));
          await Promise.all(allowed.map(channel => fetchChannel(channel.id, requestOwner)));
        }
      } finally {
        running = false;
        if (!disposed) {
          setRefreshing(false);
          if (queued) {
            queued = false;
            void run();
          } else if (!paused && selected.size) {
            timer = window.setTimeout(() => { void run(); }, Math.max(5000, interval));
          }
        }
      }
    };

    const stop = selectedIds.map(channelId => mergedWatchSources.subscribe(
      mergedWatchSourceKey(baseUrl, accountId, channelId), (change, result) => {
        if (change === "posts" && result) apply(channelId, result);
        if (change === "owner" && !paused && !mergedWatchSources.hasProducer(mergedWatchSourceKey(baseUrl, accountId, channelId))) void run();
      }, scope,
    ));
    const onOnline = () => { if (!paused) void run(); };
    if (!paused) window.addEventListener("online", onOnline);
    void run();
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      stop.forEach(unsubscribe => unsubscribe());
      window.removeEventListener("online", onOnline);
    };
  }, [baseUrl, accountId, teamId, scope, selectedIds, visible, paused, manualRefresh, reconnectNonce, interval]);

  const selectedChannels = useMemo(() => {
    const byId = new Map(channels.map(channel => [channel.id, channel]));
    return selectedIds.flatMap(id => {
      const channel = byId.get(id);
      return channel ? [channel] : [];
    });
  }, [channels, selectedIds]);
  const results = resultWindow?.scope === scope ? resultWindow.results : undefined;
  const unavailableChannelIds = useMemo(() => new Set(selectedChannels
    .filter(channel => results?.get(channel.id)?.status === "unavailable")
    .map(channel => channel.id)), [results, selectedChannels]);
  const allowedIds = useMemo(() => new Set(selectedChannels.map(channel => channel.id)), [selectedChannels]);
  const posts = useMemo(() => {
    if (!visible || !authorised) { capturedEvents.current = undefined; latestComputed.current = undefined; return []; }
    const timestamp = performance.timeOrigin + performance.now();
    // Do not revive events from the prior permission epoch. Existing events
    // on activation can only override the same ID if their revision is newer.
    const oldCapture = capturedEvents.current;
    const previousTimes = oldCapture?.scope === scope ? oldCapture.times : undefined;
    const times = new Map<string, { revision: number; receivedAt: number }>();
    const effectiveEvents = events.flatMap(event => {
      if (!allowedIds.has(event.channelId) || event.channelId !== event.post.channel_id) return [];
      const revision = Math.max(event.post.create_at, event.post.edit_at ?? 0, event.post.update_at ?? 0);
      const previous = previousTimes?.get(event.post.id);
      // Socket envelope metadata can be enriched without a new underlying event.
      const receivedAt = previous?.revision === revision ? previous.receivedAt : previousTimes ? timestamp : 0;
      times.set(event.post.id, { revision, receivedAt });
      return [{ post: event.post, receivedAt }];
    });
    capturedEvents.current = { scope, times };
    const sources = new Map<string, { posts: MattermostPost[]; startedAt: number }>();
    const blocked = new Set<string>();
    for (const id of allowedIds) {
      const result = results?.get(id);
      if (result?.status === "unavailable" || result?.status === "error") blocked.add(id);
      sources.set(id, result?.status === "ready" ? result : { posts: [], startedAt: roster.checkedAt });
    }
    const combined = combineMergedWatchPosts(sources, effectiveEvents, new Set(deletedPostIds), blocked);
    const previous = latestComputed.current;
    const posts = previous?.scope === scope ? reuseUnchangedPosts(previous.posts, combined) : combined;
    latestComputed.current = { scope, posts };
    return posts;
  }, [allowedIds, authorised, deletedPostIds, events, results, roster, scope, visible]);
  const sourcesPending = authorised && selectedChannels.some(channel => !results?.has(channel.id));
  const sourcesFailed = authorised && selectedChannels.some(channel => {
    const status = results?.get(channel.id)?.status;
    return status === "error" || status === "unavailable";
  });
  return {
    channels, selectedChannels, unavailableChannelIds, posts, refreshing, authorised, sourcesPending, sourcesFailed,
    rosterError: roster?.scope === scope ? roster.error : undefined,
    rosterLoading: Boolean(teamId && accountId && !authorised && roster?.scope !== scope),
  };
}

