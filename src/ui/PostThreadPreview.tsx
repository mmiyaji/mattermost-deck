import React, { useContext, useEffect, useId, useLayoutEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { handlePaneMouseBack } from "./paneMouseBack";
import { NativePostJump } from "./NativePostJump";
import { THREAD_PREVIEW_MAX_POSTS, type MattermostPost, type MattermostThreadPreviewCursor, type MattermostUser } from "../mattermost/api";
import { PostSurroundingUsersContext } from "./PostSurrounding";

type ThreadBody = { root: MattermostPost; replies: MattermostPost[]; next: MattermostThreadPreviewCursor | null; loadingMore?: boolean };

export function PostThreadPreview({ thread, selectedId, loading, close, retry, loadMore, users, children }: {
  thread?: ThreadBody;
  selectedId: string;
  loading: boolean;
  close: () => void;
  retry: () => void;
  loadMore: () => void;
  users: Record<string, MattermostUser>;
  children: (posts: MattermostPost[]) => React.ReactNode;
}) {
  const { t } = useTranslation();
  const id = useId();
  const back = useRef<HTMLButtonElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const ensured = useRef(new Set<string>());
  const ensureUsers = useContext(PostSurroundingUsersContext);
  const posts = useMemo(() => thread ? [thread.root, ...thread.replies] : [], [thread?.root, thread?.replies]);
  useLayoutEffect(() => { back.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    if (!ensureUsers) return;
    const absent = [...new Set(posts.map(post => post.user_id))].filter(id => id && !users[id] && !ensured.current.has(id));
    if (!absent.length) return;
    for (const id of absent) ensured.current.add(id);
    void ensureUsers(absent);
  }, [posts, users, ensureUsers]);

  return <section className="deck-post-surrounding deck-post-thread-preview" data-deck-post-thread-preview=""
    data-deck-pane-back-surface="" aria-labelledby={id} aria-busy={loading || thread?.loadingMore || undefined}
    onMouseUpCapture={event => handlePaneMouseBack(event, close)}
    onKeyDown={event => {
      if (event.nativeEvent.isComposing) return;
      event.stopPropagation();
      if (event.key === "Escape" && !event.defaultPrevented) { event.preventDefault(); close(); }
    }}>
    <header className="deck-channel-pins-heading deck-post-thread-heading">
      <div className="deck-post-detail-actions">
        <button ref={back} type="button" className="deck-button deck-channel-pins-back" data-deck-post-thread-back="" onClick={close}>
          <svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m10 4-4 4 4 4" /></svg>
          <span>{t("deck.postThreadBack")}</span>
        </button>
        {thread && <NativePostJump postId={selectedId} />}
      </div>
      <h3 id={id}>{t("deck.postThreadTitle")}</h3>
    </header>
    {loading ? <p role="status" className="deck-post-surrounding-message">{t("deck.postThreadLoading")}</p> :
      !thread ? <div className="deck-post-surrounding-message">
        <p role="status">{t("deck.postThreadUnavailable")}</p>
        <button type="button" className="deck-button deck-button--secondary" data-deck-post-thread-retry="" onClick={() => { back.current?.focus({ preventScroll: true }); retry(); }}>
          {t("deck.postSurroundingRetry")}
        </button>
      </div> :
      <>
        <div ref={content} className="deck-channel-pins-scroll" data-deck-thread-selected-post={selectedId}>{children(posts)}</div>
        {thread.next && (thread.replies.length < THREAD_PREVIEW_MAX_POSTS
          ? <button type="button" className="deck-load-more deck-post-thread-more" data-deck-post-thread-more=""
              aria-disabled={thread.loadingMore || undefined} onClick={() => {
                if (thread.loadingMore) return;
                // The button disappears after the final page. Keep keyboard focus in the thread.
                (content.current?.querySelector<HTMLElement>(".deck-list-viewport") ?? back.current)?.focus({ preventScroll: true });
                loadMore();
              }}>
              {t(thread.loadingMore ? "deck.loadingMore" : "deck.loadMore")}
            </button>
          : <p role="status" className="deck-post-surrounding-message">{t("deck.postThreadLimit")}</p>)}
      </>}
  </section>;
}
