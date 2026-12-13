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
  row?: DeckRow;
  /** An optional full-height pane in stacked views; its row and width stay restorable. */
  fullHeight?: true;
  customTitle?: string;
}

export function clearAutoWidthLocks(columns: DeckColumn[]): DeckColumn[] {
  if (!columns.some(column => column.autoWidthLock !== undefined)) return columns;
  return columns.map(column => {
    if (column.autoWidthLock === undefined) return column;
    const { autoWidthLock: _lock, ...remaining } = column;
    return remaining;
  });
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
