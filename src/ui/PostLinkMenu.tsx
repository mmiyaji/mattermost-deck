import { useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { getMattermostUrl } from "../mattermost/api";
import { useTranslation } from "react-i18next";
import type { OpenPostSurrounding } from "./PostSurrounding";
import { PostThreadActionContext } from "./PostThreadAction";

export interface PostLinkMenuLabels {
  menu: string;
  copy: string;
  copied: string;
  manualCopy: string;
}

export async function copyPostLink(
  postId: string,
  clipboard: Pick<Clipboard, "writeText"> | undefined,
  teamName?: string | null,
): Promise<{ copied: true } | { copied: false; url: string }> {
  // Mattermost resolves /_redirect/pl when the post's team isn't known.
  // Copy the exact post ID, including for replies, rather than its thread root.
  const team = teamName ? encodeURIComponent(teamName) : "_redirect";
  const url = getMattermostUrl(`/${team}/pl/${encodeURIComponent(postId)}`);
  try {
    if (clipboard) {
      await clipboard.writeText(url);
      return { copied: true };
    }
  } catch { /* Clipboard access may be denied or blocked by the browser. */ }
  return { copied: false, url };
}

export function PostLinkMenu({ postId, teamName, labels, mention = false, onViewSurrounding, children }: {
  postId: string;
  teamName?: string | null;
  labels: PostLinkMenuLabels;
  mention?: boolean;
  onViewSurrounding?: OpenPostSurrounding;
  children?: (dismiss: () => void) => ReactNode;
}) {
  const { t } = useTranslation();
  const openThread = useContext(PostThreadActionContext);
  const [open, setOpen] = useState(false);
  const [side, setSide] = useState<"above" | "below">("below");
  const [copying, setCopying] = useState(false);
  const [manualLink, setManualLink] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "copied" | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const copyButton = useRef<HTMLButtonElement>(null);
  const surroundingButton = useRef<HTMLButtonElement>(null);
  const threadButton = useRef<HTMLButtonElement>(null);
  const fallback = useRef<HTMLInputElement>(null);
  const attemptRef = useRef(0);
  const id = useId();

  const dismiss = useCallback((returnFocus = false) => {
    attemptRef.current++;
    setOpen(false);
    setCopying(false);
    setManualLink(null);
    setStatus(null);
    if (returnFocus) trigger.current?.focus({ preventScroll: true });
  }, []);

  useLayoutEffect(() => {
    if (open) (threadButton.current ?? surroundingButton.current ?? copyButton.current)?.focus({ preventScroll: true });
  }, [open]);

  useLayoutEffect(() => {
    if (manualLink) {
      fallback.current?.focus({ preventScroll: true });
      fallback.current?.select();
    }
  }, [manualLink]);

  useEffect(() => {
    const element = host.current;
    if (!open || !element) return;
    const doc = element.ownerDocument;
    const view = doc.defaultView;
    const root = element.getRootNode();
    const shadow = root instanceof ShadowRoot ? root : null;
    const outside = (event: Event) => {
      const path = event.composedPath();
      // Closed shadow roots expose only the host to document listeners.
      if (event.currentTarget === doc && shadow && path.includes(shadow.host)) return;
      if (!path.includes(element)) dismiss();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      dismiss(true);
    };
    doc.addEventListener("pointerdown", outside, true);
    shadow?.addEventListener("pointerdown", outside, true);
    view?.addEventListener("keydown", escape, true);
    return () => {
      doc.removeEventListener("pointerdown", outside, true);
      shadow?.removeEventListener("pointerdown", outside, true);
      view?.removeEventListener("keydown", escape, true);
    };
  }, [open, dismiss]);

  useEffect(() => {
    if (status !== "copied") return;
    const timer = window.setTimeout(() => setStatus(null), 2500);
    return () => window.clearTimeout(timer);
  }, [status]);

  const copy = async () => {
    if (copying) return;
    if (manualLink) {
      fallback.current?.focus({ preventScroll: true });
      fallback.current?.select();
      return;
    }
    const attempt = ++attemptRef.current;
    setCopying(true);
    const result = await copyPostLink(postId, trigger.current?.ownerDocument.defaultView?.navigator.clipboard, teamName);
    if (attempt !== attemptRef.current || !trigger.current?.isConnected) return;
    setCopying(false);
    if (result.copied) {
      trigger.current.focus({ preventScroll: true });
      setOpen(false);
      setStatus("copied");
    } else {
      setManualLink(result.url);
    }
  };

  return <div ref={host} className="deck-mention-post-menu" data-post-menu-side={side}
    onClick={event => event.stopPropagation()}
    onPointerDown={event => event.stopPropagation()}
    onKeyDown={event => event.stopPropagation()}
    onBlur={event => {
      if (open && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) dismiss();
    }}>
    <button type="button" ref={trigger} className="deck-icon-button deck-icon-button--ghost"
      data-deck-post-menu={postId} data-deck-mention-menu={mention ? postId : undefined}
      aria-label={labels.menu} aria-expanded={open} aria-controls={open ? id : undefined}
      onClick={() => {
        if (open) dismiss(true);
        else {
          // Read geometry only on an explicit open, not while the list scrolls.
          const button = trigger.current;
          const bounds = button?.getBoundingClientRect();
          const viewport = button?.closest(".deck-list-viewport")?.getBoundingClientRect();
          const below = bounds ? Math.min(viewport?.bottom ?? window.innerHeight, window.innerHeight) - bounds.bottom : 0;
          const above = bounds ? bounds.top - Math.max(viewport?.top ?? 0, 0) : 0;
          setSide(below < (mention ? 120 : 84) + (onViewSurrounding ? 28 : 0) + (openThread ? 28 : 0) && above > below ? "above" : "below");
          setStatus("idle");
          setOpen(true);
        }
      }}>
      <svg className="deck-type-icon" viewBox="0 0 16 16" aria-hidden="true"><circle cx="3" cy="8" r="1" /><circle cx="8" cy="8" r="1" /><circle cx="13" cy="8" r="1" /></svg>
    </button>
    {open && <div id={id} className="deck-mention-post-menu-items">
      {openThread && <button type="button" ref={threadButton} data-deck-post-thread-action={postId}
        onClick={() => { dismiss(); openThread.open(trigger.current); }}>{t("deck.openPostThread")}</button>}
      {onViewSurrounding && <button type="button" ref={surroundingButton} data-deck-post-surrounding-action={postId}
        onClick={() => { dismiss(); onViewSurrounding(trigger.current); }}>{t("deck.postSurroundingAction")}</button>}
      <button type="button" ref={copyButton} data-deck-copy-post-link={postId}
        aria-disabled={copying || undefined} onClick={() => void copy()}>{labels.copy}</button>
      {manualLink && <label className="deck-post-link-fallback">
        <span>{labels.manualCopy}</span>
        <input type="text" ref={fallback} readOnly value={manualLink} data-deck-post-link-fallback={postId}
          className="deck-channel-copy-fallback" onFocus={event => event.currentTarget.select()} />
      </label>}
      {children?.(dismiss)}
    </div>}
    {status !== null && <span role="status" className="deck-sr-only">{status === "copied" ? labels.copied : ""}</span>}
    {status === "copied" && <div className="deck-post-link-feedback deck-mention-post-menu-items" aria-hidden="true">{labels.copied}</div>}
  </div>;
}
