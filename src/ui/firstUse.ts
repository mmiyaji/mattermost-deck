import { useEffect, useState } from "react";
import { createDefaultLayout, STORAGE_KEY } from "./layout";
import { SAVED_VIEWS_STORAGE_KEY } from "./deckStateHooks";
import { persistUiSetting } from "./storageFailure";

const ELIGIBLE = "mattermostDeck.firstUseEligible.v1";
const PREFIX = "mattermostDeck.firstUse.v1:";

function firstUseKeys(server: string, userId: string) {
  const scope = `${encodeURIComponent(server)}:${encodeURIComponent(userId)}`;
  // Preserve saved layouts (including empty arrays) and decisions made by earlier builds.
  return { decision: `${PREFIX}${scope}:decision`, layout: `${PREFIX}${scope}:layout` };
}

type InitialLayout = { scope: string; layoutKey: string; waitingForChannel?: boolean; failed?: boolean };

export function useInitialLayout(server: string, userId: string | null, ready: boolean, teamId?: string, channelId?: string) {
  const [state, setState] = useState<InitialLayout | null>(null);
  const scope = ready && userId ? JSON.stringify([server, userId]) : "";
  const current = state?.scope === scope ? state : null;

  useEffect(() => {
    if (!scope || !userId || (current && (!current.waitingForChannel || !channelId))) return;
    let cancelled = false;
    const keys = firstUseKeys(server, userId);
    const resolve = async () => {
      if (cancelled) return;
      const values = await chrome.storage.local.get([ELIGIBLE, STORAGE_KEY, SAVED_VIEWS_STORAGE_KEY, keys.decision, keys.layout]);
      if (cancelled) return;
      const legacy = values[STORAGE_KEY] !== undefined || values[SAVED_VIEWS_STORAGE_KEY] !== undefined;
      const scoped = values[keys.decision] !== undefined || values[keys.layout] !== undefined;
      const useScoped = values[ELIGIBLE] === true && (scoped || !legacy);
      if (!useScoped || scoped) {
        setState({ scope, layoutKey: useScoped ? keys.layout : STORAGE_KEY });
        return;
      }
      if (!channelId) {
        // The app may open outside a channel. Don't pick an arbitrary one or consume first use.
        setState({ scope, layoutKey: keys.layout, waitingForChannel: true });
        return;
      }
      const [mentions, watch] = createDefaultLayout();
      await chrome.storage.local.set({
        [keys.layout]: [mentions, { ...watch, type: teamId ? "channelWatch" : "dmWatch", teamId, channelId }],
      });
      if (!cancelled) setState({ scope, layoutKey: keys.layout });
    };
    // Two newly opened tabs must not overwrite each other's initial channel selection.
    const task = navigator.locks ? navigator.locks.request(keys.layout, resolve) : resolve();
    void task.catch(error => {
      if (!cancelled) {
        setState({ scope, layoutKey: STORAGE_KEY, failed: true });
        void persistUiSetting(Promise.reject(error));
      }
    });
    return () => { cancelled = true; };
  }, [scope, server, userId, teamId, channelId, current]);

  return { layoutKey: current?.layoutKey ?? null, failed: !!current?.failed, waitingForChannel: !!current?.waitingForChannel };
}
