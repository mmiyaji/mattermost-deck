import { PaneTitleContext, type PaneFullHeightOption } from "./PaneTitle";
import { PaneFullHeightIcon, PaneReorderGripIcon } from "./icons";
import { createPortal } from "react-dom";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import i18n from "./i18n";
import { usePointerTooltip } from "./usePointerTooltip";
import { pausePostDisclosureForWidthGesture } from "./PostDisclosure";
import { showPaneWidthGuides } from "./paneWidthGuides";
import { MIN_PREFERRED_COLUMN_WIDTH, MAX_PREFERRED_COLUMN_WIDTH, normaliseAutoColumnWidth, normalisePreferredColumnWidth } from "./columnWidth";

/** Resize only this frame during a gesture; persist once when the pointer is released. */
export function PaneFrame({ paneId, customTitle, onRename, getContainer, children, frameRef, className, width, focused, widthPreviewOnly, autoWidth, autoResizeBoundary, autoWorkspaceWidth, autoWidthLock, showPaneResizeGuide, reorder, reorderSource, onConfirmReorder, fullHeight, fullHeightOption, onResize }: {
  paneId: string;
  customTitle?: string;
  onRename: (title: string | undefined) => void;
  getContainer: () => HTMLElement | null;
  children: React.ReactNode;
  frameRef: (node: HTMLDivElement | null) => void;
  className: string;
  width: number;
  focused: boolean;
  widthPreviewOnly?: boolean;
  autoWidth?: boolean;
  autoResizeBoundary?: boolean;
  autoWorkspaceWidth?: number;
  autoWidthLock?: number;
  showPaneResizeGuide: boolean;
  reorder?: (arrow: string) => void;
  reorderSource?: boolean;
  onConfirmReorder?: () => void;
  fullHeight?: boolean;
  fullHeightOption?: PaneFullHeightOption;
  onResize: (width: number | undefined) => void;
}): React.JSX.Element | null {
  const [preview, setPreview] = useState<number | null>(null);
  const tooltip = usePointerTooltip({ placement: "side" });
  const resizeHint = i18n.t(autoWidth ? "deck.resizeAutoColumnHint" : "deck.resizeColumnHint");
  const desiredWidth = autoWidth ? (autoWidthLock ?? width) : width;
  const gesture = useRef<{ pointer: number; x: number; width: number; max: number; next: number; frame: number | null; resumePreviews: () => void; removeWidthGuides?: () => void } | null>(null);
  const clearGesture = () => {
    const old = gesture.current;
    gesture.current = null;
    if (!old) return;
    if (old.frame !== null) window.cancelAnimationFrame(old.frame);
    old.removeWidthGuides?.();
    old.resumePreviews();
  };
  const cancel = () => { clearGesture(); setPreview(null); };
  const [host] = useState(() => document.createElement("div"));
  const [mounted, setMounted] = useState(false);
  const reordering = reorder !== undefined;
  useEffect(() => { clearGesture(); setPreview(null); },
    [desiredWidth, focused, widthPreviewOnly, autoWidth, fullHeight, showPaneResizeGuide, reordering]);
  useEffect(() => clearGesture, []);
  // In Auto-fit, only seams between panes resize. An end handle would
  // jut outside the row and create overflow even when all the panes fit.
  const showResize = !focused && !reordering && !widthPreviewOnly && (!autoWidth || !!autoResizeBoundary);
  const resizeHandle = useRef<HTMLDivElement>(null);
  // The tall slot can be CSS-clamped below the saved width. Measure only at
  // gesture start; pushing against that edge must not overwrite the preference.
  const resizeRange = () => {
    const visible = fullHeight || autoWidth ? host.offsetWidth || desiredWidth : desiredWidth;
    if (autoWidth) {
      const lane = fullHeight ? host.parentElement?.parentElement : host.parentElement;
      let maximum = lane?.clientWidth ?? visible;
      if (fullHeight && lane) {
        // Match the tall slot's two CSS limits. Read geometry only on interaction,
        // not during pointer moves or ResizeObserver callbacks.
        const gap = parseFloat(getComputedStyle(lane).columnGap) || 0;
        maximum -= lane.closest("[data-full-height-scroll]") ? 32 : MIN_PREFERRED_COLUMN_WIDTH + gap;
      }
      return { width: visible, max: Math.max(visible, maximum) };
    }
    return { width: visible, max: fullHeight && visible < desiredWidth ? visible : MAX_PREFERRED_COLUMN_WIDTH };
  };
  const normaliseResizeWidth = autoWidth ? normaliseAutoColumnWidth : normalisePreferredColumnWidth;
  const fitTallWidth = (requested: number) => {
    if (!fullHeight || autoWidth) return requested;
    // Sample the live clamp at commit, even if the last pointer frame has not
    // painted yet. Otherwise a size the user never saw can be saved.
    const previousWidth = host.style.width;
    const requestedWidth = requested + "px";
    if (previousWidth !== requestedWidth) host.style.width = requestedWidth;
    const visibleWidth = host.offsetWidth || requested;
    if (previousWidth !== requestedWidth) host.style.width = previousWidth;
    return Math.min(requested, visibleWidth);
  };
  useLayoutEffect(() => {
    const handle = resizeHandle.current;
    if ((!fullHeight && !autoWidth) || !handle) return;
    // Expose actual geometry without a React render or a layout read on each move.
    const observer = new ResizeObserver(([entry]) => {
      const size = Math.round(entry.contentRect.width);
      if (size > 0) handle.setAttribute("aria-valuenow", String(size));
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, [host, mounted, fullHeight, showResize, autoWidth]);
  const fullHeightTooltip = reordering && fullHeightOption ? i18n.t(fullHeightOption.selected ? "deck.paneFullHeightClearHint" :
    fullHeightOption.replacing ? "deck.paneFullHeightReplaceHint" : "deck.paneFullHeightHint") : undefined;
  const fullHeightLabel = reordering && fullHeightOption ? i18n.t(fullHeightOption.selected ? "deck.paneFullHeightClear" :
    fullHeightOption.replacing ? "deck.paneFullHeightReplace" : "deck.paneFullHeightSet") : undefined;
  useLayoutEffect(() => {
    const pane = host.querySelector<HTMLElement>(":scope > .deck-column");
    if (pane) pane.inert = reordering;
    return () => { if (pane) pane.inert = false; };
  }, [host, mounted, reordering]);
  useLayoutEffect(() => {
    host.dataset.paneId = paneId;
    host.className = `${className} deck-pane-frame`;
    host.toggleAttribute("data-pane-full-height", !!fullHeight);
    host.toggleAttribute("data-pane-width-locked", !!autoWidth && autoWidthLock !== undefined);
    host.toggleAttribute("data-pane-width-preview", !!autoWidth && preview !== null);
    host.style.setProperty("--deck-column-width", `${preview ?? desiredWidth}px`);
    host.style.width = focused || (fullHeight && autoWidth && autoWidthLock === undefined && preview === null) ? "" : `${preview ?? desiredWidth}px`;
  }, [host, paneId, className, preview, desiredWidth, focused, fullHeight, autoWidth, autoWidthLock]);
  useLayoutEffect(() => {
    const container = getContainer();
    if (container) container.insertBefore(host, container.querySelector(".deck-column-tail"));
    frameRef(host);
    setMounted(true);
  }, [host]);
  useLayoutEffect(() => () => { frameRef(null); host.remove(); }, [host]);
  // A stable portal host keeps pane state and effects alive across row boundaries.
  return mounted ? createPortal(<>
    <PaneTitleContext.Provider value={{
      paneId, customTitle, onRename, fullHeight, fullHeightOption,
      // A locked pane can become the last or only pane and lose its resize handle.
      unlockAutoWidth: !widthPreviewOnly && autoWidth && autoWidthLock !== undefined ? () => onResize(undefined) : undefined,
    }}>{children}</PaneTitleContext.Provider>
    {reorder && <button type="button" className="deck-pane-order-grip" data-pane-order-grip=""
      data-pane-order-source={reorderSource ? "" : undefined}
      aria-label={i18n.t("deck.paneReorderGrip", { name: customTitle ?? host.querySelector("h2")?.textContent?.trim() ?? "" })}
      aria-description={(reorderSource ? i18n.t("deck.paneReorderSource") + ". " : "") + i18n.t(fullHeight ? "deck.paneFullHeightReorderHint" : "deck.paneReorderHint") + " " + i18n.t("deck.paneReorderConfirmHint")}
      aria-keyshortcuts={(fullHeight ? "ArrowRight" : "ArrowLeft ArrowRight ArrowUp ArrowDown") + " Enter Space Escape"}
      onClick={event => {
        // Native keyboard and assistive-technology activation, not a pointer tap or drag.
        if (event.detail === 0) onConfirmReorder?.();
      }}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
        const confirm = event.key === "Enter" || event.key === " ";
        const move = fullHeight ? event.key === "ArrowRight" : ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key);
        if (!confirm && !move) return;
        event.preventDefault();
        event.stopPropagation();
        if (confirm) {
          if (!event.repeat) onConfirmReorder?.();
        } else {
          reorder(event.key);
        }
      }}>
      <span className="deck-pane-order-handle" aria-hidden="true">
        <PaneReorderGripIcon /><span>{i18n.t(reorderSource ? "deck.paneReorderSource" : "deck.paneReorderDrag")}</span>
      </span>
    </button>}
    {reordering && fullHeightOption && <button type="button"
      className="deck-pane-order-full-height" data-pane-order-full-height=""
      data-pane-order-full-height-active={fullHeightOption.selected || undefined}
      aria-label={fullHeightLabel} aria-description={fullHeightTooltip} data-deck-tooltip={fullHeightTooltip}
      onClick={event => { event.stopPropagation(); fullHeightOption.onToggle(); }}>
      <PaneFullHeightIcon />
      {(fullHeightOption.selected || fullHeightOption.replacing) && <svg className="deck-pane-order-action-icon"
        viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"
        strokeLinejoin="round" aria-hidden="true" focusable="false">
        <path d={fullHeightOption.selected ? "M5 2.5 2 5.5l3 3M2 5.5h8a3.5 3.5 0 0 1 0 7H6" :
          "M2 5h12l-3-3M14 11H2l3 3"} />
      </svg>}
      <span>{fullHeightLabel}</span>
    </button>}
    {showResize && <div ref={resizeHandle} className="deck-column-resize" data-resizing={preview !== null || undefined} role="separator" tabIndex={0}
      aria-label={i18n.t("deck.resizeColumn")}
      aria-orientation="vertical" aria-valuemin={MIN_PREFERRED_COLUMN_WIDTH}
      aria-valuemax={autoWidth ? autoWorkspaceWidth : MAX_PREFERRED_COLUMN_WIDTH} aria-valuenow={fullHeight || autoWidth ? undefined : preview ?? desiredWidth}
      aria-description={resizeHint}
      onPointerEnter={event => tooltip.show(event, event.currentTarget, resizeHint)}
      onPointerLeave={tooltip.dismiss}
      onPointerDown={event => {
        tooltip.dismiss();
        if (gesture.current || event.button !== 0 || !event.isPrimary) return;
        event.preventDefault(); event.stopPropagation();
        event.currentTarget.focus({ preventScroll: true });
        event.currentTarget.setPointerCapture(event.pointerId);
        const range = resizeRange();
        gesture.current = { pointer: event.pointerId, x: event.clientX, ...range, next: range.width, frame: null,
          resumePreviews: pausePostDisclosureForWidthGesture(event.currentTarget.ownerDocument),
          removeWidthGuides: showPaneResizeGuide ? showPaneWidthGuides(host, !!autoWidth) : undefined };
      }}
      onPointerMove={event => {
        const current = gesture.current;
        if (!current || current.pointer !== event.pointerId) return;
        current.next = Math.min(current.max, normaliseResizeWidth(current.width + event.clientX - current.x));
        if (current.frame === null) {
          current.frame = window.requestAnimationFrame(() => {
            current.frame = null;
            if (gesture.current === current) setPreview(autoWidth && current.next === current.width ? null : current.next);
          });
        }
      }}
      onPointerUp={event => {
        const current = gesture.current;
        if (!current || current.pointer !== event.pointerId) return;
        const requested = Math.min(current.max, normaliseResizeWidth(current.width + event.clientX - current.x));
        const terminalWidth = requested === current.width ? requested : fitTallWidth(requested);
        clearGesture();
        event.currentTarget.releasePointerCapture(event.pointerId);
        setPreview(null);
        if (terminalWidth !== current.width) onResize(terminalWidth);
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
        else if (event.key === "End") {
          if (event.repeat) return;
          const range = resizeRange();
          const widest = fitTallWidth(autoWidth ? range.max : MAX_PREFERRED_COLUMN_WIDTH);
          if (widest !== range.width) onResize(widest);
        } else {
          const range = resizeRange();
          const step = (event.key === "ArrowRight" ? 1 : -1) * (event.shiftKey ? 40 : 10);
          const requested = Math.min(range.max, normaliseResizeWidth(range.width + step));
          const next = requested === range.width ? requested : fitTallWidth(requested);
          if (next !== range.width) onResize(next);
        }
      }} onKeyUp={event => event.stopPropagation()} onKeyPress={event => event.stopPropagation()}
    ><span aria-hidden="true" /></div>}
    {showResize && tooltip.node}
  </>, host) : null;
}
