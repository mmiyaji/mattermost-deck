import { MAX_DECK_ROWS } from "./layout";

export const MIN_DECK_ROW_HEIGHT = 248;
export const MAX_DECK_ROW_HEIGHT = 1600;

export function boundDeckRowHeight(px: number): number {
  return Math.min(MAX_DECK_ROW_HEIGHT, Math.max(MIN_DECK_ROW_HEIGHT,
    Number.isFinite(px) ? Math.round(px) : MIN_DECK_ROW_HEIGHT));
}

export function normaliseDeckRowHeights(value: unknown): Array<number | null> {
  if (!Array.isArray(value)) return [];
  const result = value.slice(0, MAX_DECK_ROWS).map(px => typeof px === "number" && Number.isFinite(px) ? boundDeckRowHeight(px) : null);
  while (result.length && result.at(-1) === null) result.pop();
  return result;
}
