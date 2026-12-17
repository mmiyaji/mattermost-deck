import { isDeckRow, type DeckRow } from "./layout";
import { preservePaneScroll } from "./paneScroll";
import { pausePostDisclosureForWidthGesture } from "./PostDisclosure";
import { dismissDeckTooltips } from "./usePointerTooltip";
import { useEffect, useRef, type HTMLAttributes } from "react";
import i18n from "./i18n";

const headerDragExclusions = "button, a, input, textarea, select, label, summary, [tabindex], " +
  "[role=button], [role=link], [contenteditable]:not([contenteditable=false]), " +
  ":is(p, [data-deck-tooltip]):not(.deck-column-heading > p, .deck-mention-subtitle > p), " +
  ".deck-badge, .deck-column-loading-status, .deck-merged-watch-filter-slot";

const noEdges = { left: false, right: false };
const PAIR_EDGE_BAND = 12;
const PAIR_EDGE_DWELL_MS = 250;

function createDragEdges(root: HTMLElement, scope: "deck" | "row") {
  const layer = root.ownerDocument.createElement("div");
  layer.className = "deck-drag-scroll-edges";
  layer.dataset.scrollScope = scope;
  layer.dataset.scrollFeedback = "active";
  layer.setAttribute("aria-hidden", "true");
  let previous = "";
  return {
    show(box: DOMRect, edges: typeof noEdges) {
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

interface MergeDrop {
  scope: string;
  targets: (source: string) => ReadonlyMap<string, number | "duplicate">;
  commit: (source: string, target: string, action: "merge" | "swap") => void;
}

function placePairCursor(badge: HTMLElement, labels: readonly HTMLElement[], viewport: DOMRect, x: number, y: number) {
  const width = badge.offsetWidth;
  const height = badge.offsetHeight;
  const left = Math.max(0, viewport.left) + 4;
  const top = Math.max(0, viewport.top) + 4;
  const right = Math.min(badge.ownerDocument.documentElement.clientWidth, viewport.right) - 4;
  const bottom = Math.min(badge.ownerDocument.documentElement.clientHeight, viewport.bottom) - 4;
  const clearances = labels.map(label => label.getBoundingClientRect());
  const gap = 13;
  const placements = [
    [x + gap, y + gap], [x - width - gap, y + gap],
    [x + gap, y - height - gap], [x - width - gap, y - height - gap],
    [x - width / 2, y + gap], [x - width / 2, y - height - gap],
    [x + gap, y - height / 2], [x - width - gap, y - height / 2],
  ] as const;
  // Flipping and clamping keep the badge close to the pointer, without
  // painting over either centered legend (even at pane/viewport edges).
  let position: string | null = null;
  if (width <= right - left && height <= bottom - top) {
    const candidateAt = (candidateX: number, candidateY: number) => {
      const bx = Math.max(left, Math.min(candidateX, right - width));
      const by = Math.max(top, Math.min(candidateY, bottom - height));
      if (bx < x + 5 && bx + width > x - 5 && by < y + 5 && by + height > y - 5) return null;
      if (clearances.some(rect =>
        bx < rect.right + 4 && bx + width > rect.left - 4 &&
        by < rect.bottom + 4 && by + height > rect.top - 4)) return null;
      return { bx, by };
    };
    let point: ReturnType<typeof candidateAt> = null;
    for (const [cx, cy] of placements) {
      point = candidateAt(cx, cy);
      if (point) break;
    }
    if (!point) {
      // At a constrained corner the standard offsets may all intersect a
      // label. Find the closest remaining spot along the legends' edges.
      const xs = [x - width / 2, x + gap, x - width - gap, left, right - width];
      const ys = [y - height / 2, y + gap, y - height - gap, top, bottom - height];
      for (const rect of clearances) {
        xs.push(rect.left - width - 4, rect.right + 4);
        ys.push(rect.top - height - 4, rect.bottom + 4);
      }
      let closest = Infinity;
      for (const cx of xs) for (const cy of ys) {
        const candidate = candidateAt(cx, cy);
        if (!candidate) continue;
        const distance = Math.hypot(candidate.bx + width / 2 - x, candidate.by + height / 2 - y);
        if (distance >= closest) continue;
        closest = distance;
        point = candidate;
      }
    }
    if (point) position = `translate3d(${point.bx}px, ${point.by}px, 0px)`;
  }
  if (position && badge.style.transform !== position) badge.style.transform = position;
  const visibility = position ? "" : "hidden";
  if (badge.style.visibility !== visibility) badge.style.visibility = visibility;
}

export function usePaneReorder(enabled: boolean, onMove: (source: string, target: string | null, after: boolean, row?: DeckRow) => void,
  cancelReorderMode?: () => void, onSwapFullHeight?: (source: string, target: string) => void,
  mergeDrop?: MergeDrop, onGrab?: (source: string) => void): HTMLAttributes<HTMLDivElement> {
  const cancelModeRef = useRef(cancelReorderMode);
  cancelModeRef.current = cancelReorderMode;
  const mergeRef = useRef(mergeDrop);
  mergeRef.current = mergeDrop;
  const drag = useRef<{
    root: HTMLDivElement; source: HTMLElement; fullHeight: boolean; id: number; x: number; y: number;
    placeholder: HTMLElement | null; ghost: HTMLElement | null;
    deckEdges?: ReturnType<typeof createDragEdges>; rowEdges?: ReturnType<typeof createDragEdges>;
    explicitMode: boolean;
    swapTarget: HTMLElement | null; swapHint: HTMLElement | null;
    mergeScope: string | undefined;
    mergeTargets: ReadonlyMap<string, number | "duplicate"> | undefined;
    pairEdge?: { scroller: HTMLElement; delta: number; ready: boolean; timer?: number };
    pairPreview: {
      frame: HTMLElement; header: HTMLElement; panel: HTMLElement; body: HTMLElement;
      badge: HTMLElement; badgeAction: HTMLElement; labels: HTMLElement; hint: HTMLElement;
      action?: "merge" | "swap" | "duplicate"; bodyTop?: number; count: number | "duplicate";
    } | null;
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
  const clearPairPreview = (current: NonNullable<typeof drag.current>) => {
    const preview = current.pairPreview;
    if (!preview) return;
    preview.panel.remove();
    preview.body.remove();
    preview.badge.remove();
    preview.frame.removeAttribute("data-pane-pair-action");
    preview.frame.removeAttribute("data-pane-pair-swap-target");
    preview.header.removeAttribute("data-pane-merge-header");
    current.placeholder?.classList.remove("deck-drop-placeholder--merge");
    current.ghost?.classList.remove("deck-drag-ghost--merge");
    if (current.ghost) {
      const title = current.source.querySelector("h2")?.textContent ?? "";
      current.ghost.textContent = current.explicitMode ? i18n.t("deck.paneReorderSource") + ": " + title : title;
    }
    current.pairPreview = null;
  };
  const clearPairEdge = (current: NonNullable<typeof drag.current>) => {
    if (current.pairEdge?.timer !== undefined) window.clearTimeout(current.pairEdge.timer);
    current.pairEdge = undefined;
  };
  const clear = () => {
    if (animation.current !== null) cancelAnimationFrame(animation.current);
    animation.current = null;
    const current = drag.current;
    drag.current = null;
    if (!current) return;
    clearPairEdge(current);
    clearSwapPreview(current);
    clearPairPreview(current);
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
  const candidateAt = (current: NonNullable<typeof drag.current>, viewport: DOMRect) => {
    const merge = mergeRef.current;
    if (!merge || !current.mergeTargets?.size || merge.scope !== current.mergeScope || current.x < viewport.left || current.x > viewport.right ||
        current.y < viewport.top || current.y > viewport.bottom) return null;
    const hitRoot = current.root.getRootNode() as Document | ShadowRoot;
    const frame = hitRoot.elementFromPoint?.(current.x, current.y)?.closest<HTMLElement>(".deck-pane-frame");
    if (!frame?.dataset.paneId || frame === current.source || !current.root.contains(frame)) return null;
    const result = current.mergeTargets.get(frame.dataset.paneId);
    if (!result) return null;
    const column = frame.querySelector<HTMLElement>(":scope > .deck-column");
    const header = column?.querySelector<HTMLElement>(":scope > .deck-column-header");
    if (!column || !header) return null;
    const bounds = column.getBoundingClientRect();
    // Handles can bleed into the inter-pane gap. The real pane edge, not
    // an overlapping child hit, defines the end of the pair drop zone.
    if (current.x < bounds.left || current.x >= bounds.right ||
        current.y < bounds.top || current.y >= bounds.bottom) return null;
    const rect = header.getBoundingClientRect();
    return { frame, column, header, count: result, bodyTop: Math.max(0, rect.bottom - bounds.top - column.clientTop),
      action: current.y >= rect.bottom ? "swap" as const : result === "duplicate" ? "duplicate" as const : "merge" as const };
  };
  type PairTarget = NonNullable<ReturnType<typeof candidateAt>>;
  const showPairPreview = (current: NonNullable<typeof drag.current>, target: PairTarget) => {
    const { frame, column, header, count, action, bodyTop } = target;
    let preview = current.pairPreview;
    if (preview?.header !== header || preview.count !== count) {
      clearSwapPreview(current);
      clearPairPreview(current);
      current.target?.removeAttribute("data-drop-side");
      const doc = header.ownerDocument;
      const panel = doc.createElement("div");
      panel.className = "deck-pane-merge-preview";
      panel.setAttribute("aria-hidden", "true");
      const labels = panel.appendChild(doc.createElement("span"));
      labels.className = "deck-pane-merge-labels";
      const legend = labels.appendChild(doc.createElement("strong"));
      if (count !== "duplicate") legend.appendChild(doc.createElement("span")).className = "deck-pane-merge-icon";
      legend.appendChild(doc.createElement("span")).textContent = i18n.t(count === "duplicate" ? "deck.paneMergeAlreadyWatched" : "deck.paneMergeDrop");
      panel.toggleAttribute("data-pane-duplicate-header", count === "duplicate");
      const summary = labels.appendChild(doc.createElement("span"));
      summary.className = "deck-pane-merge-summary";
      const targetTitle = header.querySelector(".deck-title-with-icon > span:last-child:not(:first-child)")?.textContent?.trim() ??
        header.querySelector("h2")?.textContent?.trim();
      if (targetTitle && count !== "duplicate") {
        const destination = summary.appendChild(doc.createElement("span"));
        destination.className = "deck-pane-merge-destination";
        destination.textContent = targetTitle;
      }
      if (count === "duplicate") summary.remove();
      else summary.appendChild(doc.createElement("span")).textContent = i18n.t("deck.paneMergeSummary", { count });

      header.append(panel);

      const body = doc.createElement("div");
      body.className = "deck-pane-pair-body-preview";
      body.setAttribute("aria-hidden", "true");
      const hint = body.appendChild(doc.createElement("span"));
      hint.className = "deck-pane-merge-body-hint";
      const swapIcon = hint.appendChild(doc.createElement("span"));
      swapIcon.className = "deck-pane-merge-body-icon";
      swapIcon.textContent = "⇄";
      hint.appendChild(doc.createElement("span")).textContent = i18n.t("deck.paneMergeBodyHint");
      column.append(body);
      current.placeholder?.classList.add("deck-drop-placeholder--merge");
      current.ghost?.classList.add("deck-drag-ghost--merge");
      const badge = doc.createElement("div");
      badge.className = "deck-pane-pair-cursor";
      badge.setAttribute("aria-hidden", "true");
      const badgeAction = badge.appendChild(doc.createElement("span"));
      badgeAction.className = "deck-pane-pair-cursor-action";
      if (targetTitle) {
        const separator = badge.appendChild(doc.createElement("span"));
        separator.className = "deck-pane-pair-cursor-separator";
        separator.textContent = "\u00b7";
        const destination = badge.appendChild(doc.createElement("bdi"));
        destination.className = "deck-pane-pair-cursor-destination";
        destination.textContent = targetTitle;
      }
      current.root.append(badge);
      preview = current.pairPreview = { frame, header, panel, body, badge, badgeAction, labels, hint, count };
    }
    if (preview.bodyTop !== bodyTop) {
      preview.body.style.insetBlockStart = bodyTop + "px";
      preview.bodyTop = bodyTop;
    }
    if (preview.action === action) return;
    preview.action = action;
    preview.badge.dataset.panePairCursorAction = action;
    preview.badgeAction.textContent = i18n.t(action === "duplicate" ? "deck.paneMergeAlreadyWatched"
      : action === "merge" ? "deck.paneMergeCursor" : "deck.paneSwapCursor");
    frame.dataset.panePairAction = action;
    frame.toggleAttribute("data-pane-pair-swap-target", action === "swap");
    header.toggleAttribute("data-pane-merge-header", action === "merge");
  };
  const locate = (allowAutoScroll: boolean): boolean => {
    const current = drag.current;
    if (!current?.active) return false;
    current.ghost!.style.transform = `translate3d(${current.x + 16}px, ${current.y + 16}px, 0)`;
    let inside = false;
    let autoScrolled = false;
    const outer = current.root.closest<HTMLElement>(".deck-scroll-wrap");
    const viewport = (outer ?? current.root).getBoundingClientRect();
    let outerHorizontalMoved = false;
    const activeDeckEdges = { ...noEdges };
    const within = current.x >= viewport.left && current.x <= viewport.right &&
      current.y >= viewport.top && current.y <= viewport.bottom;
    const multiRow = current.root.classList.contains("deck-columns--two-rows");
    // Keep an occupied pair steady during normal aiming. Holding the pointer at
    // the viewport edge is a separate gesture to reveal clipped panes.
    const initialCandidate = candidateAt(current, viewport);
    if (allowAutoScroll) {
      const prior = current.pairEdge;
      const row = initialCandidate?.frame.closest<HTMLElement>(".deck-row-scroll");
      const scrollers = initialCandidate ? (multiRow ? [outer?.dataset.fullHeightScroll ? outer : null, row] : [outer]) : [prior?.scroller];
      let edge: { scroller: HTMLElement; delta: number } | undefined;
      for (const scroller of scrollers) {
        if (!scroller || !within) continue;
        const bounds = scroller === outer ? viewport : scroller.getBoundingClientRect();
        const left = Math.max(bounds.left, viewport.left), right = Math.min(bounds.right, viewport.right);
        if (current.x < left || current.x > right || current.y < Math.max(bounds.top, viewport.top) ||
            current.y > Math.min(bounds.bottom, viewport.bottom)) continue;
        const delta = current.x < left + PAIR_EDGE_BAND && scroller.scrollLeft > 0 ? -10 :
          current.x > right - PAIR_EDGE_BAND && scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 1 ? 10 : 0;
        if (delta) { edge = { scroller, delta }; break; }
      }
      if (!edge) clearPairEdge(current);
      else if (!prior || prior.scroller !== edge.scroller || prior.delta !== edge.delta) {
        clearPairEdge(current);
        const intent: NonNullable<typeof current.pairEdge> = { ...edge, ready: false };
        intent.timer = window.setTimeout(() => {
          intent.timer = undefined;
          intent.ready = true;
          if (drag.current === current && current.pairEdge === intent) queueLocate();
        }, PAIR_EDGE_DWELL_MS);
        current.pairEdge = intent;
      } else if (initialCandidate && prior.ready) {
        const { scroller, delta } = edge;
        const before = scroller.scrollLeft;
        scroller.scrollLeft += delta;
        autoScrolled = scroller.scrollLeft !== before;
        outerHorizontalMoved = autoScrolled && scroller === outer;
        // No edge glow for an occupied pair. Only the pane target is styled.
      }
    }
    if (allowAutoScroll && outer && within && !initialCandidate) {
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
          activeDeckEdges.left = outer.scrollLeft < before;
          activeDeckEdges.right = outer.scrollLeft > before;
          autoScrolled ||= outerHorizontalMoved;
        }
      }
    }
    // Mark only an edge that actually scrolled; clipping alone is not a drop cue.
    let deckEdges = activeDeckEdges;
    const rowEdges = { ...noEdges };
    let rowBox = viewport;
    const pairTarget = autoScrolled ? candidateAt(current, viewport) : initialCandidate;
    if (pairTarget) {
      // Even if scrolling reached this pair on this frame, do not paint a
      // viewport edge while an occupied target itself is being highlighted.
      deckEdges = noEdges;
      // The occupied pane is one stable pair target: header merges, body
      // swaps. Unlike insertion in a gap, neither preview moves the vacancy.
      showPairPreview(current, pairTarget);
      const { badge, labels, hint } = current.pairPreview!;
      placePairCursor(badge, [labels, hint], viewport, current.x, current.y);
      current.ghost!.classList.remove("deck-drag-ghost--outside");
      current.placeholder!.classList.remove("deck-drop-placeholder--outside");
      current.deckEdges?.show(viewport, deckEdges);
      current.rowEdges?.show(viewport, rowEdges);
      return autoScrolled;
    }
    clearPairPreview(current);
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
      const movement = { ...noEdges };
      if (allowAutoScroll && !outerHorizontalMoved) {
        const delta = current.x < left + 28 ? -10 : current.x > right - 28 ? 10 : 0;
        if (delta) {
          const before = scroller.scrollLeft;
          scroller.scrollLeft += delta;
          movement.left = scroller.scrollLeft < before;
          movement.right = scroller.scrollLeft > before;
          autoScrolled ||= movement.left || movement.right;
        }
      }
      if (allowAutoScroll && multiRow) {
        rowEdges.left = movement.left;
        rowEdges.right = movement.right;
        const top = Math.max(r.top, viewport.top);
        rowBox = new DOMRect(left, top, right - left, Math.min(r.bottom, viewport.bottom) - top);
      } else if (allowAutoScroll) {
        deckEdges = movement;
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
      if (current.target === target && current.after === after && current.destination === destination) {
        if (target) target.dataset.dropSide = after ? "after" : "before";
        break;
      }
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
    if (!inside) {
      // No drop is armed outside the rows. Return the vacancy to the source
      // before re-entry so the old placeholder cannot win the next hit test.
      current.target?.removeAttribute("data-drop-side");
      current.target = null;
      current.destination = null;
      current.after = false;
      if (current.fullHeight) current.placeholder!.remove();
      else if (current.placeholder!.nextSibling !== current.source) current.source.before(current.placeholder!);
      deckEdges = noEdges;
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
      drag.current = { destination: null, explicitMode: !!cancelReorderMode, restoreScroll: preservePaneScroll(event.currentTarget), rows, panes: rows.map(row => [...row.querySelectorAll<HTMLElement>(".deck-pane-frame")]), root: event.currentTarget, source, fullHeight, id: event.pointerId, x: event.clientX, y: event.clientY, swapTarget, swapHint: null,
        mergeScope: mergeDrop?.scope,
        mergeTargets: mergeDrop?.targets(source.dataset.paneId), pairPreview: null,
        startX: event.clientX, startY: event.clientY, active: false, target: null, after: false, placeholder: null, ghost: null, interactiveTrigger, stopWatchingGeometry: null };
    },
    onPointerMove: event => {
      const current = drag.current;
      if (!current || current.id !== event.pointerId) return;
      // The browser can miss mouseup if the pointer leaves its window.
      if (event.pointerType === "mouse" && (event.buttons & 1) === 0) { clear(); return; }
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
        ghost.textContent = current.explicitMode ? `${i18n.t("deck.paneReorderSource")}: ${title}` : title;
        current.root.append(ghost);
        current.ghost = ghost;
        current.deckEdges = createDragEdges(current.root, "deck");
        current.rowEdges = createDragEdges(current.root, "row");
        current.root.classList.add("deck-columns--dragging");
        dismissDeckTooltips(current.root.getRootNode());
        current.source.classList.add("deck-pane-frame--dragging");
        onGrab?.(current.source.dataset.paneId!);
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
      const previousMerge = current.pairPreview && current.pairPreview.action !== "swap" ? current.pairPreview : null;
      const source = current.source.dataset.paneId!;
      if (current.active) {
        current.x = event.clientX; current.y = event.clientY;
        const frame = previousMerge?.frame.getBoundingClientRect();
        const header = previousMerge?.header.getBoundingClientRect();
        const stillOverOldHeader = frame && header && current.x >= frame.left && current.x <= frame.right &&
          current.y >= header.top && current.y < header.bottom;
        // The release can arrive before the pending frame; test its exact coordinates now.
        locate(false);
        const drop = current.pairPreview;
        const targetId = drop?.frame.dataset.paneId;
        if (targetId || stillOverOldHeader || (current.mergeScope !== undefined && current.mergeScope !== mergeRef.current?.scope)) {
          clear();
          if (targetId && (drop?.action === "merge" || drop?.action === "swap")) mergeRef.current?.commit(source, targetId, drop.action);
          else if (current.explicitMode) current.interactiveTrigger?.focus({ preventScroll: true });
          return;
        }
      }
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
