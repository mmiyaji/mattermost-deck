import { describe, expect, it } from "vitest";
import { DECK_THEME_PRESET_IDS, getDeckThemePresetStyle } from "./deckThemePresets";
import { colorMixFallback, contrastRatio } from "./mattermostTheme";
import { railCssText } from "./styles";

function cssNumber(rule: RegExp) {
  const match = railCssText.match(rule);
  if (!match) throw new Error("Selection color rule not found");
  return Number(match[1]) / 100;
}

describe("Deck selection colors", () => {
  const inkMix = cssNumber(/--deck-selection-ink: color-mix\(in srgb, var\(--deck-text\) ([\d.]+)%, var\(--deck-selection-hue\)\)/);
  const bodyMix = cssNumber(/--deck-selection-fill: color-mix\(in srgb, var\(--deck-selection-hue\) ([\d.]+)%, var\(--deck-panel\)\)/);
  const menuMix = cssNumber(/--deck-menu-selection-fill: color-mix\(in srgb, var\(--deck-selection-hue\) ([\d.]+)%, var\(--deck-menu-surface\)\)/);
  const saveMix = cssNumber(/\.deck-save-current-set \{[^}]*background: color-mix\(in srgb, var\(--deck-selection-hue\) ([\d.]+)%, var\(--deck-menu-surface\)\)/);
  const hoverMix = cssNumber(/\[aria-pressed="true"\]:not\(:disabled\):hover \{\s*background: color-mix\(in srgb, var\(--deck-selection-hue\) ([\d.]+)%, var\(--deck-menu-surface\)\)/);
  const shortcutMix = cssNumber(/\.deck-add-pane-current \{[^}]*background: color-mix\(in srgb, var\(--deck-selection-hue\) ([\d.]+)%, var\(--deck-card\)\)/);

  it("uses the theme's button hue and keeps commands quieter than selected choices", () => {
    expect(railCssText).toContain("--deck-selection-hue: var(--deck-button-bg)");
    expect(bodyMix).toBe(menuMix);
    expect(shortcutMix).toBeLessThan(menuMix);
    expect(saveMix).toBeLessThan(menuMix);
    expect(menuMix).toBeLessThan(hoverMix);
  });

  it.each(DECK_THEME_PRESET_IDS)("%s keeps selected and quiet labels readable", id => {
    const colors = getDeckThemePresetStyle(id)!;
    const tint = colors["--deck-button-bg"]!, panel = colors["--deck-panel"]!, text = colors["--deck-text"]!;
    const selectedText = colorMixFallback(text, tint, inkMix);
    for (const mix of [bodyMix, menuMix, hoverMix]) {
      expect(contrastRatio(selectedText, colorMixFallback(tint, panel, mix))).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrastRatio(text, colorMixFallback(tint, panel, saveMix))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(text, colorMixFallback(tint, colors["--deck-card"]!, shortcutMix))).toBeGreaterThanOrEqual(4.5);
  });
});
