import { useEffect, useRef, useState } from "react";
import { normaliseAutoWidthGeneration } from "./layout";
import { PANE_WIDTH_SETTINGS_MESSAGE, paneWidthPreferenceKeys, type PaneWidthPreferenceChange } from "../paneWidthStorage";
import { persistUiSetting } from "./storageFailure";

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
    let latest: Promise<void>;
    const refresh = () => {
      const read: Promise<void> = storage.local.get(storageKeys).then(values => {
        if (disposed) return;
        // A storage event can start a newer read during this one. Wait for it
        // before dismissing a preview instead of flashing the old manual widths.
        if (read !== latest) return latest;
        setStored({ layoutKey, automatic: values[keys.mode] === true, generation: normaliseAutoWidthGeneration(values[keys.generation]) });
      });
      latest = read;
      return read;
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

  const commit = async (change: PaneWidthPreferenceChange): Promise<boolean> => {
    if (!current || !layoutKey) throw new Error("Pane width preferences are not loaded");
    const reply = await chrome.runtime.sendMessage({ type: PANE_WIDTH_SETTINGS_MESSAGE, layoutKey, ...change });
    if (!reply?.success) throw new Error(reply?.error ?? "Could not save pane width preferences");
    // Observe the latest mode before ending a preview, even if another tab won.
    const registered = loader.current;
    if (registered?.layoutKey === layoutKey) await registered.refresh();
    return reply.changed === true;
  };
  return { ready: current !== null, automatic: current?.automatic === true, generation: current?.generation, commit };
}
