import { useEffect, useId, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { getMattermostUrl, getPostReactions, type MattermostPost, type MattermostReaction } from "../mattermost/api";
import { groupPostReactions, type ReactionGroup } from "./postReactionGroups";

function ReactionGlyph({ group }: { group: ReactionGroup }) {
  const [failedImage, setFailedImage] = useState<string>();
  const imagePath = group.customEmojiId ? "/api/v4/emoji/" + group.customEmojiId + "/image"
    : group.flagAsset ? "/static/emoji/" + group.flagAsset + ".png" : undefined;
  return imagePath && imagePath !== failedImage
    ? <img className="deck-reaction-glyph" alt="" decoding="async" loading="lazy"
        referrerPolicy="no-referrer" src={getMattermostUrl(imagePath)}
        onError={() => setFailedImage(imagePath)} />
    : <span className="deck-reaction-glyph">{group.unicode ?? ":" + group.name + ":"}</span>;
}

const CHIP_LIMITS = [1, 2, 3, 4] as const;

// The common response contains both arrays; older/incomplete payloads with
// has_reactions get a shared, low-priority lookup. No request for empty posts.
export function PostReactions({ post, currentUserId, allowFetch = true }: {
  post: MattermostPost;
  currentUserId?: string | null;
  allowFetch?: boolean;
}) {
  const { t } = useTranslation();
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const [fetched, setFetched] = useState<{ postId: string; rows: MattermostReaction[] } | null>(null);
  const [checked, setChecked] = useState<{ source: MattermostPost; rows: MattermostReaction[] } | null>(null);
  const refreshSequence = useRef(0);
  const shouldFetch = allowFetch && post.has_reactions === true && post.metadata?.reactions == null;
  useEffect(() => {
    if (!shouldFetch) return;
    let current = true;
    void getPostReactions(post.id).then(rows => {
      if (current) setFetched({ postId: post.id, rows });
    }).catch(() => { /* No reactions displayed if the server won't supply them. */ });
    return () => { current = false; };
  }, [post.id, post.update_at, shouldFetch, currentUserId]);
  const groups = useMemo(() => {
    if (checked?.source === post) {
      return groupPostReactions({ ...post, metadata: { ...post.metadata, reactions: checked.rows } }, undefined, currentUserId);
    }
    return groupPostReactions(post, shouldFetch && fetched?.postId === post.id ? fetched.rows : undefined, currentUserId);
  }, [post, currentUserId, fetched, shouldFetch, checked]);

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
    const edge = 8;
    const gap = 5;
    const anchor = event.currentTarget.getBoundingClientRect();
    const maxRight = document.documentElement.clientWidth;
    const maxBottom = document.documentElement.clientHeight;
    const width = Math.min(250, maxRight - edge * 2);
    panel.style.width = width + "px";
    panel.style.left = Math.max(edge, Math.min(anchor.left, maxRight - edge - width)) + "px";
    panel.style.visibility = "hidden";
    // The top-layer height and initial focus need the contents in this click.
    flushSync(() => setOpen(true));
    panel.showPopover();
    const below = maxBottom - anchor.bottom - gap - edge;
    const above = anchor.top - gap - edge;
    const flip = panel.scrollHeight > below && above > below;
    panel.style.maxHeight = Math.max(40, flip ? above : below) + "px";
    panel.style.top = Math.max(edge, flip ? anchor.top - gap - panel.getBoundingClientRect().height : anchor.bottom + gap) + "px";
    panel.style.visibility = "visible";
    closeRef.current?.focus({ preventScroll: true });

    // A retained older post may not be included in the latest poll. One read
    // on deliberate open updates the details without fetching every post's
    // reactions or modifying Mattermost. A newer post payload wins.
    const sequence = ++refreshSequence.current;
    void getPostReactions(post.id, true).then(rows => {
      if (sequence === refreshSequence.current) setChecked({ source: post, rows });
    }).catch(() => { /* Keep the last known counts if the refresh fails. */ });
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
        {groups.length ? <ul>
          {groups.map(group => <li key={group.name} data-mine={group.mine || undefined}>
            <span aria-hidden="true"><ReactionGlyph key={group.customEmojiId ?? group.name} group={group} /></span>
            <span className="deck-reaction-name">{group.name}</span>
            <strong>{group.count}</strong>
          </li>)}
        </ul> : <div className="deck-reaction-empty" role="status">{t("deck.postReactionsEmpty")}</div>}
      </>}
    </div>
  </div>;
}
