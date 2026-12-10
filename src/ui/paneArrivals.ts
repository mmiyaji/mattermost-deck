import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState, type RefObject } from "react";

type ArrivalPost = { id: string; create_at: number };
export type ArrivalEntry = { id: string; title: string; subtitle: string; count: number; jump: () => void };

export function createPaneArrivals() {
  const entries = new Map<string, ArrivalEntry>();
  const listeners = new Set<() => void>();
  let snapshot: ArrivalEntry[] = [];
  function notify() {
    snapshot = [...entries.values()];
    listeners.forEach(listener => listener());
  }
  function clear(id: string) {
    if (entries.delete(id)) notify();
  }
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    snapshot: () => snapshot,
    clear,
    put(entry: ArrivalEntry) {
      if (!entry.count) return clear(entry.id);
      const current = entries.get(entry.id);
      if (current?.count === entry.count && current.title === entry.title &&
        current.subtitle === entry.subtitle && current.jump === entry.jump) return;
      entries.set(entry.id, entry);
      notify();
    },
  };
}

export const EMPTY_PANE_ARRIVALS: ArrivalEntry[] = [];
export const PaneArrivalsContext = createContext<ReturnType<typeof createPaneArrivals> | null>(null);

export function detectPaneArrivals(previous: readonly ArrivalPost[], next: readonly ArrivalPost[]) {
  const previousIds = new Set(previous.map(post => post.id));
  const newest = previous[0]?.create_at ?? -Infinity;
  return next.filter(post => post.create_at >= newest && !previousIds.has(post.id));
}

function owningScroller(element: HTMLElement) {
  const wrap = element.closest<HTMLElement>(".deck-scroll-wrap");
  const row = element.closest<HTMLElement>(".deck-row-scroll");
  return { wrap, horizontal: row?.closest(".deck-columns--two-rows") ? row : wrap };
}

function clientBounds(element: HTMLElement) {
  const rect = element.getBoundingClientRect();
  const left = rect.left + element.clientLeft;
  const top = rect.top + element.clientTop;
  return { left, right: left + element.clientWidth, top, bottom: top + element.clientHeight };
}

function viewportIsVisible(viewport: HTMLElement) {
  const { wrap, horizontal } = owningScroller(viewport);
  if (!wrap || !horizontal || document.visibilityState === "hidden") return false;
  const { left, right, top, bottom, width, height } = viewport.getBoundingClientRect();
  if (width <= 0 || height <= 0) return false;
  const horizontalBounds = clientBounds(horizontal);
  const verticalBounds = clientBounds(wrap);
  const x = left + (right - left) / 2;
  const y = top + (bottom - top) / 2;
  return x >= Math.max(0, horizontalBounds.left) && x <= Math.min(window.innerWidth, horizontalBounds.right) &&
    y >= Math.max(0, verticalBounds.top) && y <= Math.min(window.innerHeight, verticalBounds.bottom);
}

function atLatest(viewport: HTMLElement, reversed: boolean) {
  return (reversed
    ? viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop
    : viewport.scrollTop) <= 2;
}

export function revealArrivalPane(frame: HTMLElement) {
  const { wrap, horizontal } = owningScroller(frame);
  if (!wrap || !horizontal) return;
  const bounds = clientBounds(horizontal);
  const rect = frame.getBoundingClientRect();
  const isWider = rect.width > horizontal.clientWidth;
  const left = isWider || rect.left < bounds.left ? rect.left - bounds.left
    : rect.right > bounds.right ? rect.right - bounds.right : 0;
  if (Math.abs(left) >= 1) horizontal.scrollBy({ left, behavior: "instant" });
  if (wrap.classList.contains("deck-scroll-wrap--multi")) {
    const vertical = clientBounds(wrap);
    // Reveal an off-screen row without moving either row's horizontal scroll,
    // or scrolling the underlying Mattermost page.
    const top = rect.top < vertical.top || rect.height > wrap.clientHeight ? rect.top - vertical.top
      : rect.bottom > vertical.bottom ? rect.bottom - vertical.bottom : 0;
    if (Math.abs(top) >= 1) wrap.scrollBy({ top, behavior: "instant" });
  }
}

export function usePaneArrivals({
  pane, feedKey, posts, blocked, viewport, reversed, scrollToLatest,
}: {
  pane?: { id: string; title: string; subtitle: string };
  feedKey: string;
  posts: readonly ArrivalPost[];
  blocked: boolean;
  viewport: RefObject<HTMLDivElement | null>;
  reversed: boolean;
  scrollToLatest: () => void;
}) {
  const registry = useContext(PaneArrivalsContext);
  const id = pane?.id ?? "";
  const title = pane?.title ?? "";
  const subtitle = pane?.subtitle ?? "";
  const scope = registry && id && !blocked ? registry : null;
  const previous = useRef<readonly ArrivalPost[] | null>(null);
  const pending = useRef(new Set<string>());
  const [divider, setDivider] = useState<{ id: string; registry: typeof registry; feedKey: string } | null>(null);
  const controls = useRef({ feedKey, scope, posts, scrollToLatest });
  controls.current = { feedKey, scope, posts, scrollToLatest };

  const jump = useCallback(() => {
    if (!scope || controls.current.scope !== scope || controls.current.feedKey !== feedKey) return;
    const list = controls.current.posts;
    let anchor: ArrivalPost | undefined;
    for (let i = list.length - 1; i >= 0; i -= 1) {
      if (pending.current.has(list[i].id)) { anchor = list[i]; break; }
    }
    if (!anchor) return;
    setDivider({ id: anchor.id, registry: scope, feedKey });
    pending.current.clear();
    scope.clear(id);
    controls.current.scrollToLatest();
  }, [scope, feedKey, id]);

  useLayoutEffect(() => {
    previous.current = null;
    pending.current.clear();
    setDivider(null);
    return () => { scope?.clear(id); };
  }, [scope, id, feedKey]);

  useLayoutEffect(() => {
    if (!scope) return;
    const before = previous.current;
    previous.current = posts;
    if (before === null) return;
    const nextIds = new Set(posts.map(post => post.id));
    for (const pendingId of pending.current) {
      if (!nextIds.has(pendingId)) pending.current.delete(pendingId);
    }
    const element = viewport.current;
    if (!element || !viewportIsVisible(element) || !atLatest(element, reversed)) {
      for (const post of detectPaneArrivals(before, posts)) pending.current.add(post.id);
    }
    scope.put({ id, title, subtitle, count: pending.current.size, jump });
  }, [scope, id, title, subtitle, feedKey, posts, reversed, viewport, jump]);

  return {
    boundary: scope && divider?.registry === scope && divider.feedKey === feedKey ? divider.id : undefined,
    seenIfAtLatest() {
      const element = viewport.current;
      if (!scope || !pending.current.size || !element || !viewportIsVisible(element) || !atLatest(element, reversed)) return;
      pending.current.clear();
      scope.clear(id);
    },
    acknowledge() {
      if (!scope || !pending.current.size) return;
      pending.current.clear();
      scope.clear(id);
    },
  };
}
