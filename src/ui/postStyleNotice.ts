import { useEffect, useState } from "react";
import { POST_STYLE_FEATURE_NOTICE, featureNoticeDismissalWrites } from "../featureUpdateNotices";
import { persistUiSetting } from "./storageFailure";
import { loadDeckSettings, SETTINGS_KEYS } from "./settings";
import { getProfileStorageKey, loadCurrentDeckProfile, PROFILES_STORAGE_KEY } from "./profiles";

const TRIAL_KEY = "mattermostDeck.postStyleTrial.v1";

export function usePostStyleNotice() {
  const [trial, setTrial] = useState<"standard" | "compact" | null>(null);
  useEffect(() => {
    const storage = globalThis.chrome?.storage;
    if (!storage?.local) return;
    let active = true;
    let generation = 0;
    const refresh = async () => {
      const token = ++generation;
      const profile = await loadCurrentDeckProfile();
      const trialKey = getProfileStorageKey(profile.id, TRIAL_KEY);
      const values = await storage.local.get(trialKey);
      if (active && token === generation) {
        const saved = values[trialKey];
        setTrial(saved === "standard" || saved === "compact" ? saved : null);
      }
    };
    const onChange: Parameters<typeof storage.onChanged.addListener>[0] = (changes, area) => {
      if (area === "local" && Object.keys(changes).some(key => key === PROFILES_STORAGE_KEY || key.startsWith(TRIAL_KEY))) void persistUiSetting(refresh());
    };
    storage.onChanged.addListener(onChange);
    void persistUiSetting(refresh());
    return () => { active = false; storage.onChanged.removeListener(onChange); };
  }, []);
  const profileKeys = async () => {
    const { id } = await loadCurrentDeckProfile();
    return { id, styleKey: getProfileStorageKey(id, SETTINGS_KEYS.postDisplayStyle), trialKey: getProfileStorageKey(id, TRIAL_KEY) };
  };
  const toggle = async () => {
    const { id, styleKey, trialKey } = await profileKeys();
    const { postDisplayStyle } = await loadDeckSettings();
    const trialValue = (await chrome.storage.local.get(trialKey))[trialKey];
    if ((await loadCurrentDeckProfile()).id !== id) return;
    if (postDisplayStyle === "mattermost") {
      if (trialValue !== "standard" && trialValue !== "compact") return;
      await chrome.storage.local.set({ [styleKey]: trialValue, [trialKey]: null });
    } else {
      await chrome.storage.local.set({ [styleKey]: "mattermost", [trialKey]: postDisplayStyle });
    }
  };
  const dismiss = async () => {
    const { trialKey } = await profileKeys();
    await chrome.storage.local.set({ ...featureNoticeDismissalWrites(POST_STYLE_FEATURE_NOTICE), [trialKey]: null });
  };
  return { dismiss, toggle, trial };
}
