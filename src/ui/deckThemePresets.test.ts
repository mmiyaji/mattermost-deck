import { describe, expect, it } from "vitest";
import { DECK_THEME_PRESETS, DECK_THEME_PRESET_IDS, getDeckThemePresetStyle, isDeckThemePreset } from "./deckThemePresets";
import { contrastRatio } from "./mattermostTheme";

function asRgb(hex: string): string {
  return "rgb(" + (hex.slice(1).match(/../g) ?? []).map(channel => Number.parseInt(channel, 16)).join(", ") + ")";
}

describe("Deck theme presets", () => {
  it("contains all five official presets and rejects non-preset or inherited keys", () => {
    expect(DECK_THEME_PRESET_IDS.filter(id => DECK_THEME_PRESETS[id].group === "official"))
      .toEqual(["mm-denim", "mm-sapphire", "mm-quartz", "mm-indigo", "mm-onyx"]);
    for (const id of ["mattermost", "system", "light", "dark", "constructor", "__proto__", "unknown"]) {
      expect(isDeckThemePreset(id)).toBe(false);
      expect(getDeckThemePresetStyle(id)).toBeUndefined();
    }
  });

  it.each(DECK_THEME_PRESET_IDS)("%s passes primary foreground contrast checks", theme => {
    const style = getDeckThemePresetStyle(theme)!;
    for (const bg of ["--deck-bg", "--deck-panel"] as const) {
      expect(contrastRatio(asRgb(style["--deck-interaction-cue"]!), asRgb(style[bg]!)), "interaction cue on " + bg).toBeGreaterThanOrEqual(3);
    }
    const pairs = [
      ["--deck-topbar-text", "--deck-bg"], ["--deck-topbar-text-soft", "--deck-bg-elevated"],
      ["--deck-text", "--deck-panel"], ["--deck-text-soft", "--deck-card"],
      ["--deck-text-faint", "--deck-card"], ["--deck-accent", "--deck-card"],
      ["--deck-accent-strong", "--deck-accent-soft"], ["--deck-button-text", "--deck-button-bg"],
      ["--deck-badge-text", "--deck-badge-bg"], ["--deck-highlight-text", "--deck-highlight-bg"],
    ] as const;
    for (const [foreground, background] of pairs) {
      expect(contrastRatio(asRgb(style[foreground]!), asRgb(style[background]!)), foreground + " on " + background).toBeGreaterThanOrEqual(4.5);
    }
  });
});
