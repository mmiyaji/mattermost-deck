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

describe("View menu follows the theme's action color", () => {
  const inkMix = cssNumber(/--deck-view-selected-ink: color-mix\(in srgb, var\(--deck-text\) ([\d.]+)%, var\(--deck-view-tint\)\)/);
  const tintMixes = [...railCssText.matchAll(/background: color-mix\(in srgb, var\(--deck-view-tint\) ([\d.]+)%, var\(--deck-view-menu-surface\)\)/g)]
    .map(match => Number(match[1]) / 100);

  it("uses the button hue, with a quieter save action and a stronger selected hover", () => {
    expect(railCssText).toContain("--deck-view-tint: var(--deck-button-bg)");
    expect(tintMixes).toHaveLength(3);
    const [save, selected, selectedHover] = tintMixes;
    expect(save).toBeLessThan(selected);
    expect(selected).toBeLessThan(selectedHover);
  });

  it.each(DECK_THEME_PRESET_IDS)("%s keeps the tinted menu labels readable", id => {
    const colors = getDeckThemePresetStyle(id)!;
    const tint = colors["--deck-button-bg"]!, panel = colors["--deck-panel"]!, text = colors["--deck-text"]!;
    const selectedText = colorMixFallback(text, tint, inkMix);
    for (const [i, mix] of tintMixes.entries()) {
      const background = colorMixFallback(tint, panel, mix);
      expect(contrastRatio(i === 0 ? text : selectedText, background)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
