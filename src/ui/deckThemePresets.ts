import { pickDeckInteractionCue, type MattermostThemeStyle } from "./mattermostTheme";

// Mattermost standard colors: Preferences.THEMES (pinned public reference):
// https://github.com/mattermost/mattermost/blob/5ce5eb3a5224ac1fc42f2608db7e5f5fb4903ba4/webapp/channels/src/packages/mattermost-redux/src/constants/preferences.ts
// The accent for linked text and the foreground on colored controls are adapted for Deck.
interface Palette {
  header: string;
  headerText: string;
  panel: string;
  text: string;
  accent: string;
  mentionLink: string;
  button: string;
  badge: string;
  highlight: string;
  highlightText: string;
}

interface Preset {
  label: string;
  group: "official" | "community";
  scheme: "light" | "dark";
  palette: Palette;
}

function palette(header: string, headerText: string, panel: string, text: string, accent: string,
  button: string, badge: string, highlight: string, highlightText: string, mentionLink = accent): Palette {
  return { header, headerText, panel, text, accent, mentionLink, button, badge, highlight, highlightText };
}

export const DECK_THEME_PRESETS = {
  "mm-denim": { label: "Denim", group: "official", scheme: "light",
    palette: palette("#162545", "#ffffff", "#ffffff", "#3f4350", "#1c58d9", "#1c58d9", "#ffffff", "#ffd470", "#1b1d22", "#386fe5") },
  "mm-sapphire": { label: "Sapphire", group: "official", scheme: "light",
    palette: palette("#123582", "#ffffff", "#ffffff", "#3f4350", "#1c58d9", "#1c58d9", "#ffffff", "#7ff0f0", "#0d6e6e") },
  "mm-quartz": { label: "Quartz", group: "official", scheme: "light",
    palette: palette("#e5e7eb", "#1f2228", "#ffffff", "#3f4350", "#1c58d9", "#1c58d9", "#1c58d9", "#7ff0f0", "#0d6e6e") },
  "mm-indigo": { label: "Indigo", group: "official", scheme: "dark",
    palette: palette("#1c2740", "#ffffff", "#111827", "#dddfe4", "#81a3ef", "#4a7ce8", "#4a7ce8", "#133a91", "#a4f4f4", "#5d89ea") },
  "mm-onyx": { label: "Onyx", group: "official", scheme: "dark",
    palette: palette("#292c33", "#ffffff", "#191b1f", "#e3e4e8", "#81a3ef", "#4a7ce8", "#4b7ce7", "#0d6e6e", "#a4f4f4", "#5d89ea") },
  // Deck adaptations inspired by the original palettes, not third-party themes or runtime downloads.
  "community-dracula": { label: "Dracula", group: "community", scheme: "dark",
    palette: palette("#21222c", "#f8f8f2", "#282a36", "#f8f8f2", "#bd93f9", "#bd93f9", "#ff79c6", "#44475a", "#f1fa8c") },
  "community-one-dark": { label: "One Dark Pro", group: "community", scheme: "dark",
    palette: palette("#21252b", "#e5e9f0", "#282c34", "#d7dae0", "#61afef", "#61afef", "#c678dd", "#3b4859", "#f2ca83") },
  "community-catppuccin": { label: "Catppuccin Mocha", group: "community", scheme: "dark",
    palette: palette("#181825", "#cdd6f4", "#1e1e2e", "#cdd6f4", "#cba6f7", "#cba6f7", "#f5c2e7", "#45475a", "#f9e2af") },
  "community-github-light": { label: "GitHub Light", group: "community", scheme: "light",
    palette: palette("#f6f8fa", "#1f2328", "#ffffff", "#24292f", "#0969da", "#0969da", "#dafbe1", "#fff8c5", "#633c01") },
} as const satisfies Record<string, Preset>;

export type DeckThemePresetId = keyof typeof DECK_THEME_PRESETS;
export const DECK_THEME_PRESET_IDS = Object.keys(DECK_THEME_PRESETS) as DeckThemePresetId[];

export function isDeckThemePreset(value: unknown): value is DeckThemePresetId {
  return typeof value === "string" && Object.hasOwn(DECK_THEME_PRESETS, value);
}

function mix(front: string, back: string, weight: number): string {
  const hex = [1, 3, 5].map(i => Math.round(Number.parseInt(front.slice(i, i + 2), 16) * weight +
    Number.parseInt(back.slice(i, i + 2), 16) * (1 - weight)).toString(16).padStart(2, "0"));
  return "#" + hex.join("");
}

function luminance(hex: string): number {
  return [1, 3, 5].reduce((sum, offset, i) => {
    const value = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return sum + (value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4) * [.2126, .7152, .0722][i];
  }, 0);
}

function readable(background: string, preferred: string): string {
  const contrast = (foreground: string) => {
    const a = luminance(background), b = luminance(foreground);
    return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
  };
  if (contrast(preferred) >= 4.5) return preferred;
  return contrast("#ffffff") >= contrast("#000000") ? "#ffffff" : "#000000";
}

/** Pure and deterministic: the same tokens drive the preview and live Deck. */
export function getDeckThemePresetStyle(theme: string): MattermostThemeStyle | undefined {
  if (!isDeckThemePreset(theme)) return undefined;
  const { scheme, palette: p } = DECK_THEME_PRESETS[theme];
  return {
    colorScheme: scheme,
    "--deck-bg": p.header,
    "--deck-bg-elevated": p.header,
    "--deck-bg-soft": mix(p.headerText, p.header, .07),
    "--deck-panel": p.panel,
    "--deck-panel-2": p.panel,
    "--deck-card": mix(p.text, p.panel, .04),
    "--deck-card-soft": p.panel,
    "--deck-border": mix(p.text, p.panel, .16),
    "--deck-border-strong": mix(p.text, p.panel, .28),
    "--deck-text": p.text,
    "--deck-text-soft": mix(p.text, p.panel, .82),
    "--deck-text-faint": mix(p.text, p.panel, .79),
    "--deck-topbar-text": p.headerText,
    "--deck-topbar-text-soft": mix(p.headerText, p.header, .82),
    "--deck-accent": p.accent,
    "--deck-accent-strong": mix(p.text, p.accent, .24),
    "--deck-accent-soft": mix(p.accent, p.panel, .15),
    "--deck-accent-text": readable(p.accent, scheme === "dark" ? "#111318" : "#ffffff"),
    "--deck-button-bg": p.button,
    "--deck-interaction-cue": pickDeckInteractionCue(p.header, p.panel, [p.button, p.accent]),
    "--deck-button-text": readable(p.button, "#ffffff"),
    "--deck-badge-bg": p.badge,
    "--deck-badge-text": readable(p.badge, scheme === "light" ? p.header : p.panel),
    "--deck-mention-link": p.mentionLink,
    "--deck-highlight-bg": p.highlight,
    "--deck-highlight-text": readable(p.highlight, p.highlightText),
    "--deck-success": scheme === "dark" ? "#66d5a6" : "#14754d",
    "--deck-warn": scheme === "dark" ? "#ffcf65" : "#8d5500",
    "--deck-danger": scheme === "dark" ? "#ff9698" : "#ae3337",
  };
}
