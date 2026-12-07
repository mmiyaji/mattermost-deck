import { useEffect, useState } from "react";
import { APP_VERSION } from "../version";
import { persistUiSetting } from "./storageFailure";
import { loadDeckSettings, SETTINGS_KEYS } from "./settings";
import { getProfileStorageKey, loadCurrentDeckProfile, PROFILES_STORAGE_KEY } from "./profiles";

const TRIAL_KEY = "mattermostDeck.postStyleTrial.v1";

export const RELEASE_NOTICE_STORAGE_KEY = "mattermostDeck.releaseNotice.v1";
export const POST_STYLE_NOTICE_SEEN_KEY = "mattermostDeck.postStyleNoticeSeen.v1";
export const POST_STYLE_RELEASE = "1.5.0";

export function shouldOfferPostStyleNotice(release: unknown, seen: unknown, version = APP_VERSION): boolean {
  if (version !== POST_STYLE_RELEASE || seen === version || !release || typeof release !== "object") return false;
  const { version: target, previousVersion } = release as Record<string, unknown>;
  if (target !== version || typeof previousVersion !== "string") return false;
  const previous = /^(\d+)\.(\d+)\.\d+(?:\.\d+)?$/.exec(previousVersion);
  return Boolean(previous && (Number(previous[1]) < 1 || (Number(previous[1]) === 1 && Number(previous[2]) < 5)));
}

export function usePostStyleNotice() {
  const [offer, setOffer] = useState(false);
  const [trial, setTrial] = useState<"standard" | "compact" | null>(null);
  useEffect(() => {
    const keys = [RELEASE_NOTICE_STORAGE_KEY, POST_STYLE_NOTICE_SEEN_KEY];
    const storage = globalThis.chrome?.storage;
    if (!storage?.local) return;
    let active = true;
    let generation = 0;
    const refresh = async () => {
      const token = ++generation;
      const profile = await loadCurrentDeckProfile();
      const trialKey = getProfileStorageKey(profile.id, TRIAL_KEY);
      const values = await storage.local.get([...keys, trialKey]);
      if (active && token === generation) {
        const saved = values[trialKey];
        setTrial(saved === "standard" || saved === "compact" ? saved : null);
        setOffer(shouldOfferPostStyleNotice(values[keys[0]], values[keys[1]]));
      }
    };
    const onChange: Parameters<typeof storage.onChanged.addListener>[0] = (changes, area) => {
      if (area === "local" && Object.keys(changes).some(key => keys.includes(key) || key === PROFILES_STORAGE_KEY || key.startsWith(TRIAL_KEY))) void persistUiSetting(refresh());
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
    await chrome.storage.local.set({ [POST_STYLE_NOTICE_SEEN_KEY]: APP_VERSION, [trialKey]: null });
    setOffer(false);
  };
  return { offer, dismiss, toggle, trial };
}
