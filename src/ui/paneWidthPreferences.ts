import { useEffect, useRef, useState } from "react";
import { STORAGE_KEY, normaliseAutoWidthGeneration } from "./layout";
import { persistUiSetting } from "./storageFailure";

const LEGACY_MODE_KEY = "mattermostDeck.autoFitPaneWidths.v1";

export function paneWidthPreferenceKeys(layoutKey: string) {
  const mode = layoutKey === STORAGE_KEY ? LEGACY_MODE_KEY : `${layoutKey}:autoFitPaneWidths`;
  return { mode, generation: `${mode}:lockGeneration` };
}

type PaneWidthPreferences = { layoutKey: string; automatic: boolean; generation?: string };

/** A width-mode change never writes pane records. A fresh generation retires all old locks. */
export function usePaneWidthPreferences(layoutKey: string | null) {
  const [stored, setStored] = useState<PaneWidthPreferences | null>(null);
  const current = stored?.layoutKey === layoutKey ? stored : null;
  const loader = useRef<{ layoutKey: string; refresh: () => Promise<void> } | null>(null);

  useEffect(() => {
    if (!layoutKey) return;
    const keys = paneWidthPreferenceKeys(layoutKey);
    const storageKeys = [keys.mode, keys.generation];
    const storage = chrome.storage;
    let disposed = false;
    let revision = 0;
    const refresh = async () => {
      const request = ++revision;
      const values = await storage.local.get(storageKeys);
      if (!disposed && request === revision) {
        setStored({ layoutKey, automatic: values[keys.mode] === true, generation: normaliseAutoWidthGeneration(values[keys.generation]) });
      }
    };
    const registered = { layoutKey, refresh };
    loader.current = registered;
    const onChange: Parameters<typeof storage.onChanged.addListener>[0] = (changes, area) => {
      if (area === "local" && storageKeys.some(key => Object.hasOwn(changes, key))) void persistUiSetting(refresh());
    };
    storage.onChanged.addListener(onChange);
    void persistUiSetting(refresh());
    return () => {
      disposed = true;
      if (loader.current === registered) loader.current = null;
      storage.onChanged.removeListener(onChange);
    };
  }, [layoutKey]);

  const save = async (automatic: boolean, locks: "keep" | "reset", extra: Record<string, unknown> = {}) => {
    if (!current || !layoutKey) throw new Error("Pane width preferences are not loaded");
    const keys = paneWidthPreferenceKeys(layoutKey);
    await chrome.storage.local.set({
      ...extra,
      [keys.mode]: automatic,
      ...(locks === "reset" ? { [keys.generation]: crypto.randomUUID() } : {}),
    });
    // Observe the committed mode before ending a preview in this tab.
    const registered = loader.current;
    if (registered?.layoutKey === layoutKey) await registered.refresh();
  };

  return { ready: current !== null, automatic: current?.automatic === true, generation: current?.generation, save };
}
