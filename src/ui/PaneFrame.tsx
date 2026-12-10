import { PaneTitleContext } from "./PaneTitle";
import { createPortal } from "react-dom";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import i18n from "./i18n";
import { usePointerTooltip } from "./usePointerTooltip";
import { MIN_PREFERRED_COLUMN_WIDTH, MAX_PREFERRED_COLUMN_WIDTH, normalisePreferredColumnWidth } from "./columnWidth";

/** Resize only this frame during a gesture; persist once when the pointer is released. */
export function PaneFrame({ paneId, customTitle, onRename, getContainer, children, frameRef, className, width, focused, reorder, onResize }: {
  paneId: string;
  customTitle?: string;
  onRename: (title: string | undefined) => void;
  getContainer: () => HTMLElement | null;
  children: React.ReactNode;
  frameRef: (node: HTMLDivElement | null) => void;
  className: string;
  width: number;
  focused: boolean;
  reorder?: (arrow: string) => void;
  onResize: (width: number | undefined) => void;
}): React.JSX.Element | null {
  const [preview, setPreview] = useState<number | null>(null);
  const tooltip = usePointerTooltip({ placement: "side" });
  const resizeHint = i18n.t("deck.resizeColumnHint");
  const gesture = useRef<{ pointer: number; x: number; width: number; next: number } | null>(null);
  useEffect(() => { gesture.current = null; setPreview(null); }, [width, focused]);
  const cancel = () => { gesture.current = null; setPreview(null); };
  const [host] = useState(() => document.createElement("div"));
  const [mounted, setMounted] = useState(false);
  const reordering = reorder !== undefined;
  useLayoutEffect(() => {
    const pane = host.querySelector<HTMLElement>(":scope > .deck-column");
    if (pane) pane.inert = reordering;
    return () => { if (pane) pane.inert = false; };
  }, [host, mounted, reordering]);
  useLayoutEffect(() => {
    host.dataset.paneId = paneId;
    host.className = `${className} deck-pane-frame`;
    host.style.setProperty("--deck-column-width", `${preview ?? width}px`);
    host.style.width = focused ? "" : `${preview ?? width}px`;
  }, [host, paneId, className, preview, width, focused]);
  useLayoutEffect(() => {
    const container = getContainer();
    if (container) container.insertBefore(host, container.querySelector(".deck-column-tail"));
    frameRef(host);
    setMounted(true);
  }, [host]);
  useLayoutEffect(() => () => { frameRef(null); host.remove(); }, [host]);
  // A stable portal host keeps pane state and effects alive across row boundaries.
  return mounted ? createPortal(<>
    <PaneTitleContext.Provider value={{ customTitle, onRename }}>{children}</PaneTitleContext.Provider>
    {reorder && <button type="button" className="deck-pane-order-grip" data-pane-order-grip=""
      aria-label={i18n.t("deck.paneReorderGrip", { name: customTitle ?? host.querySelector("h2")?.textContent?.trim() ?? "" })}
      aria-description={i18n.t("deck.paneReorderHint")} aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
      onKeyDown={event => {
        if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key) ||
          event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
        event.preventDefault();
        event.stopPropagation();
        reorder(event.key);
      }}>
      <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
        <path d="M5 3a1 1 0 1 0 0 2 1 1 0 0 0 0-2m6 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2M5 7a1 1 0 1 0 0 2 1 1 0 0 0 0-2m6 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2m-6 4a1 1 0 1 0 0 2 1 1 0 0 0 0-2m6 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2" />
      </svg>
    </button>}
    {!focused && !reordering && <div className="deck-column-resize" data-resizing={preview !== null || undefined} role="separator" tabIndex={0}
      aria-label={i18n.t("deck.resizeColumn")}
      aria-orientation="vertical" aria-valuemin={MIN_PREFERRED_COLUMN_WIDTH}
      aria-valuemax={MAX_PREFERRED_COLUMN_WIDTH} aria-valuenow={preview ?? width}
      aria-description={resizeHint}
      onPointerEnter={event => tooltip.show(event, event.currentTarget, resizeHint)}
      onPointerLeave={tooltip.dismiss}
      onPointerDown={event => {
        tooltip.dismiss();
        if (event.button !== 0 || !event.isPrimary) return;
        event.preventDefault(); event.stopPropagation();
        event.currentTarget.focus({ preventScroll: true });
        event.currentTarget.setPointerCapture(event.pointerId);
        gesture.current = { pointer: event.pointerId, x: event.clientX, width, next: width };
      }}
      onPointerMove={event => {
        const current = gesture.current;
        if (!current || current.pointer !== event.pointerId) return;
        current.next = normalisePreferredColumnWidth(current.width + event.clientX - current.x);
        setPreview(current.next);
      }}
      onPointerUp={event => {
        const current = gesture.current;
        if (!current || current.pointer !== event.pointerId) return;
        gesture.current = null;
        event.currentTarget.releasePointerCapture(event.pointerId);
        setPreview(null);
        onResize(current.next);
      }}
      onPointerCancel={cancel} onLostPointerCapture={() => { if (gesture.current) cancel(); }}
      onDoubleClick={() => { cancel(); onResize(undefined); }}
      onKeyDown={event => {
        event.stopPropagation();
        if (event.key === "Escape") { event.preventDefault(); cancel(); return; }
        if (gesture.current) return;
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        if (event.key === "Home") onResize(undefined);
        else if (event.key === "End") onResize(MAX_PREFERRED_COLUMN_WIDTH);
        else onResize(normalisePreferredColumnWidth(width + (event.key === "ArrowRight" ? 1 : -1) * (event.shiftKey ? 40 : 10)));
      }} onKeyUp={event => event.stopPropagation()} onKeyPress={event => event.stopPropagation()}
    ><span aria-hidden="true" /></div>}
    {!focused && !reordering && tooltip.node}
  </>, host) : null;
}
