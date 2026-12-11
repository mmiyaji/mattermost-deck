import { createContext, useCallback, useContext, useSyncExternalStore } from "react";
import type { DeckColumn } from "./layout";

export const PANE_ARRIVAL_MUTE_MINUTES = [15, 30, 60] as const;
export type PaneArrivalMuteMinutes = typeof PANE_ARRIVAL_MUTE_MINUTES[number];
type Targets = ReadonlyMap<string, string>;
type Mute = { target: string; until: number };

export function getPaneArrivalMuteTargets(columns: ReadonlyArray<DeckColumn>): Targets {
  const targets = new Map<string, string>();
  for (const column of columns) {
    if (column.type === "mentions" && !column.mentionReview) {
      targets.set(column.id, JSON.stringify([column.type, column.teamId]));
    } else if (column.type === "channelWatch" && column.teamId && column.channelId) {
      targets.set(column.id, JSON.stringify([column.type, column.teamId, column.channelId]));
    } else if (column.type === "dmWatch" && column.channelId) {
      targets.set(column.id, JSON.stringify([column.type, column.channelId]));
    }
  }
  return targets;
}

/** The tab-local presentation preference only. One timer per registry, never per row or pane. */
export function createPaneArrivalMuteStore(now = (): number => Date.now()) {
  const mutes = new Map<string, Mute>();
  const listeners = new Map<string, Set<() => void>>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let scheduledUntil: number | undefined;
  let active = false;

  const stopTimer = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = scheduledUntil = undefined;
  };
  const notify = (ids: ReadonlyArray<string>) => {
    for (const id of ids) listeners.get(id)?.forEach(listener => listener());
  };
  function schedule() {
    let next: number | undefined;
    if (active) {
      for (const { until } of mutes.values()) {
        if (next === undefined || until < next) next = until;
      }
    }
    if (next === scheduledUntil) return;
    stopTimer();
    if (next === undefined) return;
    scheduledUntil = next;
    timer = setTimeout(() => {
      timer = scheduledUntil = undefined;
      refresh();
    }, Math.max(0, next - now()));
  }
  function refresh() {
    const stamp = now();
    const expired: string[] = [];
    for (const [id, mute] of mutes) {
      if (mute.until > stamp) continue;
      mutes.delete(id);
      expired.push(id);
    }
    schedule();
    notify(expired);
  }

  return {
    read(id: string, target: string) {
      const mute = mutes.get(id);
      return mute?.target === target && mute.until > now() ? mute.until : null;
    },
    subscribe(id: string, listener: () => void) {
      const paneListeners = listeners.get(id) ?? new Set<() => void>();
      listeners.set(id, paneListeners);
      paneListeners.add(listener);
      return () => {
        paneListeners.delete(listener);
        if (paneListeners.size === 0) listeners.delete(id);
      };
    },
    mute(id: string, target: string, minutes: PaneArrivalMuteMinutes) {
      mutes.set(id, { target, until: now() + minutes * 60_000 });
      schedule();
      notify([id]);
    },
    release(id: string, target: string) {
      if (mutes.get(id)?.target !== target) return;
      mutes.delete(id);
      schedule();
      notify([id]);
    },
    retain(targets: Targets) {
      // A removed/retargeted pane cannot carry a mute into an imported layout.
      const dropped: string[] = [];
      for (const [id, mute] of mutes) {
        if (targets.get(id) === mute.target) continue;
        mutes.delete(id);
        dropped.push(id);
      }
      schedule();
      notify(dropped);
    },
    start() {
      active = true;
      refresh();
      return () => { active = false; stopTimer(); };
    },
    refresh,
  };
}

export const PaneArrivalMuteContext = createContext<{
  store: ReturnType<typeof createPaneArrivalMuteStore>;
  targets: Targets;
} | null>(null);

const getServerSnapshot = () => null;
const unsubscribeNone = () => {};

export function usePaneArrivalMute(paneId?: string) {
  const context = useContext(PaneArrivalMuteContext);
  const store = context?.store;
  const target = paneId ? context?.targets.get(paneId) : undefined;
  const subscribe = useCallback((onChange: () => void) => store && paneId && target
    ? store.subscribe(paneId, onChange) : unsubscribeNone, [store, paneId, target]);
  const read = useCallback(() => store && paneId && target ? store.read(paneId, target) : null, [store, paneId, target]);
  const until = useSyncExternalStore(subscribe, read, getServerSnapshot);
  return {
    eligible: Boolean(target),
    until,
    mute(minutes: PaneArrivalMuteMinutes) { if (store && paneId && target) store.mute(paneId, target, minutes); },
    release() { if (store && paneId && target) store.release(paneId, target); },
  };
}
