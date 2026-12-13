export const MIN_PREFERRED_COLUMN_WIDTH = 200;
export const MAX_PREFERRED_COLUMN_WIDTH = 800;
export const DEFAULT_PREFERRED_COLUMN_WIDTH = 320;
export const DECK_PANE_GAPS = [6, 7, 8] as const;
export type DeckPaneGap = (typeof DECK_PANE_GAPS)[number];
export const DEFAULT_DECK_PANE_GAP: DeckPaneGap = 6;
export const DECK_WORKSPACE_GUTTER = 6;

const FULL_HEIGHT_READING_WIDTH = 300;

export function normaliseDeckPaneGap(value: unknown): DeckPaneGap {
  if (value === 7 || value === "7") return 7;
  if (value === 8 || value === "8") return 8;
  return DEFAULT_DECK_PANE_GAP;
}

/** Widen the right-hand workspace only when the pinned left pane would squeeze it. */
export function shouldScrollFullHeightWorkspace(railWidth: number, preferredTallWidth: number, gap: DeckPaneGap): boolean {
  return railWidth - 2 * DECK_WORKSPACE_GUTTER - gap - preferredTallWidth < FULL_HEIGHT_READING_WIDTH;
}

export function normalisePreferredColumnWidth(value: number | string | null): number {
  const parsed = typeof value === "number" ? value : Number(value ?? DEFAULT_PREFERRED_COLUMN_WIDTH);
  if (!Number.isFinite(parsed)) return DEFAULT_PREFERRED_COLUMN_WIDTH;
  return Math.min(MAX_PREFERRED_COLUMN_WIDTH, Math.max(MIN_PREFERRED_COLUMN_WIDTH, Math.round(parsed)));
}
