import React, { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { handlePaneMouseBack } from "./paneMouseBack";
import { NativePostJump } from "./NativePostJump";
import {
  getPostSurroundingWindow, getThreadPreviewPage, THREAD_PREVIEW_MAX_POSTS,
  type MattermostPost, type MattermostPostSurroundingWindow, type MattermostThreadPreviewCursor, type MattermostUser,
} from "../mattermost/api";
import { bodyCachePrivacyEpoch, bodyCacheScopeMatches, subscribeBodyCacheClears } from "../bodyCachePrivacyClient";
import { createPostDisclosureMemory, PostDisclosure } from "./PostDisclosure";
import { getUserAvatarUrl, renderPostSnippet } from "./postHelpers";
import { getUserLabel, PostNameContext } from "./postName";
import { PostMentionNamesContext } from "./postMentionNames";
import { isJoinLeaveNotice } from "./postSystemStyle";
import { usePostClock } from "./postClock";
import { getPostPriority } from "./postPriority";
import { PostPriorityBadge } from "./PostPriorityBadge";
import { isPostPinned, PostPinnedBadge } from "./PostPinnedBadge";

export type OpenPostSurrounding = (button: HTMLButtonElement | null) => void;
export const PostSurroundingUsersContext = createContext<((ids: string[]) => Promise<void>) | null>(null);
const EMPTY_TERMS: string[] = [];

interface ReturnPoint {
  button: HTMLElement | null;
  scrollTop: number;
  rowOffset: number | null;
}

type ThreadBody = {
  root: MattermostPost;
  replies: MattermostPost[];
  next: MattermostThreadPreviewCursor | null;
  loadingMore?: boolean;
};
type PostDetailCard = { status: "loading" | "error" }
  | { status: "ready"; epoch: number; window: MattermostPostSurroundingWindow }
  | { status: "thread"; epoch: number; thread: ThreadBody };

interface ActivePost {
  scope: string;
  postId: string;
  channelId: string;
  reply: boolean;
  rootId?: string;
  point: ReturnPoint;
  card: PostDetailCard;
}

export function usePostDetail(
  serverScope: string,
  userId: string | null | undefined,
  feedScope: string,
  viewportRef: RefObject<HTMLDivElement | null>,
) {
  const scope = JSON.stringify([serverScope, userId, feedScope]);
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const requestRef = useRef<AbortController | null>(null);
  const [active, setActive] = useState<ActivePost | null>(null);
  const restoreRef = useRef<{ postId: string; point: ReturnPoint } | null>(null);
  const current = active?.scope === scope ? active : null;
  const isOpen = current !== null;

  const read = useCallback((selection: ActivePost) => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    const epoch = bodyCachePrivacyEpoch();
    setActive(selection);
    const isCurrent = () => !controller.signal.aborted && scopeRef.current === selection.scope;
    const release = () => { if (requestRef.current === controller) requestRef.current = null; };
    const detail = selection.rootId
      ? getThreadPreviewPage(selection.channelId, selection.rootId, controller.signal).then(({ root, replies, next }): PostDetailCard => {
          if (!root) throw new Error("missing_thread_root");
          return { status: "thread", thread: { root, replies, next }, epoch };
        })
      : getPostSurroundingWindow(selection.channelId, selection.postId, controller.signal)
          .then((window): PostDetailCard => ({ status: "ready", window, epoch }));
    void detail.then(card => {
      release();
      if (!isCurrent()) return;
      setActive({ ...selection, card: bodyCachePrivacyEpoch() === epoch ? card : { status: "error" } });
    }, () => {
      release();
      if (!isCurrent()) return;
      // Cancel sibling slices after a denial or network failure.
      controller.abort();
      setActive({ ...selection, card: { status: "error" } });
    });
  }, []);

  const open = useCallback((post: MattermostPost, button: HTMLElement | null, rootId?: string) => {
    if (!userId || !post.id || !post.channel_id || scopeRef.current !== scope || !viewportRef.current?.isConnected) return;
    const scroller = viewportRef.current;
    const row = button?.closest<HTMLElement>("[data-deck-entry-key]");
    restoreRef.current = null;
    read({
      scope, postId: post.id, channelId: post.channel_id, reply: Boolean(post.root_id), rootId,
      point: {
        button,
        scrollTop: scroller?.scrollTop ?? 0,
        rowOffset: row && scroller ? row.getBoundingClientRect().top - scroller.getBoundingClientRect().top : null,
      },
      card: { status: "loading" },
    });
  }, [read, scope, userId, viewportRef]);

  const close = useCallback(() => {
    requestRef.current?.abort();
    requestRef.current = null;
    if (current) restoreRef.current = { postId: current.postId, point: current.point };
    setActive(null);
  }, [current]);

  // A route, account or filter change cannot keep the old body visible.
  useEffect(() => {
    if (active && active.scope !== scope) {
      requestRef.current?.abort();
      restoreRef.current = null;
      setActive(null);
    }
  }, [active, scope]);
  useEffect(() => () => requestRef.current?.abort(), []);

  // Subscribe only while the explicit viewer is open; regular feeds have no
  // new listeners or auxiliary reads at all.
  useEffect(() => {
    if (!isOpen || !userId) return;
    return subscribeBodyCacheClears(change => {
      if (!bodyCacheScopeMatches(change, { serverScope, userId })) return;
      requestRef.current?.abort();
      setActive(selection => selection?.scope === scope ? {
        ...selection, card: { status: "error" },
      } : selection);
    });
  }, [isOpen, serverScope, userId, scope]);

  useLayoutEffect(() => {
    if (isOpen || !restoreRef.current) return;
    const { point, postId } = restoreRef.current;
    restoreRef.current = null;
    const scroller = viewportRef.current;
    if (!scroller?.isConnected) return;
    const matchesPost = (element: HTMLElement) =>
      element.closest<HTMLElement>("[data-deck-post-id]")?.dataset.deckPostId === postId;
    const findButton = () => point.button?.isConnected && scroller.contains(point.button) && matchesPost(point.button) ? point.button :
      Array.from(scroller.querySelectorAll<HTMLElement>("[data-deck-post-menu], [data-deck-post-thread-overlay], .deck-post-keyboard-open, [data-deck-post-reply-open]"))
        .find(matchesPost);
    const restore = (button: HTMLElement | undefined) => {
      const row = button?.closest<HTMLElement>("[data-deck-entry-key]");
      if (row && point.rowOffset !== null) {
        // If new posts arrived behind the viewer, restore the same row offset
        // instead of scrolling to an unrelated historical pixel position.
        const delta = row.getBoundingClientRect().top - scroller.getBoundingClientRect().top - point.rowOffset;
        if (Math.abs(delta) > 0.5) scroller.scrollTop += delta;
      } else if (point.rowOffset !== null && Math.abs(scroller.scrollTop - point.scrollTop) > 0.5) {
        scroller.scrollTop = point.scrollTop;
      }
      (button ?? scroller).focus({ preventScroll: true });
    };
    const button = findButton();
    restore(button);
    if (!button && point.rowOffset !== null) {
      const frame = requestAnimationFrame(() => {
        const next = findButton();
        if (next && (scroller.getRootNode() as ShadowRoot).activeElement === scroller) restore(next);
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [isOpen, viewportRef]);

  const retry = useCallback(() => {
    if (current) read({ ...current, card: { status: "loading" } });
  }, [current, read]);

  const loadMoreThread = useCallback(() => {
    const selection = current;
    if (!selection?.rootId || selection.card.status !== "thread" || requestRef.current) return;
    const { thread, epoch } = selection.card;
    if (!thread.next || thread.replies.length >= THREAD_PREVIEW_MAX_POSTS || bodyCachePrivacyEpoch() !== epoch) return;
    const controller = new AbortController();
    requestRef.current = controller;
    setActive({ ...selection, card: { status: "thread", thread: { ...thread, loadingMore: true }, epoch } });
    const isCurrent = () => !controller.signal.aborted && scopeRef.current === selection.scope;
    const release = () => { if (requestRef.current === controller) requestRef.current = null; };
    void getThreadPreviewPage(selection.channelId, selection.rootId, controller.signal, thread.next).then(({ replies, next }) => {
      release();
      if (!isCurrent()) return;
      const unique = new Map([...thread.replies, ...replies].map(post => [post.id, post]));
      const merged = [...unique.values()].slice(0, THREAD_PREVIEW_MAX_POSTS);
      setActive({
        ...selection,
        card: bodyCachePrivacyEpoch() === epoch
          ? { status: "thread", thread: { root: thread.root, replies: merged, next }, epoch }
          : { status: "error" },
      });
    }, () => {
      release();
      if (isCurrent()) setActive({ ...selection, card: { status: "error" } });
    });
  }, [current]);

  const card = current?.card;
  const window = card?.status === "ready" && card.epoch === bodyCachePrivacyEpoch() ? card.window : undefined;
  const thread = card?.status === "thread" && card.epoch === bodyCachePrivacyEpoch() ? card.thread : undefined;
  return { isOpen, open, close, retry, window, thread, loadMoreThread, threadPostId: current?.rootId ? current.postId : undefined,
    loading: card?.status === "loading", reply: current?.reply ?? false };
}

export function PostSurroundingPanel({ window, loading, reply, close, retry, compact, users }: {
  window?: MattermostPostSurroundingWindow;
  loading: boolean;
  reply: boolean;
  close: () => void;
  retry: () => void;
  compact: boolean;
  users: Record<string, MattermostUser>;
}) {
  const { t } = useTranslation();
  const id = useId();
  const nameFormat = useContext(PostNameContext);
  const names = useContext(PostMentionNamesContext);
  const ensureUsers = useContext(PostSurroundingUsersContext);
  const resolvedAuthorsFor = useRef<MattermostPostSurroundingWindow | null>(null);
  const { clock, today } = usePostClock();
  const back = useRef<HTMLButtonElement>(null);
  const selected = useRef<HTMLElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const [viewportNode, setViewportNode] = useState<HTMLDivElement | null>(null);
  const bindViewport = useCallback((node: HTMLDivElement | null) => {
    viewport.current = node;
    setViewportNode(node);
  }, []);
  const memory = useMemo(() => createPostDisclosureMemory(window?.anchor.id ?? "post-surrounding"), [window?.anchor.id]);
  useLayoutEffect(() => { back.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    if (!window || !ensureUsers || resolvedAuthorsFor.current === window) return;
    resolvedAuthorsFor.current = window;
    // At most four neighbors, once after opening. The existing account-scoped
    // directory coalesces pending resolution with other panes.
    const missing = [...new Set([...window.older, ...window.newer]
      .filter(post => post.user_id && !users[post.user_id] && !isJoinLeaveNotice(post))
      .map(post => post.user_id))];
    if (missing.length) void ensureUsers(missing);
  }, [window, users, ensureUsers]);
  useLayoutEffect(() => {
    if (!window) return;
    const row = selected.current;
    const element = viewport.current;
    if (!row || !element) return;
    // Align only the small temporary viewport. Never move Deck or Mattermost.
    const rowBounds = row.getBoundingClientRect();
    const listBounds = element.getBoundingClientRect();
    if (rowBounds.bottom > listBounds.bottom || rowBounds.top < listBounds.top) {
      element.scrollTop += rowBounds.top - listBounds.top - 6;
    }
  }, [window]);
  const title = t(reply ? "deck.postSurroundingReplyTitle" : "deck.postSurroundingTitle");
  return <section className={"deck-post-surrounding" + (compact ? " deck-post-surrounding--compact" : "")}
    data-deck-post-surrounding="" data-deck-pane-back-surface="" aria-labelledby={id}
    onMouseUpCapture={event => handlePaneMouseBack(event, close)}
    onKeyDown={event => {
      if (event.nativeEvent.isComposing) return;
      event.stopPropagation();
      if (event.key === "Escape") { event.preventDefault(); close(); }
    }}>
    <header className="deck-post-surrounding-header">
      <button type="button" ref={back} className="deck-button deck-button--secondary"
        data-deck-post-surrounding-back="" onClick={close}>
        <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m10 4-4 4 4 4" /></svg>
        {t("deck.postSurroundingBack")}
      </button>
      <div className="deck-post-surrounding-heading">
        <strong id={id}>{title}</strong>
        {window?.channelLabel && <span className="deck-post-surrounding-origin"># {window.channelLabel}</span>}
      </div>
      {window && <NativePostJump postId={window.anchor.id} />}
    </header>
    <div className="deck-post-surrounding-viewport" ref={bindViewport} tabIndex={window ? 0 : -1}
      aria-label={title} aria-busy={loading || undefined}>
      {loading ? <p role="status" className="deck-post-surrounding-message">{t("deck.postSurroundingLoading")}</p> :
        !window ? <div className="deck-post-surrounding-message">
          <p role="status">{t("deck.postSurroundingUnavailable")}</p>
          <button type="button" className="deck-button deck-button--secondary" data-deck-post-surrounding-retry=""
            onClick={retry}>{t("deck.postSurroundingRetry")}</button>
        </div> :
        <div role="list" className="deck-post-surrounding-items">
          {[...window.older, window.anchor, ...window.newer].map(post => {
            const highlighted = post.id === window.anchor.id;
            const memberNotice = isJoinLeaveNotice(post);
            const label = memberNotice ? t("deck.postSystemAuthor") :
              users[post.user_id] ? getUserLabel(users[post.user_id], post.user_id, nameFormat) : t("deck.postSurroundingUnknownUser");
            const stamp = new Date(post.create_at);
            const priority = getPostPriority(post);
            return <article role="listitem" key={post.id}
              ref={highlighted ? selected : undefined} data-deck-post-surrounding-id={post.id}
              data-deck-post-surrounding-selected={highlighted || undefined} className="deck-post-surrounding-item">
              {!compact && (memberNotice
                ? <span className="deck-card-avatar deck-card-avatar--system" aria-hidden="true">ⓘ</span>
                : <img className="deck-card-avatar" src={getUserAvatarUrl(post.user_id)} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" />)}
              <div className="deck-post-surrounding-copy">
                <div className="deck-post-surrounding-byline">
                  <b>{label}</b>
                  {Number.isFinite(stamp.getTime()) && <time dateTime={stamp.toISOString()}>{clock.relative(post.create_at, today)}</time>}
                  {priority && <PostPriorityBadge priority={priority} />}
                  {isPostPinned(post) && <PostPinnedBadge />}
                  {highlighted && <span className="deck-post-surrounding-target">{t("deck.postSurroundingSelected")}</span>}
                </div>
                {post.message?.trim() ? compact && !highlighted
                  ? <div className="deck-post-surrounding-snippet">{renderPostSnippet(post.message, EMPTY_TERMS, undefined, names)}</div>
                  : <PostDisclosure postId={post.id} message={post.message} editedAt={post.edit_at ?? 0}
                      terms={EMPTY_TERMS} viewport={viewportNode} memory={memory} mentionNames={names} />
                  : <div className="deck-post-surrounding-snippet">{t("deck.postSurroundingNoText")}</div>}
              </div>
            </article>;
          })}
        </div>}
    </div>
  </section>;
}

