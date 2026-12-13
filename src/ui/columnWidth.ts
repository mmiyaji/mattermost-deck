export const MIN_PREFERRED_COLUMN_WIDTH = 200;
export const MAX_PREFERRED_COLUMN_WIDTH = 800;
export const DEFAULT_PREFERRED_COLUMN_WIDTH = 320;
export const DECK_PANE_GAPS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] as const;
export type DeckPaneGap = (typeof DECK_PANE_GAPS)[number];
export const DEFAULT_DECK_PANE_GAP: DeckPaneGap = 6;

const FULL_HEIGHT_READING_WIDTH = 300;

export function normaliseDeckPaneGap(value: unknown): DeckPaneGap {
  return DECK_PANE_GAPS.find(gap => value === gap || value === String(gap)) ?? DEFAULT_DECK_PANE_GAP;
}

/** Widen the right-hand workspace only when the pinned left pane would squeeze it. */
export function shouldScrollFullHeightWorkspace(railWidth: number, preferredTallWidth: number, gap: DeckPaneGap): boolean {
  // Two outer insets and the seam between the tall pane and the right-hand rows.
  return railWidth - 3 * gap - preferredTallWidth < FULL_HEIGHT_READING_WIDTH;
}

/** The normal-width estimate mirrors the CSS track; no DOM reads on viewport resize. */
export function getFullHeightAutoColumnWidth(railWidth: number, ordinaryColumnCount: number, gap: DeckPaneGap): number {
  return Math.max(MIN_PREFERRED_COLUMN_WIDTH,
    (railWidth - gap * (ordinaryColumnCount + 2)) / (ordinaryColumnCount + 1));
}

export function normaliseAutoColumnWidth(value: number): number {
  return Number.isFinite(value) ? Math.max(MIN_PREFERRED_COLUMN_WIDTH, Math.round(value)) : DEFAULT_PREFERRED_COLUMN_WIDTH;
}

export function normalisePreferredColumnWidth(value: number | string | null): number {
  const parsed = typeof value === "number" ? value : Number(value ?? DEFAULT_PREFERRED_COLUMN_WIDTH);
  if (!Number.isFinite(parsed)) return DEFAULT_PREFERRED_COLUMN_WIDTH;
  return Math.min(MAX_PREFERRED_COLUMN_WIDTH, Math.max(MIN_PREFERRED_COLUMN_WIDTH, Math.round(parsed)));
}
