import React, { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ShadowRootContext } from "./ShadowRootContext";

const dismissEvent = "deck-tooltip-dismiss";
export function dismissDeckTooltips(root: Node) {
  root.dispatchEvent(new Event(dismissEvent));
}

/** A delayed, viewport-clamped hint outside a pane's overflow clipping. */
export function usePointerTooltip({ root: suppliedRoot, placement = "below" }: {
  root?: ShadowRoot | HTMLElement | null; placement?: "below" | "side";
} = {}) {
  const contextRoot = useContext(ShadowRootContext);
  const root = suppliedRoot ?? contextRoot;
  const timer = useRef<number | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const visibleAnchor = useRef<HTMLElement | null>(null);
  const feedbackAnchor = useRef<HTMLElement | null>(null);
  const [payload, setPayload] = useState<{
    anchor: HTMLElement; text: string; title?: string; pointerY?: number; feedback?: boolean;
  } | null>(null);
  const dismiss = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    visibleAnchor.current = null;
    feedbackAnchor.current = null;
    setPayload(null);
  }, []);
  const dismissHover = useCallback((anchor: HTMLElement) => {
    if (feedbackAnchor.current !== anchor) dismiss();
  }, [dismiss]);
  const showFeedback = useCallback((anchor: HTMLElement, text: string) => {
    if (!anchor.isConnected) return;
    dismiss();
    feedbackAnchor.current = anchor;
    setPayload({ anchor, text, feedback: true });
    timer.current = window.setTimeout(dismiss, 1600);
  }, [dismiss]);
  const dismissIfShownFor = useCallback((anchor: HTMLElement) => {
    if (visibleAnchor.current !== anchor) return false;
    dismiss();
    return true;
  }, [dismiss]);
  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, []);
  useEffect(() => {
    root?.addEventListener(dismissEvent, dismiss);
    return () => root?.removeEventListener(dismissEvent, dismiss);
  }, [dismiss, root]);
  useEffect(() => {
    if (!payload) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") dismiss(); };
    window.addEventListener("resize", dismiss);
    window.addEventListener("blur", dismiss);
    window.addEventListener("pointerdown", dismiss, true);
    root?.addEventListener("scroll", dismiss, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("blur", dismiss);
      window.removeEventListener("pointerdown", dismiss, true);
      root?.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [dismiss, payload, root]);
  useLayoutEffect(() => {
    if (!payload || !panel.current) return;
    const rect = payload.anchor.getBoundingClientRect();
    // This is rendered outside the rail (or inside a top-layer dialog).
    const anchorStyle = getComputedStyle(payload.anchor);
    const scale = anchorStyle.getPropertyValue("--deck-font-scale").trim();
    panel.current.style.setProperty("--deck-font-scale", scale || "1");
    const alignEnd = placement === "below" && payload.anchor.dataset.deckTooltipAlign === "end";
    const pane = alignEnd ? payload.anchor.closest(".deck-column") : null;
    const paneWidth = pane?.getBoundingClientRect().width;
    panel.current.style.maxWidth = paneWidth ? `min(300px, calc(100vw - 16px), ${Math.max(1, paneWidth - 16)}px)` : "";
    // A reply hint belongs to the pane, not the rail theme inherited by the portal.
    for (const token of ["--deck-panel", "--deck-text", "--deck-border-strong"]) {
      const value = alignEnd ? anchorStyle.getPropertyValue(token).trim() : "";
      if (value) panel.current.style.setProperty(token, value);
      else panel.current.style.removeProperty(token);
    }
    const tip = panel.current.getBoundingClientRect();
    const right = rect.right + 8;
    const beside = right + tip.width + 8 <= window.innerWidth ? right : rect.left - tip.width - 8;
    const left = placement === "side" ? beside : alignEnd ? rect.right - tip.width : rect.left;
    const below = rect.bottom + 6;
    const top = placement === "side" ? (payload.pointerY ?? rect.top + rect.height / 2) - tip.height / 2 :
      below + tip.height + 8 <= window.innerHeight ? below : rect.top - tip.height - 6;
    panel.current.style.left = `${Math.max(8, Math.min(left, window.innerWidth - tip.width - 8))}px`;
    panel.current.style.top = `${Math.max(8, Math.min(top, window.innerHeight - tip.height - 8))}px`;
    panel.current.style.visibility = "visible";
    visibleAnchor.current = payload.anchor;
  }, [payload, placement]);
  const showForFocus = useCallback((anchor: HTMLElement, text: string, focusTarget = anchor, title?: string) => {
    if (feedbackAnchor.current === anchor || !focusTarget.matches(":focus-visible") || anchor.closest(".deck-columns--dragging")) return;
    dismiss();
    setPayload({ anchor, text, title });
  }, [dismiss]);
  const show = useCallback((event: Pick<PointerEvent, "pointerType" | "buttons" | "clientY">, anchor: HTMLElement, text: string, title?: string) => {
    if (feedbackAnchor.current === anchor || event.pointerType !== "mouse" || event.buttons !== 0 ||
        anchor.closest(".deck-columns--dragging")) return;
    dismiss();
    const pointerY = event.clientY;
    timer.current = window.setTimeout(() => {
      timer.current = null;
      if (anchor.isConnected && !anchor.closest(".deck-columns--dragging")) setPayload({ anchor, text, title, pointerY });
    }, 450);
  }, [dismiss]);
  const target = payload?.anchor.closest("dialog[open]") ?? root;
  return { show, showForFocus, showFeedback, dismiss, dismissHover, dismissIfShownFor, node: target && payload ? createPortal(
    <div ref={panel} className="deck-pointer-tooltip deck-tooltip-surface"
      role={payload.feedback ? undefined : "tooltip"} aria-hidden={payload.feedback || undefined}
      data-deck-tooltip-feedback={payload.feedback || undefined} style={{visibility:"hidden"}}>
      {payload.title && <strong>{payload.title}</strong>}
      <span>{payload.text}</span>
    </div>, target) : null };
}
