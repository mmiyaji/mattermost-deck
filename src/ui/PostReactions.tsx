import { useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import {
  getFallbackPostReactions, getMattermostUrl, getPostReactions, getUsersByIds, subscribeFallbackPostReactions,
  getPostReactionWriteSnapshot, setExistingPostReaction, subscribePostReactionWriteState,
  type MattermostPost, type MattermostUser,
} from "../mattermost/api";
import { PostNameContext, getUserLabel } from "./postName";
import { groupPostReactions, type ReactionGroup } from "./postReactionGroups";
import { reactionDetailView, type CheckedReactionDetails, type ReactionDetailSource } from "./postReactionDetailView";

function ReactionGlyph({ group }: { group: ReactionGroup }) {
  const [failedImage, setFailedImage] = useState<string>();
  const imagePath = group.customEmojiId ? "/api/v4/emoji/" + group.customEmojiId + "/image"
    : group.systemAsset ? "/static/emoji/" + group.systemAsset + ".png" : undefined;
  return imagePath && imagePath !== failedImage
    ? <img className="deck-reaction-glyph" alt="" decoding="async" loading="lazy"
        referrerPolicy="no-referrer" src={getMattermostUrl(imagePath)}
        onError={() => setFailedImage(imagePath)} />
    : <span className="deck-reaction-glyph" title={group.unicode ? undefined : group.name}>{group.unicode ?? "…"}</span>;
}

const CHIP_LIMITS = [1, 2, 3, 4] as const;

function placeReactionPopover(panel: HTMLDivElement, trigger: HTMLButtonElement) {
  const edge = 8;
  const gap = 5;
  const anchor = trigger.getBoundingClientRect();
  const maxRight = document.documentElement.clientWidth;
  const maxBottom = document.documentElement.clientHeight;
  const width = Math.min(250, maxRight - edge * 2);
  panel.style.width = width + "px";
  panel.style.left = Math.max(edge, Math.min(anchor.left, maxRight - edge - width)) + "px";
  const below = maxBottom - anchor.bottom - gap - edge;
  const above = anchor.top - gap - edge;
  const flip = panel.scrollHeight > below && above > below;
  panel.style.maxHeight = Math.max(40, flip ? above : below) + "px";
  panel.style.top = Math.max(edge, flip ? anchor.top - gap - panel.getBoundingClientRect().height : anchor.bottom + gap) + "px";
}

// The common response contains both arrays; older/incomplete payloads with
// has_reactions get a shared, low-priority lookup. No request for empty posts.
export function PostReactions({ post, currentUserId, allowFetch = true }: {
  post: MattermostPost;
  currentUserId?: string | null;
  allowFetch?: boolean;
}) {
  const { t } = useTranslation();
  const nameFormat = useContext(PostNameContext);
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const [checked, setChecked] = useState<CheckedReactionDetails | null>(null);
  const [failedRead, setFailedRead] = useState<ReactionDetailSource | null>(null);
  const [localWriteFailed, setLocalWriteFailed] = useState(false);
  const [refreshingDetails, setRefreshingDetails] = useState(false);
  const [reactors, setReactors] = useState<{ lookupKey: string; users: ReadonlyMap<string, MattermostUser> } | null>(null);
  const refreshSequence = useRef(0);
  const shouldFetch = allowFetch && post.has_reactions === true && post.metadata?.reactions == null;
  const revision = post.update_at ?? post.create_at;
  const subscribe = useCallback((listener: () => void) => shouldFetch
    ? subscribeFallbackPostReactions(post.id, revision, currentUserId, listener)
    : () => {}, [shouldFetch, post.id, revision, currentUserId]);
  const getSnapshot = useCallback(() => shouldFetch
    ? getFallbackPostReactions(post.id, revision, currentUserId)
    : undefined, [shouldFetch, post.id, revision, currentUserId]);
  const rows = useSyncExternalStore(subscribe, getSnapshot);
  const subscribeWrite = useCallback((listener: () => void) =>
    subscribePostReactionWriteState(post.id, currentUserId, listener), [post.id, currentUserId]);
  const getWrite = useCallback(() => getPostReactionWriteSnapshot(post.id, currentUserId), [post.id, currentUserId]);
  const writeSnapshot = useSyncExternalStore(subscribeWrite, getWrite);
  const { writePending, writeFailed, visibleRows, confirmedRows, canWrite, readStatus } = reactionDetailView({
    postId: post.id, revision, checked, writeSnapshot, allowFetch,
    refreshingDetails, failedRead, localWriteFailed,
  });
  useLayoutEffect(() => () => { refreshSequence.current++; }, [post.id, currentUserId]);
  const groups = useMemo(() => {
    if (visibleRows) {
      return groupPostReactions({ ...post, metadata: { ...post.metadata, reactions: visibleRows } }, undefined, currentUserId);
    }
    return groupPostReactions(post, rows, currentUserId);
  }, [post, currentUserId, rows, visibleRows]);

  // Resolve names only after opening; wait for the latest reaction list to
  // avoid looking up users who removed their reaction since the post loaded.
  const lookupKey = open && !refreshingDetails
    ? [...new Set(groups.flatMap(group => group.userIds))].filter(userId => /^[a-z0-9]{26}$/i.test(userId)).sort().join(",")
    : "";
  useEffect(() => {
    if (!lookupKey) return;
    let current = true;
    const ids = lookupKey.split(",");
    void getUsersByIds(ids).then(users => {
      if (current) setReactors({ lookupKey, users: new Map(users.filter(user => user.username).map(user => [user.id, user])) });
    }).catch(() => {
      if (current) setReactors({ lookupKey, users: new Map() });
    });
    return () => { current = false; };
  }, [lookupKey]);
  const namesLoading = refreshingDetails || Boolean(lookupKey && reactors?.lookupKey !== lookupKey);

  // Remote names can wrap, growing the popup after it has opened above the anchor.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    const trigger = triggerRef.current;
    if (open && panel?.matches(":popover-open") && trigger) placeReactionPopover(panel, trigger);
  }, [open, groups, namesLoading, nameFormat, writePending, writeFailed, readStatus]);

  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    const trigger = triggerRef.current;
    function closeIfAnchorMoves(event: Event) {
      if (event.type === "scroll" && event.target instanceof Node && panel?.contains(event.target)) return;
      if (!panel?.matches(":popover-open")) return;
      const restoreFocus = panel.contains((panel.getRootNode() as ShadowRoot).activeElement ?? document.activeElement);
      panel.hidePopover();
      if (restoreFocus) trigger?.focus({ preventScroll: true });
    }
    const root = panel?.getRootNode();
    root?.addEventListener("scroll", closeIfAnchorMoves, true);
    window.addEventListener("scroll", closeIfAnchorMoves, true);
    window.addEventListener("resize", closeIfAnchorMoves);
    return () => {
      root?.removeEventListener("scroll", closeIfAnchorMoves, true);
      window.removeEventListener("scroll", closeIfAnchorMoves, true);
      window.removeEventListener("resize", closeIfAnchorMoves);
    };
  }, [open]);

  if (!groups.length && !open) return null;
  const title = t("deck.postReactions");
  const total = groups.reduce((sum, group) => sum + group.count, 0);
  const close = () => {
    const panel = panelRef.current;
    if (panel?.matches(":popover-open")) panel.hidePopover();
    const trigger = triggerRef.current;
    const focusTarget = groups.length ? trigger : trigger?.closest(".deck-card")?.querySelector<HTMLElement>(".deck-post-keyboard-open");
    focusTarget?.focus({ preventScroll: true });
  };
  const toggle = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    const panel = panelRef.current;
    if (!panel) return;
    if (panel.matches(":popover-open")) {
      close();
      return;
    }
    panel.style.visibility = "hidden";
    // The top-layer height and initial focus need the contents in this click.
    flushSync(() => {
      setRefreshingDetails(true);
      setFailedRead(null);
      setLocalWriteFailed(false);
      setOpen(true);
    });
    panel.showPopover();
    placeReactionPopover(panel, event.currentTarget);
    panel.style.visibility = "visible";
    closeRef.current?.focus({ preventScroll: true });

    // A retained older post may not be included in the latest poll. One read
    // on deliberate open updates the details without fetching every post's
    // reactions or modifying Mattermost. A newer post payload wins.
    const sequence = ++refreshSequence.current;
    const startingWrite = getWrite();
    void getPostReactions(post.id).then(rows => {
      if (sequence === refreshSequence.current && startingWrite === getWrite() &&
          (typeof startingWrite !== "object" || startingWrite.status !== "pending")) {
        setChecked({ postId: post.id, revision, rows, snapshot: startingWrite });
      }
    }).catch(() => {
      if (sequence === refreshSequence.current) setFailedRead({ postId: post.id, revision, snapshot: startingWrite });
    }).finally(() => {
      if (sequence === refreshSequence.current) setRefreshingDetails(false);
    });
  };
  const changeReaction = (group: ReactionGroup, button: HTMLButtonElement) => {
    if (!canWrite || !currentUserId || !confirmedRows || getWrite() !== writeSnapshot) return;
    const sequence = refreshSequence.current;
    const moveFocus = group.mine && group.count === 1 &&
      (button.getRootNode() as ShadowRoot).activeElement === button;
    void setExistingPostReaction(post, currentUserId, group.name, !group.mine, confirmedRows).then(() => {
      if (moveFocus && sequence === refreshSequence.current) closeRef.current?.focus({ preventScroll: true });
    }).catch(() => {
      if (sequence === refreshSequence.current && getWrite() === writeSnapshot) setLocalWriteFailed(true);
    });
  };
  return <div className="deck-post-reactions">
    <button ref={triggerRef} type="button" className="deck-reaction-summary" aria-haspopup="dialog"
      aria-expanded={open} aria-controls={id} aria-label={title + " (" + total + ")"} onClick={toggle}>
      {!groups.length && <span className="deck-reaction-chip" aria-hidden="true">0</span>}
      {groups.slice(0, 4).map((group, index) => (
        <span key={group.name} className={"deck-reaction-chip deck-reaction-chip--" + (index + 1)}
          data-mine={group.mine || undefined} aria-hidden="true">
          <ReactionGlyph key={group.customEmojiId ?? group.name} group={group} /><span>{group.count}</span>
        </span>
      ))}
      {CHIP_LIMITS.filter(limit => groups.length > limit).map(limit => (
        <span key={limit} className={"deck-reaction-overflow deck-reaction-overflow--" + limit}
          aria-hidden="true">+{groups.length - limit}</span>
      ))}
    </button>
    <div ref={panelRef} id={id} popover="auto" className="deck-reaction-popover" role="dialog"
      aria-label={title} onToggle={event => setOpen(event.currentTarget.matches(":popover-open"))}
      onClick={event => event.stopPropagation()}
      onKeyDown={event => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        close();
      }}>
      {open && <>
        <header><strong>{title}</strong><button ref={closeRef} type="button" aria-label={t("deck.close")} onClick={close}>×</button></header>
        {writePending && <div className="deck-reaction-user-status" role="status">{t("deck.postReactionWriting")}</div>}
        {writeFailed && <div className="deck-reaction-user-status" role="alert">{t("deck.postReactionWriteFailed")}</div>}
        {readStatus && !writeFailed && currentUserId && <div className="deck-reaction-user-status" role="status">{t(readStatus === "failed" ? "deck.postReactionReadFailed" : "deck.postReactionReopen")}</div>}
        {groups.length > 0 && namesLoading && <div className="deck-reaction-user-status" role="status">{t("deck.postReactionUsersLoading")}</div>}
        {groups.length ? <ul>
          {groups.map(group => {
            const users = namesLoading || reactors?.lookupKey !== lookupKey ? undefined : reactors.users;
            const names = group.userIds.flatMap(userId => {
              const user = users?.get(userId);
              return user ? [{ userId, label: getUserLabel(user, userId, nameFormat, true) }] : [];
            });
            const unavailable = group.count - names.length;
            const countId = id + "-count-" + group.name;
            const chip = <>
              <span className="deck-reaction-detail-glyph" aria-hidden="true">
                <ReactionGlyph key={group.customEmojiId ?? group.name} group={group} />
              </span>
              <strong className="deck-reaction-detail-count" id={countId}>{group.count}</strong>
            </>;
            return <li key={group.name}>
              <div className="deck-reaction-detail-row">
                {currentUserId && allowFetch ? <button
                  type="button" className="deck-reaction-chip deck-reaction-detail-chip"
                  data-mine={group.mine || undefined} aria-pressed={group.mine} aria-disabled={!canWrite}
                  aria-label={t("deck.postReactionToggleLabel", { name: group.name })} aria-describedby={countId}
                  title={t(group.mine ? "deck.postReactionRemoveLabel" : "deck.postReactionAddLabel", { name: group.name })}
                  onClick={event => changeReaction(group, event.currentTarget)}
                >{chip}</button> : <span className="deck-reaction-chip deck-reaction-detail-chip"
                  data-mine={group.mine || undefined}>{chip}</span>}
                <span className="deck-reaction-name">{group.name}</span>
              </div>
              {!namesLoading && <div className="deck-reaction-users">
                {names.map(({ userId, label }) => <bdi key={userId}>{label}</bdi>)}
                {unavailable > 0 && <span>{t("deck.postReactionUsersUnavailable", { total: unavailable })}</span>}
              </div>}
            </li>;
          })}
        </ul> : <div className="deck-reaction-empty" role="status">{t("deck.postReactionsEmpty")}</div>}
      </>}
    </div>
  </div>;
}
