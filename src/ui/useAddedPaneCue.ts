import { useCallback, useEffect, useRef } from "react";

const ADD_CUE_DURATION_MS = 1400;

/** Keep add confirmation out of the layout and reuse the pane's stable portal host. */
export function useAddedPaneCue(layoutKey: string | null, drawerOpen: boolean) {
  const active = useRef<{ node: HTMLElement; timer: number } | null>(null);
  const lastId = useRef<string | null>(null);
  const clear = useCallback(() => {
    if (!active.current) return;
    window.clearTimeout(active.current.timer);
    active.current.node.removeAttribute("data-deck-pane-added");
    active.current = null;
  }, []);
  useEffect(() => () => {
    clear();
    lastId.current = null;
  }, [clear, layoutKey, drawerOpen]);

  return useCallback((node: HTMLElement, id: string) => {
    // Committing the same reorder draft can scroll its new pane again without adding it again.
    if (!drawerOpen || lastId.current === id) return;
    clear();
    lastId.current = id;
    node.setAttribute("data-deck-pane-added", "");
    active.current = { node, timer: window.setTimeout(clear, ADD_CUE_DURATION_MS) };
  }, [clear, drawerOpen]);
}
