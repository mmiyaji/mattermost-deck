import { useCallback, useEffect, useState } from "react";
import { STORAGE_KEY, type DeckColumn } from "./layout";
import { SAVED_VIEWS_STORAGE_KEY } from "./deckStateHooks";
import { persistUiSetting } from "./storageFailure";

const ELIGIBLE = "mattermostDeck.firstUseEligible.v1";
const PREFIX = "mattermostDeck.firstUse.v1:";

export function firstUseKeys(server: string, userId: string) {
  const scope = `${encodeURIComponent(server)}:${encodeURIComponent(userId)}`;
  return { decision: `${PREFIX}${scope}:decision`, layout: `${PREFIX}${scope}:layout` };
}

export function useFirstUse(server: string, userId: string | null, ready: boolean) {
  const [state, setState] = useState<{ scope: string; layoutKey: string; offer: boolean; failed?: boolean } | null>(null);
  const scope = ready && userId ? JSON.stringify([server, userId]) : "";
  useEffect(() => {
    let cancelled = false;
    setState(null);
    if (!scope || !userId) return () => { cancelled = true; };
    const keys = firstUseKeys(server, userId);
    void chrome.storage.local.get([ELIGIBLE, STORAGE_KEY, SAVED_VIEWS_STORAGE_KEY, keys.decision, keys.layout]).then(values => {
      if (cancelled) return;
      const legacy = values[STORAGE_KEY] !== undefined || values[SAVED_VIEWS_STORAGE_KEY] !== undefined;
      const scoped = values[keys.decision] !== undefined || values[keys.layout] !== undefined;
      const useScoped = values[ELIGIBLE] === true && (scoped || !legacy);
      setState({ scope, layoutKey: useScoped ? keys.layout : STORAGE_KEY,
        offer: useScoped && values[keys.decision] === undefined && values[keys.layout] === undefined });
    }).catch(error => { if (!cancelled) { setState({ scope, layoutKey: STORAGE_KEY, offer: false, failed: true }); void persistUiSetting(Promise.reject(error)); } });
    return () => { cancelled = true; };
  }, [scope, server, userId]);

  const decide = useCallback(async (decision: "apply" | "skip", columns?: DeckColumn[], mode?: "row" | "twoRows") => {
    if (!state || state.scope !== scope || !state.offer || !userId) return false;
    const keys = firstUseKeys(server, userId);
    const values = await chrome.storage.local.get([STORAGE_KEY, SAVED_VIEWS_STORAGE_KEY, keys.decision, keys.layout]);
    if ([STORAGE_KEY, SAVED_VIEWS_STORAGE_KEY, keys.decision, keys.layout].some(key => values[key] !== undefined)) {
      setState(current => current?.scope === scope ? { ...current, offer: false } : current);
      return false;
    }
    if (decision === "apply" && !columns?.length) return false;
    await chrome.storage.local.set({ [keys.decision]: decision, ...(decision === "apply" ? { [keys.layout]: columns, [`${keys.layout}:mode`]: mode ?? "row" } : {}) });
    setState(current => current?.scope === scope ? { ...current, offer: false } : current);
    return true;
  }, [scope, server, state, userId]);

  return { layoutKey: state?.scope === scope ? state.layoutKey : null, offer: state?.scope === scope && state.offer, failed: state?.scope === scope && !!state.failed, decide };
}
