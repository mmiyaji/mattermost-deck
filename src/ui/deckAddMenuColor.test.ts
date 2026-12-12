import { describe, expect, it } from "vitest";
import { DECK_THEME_PRESET_IDS, getDeckThemePresetStyle } from "./deckThemePresets";
import { colorMixFallback, contrastRatio } from "./mattermostTheme";
import { railCssText } from "./styles";

function cssNumber(rule: RegExp) {
  const match = railCssText.match(rule);
  if (!match) throw new Error("Add menu color rule not found");
  return Number(match[1]) / 100;
}

describe("Add menu color hierarchy", () => {
  const selectedTextMix = cssNumber(/\.deck-add-menu \.deck-add-placement \[aria-pressed="true"\] \{[^}]*color: color-mix\(in srgb, var\(--deck-text\) ([\d.]+)%, var\(--deck-accent\)\)/);
  const shortcutMix = cssNumber(/\.deck-add-pane-current \{[^}]*background: color-mix\(in srgb, var\(--deck-accent\) ([\d.]+)%, var\(--deck-card\)\)/);

  it.each(DECK_THEME_PRESET_IDS)("%s keeps selected and shortcut labels readable", id => {
    const colors = getDeckThemePresetStyle(id)!;
    const accent = colors["--deck-accent"]!, text = colors["--deck-text"]!;
    const selectedText = colorMixFallback(text, accent, selectedTextMix);
    const shortcutBackground = colorMixFallback(accent, colors["--deck-card"]!, shortcutMix);
    expect(contrastRatio(selectedText, colors["--deck-accent-soft"]!)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(text, shortcutBackground)).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps the shortcut tint quieter than the selected destination", () => {
    expect(shortcutMix).toBeLessThan(.10);
  });
});
