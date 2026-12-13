import React, { useEffect, useRef, useState } from "react";
import i18n from "./i18n";
import { usePointerTooltip } from "./usePointerTooltip";
import { boundDeckRowHeight, MAX_DECK_ROW_HEIGHT, MIN_DECK_ROW_HEIGHT } from "./rowHeights";

function readGeometry(element: HTMLElement) {
  const parent = element.closest<HTMLElement>(".deck-columns");
  const row = element.closest<HTMLElement>(".deck-column-row");
  if (!parent || !row) return null;
  const rows = [...(row.parentElement?.querySelectorAll<HTMLElement>(":scope > .deck-column-row") ?? [])];
  const index = rows.indexOf(row);
  if (index < 0) return null;
  return { parent, rows, index, sizes: rows.map(node => boundDeckRowHeight(node.getBoundingClientRect().height)) };
}

export function RowHeightHandle({ rowNumber, height, onChange }: {
  rowNumber: number;
  height: number | null;
  onChange: (measured: number[], index: number, next: number | null) => void;
}) {
  const tooltip = usePointerTooltip();
  const tooltipHint = i18n.t("deck.resizeIndividualRowHint");
  const ref = useRef<HTMLDivElement>(null);
  const [preview, setPreview] = useState<number | null>(null);
  const [measured, setMeasured] = useState(MIN_DECK_ROW_HEIGHT);
  const drag = useRef<null | { pointer: number; y: number; sizes: number[]; index: number; next: number; restore: () => void; paint: (height: number) => void }>(null);
  const clear = () => {
    const active = drag.current;
    drag.current = null;
    active?.restore();
    return active;
  };
  useEffect(() => {
    const row = ref.current?.closest<HTMLElement>(".deck-column-row");
    if (!row) return;
    const observer = new ResizeObserver(() => {
      if (!drag.current) setMeasured(boundDeckRowHeight(row.getBoundingClientRect().height));
    });
    observer.observe(row, { box: "border-box" });
    return () => { observer.disconnect(); clear(); };
  }, []);
  const cancel = () => { clear(); setPreview(null); };
  const apply = (target: HTMLElement, value: number | null | ((current: number) => number)) => {
    const geometry = readGeometry(target);
    if (!geometry) return;
    const { sizes, index } = geometry;
    onChange(sizes, index, typeof value === "function" ? value(sizes[index]) : value);
  };
  const label = i18n.t("deck.resizeIndividualRow", { row: rowNumber });
  const now = preview ?? height ?? measured;
  return <div ref={ref} className="deck-row-resize deck-row-resize--individual" role="separator" tabIndex={0}
    data-resizing={preview !== null || undefined}
    aria-label={label} aria-description={tooltipHint} aria-orientation="horizontal"
    aria-valuemin={MIN_DECK_ROW_HEIGHT} aria-valuemax={MAX_DECK_ROW_HEIGHT}
    aria-valuenow={now} aria-valuetext={`${now} px`}
    onPointerDown={event => {
      tooltip.dismiss();
      if (drag.current || event.button !== 0 || !event.isPrimary) return;
      const target = event.currentTarget;
      const geometry = readGeometry(target);
      if (!geometry) return;
      const { rows, parent, sizes, index } = geometry;
      event.preventDefault(); event.stopPropagation();
      target.focus({ preventScroll: true });
      target.setPointerCapture(event.pointerId);
      const before = rows.map(row => row.style.getPropertyValue("--deck-row-height"));
      const oldSizing = parent.dataset.rowSizing;
      const paint = (height: number) => rows[index].style.setProperty("--deck-row-height", `${height}px`);
      const restore = () => {
        rows.forEach((row, i) => {
          if (before[i]) row.style.setProperty("--deck-row-height", before[i]);
          else row.style.removeProperty("--deck-row-height");
        });
        if (oldSizing) parent.dataset.rowSizing = oldSizing;
        else delete parent.dataset.rowSizing;
      };
      rows.forEach((row, i) => row.style.setProperty("--deck-row-height", `${sizes[i]}px`));
      parent.dataset.rowSizing = "dragging";
      drag.current = { pointer: event.pointerId, y: event.clientY, sizes, index, next: sizes[index], restore, paint };
    }}
    onPointerMove={event => {
      const active = drag.current;
      if (!active || active.pointer !== event.pointerId) return;
      active.next = boundDeckRowHeight(active.sizes[active.index] + event.clientY - active.y);
      active.paint(active.next);
      setPreview(active.next);
    }}
    onPointerUp={event => {
      const active = drag.current;
      if (!active || active.pointer !== event.pointerId) return;
      cancel();
      if (event.currentTarget.hasPointerCapture(active.pointer)) event.currentTarget.releasePointerCapture(active.pointer);
      if (active.next !== active.sizes[active.index]) onChange(active.sizes, active.index, active.next);
    }}
    onPointerCancel={cancel} onLostPointerCapture={cancel}
    onDoubleClick={event => { cancel(); apply(event.currentTarget, null); }}
    onKeyDown={event => {
      event.stopPropagation();
      if (event.key === "Escape") { event.preventDefault(); cancel(); return; }
      if (drag.current || !["ArrowDown", "ArrowUp", "Home"].includes(event.key)) return;
      event.preventDefault();
      const step = event.shiftKey ? 80 : 16;
      apply(event.currentTarget, event.key === "Home" ? null : current => boundDeckRowHeight(current + (event.key === "ArrowDown" ? step : -step)));
    }}
    onKeyUp={event => event.stopPropagation()} onKeyPress={event => event.stopPropagation()}
    onPointerEnter={event => tooltip.show(event, event.currentTarget, tooltipHint)} onPointerLeave={tooltip.dismiss}>
    <span />{tooltip.node}
  </div>;
}
