import { APPEARANCE_KEYS, type AppearanceKey, type AppearancePatch, type DeckSettings } from "../ui/settings";

export function appearanceChanges(draft: DeckSettings, saved: DeckSettings): AppearancePatch {
  const patch: AppearancePatch = {};
  const add = <K extends AppearanceKey>(key: K) => { patch[key] = draft[key]; };
  for (const key of APPEARANCE_KEYS) {
    if (key === "columnColors" ? Object.keys(saved.columnColors).some(color =>
      draft.columnColors[color as keyof DeckSettings["columnColors"]] !== saved.columnColors[color as keyof DeckSettings["columnColors"]]
    ) : draft[key] !== saved[key]) add(key);
  }
  return patch;
}

/** Compare values, not object identity or property insertion order. */
export function hasSettingsChanges(draft: DeckSettings, saved: DeckSettings): boolean {
  return (Object.keys(saved) as (keyof DeckSettings)[]).some((key) => {
    if (key === "columnColors") {
      return (Object.keys(saved.columnColors) as (keyof DeckSettings["columnColors"])[])
        .some((color) => draft.columnColors[color] !== saved.columnColors[color]);
    }
    return draft[key] !== saved[key];
  });
}
