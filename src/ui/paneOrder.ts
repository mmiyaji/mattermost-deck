import { isDeckRow, type DeckColumn, type DeckRow } from "./layout";

type PaneMoveOptions = { preserveRowIndices?: boolean; lastVisibleRow?: DeckRow };

/** Toggle one pane without rewriting its row or either pane's manual width. */
export function toggleFullHeightPane(columns: DeckColumn[], id: string): DeckColumn[] {
  const target = columns.find(column => column.id === id);
  if (!target) return columns;
  return columns.map(column => {
    if (column.id === id && !target.fullHeight) return { ...column, fullHeight: true };
    if (!column.fullHeight) return column;
    const { fullHeight: _fullHeight, ...normal } = column;
    return normal;
  });
}

/** A valid row drop restores normal height, without losing the pane's manual width. */
export function dropFullHeightPane(columns: DeckColumn[], id: string, target: string | null,
  after: boolean, row?: DeckRow): DeckColumn[] {
  if (!isDeckRow(row) || !columns.some(column => column.id === id && column.fullHeight) ||
    (target !== null && (target === id || !columns.some(column => column.id === target)))) return columns;
  return movePaneRelative(toggleFullHeightPane(columns, id), id, target, after, row);
}

/** A pane dropped on the tall column trades places with it, including the exact row slot. */
export function swapPaneIntoFullHeight(columns: DeckColumn[], sourceId: string, fullHeightId: string): DeckColumn[] {
  const source = columns.find(column => column.id === sourceId);
  const tall = columns.find(column => column.id === fullHeightId);
  if (!source || source.fullHeight || !tall?.fullHeight) return columns;
  const base = initialisePaneRows(columns);
  const incoming = base.find(column => column.id === sourceId)!;
  const { fullHeight: _fullHeight, ...outgoing } = tall;
  return base.flatMap(column => column.id === fullHeightId ? [] : column.id === sourceId ?
    [{ ...incoming, fullHeight: true }, { ...outgoing, row: incoming.row }] : [column]);
}

/** Exchange the two visible slots without exchanging either pane's settings. */
export function swapPaneSlots(columns: DeckColumn[], sourceId: string, targetId: string, stacked: boolean): DeckColumn[] {
  if (sourceId === targetId) return columns;
  const sourceIndex = columns.findIndex(column => column.id === sourceId);
  const targetIndex = columns.findIndex(column => column.id === targetId);
  if (sourceIndex < 0 || targetIndex < 0) return columns;
  const source = columns[sourceIndex], target = columns[targetIndex];
  const moveInto = (pane: DeckColumn, slot: DeckColumn, index: number): DeckColumn => {
    const row = stacked ? paneRow(slot, index, columns.length) : slot.row;
    return pane.row === row && pane.fullHeight === slot.fullHeight ? pane : { ...pane, row, fullHeight: slot.fullHeight };
  };
  const next = columns.slice();
  next[sourceIndex] = moveInto(target, source, sourceIndex);
  next[targetIndex] = moveInto(source, target, targetIndex);
  return next;
}

/** Apply ordinary row operations only to the panes visible in the right-hand grid. */
export function orderWithoutFullHeightPane(columns: DeckColumn[], fullHeightId: string | null,
  transform: (ordinary: DeckColumn[], options: PaneMoveOptions) => DeckColumn[]): DeckColumn[] {
  const parkedIndex = fullHeightId ? columns.findIndex(column => column.id === fullHeightId) : -1;
  if (parkedIndex < 0) return transform(columns, {});
  const parkedRow = paneRow(columns[parkedIndex], parkedIndex, columns.length);
  const ordinary = columns.filter(column => column.id !== fullHeightId);
  const rowsBefore = occupiedPaneRows(columns);
  // While tall, keep its exact restore row and all preceding addresses. Only a
  // newly emptied ordinary row after that boundary may close up subsequent rows.
  const next = transform(ordinary, { preserveRowIndices: true, lastVisibleRow: rowsBefore.at(-1) });
  if (next === ordinary) return columns;
  let index = 0;
  const merged = columns.map(column => column.id === fullHeightId ? column : next[index++]);
  const rowsAfter = occupiedPaneRows(merged);
  // Filling a reserved empty row is an explicit destination, not a request
  // to move its address. Do not renumber rows after that sort of drop.
  if (rowsAfter.some(row => !rowsBefore.includes(row))) return merged;
  const vacated = rowsBefore.filter(row => row > parkedRow && !rowsAfter.includes(row));
  if (!vacated.length) return merged;
  // Close only the gaps created by this move. Pre-existing empty drop targets
  // keep their meaning; moving into one must not jump an extra row.
  return merged.map((column, index) => {
    const before = paneRow(column, index, merged.length);
    const removed = vacated.filter(row => row < before).length;
    return removed ? { ...column, row: (before - removed) as DeckRow } : column;
  });
}

export function paneRow(column: DeckColumn, index: number, count: number): DeckRow {
  return column.row ?? (index < Math.ceil(count / 2) ? 0 : 1);
}
export function initialisePaneRows(columns: DeckColumn[]): DeckColumn[] {
  return columns.map((column, index) => column.row === undefined ? { ...column, row: paneRow(column, index, columns.length) } : column);
}
export function occupiedPaneRows(columns: DeckColumn[]): DeckRow[] {
  return [...new Set(columns.map((column, index) => paneRow(column, index, columns.length)))].sort((a, b) => a - b);
}

/** Keep legacy two-row drop targets, but compact holes in a larger layout. */
export function compactExtraPaneRows(columns: DeckColumn[]): DeckColumn[] {
  const rows = occupiedPaneRows(columns);
  if ((rows.at(-1) ?? 0) < 2 || rows.every((row, index) => row === index)) return columns;
  return columns.map((column, index) => {
    const row = rows.indexOf(paneRow(column, index, columns.length)) as DeckRow;
    return column.row === row ? column : { ...column, row };
  });
}

export function balancePaneRows(columns: DeckColumn[]): DeckColumn[] {
  const rowCount = Math.max(2, occupiedPaneRows(columns).length);
  const remainder = columns.length % rowCount;
  const small = Math.floor(columns.length / rowCount);
  const largeGroupSize = (small + 1) * remainder;
  return columns.map((column, index) => ({
    ...column,
    row: (index < largeGroupSize
      ? Math.floor(index / (small + 1))
      : remainder + Math.floor((index - largeGroupSize) / small)) as DeckRow,
  }));
}
export function movePaneRelative(columns: DeckColumn[], source: string, target: string | null, after: boolean,
  row?: DeckRow, options: PaneMoveOptions = {}): DeckColumn[] {
  const moving = columns.find(column => column.id === source);
  if (!moving || source === target || (target !== null && !columns.some(column => column.id === target))) return columns;
  if (row !== undefined && !isDeckRow(row)) return columns;
  if (target === null && row === undefined) return columns;
  const base = row === undefined ? columns : initialisePaneRows(columns);
  const next = base.filter(column => column.id !== source);
  const item = row === undefined || moving.row === row ? moving : { ...moving, row };
  next.splice(target === null ? next.length : next.findIndex(column => column.id === target) + Number(after), 0, item);
  if (row !== undefined) next.sort((a, b) => a.row! - b.row!);
  if (next.every((column, index) => column === columns[index])) return columns;
  return row === undefined || options.preserveRowIndices ? next : compactExtraPaneRows(next);
}

/** Match horizontal drag order and move to the nearest slot in an adjacent row. */
export function movePaneByKey(columns: DeckColumn[], id: string, key: string, stacked: boolean,
  options: PaneMoveOptions = {}): DeckColumn[] {
  const item = columns.find(column => column.id === id);
  if (!item) return columns;
  const row = stacked ? paneRow(item, columns.indexOf(item), columns.length) : undefined;
  const peers = row === undefined ? columns : columns.filter((column, i) => paneRow(column, i, columns.length) === row);
  const index = peers.indexOf(item);
  if (key === "ArrowLeft" || key === "ArrowRight") {
    const after = key === "ArrowRight";
    const peer = peers[index + (after ? 1 : -1)];
    return peer ? movePaneRelative(columns, id, peer.id, after, row, options) : columns;
  }
  if (row === undefined || (key !== "ArrowUp" && key !== "ArrowDown")) return columns;
  const targetRow = row + (key === "ArrowDown" ? 1 : -1);
  const lastRow = options.lastVisibleRow ?? occupiedPaneRows(columns).at(-1) ?? 0;
  if (!isDeckRow(targetRow) || targetRow > Math.max(1, lastRow)) return columns;
  const targets = columns.filter((column, i) => paneRow(column, i, columns.length) === targetRow);
  const before = targets[index];
  return movePaneRelative(columns, id, before?.id ?? targets.at(-1)?.id ?? null, !before, targetRow, options);
}
