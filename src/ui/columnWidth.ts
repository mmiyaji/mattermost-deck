export const MIN_PREFERRED_COLUMN_WIDTH = 200;
export const MAX_PREFERRED_COLUMN_WIDTH = 800;
export const DEFAULT_PREFERRED_COLUMN_WIDTH = 320;
export const DECK_PANE_GAP = 8;
export const DECK_WORKSPACE_GUTTER = 6;

const FULL_HEIGHT_READING_WIDTH = 300;
const FULL_HEIGHT_HORIZONTAL_GUTTERS = 2 * DECK_WORKSPACE_GUTTER + DECK_PANE_GAP;

/** Widen the right-hand workspace only when the pinned left pane would squeeze it. */
export function shouldScrollFullHeightWorkspace(railWidth: number, preferredTallWidth: number): boolean {
  return railWidth - FULL_HEIGHT_HORIZONTAL_GUTTERS - preferredTallWidth < FULL_HEIGHT_READING_WIDTH;
}

export function normalisePreferredColumnWidth(value: number | string | null): number {
  const parsed = typeof value === "number" ? value : Number(value ?? DEFAULT_PREFERRED_COLUMN_WIDTH);
  if (!Number.isFinite(parsed)) return DEFAULT_PREFERRED_COLUMN_WIDTH;
  return Math.min(MAX_PREFERRED_COLUMN_WIDTH, Math.max(MIN_PREFERRED_COLUMN_WIDTH, Math.round(parsed)));
}
