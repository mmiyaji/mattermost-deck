import { isDeckRow, type DeckRow } from "./layout";
import { preservePaneScroll } from "./paneScroll";
import { pausePostDisclosureForWidthGesture } from "./PostDisclosure";
import { useEffect, useRef, type HTMLAttributes } from "react";

export function usePaneReorder(enabled: boolean, onMove: (source: string, target: string | null, after: boolean, row?: DeckRow) => void,
  cancelReorderMode?: () => void): HTMLAttributes<HTMLDivElement> {
  const cancelModeRef = useRef(cancelReorderMode);
  cancelModeRef.current = cancelReorderMode;
  const drag = useRef<{
    root: HTMLDivElement; source: HTMLElement; id: number; x: number; y: number;
    placeholder: HTMLElement | null; ghost: HTMLElement | null;
    restoreScroll: () => void;
    stopWatchingGeometry: (() => void) | null;
    destination: DeckRow | null;
    rows: HTMLElement[]; panes: HTMLElement[][];
    startX: number; startY: number; active: boolean; target: HTMLElement | null; after: boolean;
    interactiveTrigger: HTMLButtonElement | null;
  } | null>(null);
  const animation = useRef<number | null>(null);
  const draggedTrigger = useRef<HTMLButtonElement | null>(null);
  const clear = () => {
    if (animation.current !== null) cancelAnimationFrame(animation.current);
    animation.current = null;
    const current = drag.current;
    drag.current = null;
    if (!current) return;
    current.stopWatchingGeometry?.();
    current.root.classList.remove("deck-columns--dragging");
    current.source.classList.remove("deck-pane-frame--dragging");
    // Restore React-owned sibling order before persisting the new layout or cancelling.
    if (current.active) current.rows.forEach((row, index) => current.panes[index].forEach(pane => row.insertBefore(pane, row.querySelector(".deck-column-tail"))));
    current.placeholder?.remove();
    current.ghost?.remove();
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
    if (allowAutoScroll && outer && outer.scrollHeight > outer.clientHeight) {
      const bounds = outer.getBoundingClientRect();
      if (current.x >= bounds.left && current.x <= bounds.right && current.y >= bounds.top && current.y <= bounds.bottom) {
        const delta = current.y < bounds.top + 24 ? -8 : current.y > bounds.bottom - 24 ? 8 : 0;
        if (delta) {
          const before = outer.scrollTop;
          outer.scrollTop += delta;
          autoScrolled = outer.scrollTop !== before;
        }
      }
    }
    for (const row of current.root.querySelectorAll<HTMLElement>(".deck-row-scroll")) {
      const r = row.getBoundingClientRect();
      const viewport = row.closest<HTMLElement>(".deck-scroll-wrap")!.getBoundingClientRect();
      const multiRow = current.root.classList.contains("deck-columns--two-rows");
      // A single auto-fit row can overflow its own box and move left under an
      // edge-held cursor. The fixed scroller, not that moving box, defines the zone.
      const left = multiRow ? Math.max(r.left, viewport.left) : viewport.left;
      const right = multiRow ? Math.min(r.right, viewport.right) : viewport.right;
      if (current.y < Math.max(r.top, viewport.top) || current.y > Math.min(r.bottom, viewport.bottom) || current.x < left || current.x > right) continue;
      const scroller = multiRow ? row : row.closest<HTMLElement>(".deck-scroll-wrap")!;
      if (allowAutoScroll) {
        const delta = current.x < left + 28 ? -10 : current.x > right - 28 ? 10 : 0;
        if (delta) {
          const before = scroller.scrollLeft;
          scroller.scrollLeft += delta;
          autoScrolled = scroller.scrollLeft !== before || autoScrolled;
        }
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
      row.insertBefore(current.placeholder!, target ? (after ? target.nextSibling : target) : row.querySelector(".deck-column-tail"));
      break;
    }
    current.ghost!.classList.toggle("deck-drag-ghost--outside", !inside);
    current.placeholder!.classList.toggle("deck-drop-placeholder--outside", !inside);
    return autoScrolled;
  };
  const queueLocate = () => {
    if (!drag.current?.active || animation.current !== null) return;
    animation.current = requestAnimationFrame(() => {
      animation.current = null;
      // A stationary pointer needs another frame only while scrolling actually moves.
      if (locate(true)) queueLocate();
    });
  };
  return {
    tabIndex: -1,
    onPointerDownCapture: event => {
      if (!enabled || event.button !== 0 || !event.isPrimary || drag.current) return;
      draggedTrigger.current = null;
      const target = event.target as HTMLElement;
      const heading = target.closest<HTMLElement>(".deck-column-heading h2");
      const grip = target.closest<HTMLButtonElement>("button[data-pane-order-grip]");
      const interactiveTrigger = grip ?? target.closest<HTMLButtonElement>("button[data-pane-reorder-trigger]");
      if (cancelReorderMode ? !grip : (!heading || (!interactiveTrigger && target.closest("button, a, input, [contenteditable=true]")))) return;
      const source = target.closest<HTMLElement>(".deck-pane-frame");
      if (!source?.dataset.paneId) return;
      if (!interactiveTrigger && heading) {
        event.preventDefault(); event.stopPropagation();
        // Chrome can carry :focus-visible to a programmatically focused heading.
        heading.dataset.pointerFocus = "true";
        heading.focus({ preventScroll: true });
      }
      const rows = [...event.currentTarget.querySelectorAll<HTMLElement>(".deck-row-scroll")];
      drag.current = { destination: null, restoreScroll: preservePaneScroll(event.currentTarget), rows, panes: rows.map(row => [...row.querySelectorAll<HTMLElement>(".deck-pane-frame")]), root: event.currentTarget, source, id: event.pointerId, x: event.clientX, y: event.clientY,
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
        current.source.before(placeholder);
        current.placeholder = placeholder;
        const ghost = document.createElement("div");
        ghost.className = "deck-drag-ghost";
        ghost.setAttribute("aria-hidden", "true");
        ghost.textContent = title;
        current.root.append(ghost);
        current.ghost = ghost;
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
      clear();
      // Capturing the pointer hides the original frame. Restore focus to the
      // full-pane button so Escape and arrow keys still work after a drop.
      if (current.active && cancelModeRef.current) current.interactiveTrigger?.focus({ preventScroll: true });
      if (current.active && !current.ghost?.classList.contains("deck-drag-ghost--outside") && current.destination !== null) {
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
