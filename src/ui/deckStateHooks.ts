import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createColumn, createDefaultLayout, STORAGE_KEY, type DeckColumn, type DeckColumnType, type DeckRow } from "./layout";
import { loadDeckLayout, loadDeckLayoutSnapshot, loadStoredJson, loadStoredNumber, normaliseColumns, restoreUnchangedDeckLayout, saveDeckLayout, saveStoredJson, saveStoredNumber } from "./storage";
import { persistUiSetting } from "./storageFailure";
import { compactExtraPaneRows, movePaneRelative } from "./paneOrder";
import { dedupeRecentTargets, type RecentChannelTarget } from "./recentTargets";
import { MAX_PREFERRED_RAIL_WIDTH, MIN_PREFERRED_RAIL_WIDTH } from "./settings";

export const RECENT_TARGETS_STORAGE_KEY = "mattermostDeck.recentTargets.v1";
export const SAVED_VIEWS_STORAGE_KEY = "mattermostDeck.savedViews.v1";
export const MAX_SAVED_VIEWS = 8;
export const MAX_RECENT_TARGETS = 6;
export const MIN_RAIL_WIDTH = MIN_PREFERRED_RAIL_WIDTH;
export const MAX_RAIL_WIDTH = MAX_PREFERRED_RAIL_WIDTH;
export interface SavedDeckView {
  rowSplit?: number;
  rowHeights?: Array<number | null>;
  layoutMode?: "row" | "twoRows";
  autoFitPaneWidths?: boolean;
  id: string;
  name: string;
  columns: DeckColumn[];
}

type LayoutTransform = (current: DeckColumn[]) => DeckColumn[];

type ColumnPatch = Partial<Pick<DeckColumn, "teamId" | "channelId" | "channelIds" | "teamLabel" | "channelLabel" | "query" | "unreadOnly" | "mentionReview" | "width" | "autoWidthLock" | "autoWidthLockGeneration" | "row" | "customTitle">>;

export function useDeckLayout(storageKey: string | null = STORAGE_KEY, blocked = false, waitingForChannel = false): [
  DeckColumn[] | null,
  (type: DeckColumnType, defaults?: Partial<Pick<DeckColumn, "teamId" | "channelId" | "channelIds" | "teamLabel" | "channelLabel" | "query" | "unreadOnly" | "mentionReview" | "width" | "row" | "customTitle">>, groupRows?: boolean) => string,
  (id: string) => void,
  (id: string, patch: ColumnPatch) => void,
  (id: string, direction: "left" | "right") => void,
  (nextColumns: DeckColumn[]) => void,
  (source: string, target: string | null, after: boolean, row?: DeckRow) => void,
  (onMode?: (mode: "row" | "twoRows") => void, isCurrent?: () => boolean) => Promise<void>,
  (modeKey: string, mode: "row" | "twoRows", expected: DeckColumn[], before: DeckColumn[], isCurrent: () => boolean,
    onRestored: () => void) =>
    Promise<"restored" | "changed" | "cancelled">,
] {
  const [columns, setColumns] = useState<DeckColumn[] | null>(null);
  const liveColumns = useRef(columns);
  const publishColumns = useCallback((next: DeckColumn[] | null) => {
    liveColumns.current = next;
    setColumns(next);
  }, []);
  const layoutLoadedRef = useRef(false);
  const loadedKeyRef = useRef<string | null>(null);
  const pendingReplacement = useRef<{ columns: DeckColumn[]; save: Promise<void> } | null>(null);
  const guardedEdit = useRef<{ key: string; deferred: LayoutTransform[] } | null>(null);

  useEffect(() => {
    let cancelled = false;
    layoutLoadedRef.current = false;
    loadedKeyRef.current = null;
    publishColumns(null);
    if (!storageKey) return () => { cancelled = true; };
    if (blocked) { loadedKeyRef.current = storageKey; publishColumns([]); return () => { cancelled = true; }; }

    const run = async () => {
      const layout = await loadDeckLayout(storageKey);
      if (!cancelled) {
        layoutLoadedRef.current = true;
        loadedKeyRef.current = storageKey;
        publishColumns(layout);
      }
    };

    void persistUiSetting(run().catch(error => { if (!cancelled) publishColumns([]); throw error; }));

    return () => {
      cancelled = true;
    };
  }, [storageKey, blocked, waitingForChannel, publishColumns]);

  const saveOptimistically = useCallback((next: DeckColumn[]) => {
    publishColumns(next);
    if (!storageKey) return;
    const pending = { columns: next, save: saveDeckLayout(storageKey, next) };
    pendingReplacement.current = pending;
    const complete = () => { if (pendingReplacement.current === pending) pendingReplacement.current = null; };
    // Also clear rejected promises: the next guarded request must compare
    // with storage rather than get stuck reawaiting a failed optimistic save.
    void pending.save.then(complete, complete);
    void persistUiSetting(pending.save);
  }, [storageKey, publishColumns]);

  const persist = useCallback((nextColumns: DeckColumn[]): void => {
    if (!layoutLoadedRef.current || loadedKeyRef.current !== storageKey || guardedEdit.current?.key === storageKey) {
      // A complete array captured while a guarded edit is pending cannot be
      // replayed safely. Notify the user rather than overwriting the edit.
      void persistUiSetting(Promise.reject(new Error("Layout is not ready for replacement")));
      return;
    }
    saveOptimistically(nextColumns);
  }, [storageKey, saveOptimistically]);

  const persistFromCurrent = useCallback((transform: LayoutTransform): void => {
    if (!layoutLoadedRef.current || loadedKeyRef.current !== storageKey) { void persistUiSetting(Promise.reject(new Error("Layout is not loaded"))); return; }
    const fence = guardedEdit.current;
    if (fence && fence.key === storageKey) { fence.deferred.push(transform); return; }
    const base = liveColumns.current ?? createDefaultLayout();
    const next = transform(base);
    if (base !== next) saveOptimistically(next);
  }, [storageKey, saveOptimistically]);

  const addColumn = useCallback(
    (
      type: DeckColumnType,
      defaults: Partial<Pick<DeckColumn, "teamId" | "channelId" | "channelIds" | "teamLabel" | "channelLabel" | "query" | "unreadOnly" | "mentionReview" | "width" | "row" | "customTitle">> = {},
      groupRows = false,
    ): string => {
      const nextColumn = createColumn(type, defaults);
      persistFromCurrent((current) => {
        const next = [...current, nextColumn];
        return groupRows ? next.sort((a, b) => (a.row ?? 0) - (b.row ?? 0)) : next;
      });
      return nextColumn.id;
    },
    [persistFromCurrent],
  );

  const removeColumn = useCallback((id: string): void => {
    persistFromCurrent((current) => {
      const nextColumns = current.filter((column) => column.id !== id);
      return nextColumns.length > 0 ? compactExtraPaneRows(nextColumns) : [createColumn("mentions")];
    });
  }, [persistFromCurrent]);

  const updateColumn = useCallback((id: string, patch: ColumnPatch): void => {
    persistFromCurrent((current) =>
      current.map((column) =>
        column.id === id
          ? {
              ...column,
              ...patch,
            }
          : column,
      ),
    );
  }, [persistFromCurrent]);

  const moveColumn = useCallback((id: string, direction: "left" | "right"): void => {
    persistFromCurrent((current) => {
      const index = current.findIndex((column) => column.id === id);
      if (index < 0) {
        return current;
      }

      const targetIndex = direction === "left" ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= current.length) {
        return current;
      }

      const next = [...current];
      const [column] = next.splice(index, 1);
      next.splice(targetIndex, 0, column);
      return next;
    });
  }, [persistFromCurrent]);

  const reorderColumn = useCallback((source: string, target: string | null, after: boolean, row?: DeckRow) => {
    persistFromCurrent(current => movePaneRelative(current, source, target, after, row));
  }, [persistFromCurrent]);
  // Catch this tab up after keeping a trial. Never save its stale pane list.
  const refreshLayout = useCallback(async (onMode?: (mode: "row" | "twoRows") => void, isCurrent: () => boolean = () => true) => {
    if (!storageKey || !columns || !layoutLoadedRef.current || loadedKeyRef.current !== storageKey || !isCurrent()) return;
    const latest = await loadDeckLayoutSnapshot(storageKey);
    if (loadedKeyRef.current !== storageKey || !isCurrent() || liveColumns.current !== columns) return;
    if (JSON.stringify(latest.columns) !== JSON.stringify(columns)) {
      publishColumns(latest.columns);
    }
    onMode?.(latest.mode);
  }, [storageKey, columns, publishColumns]);
  const restoreLayout = useCallback(async (modeKey: string, mode: "row" | "twoRows", expected: DeckColumn[],
    before: DeckColumn[], isCurrent: () => boolean, onRestored: () => void) => {
    const loaded = () => !!storageKey && layoutLoadedRef.current && loadedKeyRef.current === storageKey;
    const ready = () => loaded() && isCurrent();
    if (!storageKey || !ready()) return "cancelled";
    if (guardedEdit.current?.key === storageKey) throw new Error("A layout edit is still saving");
    const fence = { key: storageKey, deferred: [] as LayoutTransform[] };
    guardedEdit.current = fence;
    try {
      const pending = pendingReplacement.current;
      // A failed optimistic save has already produced a UI error. A fresh CAS
      // comparison detects whether the expected layout actually reached disk.
      if (pending?.columns === expected) await pending.save.catch(() => undefined);
      if (!ready()) return "cancelled";
      const result = await restoreUnchangedDeckLayout(storageKey, modeKey, mode, expected, before, ready);
      if (result === "restored" && loaded()) {
        if (ready() && liveColumns.current === expected) {
          onRestored();
          publishColumns(before);
        } else {
          // The worker compares stored values, not array identity. A local
          // no-op can replace the reference while preserving the same base.
          const previous = liveColumns.current;
          const latest = await loadDeckLayout(storageKey);
          if (guardStillApplies() && liveColumns.current === previous) {
            const committed = ready() && JSON.stringify(normaliseColumns(before)) === JSON.stringify(latest);
            if (committed) onRestored();
            publishColumns(committed ? before : latest);
          }
        }
      }
      return result;
    } finally {
      try {
        while (fence.deferred.length && guardStillApplies()) {
          // Rebase queued local edits on what is actually stored. The first
          // edit may have conflicted or another tab may have saved while its
          // reply was in flight. A second guarded write protects that gap.
          const current = await loadDeckLayoutSnapshot(storageKey);
          if (!guardStillApplies()) break;
          const next = fence.deferred.splice(0).reduce((list, transform) => transform(list), current.columns);
          if (next === current.columns) continue;
          const replay = await restoreUnchangedDeckLayout(storageKey, modeKey, current.mode, current.columns, next, guardStillApplies);
          if (!guardStillApplies()) break;
          if (replay === "restored") publishColumns(next);
          else {
            const latest = await loadDeckLayout(storageKey);
            if (guardStillApplies()) publishColumns(latest);
            throw new Error("Layout changed while the deferred edit was being saved");
          }
        }
      } catch (error) {
        // Report the secondary write separately; it cannot undo the primary
        // outcome or make a committed draft look as if it failed to save.
        void persistUiSetting(Promise.reject(error));
      } finally {
        if (guardedEdit.current === fence) guardedEdit.current = null;
      }
    }
    function guardStillApplies() { return loaded() && guardedEdit.current === fence; }
  }, [storageKey, publishColumns]);
  return [loadedKeyRef.current === storageKey ? columns : null, addColumn, removeColumn, updateColumn, moveColumn, persist, reorderColumn, refreshLayout, restoreLayout];
}

export function useRecentTargets(): [RecentChannelTarget[], (target: RecentChannelTarget) => void] {
  const [targets, setTargets] = useState<RecentChannelTarget[]>([]);

  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      const stored = await loadStoredJson<RecentChannelTarget[]>(RECENT_TARGETS_STORAGE_KEY, []);
      if (!cancelled) {
        const filtered = Array.isArray(stored)
          ? stored.filter(
              (entry) =>
                Boolean(entry) &&
                (entry.type === "channelWatch" || entry.type === "dmWatch") &&
                typeof entry.teamId === "string" &&
                typeof entry.teamLabel === "string" &&
                typeof entry.channelId === "string" &&
                typeof entry.channelLabel === "string",
            )
          : [];
        const deduped = dedupeRecentTargets(filtered);
        setTargets(deduped);
        if (filtered.length !== deduped.length) {
          void persistUiSetting(saveStoredJson(RECENT_TARGETS_STORAGE_KEY, deduped));
        }
      }
    };

    void persistUiSetting(run());
    return () => {
      cancelled = true;
    };
  }, []);

  const remember = useCallback((target: RecentChannelTarget) => {
    setTargets((current) => {
      const next = dedupeRecentTargets([
        target,
        ...current,
      ]);
      void persistUiSetting(saveStoredJson(RECENT_TARGETS_STORAGE_KEY, next));
      return next;
    });
  }, []);

  return [targets, remember];
}

export function isSavedView(value: unknown): value is SavedDeckView {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as Partial<SavedDeckView>;
  return typeof candidate.id === "string" && typeof candidate.name === "string" && Array.isArray(candidate.columns);
}

export function useSavedViews(): [
  SavedDeckView[],
  (name: string, columns: DeckColumn[], layoutMode: "row" | "twoRows", rowSplit: number, rowHeights: Array<number | null>, autoFitPaneWidths: boolean) => void,
  (id: string) => void,
  (id: string) => SavedDeckView | undefined,
] {
  const [views, setViews] = useState<SavedDeckView[]>([]);
  const viewsLoadedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      const stored = await loadStoredJson<SavedDeckView[]>(SAVED_VIEWS_STORAGE_KEY, []);
      if (!cancelled) {
        viewsLoadedRef.current = true;
        setViews(Array.isArray(stored) ? stored.filter(isSavedView).slice(0, MAX_SAVED_VIEWS) : []);
      }
    };

    void persistUiSetting(run());
    return () => {
      cancelled = true;
    };
  }, []);

  const saveView = useCallback((name: string, columns: DeckColumn[], layoutMode: "row" | "twoRows", rowSplit: number, rowHeights: Array<number | null>, autoFitPaneWidths: boolean) => {
    if (!viewsLoadedRef.current) { void persistUiSetting(Promise.reject(new Error("Views are not loaded"))); return; }
    const normalized = name.trim();
    if (!normalized) {
      return;
    }

    setViews((current) => {
      const existing = current.find((entry) => entry.name.toLowerCase() === normalized.toLowerCase());
      const nextEntry: SavedDeckView = existing
        ? { ...existing, columns, layoutMode, rowSplit, rowHeights, autoFitPaneWidths }
        : { id: crypto.randomUUID(), name: normalized, columns, layoutMode, rowSplit, rowHeights, autoFitPaneWidths };
      const next = [nextEntry, ...current.filter((entry) => entry.id !== nextEntry.id)].slice(0, MAX_SAVED_VIEWS);
      void persistUiSetting(saveStoredJson(SAVED_VIEWS_STORAGE_KEY, next));
      return next;
    });
  }, []);

  const removeView = useCallback((id: string) => {
    if (!viewsLoadedRef.current) { void persistUiSetting(Promise.reject(new Error("Views are not loaded"))); return; }
    setViews((current) => {
      const next = current.filter((entry) => entry.id !== id);
      void persistUiSetting(saveStoredJson(SAVED_VIEWS_STORAGE_KEY, next));
      return next;
    });
  }, []);

  const getView = useCallback((id: string) => views.find((entry) => entry.id === id), [views]);

  return [views, saveView, removeView, getView];
}

export function clampRailWidth(nextWidth: number): number {
  return Math.min(Math.max(nextWidth, MIN_RAIL_WIDTH), MAX_RAIL_WIDTH);
}

export function useStoredBoolean(storageKey: string, defaultValue: boolean): [boolean, (nextValue: boolean) => void] {
  const [value, setValue] = useState(defaultValue);

  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      const stored = await loadStoredNumber(storageKey);
      if (!cancelled && stored !== null) {
        setValue(stored !== 0);
      }
    };

    void persistUiSetting(run());
    return () => {
      cancelled = true;
    };
  }, [storageKey]);

  const update = useCallback((nextValue: boolean) => {
    setValue(nextValue);
    void persistUiSetting(saveStoredNumber(storageKey, nextValue ? 1 : 0));
  }, [storageKey]);
  return [value, update];
}

