import React, { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ShadowRootContext } from "./ShadowRootContext";

/** A delayed, viewport-clamped hint outside a pane's overflow clipping. */
export function usePointerTooltip({ root: suppliedRoot, placement = "below" }: {
  root?: ShadowRoot | HTMLElement | null; placement?: "below" | "side";
} = {}) {
  const contextRoot = useContext(ShadowRootContext);
  const root = suppliedRoot ?? contextRoot;
  const timer = useRef<number | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [payload, setPayload] = useState<{ anchor: HTMLElement; text: string; title?: string; pointerY?: number } | null>(null);
  const dismiss = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    setPayload(null);
  }, []);
  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, []);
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
    const scale = getComputedStyle(payload.anchor).getPropertyValue("--deck-font-scale").trim();
    panel.current.style.setProperty("--deck-font-scale", scale || "1");
    const tip = panel.current.getBoundingClientRect();
    const right = rect.right + 8;
    const beside = right + tip.width + 8 <= window.innerWidth ? right : rect.left - tip.width - 8;
    const left = placement === "side" ? beside : rect.left;
    const below = rect.bottom + 6;
    const top = placement === "side" ? (payload.pointerY ?? rect.top + rect.height / 2) - tip.height / 2 :
      below + tip.height + 8 <= window.innerHeight ? below : rect.top - tip.height - 6;
    panel.current.style.left = `${Math.max(8, Math.min(left, window.innerWidth - tip.width - 8))}px`;
    panel.current.style.top = `${Math.max(8, Math.min(top, window.innerHeight - tip.height - 8))}px`;
    panel.current.style.visibility = "visible";
  }, [payload, placement]);
  const showForFocus = useCallback((anchor: HTMLElement, text: string, focusTarget = anchor) => {
    if (!focusTarget.matches(":focus-visible")) return;
    dismiss();
    setPayload({ anchor, text });
  }, [dismiss]);
  const show = useCallback((event: Pick<PointerEvent, "pointerType" | "buttons" | "clientY">, anchor: HTMLElement, text: string, title?: string) => {
    if (event.pointerType !== "mouse" || event.buttons !== 0) return;
    dismiss();
    const pointerY = event.clientY;
    timer.current = window.setTimeout(() => {
      timer.current = null;
      if (anchor.isConnected) setPayload({ anchor, text, title, pointerY });
    }, 450);
  }, [dismiss]);
  const target = payload?.anchor.closest("dialog[open]") ?? root;
  return { show, showForFocus, dismiss, node: target && payload ? createPortal(
    <div ref={panel} className="deck-pointer-tooltip deck-tooltip-surface" role="tooltip" style={{visibility:"hidden"}}>
      {payload.title && <strong>{payload.title}</strong>}
      <span>{payload.text}</span>
    </div>, target) : null };
}
