import { isDeckRow, type DeckRow } from "./layout";
import { preservePaneScroll } from "./paneScroll";
import { pausePostDisclosureForWidthGesture } from "./PostDisclosure";
import { useEffect, useRef, type HTMLAttributes } from "react";
import i18n from "./i18n";

const headerDragExclusions = "button, a, input, textarea, select, label, summary, [tabindex], " +
  "[role=button], [role=link], [contenteditable]:not([contenteditable=false]), " +
  ":is(p, [data-deck-tooltip]):not(.deck-column-heading > p, .deck-mention-subtitle > p), " +
  ".deck-badge, .deck-column-loading-status";

// Read with the existing drag hit-test. Chrome rounds the extents but not
// subpixel scroll offsets, so tolerate a fractional pixel at either end.
function availableEdges(scroller: HTMLElement | null) {
  if (!scroller) return { left: false, right: false };
  const x = scroller.scrollLeft;
  return { left: x > 0.5, right: scroller.scrollWidth - scroller.clientWidth - x > 0.5 };
}

function createDragEdges(root: HTMLElement, scope: "deck" | "row") {
  const layer = root.ownerDocument.createElement("div");
  layer.className = "deck-drag-scroll-edges";
  layer.dataset.scrollScope = scope;
  layer.setAttribute("aria-hidden", "true");
  let previous = "";
  return {
    show(box: DOMRect, edges: ReturnType<typeof availableEdges>) {
      if (!edges.left && !edges.right) {
        if (previous) layer.remove();
        previous = "";
        return;
      }
      const directions = edges.left && edges.right ? "left right" : edges.left ? "left" : "right";
      const style = `left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px`;
      if (previous === directions + style) return;
      previous = directions + style;
      layer.dataset.scrollEdges = directions;
      layer.style.cssText = style;
      if (!layer.parentNode) root.append(layer);
    },
    remove: () => layer.remove(),
  };
}

export function usePaneReorder(enabled: boolean, onMove: (source: string, target: string | null, after: boolean, row?: DeckRow) => void,
  cancelReorderMode?: () => void, onSwapFullHeight?: (source: string, target: string) => void): HTMLAttributes<HTMLDivElement> {
  const cancelModeRef = useRef(cancelReorderMode);
  cancelModeRef.current = cancelReorderMode;
  const drag = useRef<{
    root: HTMLDivElement; source: HTMLElement; fullHeight: boolean; id: number; x: number; y: number;
    placeholder: HTMLElement | null; ghost: HTMLElement | null;
    deckEdges?: ReturnType<typeof createDragEdges>; rowEdges?: ReturnType<typeof createDragEdges>;
    swapTarget: HTMLElement | null; swapHint: HTMLElement | null;
    restoreScroll: () => void;
    stopWatchingGeometry: (() => void) | null;
    destination: DeckRow | null;
    rows: HTMLElement[]; panes: HTMLElement[][];
    startX: number; startY: number; active: boolean; target: HTMLElement | null; after: boolean;
    interactiveTrigger: HTMLButtonElement | null;
  } | null>(null);
  const animation = useRef<number | null>(null);
  const draggedTrigger = useRef<HTMLButtonElement | null>(null);
  const clearSwapPreview = (current: NonNullable<typeof drag.current>) => {
    if (!current.swapHint) return;
    current.swapTarget?.removeAttribute("data-pane-full-height-swap-target");
    current.swapHint.remove();
    current.swapHint = null;
    if (current.placeholder) {
      current.placeholder.classList.remove("deck-drop-placeholder--swap-origin");
      current.placeholder.textContent = current.source.querySelector("h2")?.textContent ?? "";
    }
  };
  const clear = () => {
    if (animation.current !== null) cancelAnimationFrame(animation.current);
    animation.current = null;
    const current = drag.current;
    drag.current = null;
    if (!current) return;
    clearSwapPreview(current);
    current.stopWatchingGeometry?.();
    current.root.classList.remove("deck-columns--dragging");
    current.source.classList.remove("deck-pane-frame--dragging");
    // Restore React-owned sibling order before persisting the new layout or cancelling.
    if (current.active) current.rows.forEach((row, index) => current.panes[index].forEach(pane => row.insertBefore(pane, row.querySelector(".deck-column-tail"))));
    current.placeholder?.remove();
    current.ghost?.remove();
    current.deckEdges?.remove();
    current.rowEdges?.remove();
    current.target?.removeAttribute("data-drop-side");
    current.restoreScroll();
    if (current.root.hasPointerCapture(current.id)) current.root.releasePointerCapture(current.id);
  };
  useEffect(() => {
    if (!enabled) clear();
    // Catch Escape before host-app shortcuts, even if focus leaves the drag root.
    const cancelOnEscape = (event: KeyboardEvent) => {
      if (!drag.current || event.key !== "Escape" || event.isComposing) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      clear();
      cancelModeRef.current?.();
    };
    window.addEventListener("keydown", cancelOnEscape, true);
    window.addEventListener("blur", clear);
    return () => {
      window.removeEventListener("keydown", cancelOnEscape, true);
      window.removeEventListener("blur", clear);
      clear();
    };
  }, [enabled]);
  const locate = (allowAutoScroll: boolean): boolean => {
    const current = drag.current;
    if (!current?.active) return false;
    current.ghost!.style.transform = `translate3d(${current.x + 16}px, ${current.y + 16}px, 0)`;
    let inside = false;
    let autoScrolled = false;
    const outer = current.root.closest<HTMLElement>(".deck-scroll-wrap");
    const viewport = (outer ?? current.root).getBoundingClientRect();
    let outerHorizontalMoved = false;
    const within = current.x >= viewport.left && current.x <= viewport.right &&
      current.y >= viewport.top && current.y <= viewport.bottom;
    if (allowAutoScroll && outer && within) {
      const deltaY = current.y < viewport.top + 24 ? -8 : current.y > viewport.bottom - 24 ? 8 : 0;
      if (deltaY && outer.scrollHeight > outer.clientHeight) {
        const before = outer.scrollTop;
        outer.scrollTop += deltaY;
        autoScrolled = outer.scrollTop !== before;
      }
      if (outer.dataset.fullHeightScroll) {
        const deltaX = current.x < viewport.left + 24 ? -12 : current.x > viewport.right - 24 ? 12 : 0;
        if (deltaX) {
          const before = outer.scrollLeft;
          outer.scrollLeft += deltaX;
          outerHorizontalMoved = before !== outer.scrollLeft;
          autoScrolled ||= outerHorizontalMoved;
        }
      }
    }
    const multiRow = current.root.classList.contains("deck-columns--two-rows");
    let deckEdges = availableEdges(allowAutoScroll && within && outer?.dataset.fullHeightScroll ? outer : null);
    const rowEdges = availableEdges(null);
    let rowBox = viewport;
    const swapTarget = current.swapTarget;
    const tall = swapTarget?.isConnected && swapTarget.hasAttribute("data-pane-full-height") ? swapTarget.getBoundingClientRect() : null;
    if (swapTarget && tall && current.x >= Math.max(tall.left, viewport.left) && current.x <= Math.min(tall.right, viewport.right) &&
      current.y >= Math.max(tall.top, viewport.top) && current.y <= Math.min(tall.bottom, viewport.bottom)) {
      if (!current.swapHint) {
        current.target?.removeAttribute("data-drop-side");
        current.target = null;
        current.destination = null;
        // Keep the vacancy in the source slot. The tall pane itself does not move until release.
        const placeholder = current.placeholder!;
        if (placeholder.nextSibling !== current.source) current.source.before(placeholder);
        const doc = current.root.ownerDocument;
        const vacancy = doc.createElement("div");
        vacancy.className = "deck-pane-full-height-swap-vacancy";
        const explanation = vacancy.appendChild(doc.createElement("span"));
        explanation.textContent = i18n.t("deck.paneFullHeightSwapVacancyHint");
        const paneName = swapTarget.querySelector(".deck-title-with-icon > span:last-child")?.textContent?.trim() ??
          swapTarget.querySelector("h2")?.textContent?.trim();
        if (paneName) vacancy.appendChild(doc.createElement("strong")).textContent = paneName;
        placeholder.replaceChildren(vacancy);
        placeholder.classList.add("deck-drop-placeholder--swap-origin");
        const hint = doc.createElement("div");
        hint.className = "deck-pane-full-height-swap-hint";
        hint.setAttribute("aria-hidden", "true");
        const label = hint.appendChild(doc.createElement("span"));
        label.textContent = i18n.t("deck.paneFullHeightSwapDropHint");
        swapTarget.dataset.paneFullHeightSwapTarget = "";
        swapTarget.appendChild(hint);
        current.swapHint = hint;
      }
      current.ghost!.classList.remove("deck-drag-ghost--outside");
      current.placeholder!.classList.remove("deck-drop-placeholder--outside");
      current.deckEdges?.show(viewport, deckEdges);
      current.rowEdges?.show(viewport, rowEdges);
      return autoScrolled;
    }
    clearSwapPreview(current);
    for (const row of current.rows) {
      const r = row.getBoundingClientRect();
      // A single auto-fit row can overflow its own box and move left under an
      // edge-held cursor. The fixed scroller, not that moving box, defines the zone.
      const left = multiRow ? Math.max(r.left, viewport.left) : viewport.left;
      const right = multiRow ? Math.min(r.right, viewport.right) : viewport.right;
      if (current.y < Math.max(r.top, viewport.top) || current.y > Math.min(r.bottom, viewport.bottom) || current.x < left || current.x > right) continue;
      const scroller = multiRow ? row : row.closest<HTMLElement>(".deck-scroll-wrap")!;
      if (allowAutoScroll && !outerHorizontalMoved) {
        const delta = current.x < left + 28 ? -10 : current.x > right - 28 ? 10 : 0;
        if (delta) {
          const before = scroller.scrollLeft;
          scroller.scrollLeft += delta;
          autoScrolled = scroller.scrollLeft !== before || autoScrolled;
        }
      }
      if (allowAutoScroll && multiRow) {
        const available = availableEdges(row);
        // Where both edge zones overlap the outer workspace scrolls first.
        rowEdges.left = available.left && (!deckEdges.left || left >= viewport.left + 24);
        rowEdges.right = available.right && (!deckEdges.right || right <= viewport.right - 24);
        const top = Math.max(r.top, viewport.top);
        rowBox = new DOMRect(left, top, right - left, Math.min(r.bottom, viewport.bottom) - top);
      } else if (allowAutoScroll) {
        deckEdges = availableEdges(scroller);
      }
      inside = true;
      const slot = current.placeholder!.getBoundingClientRect();
      // Keep the destination stable while the pointer rests inside the vacant slot.
      if (current.placeholder!.parentElement === row && current.x >= slot.left && current.x <= slot.right) break;
      const panes = [...row.querySelectorAll<HTMLElement>(".deck-pane-frame")].filter(pane => pane !== current.source);
      const target = panes.find(pane => current.x < pane.getBoundingClientRect().right) ?? panes.at(-1);
      const bounds = target?.getBoundingClientRect();
      const after = bounds ? current.x >= bounds.left + bounds.width / 2 : true;
      const destination = current.rows.indexOf(row);
      if (!isDeckRow(destination)) continue;
      if (current.target === target && current.after === after && current.destination === destination) break;
      current.target?.removeAttribute("data-drop-side");
      current.target = target ?? null;
      current.after = after;
      current.destination = destination;
      if (target) target.dataset.dropSide = after ? "after" : "before";
      // Recheck in the same scheduler if a cross-row move changes overflow.
      const rowChanged = current.placeholder!.parentElement !== row;
      row.insertBefore(current.placeholder!, target ? (after ? target.nextSibling : target) : row.querySelector(".deck-column-tail"));
      autoScrolled ||= rowChanged;
      break;
    }
    if (!inside && current.fullHeight && current.placeholder?.parentElement) {
      current.placeholder.remove();
      current.target?.removeAttribute("data-drop-side");
      current.target = null;
      current.destination = null;
    }
    current.ghost!.classList.toggle("deck-drag-ghost--outside", !inside);
    current.placeholder!.classList.toggle("deck-drop-placeholder--outside", !inside);
    current.deckEdges?.show(viewport, deckEdges);
    current.rowEdges?.show(rowBox, rowEdges);
    return autoScrolled;
  };
  const queueLocate = () => {
    if (!drag.current?.active || animation.current !== null) return;
    animation.current = requestAnimationFrame(() => {
      animation.current = null;
      // A stationary pointer settles after scrolling or a change of placeholder row.
      if (locate(true)) queueLocate();
    });
  };
  return {
    tabIndex: -1,
    onPointerDownCapture: event => {
      if (!enabled || event.button !== 0 || !event.isPrimary || drag.current) return;
      draggedTrigger.current = null;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const header = target.closest(".deck-column-header");
      const heading = target.closest<HTMLElement>(".deck-column-heading h2");
      const grip = target.closest<HTMLButtonElement>("button[data-pane-order-grip]");
      const titleTrigger = heading && target.closest<HTMLButtonElement>("button[data-pane-reorder-trigger]");
      const interactiveTrigger = grip ?? titleTrigger;
      if (cancelReorderMode) {
        if (!grip) return;
      } else {
        if (!event.currentTarget.hasAttribute("data-pane-header-drag") ||
          !header || (!heading && event.pointerType !== "mouse")) return;
        const excluded = target.closest(headerDragExclusions);
        if (!interactiveTrigger && excluded && header.contains(excluded)) return;
      }
      const source = target.closest<HTMLElement>(".deck-pane-frame");
      if (!source?.dataset.paneId) return;
      const fullHeight = source.hasAttribute("data-pane-full-height");
      if (fullHeight && !grip) return;
      if (!interactiveTrigger) {
        // A click on plain header space is inert; do not select text on a drag.
        event.preventDefault();
        if (heading) {
          event.stopPropagation();
          // Chrome can carry :focus-visible to a programmatically focused heading.
          heading.dataset.pointerFocus = "true";
          heading.focus({ preventScroll: true });
        }
      }
      const rows = [...event.currentTarget.querySelectorAll<HTMLElement>(".deck-row-scroll")];
      const swapTarget = onSwapFullHeight && !fullHeight
        ? event.currentTarget.querySelector<HTMLElement>(".deck-full-height-slot > [data-pane-full-height]") : null;
      drag.current = { destination: null, restoreScroll: preservePaneScroll(event.currentTarget), rows, panes: rows.map(row => [...row.querySelectorAll<HTMLElement>(".deck-pane-frame")]), root: event.currentTarget, source, fullHeight, id: event.pointerId, x: event.clientX, y: event.clientY, swapTarget, swapHint: null,
        startX: event.clientX, startY: event.clientY, active: false, target: null, after: false, placeholder: null, ghost: null, interactiveTrigger, stopWatchingGeometry: null };
    },
    onPointerMove: event => {
      const current = drag.current;
      if (!current || current.id !== event.pointerId) return;
      current.x = event.clientX; current.y = event.clientY;
      if (!current.active && Math.hypot(current.x - current.startX, current.y - current.startY) >= 6) {
        current.root.setPointerCapture(event.pointerId);
        current.active = true;
        draggedTrigger.current = current.interactiveTrigger;
        const placeholder = document.createElement("div");
        placeholder.className = "deck-drop-placeholder";
        placeholder.style.width = current.source.getBoundingClientRect().width + "px";
        placeholder.setAttribute("aria-hidden", "true");
        const title = current.source.querySelector("h2")?.textContent ?? "";
        placeholder.textContent = title;
        if (current.fullHeight) {
          // Keep the tall slot's size until a drop. Preview the new placement
          // only in an ordinary row, not in the original left-hand slot.
          placeholder.dataset.fullHeightDrop = "";
          const hint = document.createElement("span");
          hint.className = "deck-full-height-drop-hint";
          hint.textContent = i18n.t("deck.paneFullHeightDropHint");
          placeholder.append(hint);
        } else {
          current.source.before(placeholder);
        }
        current.placeholder = placeholder;
        const ghost = document.createElement("div");
        ghost.className = "deck-drag-ghost";
        ghost.setAttribute("aria-hidden", "true");
        ghost.textContent = title;
        current.root.append(ghost);
        current.ghost = ghost;
        current.deckEdges = createDragEdges(current.root, "deck");
        current.rowEdges = createDragEdges(current.root, "row");
        current.root.classList.add("deck-columns--dragging");
        current.source.classList.add("deck-pane-frame--dragging");
        const outer = current.root.closest<HTMLElement>(".deck-scroll-wrap");
        // Moving the placeholder can resize both rows while the pointer is
        // still held. Defer expensive preview probes until drop/cancel.
        const resumePreviews = current.root.hasAttribute("data-auto-pane-widths")
          ? pausePostDisclosureForWidthGesture(current.root.ownerDocument) : null;
        const onScroll = (scrollEvent: Event) => {
          if (scrollEvent.target === outer || current.rows.some(row => row === scrollEvent.target)) queueLocate();
        };
        // Observe the viewport, not the rows or placeholder: our own moves can resize those.
        const observer = outer ? new ResizeObserver(queueLocate) : null;
        if (outer) observer?.observe(outer);
        outer?.addEventListener("scroll", onScroll, { capture: true, passive: true });
        window.addEventListener("resize", queueLocate);
        current.stopWatchingGeometry = () => {
          resumePreviews?.();
          observer?.disconnect();
          outer?.removeEventListener("scroll", onScroll, true);
          window.removeEventListener("resize", queueLocate);
        };
      }
      queueLocate();
    },
    onPointerUp: event => {
      const current = drag.current;
      if (!current || current.id !== event.pointerId) return;
      if (current.active) {
        current.x = event.clientX; current.y = event.clientY;
        // The release can arrive before the pending frame; test its exact coordinates now.
        locate(false);
      }
      const source = current.source.dataset.paneId!;
      const target = current.active && !current.ghost?.classList.contains("deck-drag-ghost--outside") ? current.target?.dataset.paneId : undefined;
      const after = current.after;
      const swap = current.swapHint ? current.swapTarget?.dataset.paneId : undefined;
      clear();
      // Capturing the pointer hides the original frame. Restore focus to the
      // full-pane button so Escape and arrow keys still work after a drop.
      if (current.active && cancelModeRef.current) current.interactiveTrigger?.focus({ preventScroll: true });
      if (swap) onSwapFullHeight?.(source, swap);
      else if (current.active && !current.ghost?.classList.contains("deck-drag-ghost--outside") && current.destination !== null) {
        onMove(source, target ?? null, after, current.root.classList.contains("deck-columns--two-rows") ? current.destination : undefined);
      }
    },
    onClickCapture: event => {
      // A canceled drag can still yield a click on the original button.
      const trigger = draggedTrigger.current;
      if (event.detail !== 0 && trigger?.contains(event.target as Node)) {
        event.preventDefault();
        event.stopPropagation();
        draggedTrigger.current = null;
      }
    },
    onPointerLeave: () => { if (drag.current && !drag.current.active) clear(); },
    onPointerCancel: event => { if (drag.current?.id === event.pointerId) clear(); },
    onLostPointerCapture: event => {
      const current = drag.current;
      // A touch receives implicit capture on the grip. Transferring that
      // capture to the drag root must not cancel the ongoing drag.
      if (current?.id === event.pointerId && event.target === current.root) clear();
    },
    onKeyDownCapture: event => {
      if (!drag.current) return;
      event.stopPropagation();
      if (event.key === "Escape") { event.preventDefault(); clear(); }
    },
  };
}
