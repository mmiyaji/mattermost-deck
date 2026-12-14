export type DeckColumnType =
  | "mentions"
  | "channelWatch"
  | "mergedWatch"
  | "dmWatch"
  | "keywordWatch"
  | "search"
  | "favorites"
  | "saved"
  | "diagnostics";

export const MAX_DECK_ROWS = 4;
export type DeckRow = 0 | 1 | 2 | 3;
export function isDeckRow(value: unknown): value is DeckRow {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < MAX_DECK_ROWS;
}

export interface DeckColumn {
  id: string;
  type: DeckColumnType;
  teamId?: string;
  channelId?: string;
  /** Explicitly selected sources for the merged watch. */
  channelIds?: string[];
  teamLabel?: string;
  channelLabel?: string;
  query?: string;
  unreadOnly?: boolean;
  mentionReview?: boolean;
  width?: number;
  /** A per-pane width override in Auto-fit, separate from the manual width. */
  autoWidthLock?: number;
  /** Untagged locks belong to the legacy generation. */
  autoWidthLockGeneration?: string;
  row?: DeckRow;
  /** An optional full-height pane in stacked views; its row and width stay restorable. */
  fullHeight?: true;
  customTitle?: string;
}

export function normaliseAutoWidthGeneration(value: unknown): string | undefined {
  return typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value) ? value : undefined;
}

export function effectiveAutoWidthLock(column: DeckColumn | undefined, generation: string | undefined): number | undefined {
  return column?.autoWidthLockGeneration === generation ? column?.autoWidthLock : undefined;
}

/** Saved sets and exported JSON carry only effective locks, not their live storage generation. */
export function snapshotPaneWidths(columns: DeckColumn[], generation: string | undefined): DeckColumn[] {
  return columns.map(column => {
    if (column.autoWidthLockGeneration === undefined && generation === undefined) return column;
    if (column.autoWidthLockGeneration === undefined && column.autoWidthLock === undefined) return column;
    const width = effectiveAutoWidthLock(column, generation);
    const { autoWidthLock: _lock, autoWidthLockGeneration: _generation, ...remaining } = column;
    return width === undefined ? remaining : { ...remaining, autoWidthLock: width };
  });
}

/** Put the saved snapshot's locks in the live layout's current generation. */
export function restorePaneWidths(columns: DeckColumn[], generation: string | undefined): DeckColumn[] {
  return columns.map(column => column.autoWidthLock !== undefined && column.autoWidthLockGeneration !== generation
    ? { ...column, autoWidthLockGeneration: generation } : column);
}

export const STORAGE_KEY = "mattermostDeck.layout.v1";

export function createDefaultLayout(): DeckColumn[] {
  return [
    { id: "mentions", type: "mentions" },
    { id: "channel-watch", type: "channelWatch" },
  ];
}

export function createColumn(
  type: DeckColumnType,
  defaults: Partial<Pick<DeckColumn, "teamId" | "channelId" | "channelIds" | "teamLabel" | "channelLabel" | "query" | "unreadOnly" | "mentionReview" | "width" | "row" | "customTitle">> = {},
): DeckColumn {
  return {
    id: `${type}-${crypto.randomUUID()}`,
    type,
    ...defaults,
  };
}

export function getColumnTitle(type: DeckColumnType): string {
  switch (type) {
    case "mentions":
      return "Mentions";
    case "channelWatch":
      return "Channel Watch";
    case "mergedWatch":
      return "Merged Watch";
    case "dmWatch":
      return "DM / Group";
    case "keywordWatch":
      return "Search";
    case "search":
      return "Search";
    case "favorites":
      return "Favorites";
    case "saved":
      return "Saved";
    case "diagnostics":
      return "Diagnostics";
  }
}
