import i18n from "./i18n";

const paneFrame = ".deck-pane-frame";

function measuredPanes(active: HTMLElement, auto: boolean): HTMLElement[] {
  if (!auto) return [active];
  if (active.hasAttribute("data-pane-full-height")) {
    // The shared left column redistributes width in every right-hand row.
    return [active, ...(active.closest(".deck-columns")
      ?.querySelectorAll<HTMLElement>(".deck-spanning-rows .deck-row-scroll > " + paneFrame) ?? [])];
  }
  return [...(active.parentElement?.querySelectorAll<HTMLElement>(":scope > " + paneFrame) ?? [active])];
}

/** Add only paint-only guides for this gesture. Observe the actual rendered
 * width instead of repeating the layout algorithm or reading DOM on pointermove. */
export function showPaneWidthGuides(active: HTMLElement, auto: boolean): () => void {
  const track = new Map<Element, { guide: HTMLElement; value: Text; key: string; last: number }>();
  const doc = active.ownerDocument;
  const pending = new Map<Element, number>();
  let frame: number | null = null;
  const observer = new ResizeObserver(entries => {
    for (const entry of entries) {
      const guide = track.get(entry.target);
      if (!guide) continue;
      const px = Math.round(entry.borderBoxSize?.[0]?.inlineSize ?? entry.contentRect.width);
      if (px === guide.last || px <= 0) pending.delete(entry.target);
      else pending.set(entry.target, px);
    }
    if (frame !== null || !pending.size) return;
    // Batch label writes outside the observer delivery, together with the next
    // paint. This avoids laying out the labels again in the current resize pass.
    frame = window.requestAnimationFrame(() => {
      frame = null;
      for (const [pane, px] of pending) {
        const guide = track.get(pane);
        if (!guide) continue;
        guide.last = px;
        guide.value.data = i18n.t(guide.key, { px });
        if (guide.guide.hidden) guide.guide.hidden = false;
      }
      pending.clear();
    });
  });
  for (const pane of measuredPanes(active, auto)) {
    const header = pane.querySelector(":scope > .deck-column > .deck-column-header");
    if (!header) continue;
    const kind = pane === active ? "active" : pane.hasAttribute("data-pane-width-locked") ? "fixed" : "auto";
    const guide = doc.createElement("div");
    guide.className = "deck-width-guide";
    guide.dataset.widthGuide = kind;
    guide.hidden = true;
    guide.setAttribute("aria-hidden", "true");
    const axis = doc.createElement("span");
    axis.className = "deck-width-guide-axis";
    const value = doc.createTextNode("");
    const chip = doc.createElement("span");
    chip.className = "deck-width-guide-chip";
    chip.append(value);
    guide.append(axis, chip);
    if (pane === active && auto) {
      const hint = doc.createElement("span");
      hint.className = "deck-width-guide-hint";
      hint.textContent = i18n.t("deck.widthGuideReleaseHint");
      guide.append(hint);
    }
    header.append(guide);
    track.set(pane, { guide, value, key: kind === "active" ? (auto ? "deck.widthGuideFixed" : "deck.widthGuideValue")
      : kind === "fixed" ? "deck.widthGuideFixed" : "deck.widthGuideAuto", last: 0 });
    observer.observe(pane, { box: "border-box" });
  }
  return () => {
    observer.disconnect();
    if (frame !== null) window.cancelAnimationFrame(frame);
    pending.clear();
    for (const { guide } of track.values()) guide.remove();
    track.clear();
  };
}
