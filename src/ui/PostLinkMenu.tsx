import { useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { getMattermostPostPermalink } from "./postPermalink";
import { useTranslation } from "react-i18next";
import type { OpenPostSurrounding } from "./PostSurrounding";
import { PostThreadActionContext } from "./PostThreadAction";
import { MATTERMOST_SAVED_POST_ID } from "../mattermost/savedPostPreferences";
import { NativeSaveMenuAction } from "./NativeSaveMenuAction";
import { NativeSavedPostsContext } from "./nativeSavedPosts";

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
  const url = getMattermostPostPermalink(postId, teamName);
  try {
    if (clipboard) {
      await clipboard.writeText(url);
      return { copied: true };
    }
  } catch { /* Clipboard access may be denied or blocked by the browser. */ }
  return { copied: false, url };
}

export function PostLinkMenu({ postId, teamName, labels, mention = false, onViewSurrounding, allowNativeSave = true, children }: {
  postId: string;
  teamName?: string | null;
  labels: PostLinkMenuLabels;
  mention?: boolean;
  onViewSurrounding?: OpenPostSurrounding;
  allowNativeSave?: boolean;
  children?: (dismiss: () => void) => ReactNode;
}) {
  const { t } = useTranslation();
  const openThread = useContext(PostThreadActionContext);
  const savedPosts = useContext(NativeSavedPostsContext);
  const nativeSave = allowNativeSave && MATTERMOST_SAVED_POST_ID.test(postId) ? savedPosts : null;
  const [open, setOpen] = useState(false);
  const [copying, setCopying] = useState(false);
  const [manualLink, setManualLink] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "copied" | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const returnFocusAfterClose = useRef(false);
  const focusBeforeOpen = useRef<HTMLElement | null>(null);
  const feedbackAbove = useRef(false);
  const copyButton = useRef<HTMLButtonElement>(null);
  const surroundingButton = useRef<HTMLButtonElement>(null);
  const threadButton = useRef<HTMLButtonElement>(null);
  const fallback = useRef<HTMLInputElement>(null);
  const attemptRef = useRef(0);
  const id = useId();

  const dismiss = useCallback((returnFocus = false) => {
    attemptRef.current++;
    if (returnFocus) {
      // Record focus intent before hiding or setting state. Either can
      // synchronously close the popup from a native focus event.
      returnFocusAfterClose.current = true;
      if (menu.current?.matches(":popover-open")) menu.current.hidePopover();
      trigger.current?.focus({ preventScroll: true });
    }
    setOpen(false);
    setCopying(false);
    setManualLink(null);
    setStatus(null);
  }, []);

  useLayoutEffect(() => {
    if (open || !returnFocusAfterClose.current) return;
    returnFocusAfterClose.current = false;
    const button = trigger.current;
    if (!button) return;
    const root = button.getRootNode();
    const active = () => (root instanceof ShadowRoot ? root.activeElement : null) ?? button.ownerDocument.activeElement;
    const previous = focusBeforeOpen.current;
    focusBeforeOpen.current = null;
    const restore = () => {
      if (!button.isConnected) return;
      button.focus({ preventScroll: true });
      if (active() === button) return;
      // A virtual row's trigger can become unfocusable while its list updates.
      // Return to this pane (never the document body or a different pane).
      if (previous && previous !== button && button.closest(".deck-column")?.contains(previous)) {
        previous.focus({ preventScroll: true });
        if (active() === previous) return;
      }
      button.closest<HTMLElement>(".deck-list-viewport")?.focus({ preventScroll: true });
    };
    restore();
    const frame = requestAnimationFrame(() => {
      const focused = active();
      if (!focused || focused === button.ownerDocument.body ||
        (root instanceof ShadowRoot && focused === root.host)) restore();
    });
    return () => cancelAnimationFrame(frame);
  }, [open]);

  useLayoutEffect(() => {
    const panel = menu.current;
    const button = trigger.current;
    const win = button?.ownerDocument.defaultView;
    if (!open || !panel || !button || !win) return;
    const root = button.getRootNode();
    const page = button.ownerDocument.documentElement;
    const rail = button.closest(".deck-shell");
    const feed = button.closest(".deck-list-viewport, .deck-column");
    const edge = 8;
    const gap = 4;
    let frame: number | undefined;

    function position() {
      if (!panel || !button || !win) return false;
      const anchor = button.getBoundingClientRect();
      const railBox = rail?.getBoundingClientRect();
      const feedBox = feed?.getBoundingClientRect();
      const windowRight = page.clientWidth - edge;
      const windowBottom = page.clientHeight - edge;
      const railLeft = Math.max(edge, (railBox?.left ?? 0) + edge);
      const railRight = Math.min(windowRight, (railBox?.right ?? page.clientWidth) - edge);
      if (anchor.right <= (railBox?.left ?? 0) || anchor.left >= railRight + edge ||
        anchor.bottom <= Math.max(0, feedBox?.top ?? 0) ||
        anchor.top >= Math.min(windowBottom, feedBox?.bottom ?? windowBottom)) return false;

      const style = win.getComputedStyle(button);
      const scale = parseFloat(style.getPropertyValue("--deck-font-scale")) || 1;
      const preferredWidth = Math.min(332, Math.max(235, Math.round(235 * scale)));
      // A narrow pane does not set the menu width. If even Deck is too
      // narrow, use room in the browser window rather than cut a label.
      const useRail = railRight - railLeft >= preferredWidth;
      const left = useRail ? railLeft : edge;
      const right = useRail ? railRight : windowRight;
      const width = Math.min(preferredWidth, right - left);
      if (width < 48) return false;
      const desiredLeft = style.direction === "rtl" ? anchor.left : anchor.right - width;
      panel.style.width = `${width}px`;
      panel.style.left = `${Math.max(left, Math.min(right - width, desiredLeft))}px`;
      const above = Math.max(0, anchor.top - edge - gap);
      const below = Math.max(0, windowBottom - anchor.bottom - gap);
      const flip = panel.scrollHeight + 2 > below && above > below;
      feedbackAbove.current = flip;
      panel.style.maxHeight = `${flip ? above : below}px`;
      panel.style.top = flip ? "auto" : `${anchor.bottom + gap}px`;
      panel.style.bottom = flip ? `${page.clientHeight - anchor.top + gap}px` : "auto";
      return Math.max(above, below) >= 28;
    }

    panel.style.visibility = "hidden";
    if (!panel.matches(":popover-open")) panel.showPopover();
    if (!position()) {
      dismiss(true);
      return;
    }
    panel.style.visibility = "visible";
    (threadButton.current ?? surroundingButton.current ?? copyButton.current)?.focus({ preventScroll: true });
    const onAnchorChange = (event: Event) => {
      if (event.type === "scroll" && event.target instanceof Element && !event.target.contains(button)) return;
      if (frame !== undefined) return;
      frame = win.requestAnimationFrame(() => {
        frame = undefined;
        if (!position()) dismiss();
      });
    };
    // Only the open menu tracks its own anchor. Internal menu scrolling
    // never remeasures the feed, and ancestor events coalesce into one frame.
    root.addEventListener("scroll", onAnchorChange, true);
    win.addEventListener("scroll", onAnchorChange, true);
    win.addEventListener("resize", onAnchorChange);
    return () => {
      if (frame !== undefined) win.cancelAnimationFrame(frame);
      root.removeEventListener("scroll", onAnchorChange, true);
      win.removeEventListener("scroll", onAnchorChange, true);
      win.removeEventListener("resize", onAnchorChange);
    };
  }, [open, dismiss]);

  useLayoutEffect(() => {
    if (manualLink) {
      fallback.current?.focus({ preventScroll: true });
      fallback.current?.select();
    }
  }, [manualLink]);

  useLayoutEffect(() => {
    // Start outside-click handling in the same commit that opens the menu.
    const element = host.current;
    if (!open || !element) return;
    const doc = element.ownerDocument;
    const root = element.getRootNode();
    const shadow = root instanceof ShadowRoot ? root : null;
    const outside = (event: Event) => {
      const path = event.composedPath();
      // Closed shadow roots expose only the host to document listeners.
      if (event.currentTarget === doc && shadow && path.includes(shadow.host)) return;
      if (!path.includes(element)) dismiss();
    };
    doc.addEventListener("pointerdown", outside, true);
    shadow?.addEventListener("pointerdown", outside, true);
    return () => {
      doc.removeEventListener("pointerdown", outside, true);
      shadow?.removeEventListener("pointerdown", outside, true);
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
      dismiss(true);
      setStatus("copied");
    } else {
      setManualLink(result.url);
    }
  };

  return <div ref={host} className="deck-mention-post-menu"
    onClick={event => event.stopPropagation()}
    onPointerDown={event => event.stopPropagation()}
    onKeyDown={event => {
      event.stopPropagation();
      if (!open || event.key !== "Escape" || event.nativeEvent.isComposing) return;
      event.preventDefault();
      dismiss(true);
    }}
    onBlur={event => {
      if (open && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) dismiss();
    }}>
    <button type="button" ref={trigger} className="deck-icon-button deck-icon-button--ghost"
      data-deck-post-menu={postId} data-deck-mention-menu={mention ? postId : undefined}
      aria-label={labels.menu} aria-expanded={open} aria-controls={open ? id : undefined}
      onClick={event => {
        if (open) dismiss(true);
        else {
          const root = event.currentTarget.getRootNode();
          const focused = (root instanceof ShadowRoot ? root.activeElement : null) ?? event.currentTarget.ownerDocument.activeElement;
          focusBeforeOpen.current = focused instanceof HTMLElement ? focused : null;
          setStatus("idle");
          setOpen(true);
        }
      }}>
      <svg className="deck-type-icon" viewBox="0 0 16 16" aria-hidden="true"><circle cx="3" cy="8" r="1" /><circle cx="8" cy="8" r="1" /><circle cx="13" cy="8" r="1" /></svg>
    </button>
    {open && <div id={id} ref={menu} popover="manual" className="deck-mention-post-menu-items" data-deck-post-actions-popup="">
      {openThread && <button type="button" ref={threadButton} data-deck-post-thread-action={postId}
        onClick={() => { dismiss(); openThread.open(trigger.current); }}>{t("deck.openPostThread")}</button>}
      {onViewSurrounding && <button type="button" ref={surroundingButton} data-deck-post-surrounding-action={postId}
        onClick={() => { dismiss(); onViewSurrounding(trigger.current); }}>{t("deck.postSurroundingAction")}</button>}
      <button type="button" ref={copyButton} data-deck-copy-post-link={postId}
        aria-disabled={copying || undefined} onClick={() => void copy()}>{labels.copy}</button>
      {nativeSave && <NativeSaveMenuAction key={postId} postId={postId} store={nativeSave} dismiss={dismiss} />}
      {manualLink && <label className="deck-post-link-fallback">
        <span>{labels.manualCopy}</span>
        <input type="text" ref={fallback} readOnly value={manualLink} data-deck-post-link-fallback={postId}
          className="deck-channel-copy-fallback" onFocus={event => event.currentTarget.select()} />
      </label>}
      {children?.(dismiss)}
    </div>}
    {status !== null && <span role="status" className="deck-sr-only">{status === "copied" ? labels.copied : ""}</span>}
    {status === "copied" && <div className="deck-post-link-feedback deck-mention-post-menu-items"
      data-above={feedbackAbove.current || undefined} aria-hidden="true">{labels.copied}</div>}
  </div>;
}
