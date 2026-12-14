import { useLayoutEffect, useRef, useState } from "react";
import { AUTO_WIDTH_FEATURE_NOTICE, featureNoticeDismissalWrites } from "../featureUpdateNotices";
import { preservePaneScroll } from "./paneScroll";

export const autoWidthNoticeDismissal = () => featureNoticeDismissalWrites(AUTO_WIDTH_FEATURE_NOTICE);

// Only the current tab previews. The scope is lost on account/profile, topology,
// focus, Reorder mode, or drawer changes, so no other view inherits the trial.
export function useAutoWidthTrial(scope: string | null) {
  const [startedIn, setStartedIn] = useState<string | null>(null);
  const snapshot = useRef<{ scope: string; restore: () => void } | null>(null);
  const active = scope !== null && scope === startedIn;

  useLayoutEffect(() => {
    if (active) return;
    const captured = snapshot.current;
    snapshot.current = null;
    if (captured && captured.scope === scope) captured.restore();
    if (startedIn !== null) setStartedIn(null);
  }, [active, scope, startedIn]);

  const start = (viewport: HTMLElement | null) => {
    if (!scope || active) return;
    if (viewport) {
      const { scrollTop, scrollLeft } = viewport;
      const restorePanes = preservePaneScroll(viewport);
      snapshot.current = { scope, restore: () => {
        viewport.scrollTop = scrollTop;
        viewport.scrollLeft = scrollLeft;
        restorePanes();
      } };
    }
    setStartedIn(scope);
  };
  const stop = (restoreScroll = true) => {
    if (!restoreScroll && snapshot.current?.scope === scope) snapshot.current = null;
    setStartedIn(current => current === scope ? null : current);
  };
  return { active, start, stop };
}
