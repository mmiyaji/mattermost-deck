import { isDeckRow, type DeckColumn, type DeckRow } from "./layout";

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
export function movePaneRelative(columns: DeckColumn[], source: string, target: string | null, after: boolean, row?: DeckRow): DeckColumn[] {
  const moving = columns.find(column => column.id === source);
  if (!moving || source === target || (target !== null && !columns.some(column => column.id === target))) return columns;
  if (row !== undefined && !isDeckRow(row)) return columns;
  if (target === null && row === undefined) return columns;
  const base = row === undefined ? columns : initialisePaneRows(columns);
  const next = base.filter(column => column.id !== source);
  const item = row === undefined || moving.row === row ? moving : { ...moving, row };
  next.splice(target === null ? next.length : next.findIndex(column => column.id === target) + Number(after), 0, item);
  if (row !== undefined) next.sort((a, b) => a.row! - b.row!);
  return next.every((column, index) => column === columns[index]) ? columns : row === undefined ? next : compactExtraPaneRows(next);
}
