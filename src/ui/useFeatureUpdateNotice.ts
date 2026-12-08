import { useEffect, useState } from "react";
import {
  FEATURE_UPDATE_NOTICES, getFeatureNoticeStorageKeys, pickFeatureUpdateNotice,
} from "../featureUpdateNotices";
import { APP_VERSION } from "../version";
import { persistUiSetting } from "./storageFailure";

type CurrentNotice = (typeof FEATURE_UPDATE_NOTICES)[number];
const keys = getFeatureNoticeStorageKeys(FEATURE_UPDATE_NOTICES);

export function useFeatureUpdateNotice(isRelevant: (notice: CurrentNotice) => boolean): CurrentNotice | undefined {
  const [values, setValues] = useState<Record<string, unknown>>({});
  useEffect(() => {
    const storage = globalThis.chrome?.storage;
    if (!storage?.local) return;
    let active = true;
    let generation = 0;
    const refresh = async () => {
      const token = ++generation;
      const next = await storage.local.get(keys);
      if (active && token === generation) setValues(next);
    };
    const onChange: Parameters<typeof storage.onChanged.addListener>[0] = (changes, area) => {
      if (area === "local" && keys.some(key => Object.hasOwn(changes, key))) void persistUiSetting(refresh());
    };
    storage.onChanged.addListener(onChange);
    void persistUiSetting(refresh());
    return () => { active = false; storage.onChanged.removeListener(onChange); };
  }, []);
  const version = globalThis.chrome?.runtime?.getManifest?.().version ?? APP_VERSION;
  return pickFeatureUpdateNotice(version, values, FEATURE_UPDATE_NOTICES, isRelevant);
}
