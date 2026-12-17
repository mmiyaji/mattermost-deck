import { createColumn, type DeckColumn } from "./layout";
import { MERGED_WATCH_MAX_CHANNELS, normaliseMergedWatchChannels } from "./mergedWatchSelection";
import { compactExtraPaneRows, initialisePaneRows } from "./paneOrder";

function channelsOf(pane: DeckColumn): string[] {
  const raw = pane.type === "channelWatch" ? [pane.channelId] : pane.type === "mergedWatch" ? pane.channelIds : [];
  // Do not consume a malformed, oversized pane using a truncated plan.
  if (!Array.isArray(raw) || raw.length > MERGED_WATCH_MAX_CHANNELS) return [];
  return normaliseMergedWatchChannels(raw);
}

export function describePaneMerge(source: DeckColumn, target: DeckColumn): string[] | "duplicate" | null {
  // Merged watch authorises and loads channels against one team's roster.
  if (source.id === target.id || !source.teamId || source.teamId !== target.teamId) return null;
  const incoming = channelsOf(source);
  const existing = channelsOf(target);
  if (!incoming.length || !existing.length) return null;
  const combined = [...new Set([...existing, ...incoming])];
  if (combined.length === existing.length) return "duplicate";
  return combined.length <= MERGED_WATCH_MAX_CHANNELS ? combined : null;
}

/** A merge consumes the source only when it contributes at least one channel. */
export function planPaneMerge(source: DeckColumn, target: DeckColumn): string[] | null {
  const result = describePaneMerge(source, target);
  return Array.isArray(result) ? result : null;
}

/** Keep the destination slot, size, and name; clear fields for its old channel-only feed. */
export function mergeChannelPanes(columns: DeckColumn[], sourceId: string, targetId: string): DeckColumn[] {
  const source = columns.find(column => column.id === sourceId);
  const target = columns.find(column => column.id === targetId);
  const channelIds = source && target && planPaneMerge(source, target);
  if (!target || !channelIds) return columns;
  const { id, teamId, teamLabel, width, autoWidthLock, autoWidthLockGeneration, row, fullHeight, customTitle } = target;
  const merged: DeckColumn = { id, type: "mergedWatch", channelIds, teamId, teamLabel, width, autoWidthLock,
    autoWidthLockGeneration, row, fullHeight, customTitle };
  return compactExtraPaneRows(columns.filter(column => column.id !== sourceId)
    .map(column => column.id === targetId ? merged : column));
}

/** Split only a fully verified roster. Never silently skip an unavailable source. */
export function splitChannelPanes(columns: DeckColumn[], paneId: string, source: string | "all",
  labels: ReadonlyMap<string, string>, stacked: boolean): DeckColumn[] {
  const pane = columns.find(column => column.id === paneId);
  if (pane?.type !== "mergedWatch" || !pane.teamId) return columns;
  const ordered = channelsOf(pane);
  if (ordered.length < 2 || ordered.length !== pane.channelIds?.length || ordered.some(id => !labels.has(id))) return columns;
  if (source !== "all" && !ordered.includes(source)) return columns;
  const keep = source === "all" ? ordered.slice(0, 1) : ordered.filter(id => id !== source);
  const detach = source === "all" ? ordered.slice(1) : [source];
  const placed = stacked ? initialisePaneRows(columns) : columns;
  return placed.flatMap(column => {
    if (column.id !== paneId) return [column];
    const { channelIds: _sources, ...slot } = column;
    const retained: DeckColumn = keep.length > 1 ? { ...column, channelIds: keep } :
      { ...slot, type: "channelWatch", channelId: keep[0], channelLabel: labels.get(keep[0]) };
    return [retained, ...detach.map(id => createColumn("channelWatch", {
      teamId: column.teamId, teamLabel: column.teamLabel, channelId: id, channelLabel: labels.get(id),
      width: column.width, row: column.row,
    }))];
  });
}
