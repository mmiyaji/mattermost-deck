import { compactPostLineCss } from "./compactPostLineStyles";
import { diagnosticsPaneBodyCss } from "./diagnosticsPaneBodyStyles";
import { postCodeBlockCss } from "./postCodeBlockStyles";
import { postMarkdownStyles } from "./postMarkdownStyles";
import { mentionPaneEmptyCss } from "./mentionPaneEmptyStyles";
import { tooltipCss } from "./tooltipCss";
import { DEFAULT_DECK_PANE_GAP, MIN_PREFERRED_COLUMN_WIDTH } from "./columnWidth";
import { deckBaseDarkTokens, deckBaseLightTokens } from "./deckBaseThemeCss";
import { MAX_DECK_ROWS } from "./layout";

// Preview the destination with CSS, without scrolling or rerendering the pane tree.
// Pointer, then keyboard focus, then the selected chip each get a single outline.
// Scope :has() to the topbar: watching the whole shell makes every rich-post
// measurement pay for chip matching. Notices can sit between these siblings.
const addPlacementButton = ".deck-add-placement-chips button:not(:disabled)";
const addPlacementPreview = Array.from({ length: MAX_DECK_ROWS }, (_, row) => {
  const target = `${addPlacementButton}[data-add-target-row="${row}"]`;
  const pane = `[data-deck-add-preview-row="${row}"]`;
  return [
    `.deck-topbar:has(${target}:hover) ~ .deck-scroll-wrap ${pane}`,
    `.deck-topbar:not(:has(${addPlacementButton}:hover)):has(${target}:focus-visible) ~ .deck-scroll-wrap ${pane}`,
    `.deck-topbar:not(:has(${addPlacementButton}:hover, ${addPlacementButton}:focus-visible)):has(${target}[aria-pressed="true"]) ~ .deck-scroll-wrap ${pane}`,
  ].join(",\n");
}).join(",\n");

export const railCssText = `
  :host {
    color-scheme: dark;
  }

  :host {
    ${deckBaseDarkTokens}
  }

  * {
    box-sizing: border-box;
  }

  .deck-hidden-file-input {
    display: none;
  }

  .deck-sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  .deck-shell {
    /* Keep selection tied to the primary button hue. The readability-picked
       accent can be a neutral fallback and still drives unrelated cues. */
    --deck-selection-hue: var(--deck-button-bg);
    --deck-selection-fill: color-mix(in srgb, var(--deck-selection-hue) 14%, var(--deck-panel));
    --deck-selection-border: color-mix(in srgb, var(--deck-selection-hue) 42%, var(--deck-border));
    --deck-selection-ink: color-mix(in srgb, var(--deck-text) 82%, var(--deck-selection-hue));
    display: flex;
    flex-direction: column;
    gap: 0;
    height: 100vh;
    padding: 0;
    background: var(--deck-bg);
    border-left: 1px solid var(--deck-shell-divider, var(--deck-border));
    font-family: "Segoe UI", "Noto Sans JP", sans-serif;
    color: var(--deck-text);
    position: relative;
    overflow: hidden;
  }

  :is(.deck-shell, .deck-resizer)[data-theme="light"] {
    ${deckBaseLightTokens}
  }
  .deck-shell[data-theme="light"] {
    --deck-pane-control-scheme: light;
    background: var(--deck-bg);
    color: var(--deck-text);
    border-left-color: var(--deck-border);
  }

  /* Let the Mattermost rail surfaces meet without a rule. Keep the border boxes
     for stable header/rail geometry; the resize handle remains independent. */
  .deck-shell:is([data-theme="preset"], [data-theme="mattermost"]) {
    --deck-shell-divider: transparent;
  }
  .deck-shell--collapsed {
    border-left-color: var(--deck-shell-divider, var(--deck-border-strong));
  }

  .deck-topbar {
    --deck-topbar-action-height: 36px;
    /* A newly mounted or scrollable workspace must not shrink the header. */
    flex: none;
    position: relative;
    /* Header popovers sit above the isolated pane scroller and update banner. */
    z-index: 1;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
    padding: 8px 12px 3px 54px;
    border-bottom: 1px solid var(--deck-shell-divider, var(--deck-border));
    background: var(--deck-bg-elevated);
    min-height: 49px;
  }

  .deck-connection-notice:not([data-status]) {
    position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%);
  }
  .deck-connection-notice[data-status] {
    flex: none; min-height: 29px; display: flex; align-items: center; justify-content: center; gap: 7px;
    padding: 5px 10px; border-block-end: 1px solid color-mix(in srgb, var(--deck-warn) 28%, var(--deck-border));
    color: var(--deck-text); background: color-mix(in srgb, var(--deck-warn) 17%, var(--deck-panel));
    font-size: calc(12px * var(--deck-font-scale)); line-height: 1.4; overflow-wrap: anywhere;
  }
  .deck-connection-notice-copy { display: flex; align-items: center; gap: 7px; min-width: 0; }
  .deck-connection-notice-copy > svg { width: 14px; height: 14px; flex: 0 0 auto; }
  .deck-connection-notice-retry {
    flex: none; max-inline-size: 48%; min-height: 24px; padding: 2px 8px; font: inherit; font-weight: 600;
    border: 1px solid color-mix(in srgb, var(--deck-text) 35%, transparent); border-radius: 5px;
    background: transparent; color: inherit; cursor: pointer; overflow-wrap: anywhere;
  }
  .deck-connection-notice-retry:hover:not(:disabled) { background: color-mix(in srgb, var(--deck-text) 9%, transparent); }
  .deck-connection-notice-retry:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
  .deck-connection-notice-retry:disabled { opacity: .55; cursor: default; }
  @media (pointer: coarse) { .deck-connection-notice-retry { min-height: 44px; } }

  .deck-topbar--compact {
    gap: 10px;
    padding-right: 12px;
  }

  .deck-topbar--collapsed {
    gap: 10px;
  }

  .deck-shell[data-theme="light"] .deck-topbar {
    background: var(--deck-bg-elevated);
    border-bottom-color: var(--deck-border);
  }

  .deck-collapsed-banner {
    writing-mode: vertical-rl;
    transform: rotate(180deg);
    color: inherit;
    font-size: 12px;
    letter-spacing: 0.18em;
    text-transform: uppercase;
  }

  .deck-topbar-copy {
    min-width: 0;
  }

  .deck-topbar-copy h1,
  .deck-topbar--compact .deck-topbar-copy h1 {
    display: inline-flex;
    align-items: baseline;
    gap: 8px;
    font-size: calc(16px * var(--deck-font-scale));
    line-height: 1.1;
  }

  .deck-topbar-copy h1 { max-width: 100%; white-space: nowrap; }
  .deck-topbar-copy h1 > span:first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .deck-topbar-copy .deck-meta { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

  .deck-version {
    flex: none;
    white-space: nowrap;
    font-size: calc(11px * var(--deck-font-scale));
    font-weight: 500;
    color: var(--deck-topbar-text-soft);
    opacity: 1;
    letter-spacing: 0.02em;
  }

  .deck-shell[data-theme="light"] .deck-version {
    color: var(--deck-text-soft);
  }

  .deck-topbar-actions {
    --deck-topbar-icon-size: 16px;
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .deck-actions-wrap {
    display: block;
  }

  .deck-add-wrap {
    position: relative;
    flex: none;
  }

  /*
   * Header labels vary widely by language, so let the Views and Add buttons
   * give up width before the trailing actions button is pushed out of the
   * rail. The actions button stays a fixed size and must remain reachable.
   */
  .deck-topbar-actions .deck-add-wrap:not(.deck-actions-wrap) {
    flex: 0 1 auto;
    min-width: 36px;
  }

  .deck-topbar-actions .deck-add-wrap:not(.deck-actions-wrap) > .deck-topbar-button {
    width: 100%;
  }

  .deck-topbar-actions .deck-actions-wrap {
    flex: none;
  }

  .deck-topbar-actions .deck-status-badge,
  .deck-topbar-button {
    min-width: 0;
  }

  .deck-views-wrap .deck-topbar-button[data-views-auto-width] > svg { color: var(--deck-selection-hue); }

  .deck-topbar-button .deck-button-label {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .deck-add-menu {
    --deck-menu-surface: var(--deck-popup-bg, var(--deck-panel));
    --deck-menu-selection-fill: color-mix(in srgb, var(--deck-selection-hue) 14%, var(--deck-menu-surface));
    position: absolute;
    top: calc(100% + 8px);
    right: 0;
    min-width: 260px;
    max-width: 320px;
    max-height: min(70vh, 560px);
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 8px;
    border-radius: 10px;
    background: var(--deck-popup-bg, var(--deck-panel));
    border: 1px solid var(--deck-border-strong);
    box-shadow: var(--deck-shadow);
    display: flex;
    flex-direction: column;
    gap: 6px;
    z-index: 5;
  }

  .deck-add-menu--compact {
    min-width: 240px;
  }

  .deck-add-menu--views,
  .deck-add-wrap > .deck-add-menu:not(.deck-add-menu--compact) {
    width: 320px;
    min-width: 320px;
  }

  .deck-add-menu--tail {
    position: absolute;
    z-index: 8;
    box-sizing: border-box;
    width: min(320px, calc(100% - 24px));
    min-width: 0;
    max-width: calc(100% - 24px);
  }


  .deck-views-wrap > button, .deck-actions-wrap > button { position: relative; }
  .deck-pane-arrivals-badge {
    position: absolute; inset-block-start: -7px; inset-inline-end: -3px;
    display: grid; place-items: center; min-width: 16px; height: 16px;
    padding-inline: 3px; border: 1px solid var(--deck-panel);
    border-radius: 999px; background: #235cc9; color: #fff;
    font-size: 10px; line-height: 1; font-weight: 700; pointer-events: none;
  }
  .deck-pane-arrivals { border-bottom: 1px solid var(--deck-border); padding-bottom: 6px; }
  .deck-pane-arrivals .deck-pane-arrival-target {
    display: flex; align-items: center; gap: 8px; min-height: 40px; width: 100%;
  }
  .deck-pane-arrival-target .deck-pane-arrival-name {
    display: flex; flex: 1; min-width: 0; flex-direction: column; gap: 1px;
  }
  .deck-pane-arrival-name > :is(strong, small) {
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .deck-pane-arrival-name small { color: var(--deck-text-soft); }
  .deck-pane-arrival-count {
    max-width: 45%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    border-radius: 5px; padding: 1px 5px; color: var(--deck-accent);
    background: color-mix(in srgb, var(--deck-accent) 12%, var(--deck-panel));
    font-size: calc(10px * var(--deck-font-scale));
  }
  [data-deck-arrival-revealed] .deck-column { outline: 2px solid var(--deck-accent); outline-offset: -2px; }
  .deck-pane-frame[data-deck-pane-added] > .deck-column { outline: 2px solid var(--deck-interaction-cue); outline-offset: -2px; }

  .deck-add-menu-title {
    padding: 4px 6px 2px;
    font-size: calc(11px * var(--deck-font-scale));
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--deck-text-faint);
  }

  .deck-add-menu-title--secondary {
    margin-top: 4px;
    border-top: 1px solid var(--deck-border);
    padding-top: 8px;
  }

  .deck-add-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    width: 100%;
    padding: 10px 12px;
    border: 1px solid var(--deck-border);
    border-radius: 8px;
    background: var(--deck-card);
    color: var(--deck-text);
    cursor: pointer;
    text-align: left;
  }

  .deck-view-menu-icon, .deck-layout-action > svg {
    flex: 0 0 16px;
  }

  .deck-add-item:has(> .deck-view-menu-icon), .deck-add-item.deck-layout-action {
    gap: 8px;
  }

  .deck-add-item:is(.deck-layout-action, .deck-save-current-set) {
    justify-content: flex-start;
  }

  .deck-add-menu .deck-menu-row.deck-saved-set-row {
    align-items: center;
  }

  .deck-add-menu .deck-save-current-set {
    background: color-mix(in srgb, var(--deck-selection-hue) 7%, var(--deck-menu-surface));
    border-color: color-mix(in srgb, var(--deck-selection-hue) 24%, var(--deck-border));
    font-weight: 600;
  }

  .deck-add-menu :is(.deck-layout-action, .deck-save-current-set, .deck-saved-set-load, .deck-saved-set-remove) {
    transition: background-color 120ms ease, border-color 120ms ease;
  }

  .deck-add-menu :is(.deck-layout-action, .deck-save-current-set, .deck-saved-set-load, .deck-saved-set-remove):hover:not(:disabled) {
    background: color-mix(in srgb, var(--deck-text) 9%, var(--deck-panel));
    border-color: var(--deck-border-strong);
  }

  .deck-add-menu :is(.deck-layout-action, .deck-save-current-set, .deck-saved-set-load, .deck-saved-set-remove):active:not(:disabled) {
    background: color-mix(in srgb, var(--deck-text) 15%, var(--deck-panel));
  }

  .deck-add-menu :is(.deck-layout-action, .deck-save-current-set, .deck-saved-set-load, .deck-saved-set-remove):focus-visible {
    outline: 2px solid var(--deck-accent);
    outline-offset: -2px;
  }

  .deck-add-item--secondary {
    background: var(--deck-panel);
  }

  :is(.deck-add-menu--views, .deck-add-menu--compact) > .deck-add-menu-title {
    padding-inline: 12px;
  }


  .deck-add-menu--header-add { max-height: min(76vh, 680px); }
  .deck-add-menu .deck-add-location-title { padding: 4px 6px 1px; letter-spacing: normal; text-transform: none; color: var(--deck-text-soft); }
  .deck-add-menu .deck-add-placement { flex: none; min-inline-size: 0; display: grid; gap: 5px; padding-block: 2px; }
  .deck-add-menu .deck-add-placement-label {
    padding: 0 6px; color: var(--deck-text-soft); letter-spacing: normal; text-transform: none;
  }
  .deck-add-placement-chips, .deck-add-placement-existing {
    display: flex; align-items: flex-start; flex-wrap: wrap; gap: 4px; min-inline-size: 0;
  }
  .deck-add-placement-existing { max-inline-size: 100%; }
  .deck-add-menu .deck-add-placement-chips .deck-add-item {
    width: auto; max-inline-size: 100%; min-block-size: 30px; justify-content: center; gap: 4px;
    padding: 3px 7px; font-size: calc(12px * var(--deck-font-scale)); line-height: 1.35;
    text-align: center; overflow-wrap: anywhere;
  }
  .deck-add-menu .deck-add-placement-chips .deck-add-item > span { min-inline-size: 0; }
  .deck-add-menu .deck-add-placement-chips .deck-add-item > svg {
    inline-size: 11px; block-size: 11px; flex: 0 0 11px;
  }
  .deck-add-placement .deck-add-item:disabled { opacity: .5; cursor: not-allowed; }
  :is(${addPlacementPreview}) > .deck-pane-frame > .deck-column,
  :is(${addPlacementPreview}):not(:has(> .deck-pane-frame)) {
    outline: 2px solid var(--deck-interaction-cue); outline-offset: -2px;
  }
  .deck-add-menu .deck-add-placement [aria-pressed="true"] {
    color: var(--deck-selection-ink); background: var(--deck-menu-selection-fill);
    border-color: var(--deck-selection-border);
    font-weight: 600;
  }
  .deck-add-menu .deck-add-placement button:focus-visible {
    outline: 2px solid var(--deck-accent); outline-offset: -2px;
  }
  .deck-add-menu .deck-more-menu-heading {
    display: flex; justify-content: space-between; align-items: center; gap: 8px;
    letter-spacing: normal; text-transform: none; color: var(--deck-text-soft);
  }
  .deck-more-menu-status {
    max-width: 72%; border-radius: 4px; padding: 2px 6px;
    color: var(--deck-text-soft); background: var(--deck-card);
    font-size: calc(10px * var(--deck-font-scale)); overflow-wrap: anywhere;
  }
  .deck-add-item.deck-recent-channel { flex-direction: row; align-items: center; gap: 8px; }
  .deck-recent-channel .deck-recent-channel-label { min-width: 0; display: grid; gap: 2px; }
  .deck-recent-channel-label > span { font-weight: 600; }
  .deck-recent-channel:focus-visible { outline: 2px solid var(--deck-accent); outline-offset: -2px; }

  .deck-menu-label {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .deck-add-pane-item .deck-title-type-glyph {
    display: inline-grid; place-items: center; inline-size: 14px; flex: 0 0 14px;
  }
  .deck-add-pane-item .deck-menu-label > span:last-child { min-width: 0; overflow-wrap: anywhere; }
  .deck-add-pane-item:hover { background: color-mix(in srgb, var(--deck-text) 9%, var(--deck-panel)); }
  .deck-add-pane-item:focus-visible { outline: 2px solid var(--deck-accent); outline-offset: -2px; }
  .deck-add-pane-current {
    /* A shortcut, not another selected state: keep the icon and border distinct. */
    background: color-mix(in srgb, var(--deck-selection-hue) 6.5%, var(--deck-card));
    border-color: color-mix(in srgb, var(--deck-selection-hue) 29%, var(--deck-border));
    font-weight: 600;
  }
  .deck-add-pane-current .deck-menu-label { max-inline-size: 100%; }
  .deck-add-pane-current .deck-menu-label > span:last-child {
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: start;
  }
  .deck-add-pane-current:hover { background: color-mix(in srgb, var(--deck-selection-hue) 15%, var(--deck-card)); }
  .deck-current-channel-icon { color: var(--deck-selection-ink); }

  .deck-add-item--recent {
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
  }

  .deck-add-item--recent span {
    display: block;
    width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .deck-add-item--recent small {
    width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--deck-text-faint);
  }

  .deck-stack--empty-actions .deck-add-item {
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
  }

  .deck-stack--empty-actions .deck-add-item small {
    color: var(--deck-text-faint);
  }

  .deck-type-icon {
    width: 14px;
    height: 14px;
    stroke: currentColor;
    stroke-width: 1.5;
    fill: none;
    stroke-linecap: round;
    stroke-linejoin: round;
    flex: none;
  }

  .deck-type-glyph {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    font-size: 13px;
    font-weight: 700;
    line-height: 1;
    flex: none;
  }

  .deck-connection { display: inline-flex; flex: none; min-width: 0; }
  .deck-status-badge {
    --deck-status-hover-strength: 8%;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    min-width: 36px;
    min-height: 36px;
    padding: 0 8px;
    border-radius: 6px;
    font: inherit;
    font-size: calc(12px * var(--deck-font-scale));
    border: 0;
    background: transparent;
    color: var(--deck-topbar-text);
    cursor: pointer;
    white-space: nowrap;
  }
  .deck-topbar-actions .deck-status-badge { min-width: 36px; }
  .deck-status-badge--healthy, .deck-status-badge--pending { width: 36px; padding: 0; }
  .deck-status-badge-copy { overflow: hidden; text-overflow: ellipsis; }
  .deck-status-badge:focus-visible { outline: 2px solid var(--deck-topbar-text); outline-offset: 2px; }
  .deck-status-badge:hover { background: color-mix(in srgb, var(--deck-topbar-text) var(--deck-status-hover-strength), transparent); }
  .deck-health-status-icon {
    display: block;
    width: 20px;
    height: 20px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
    flex: none;
  }

  .deck-health-status-icon--healthy {
    width: 22px;
    height: 22px;
    color: var(--deck-health-icon-readable, var(--deck-topbar-text));
  }
  @media (forced-colors: active) {
    .deck-health-status-icon--healthy { color: ButtonText; }
  }
  .deck-health-status-icon--degraded { color: color-mix(in srgb, var(--deck-warn) 49%, var(--deck-topbar-text)); }
  .deck-health-status-icon--error { color: color-mix(in srgb, var(--deck-danger) 49%, var(--deck-topbar-text)); }
  .deck-health-status-icon--pending { color: var(--deck-topbar-text-soft); }

  .deck-connection-tooltip {
    position: absolute;
    top: calc(100% - 2px);
    right: 12px;
    z-index: 12;
    display: grid;
    gap: 4px;
    width: max-content;
    max-width: calc(100% - 24px);
  }
  .deck-connection-tooltip span { color: var(--deck-text); }
  .deck-topbar:not(.deck-topbar--collapsed) .deck-connection { position: relative; }
  .deck-topbar:not(.deck-topbar--collapsed) .deck-connection-tooltip { top: 100%; right: 0; max-width: 230px; }

  .deck-topbar h1,
  .deck-column-header h2,
  .deck-column-header p,
  .deck-eyebrow,
  .deck-meta,
  .deck-card p {
    margin: 0;
  }

  .deck-topbar h1 {
    color: var(--deck-topbar-text);
  }

  .deck-shell[data-theme="light"] .deck-topbar h1,
  .deck-shell[data-theme="light"] .deck-column-header h2,
  .deck-shell[data-theme="light"] .deck-card,
  .deck-shell[data-theme="light"] .deck-log-text {
    color: var(--deck-text);
  }

  .deck-eyebrow {
    font-size: calc(11px * var(--deck-font-scale));
    text-transform: uppercase;
    letter-spacing: 0.16em;
    color: var(--deck-text-faint);
    display: none;
  }

  .deck-button,
  .deck-icon-button,
  .deck-select {
    border: 0;
    border-radius: 999px;
  }

  .deck-button,
  .deck-icon-button {
    background: var(--deck-accent);
    color: white;
    cursor: pointer;
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.12);
  }

  .deck-button {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 10px 16px;
    font-weight: 600;
    border-radius: 4px;
    background: var(--deck-button-bg);
    color: var(--deck-button-text);
    box-shadow: none;
  }

  .deck-watch-current-section {
    display: grid;
    justify-items: start;
    gap: 6px;
    flex: none;
    min-width: 0;
    padding: 1px 2px 4px;
  }

  .deck-watch-current-target {
    color: var(--deck-text-soft);
    font-size: calc(12px * var(--deck-font-scale));
    overflow-wrap: anywhere;
  }

  .deck-watch-current {
    min-height: 36px;
    min-width: 0;
    max-width: 100%;
    padding: 6px 11px;
    border: 1px solid color-mix(in srgb, var(--deck-button-bg) 80%, var(--deck-button-text));
    border-radius: 6px;
    font: inherit;
    font-size: calc(13px * var(--deck-font-scale));
    font-weight: 600;
    line-height: 1.35;
    text-align: start;
    overflow-wrap: anywhere;
    box-shadow: 0 1px 2px color-mix(in srgb, var(--deck-text) 24%, transparent);
  }

  .deck-watch-current .deck-arrow-icon {
    flex: none;
  }

  .deck-watch-current:hover {
    background: color-mix(in srgb, var(--deck-button-bg) 89%, var(--deck-button-text));
  }

  .deck-watch-current:active {
    transform: translateY(1px);
    box-shadow: none;
  }

  .deck-watch-current:focus-visible {
    outline: 2px solid var(--deck-text);
    outline-offset: 2px;
  }

  .deck-button--secondary {
    background: var(--deck-panel);
    color: var(--deck-text);
    border: 1px solid var(--deck-border);
    box-shadow: none;
  }

  .deck-button-label {
    white-space: nowrap;
  }

  .deck-topbar-button {
    height: var(--deck-topbar-action-height, 36px);
    padding: 0 8px;
    gap: 8px;
    font-size: calc(12px * var(--deck-font-scale));
  }

  .deck-topbar--collapsed .deck-topbar-actions {
    flex: 0 0 auto;
    gap: 4px;
  }

  .deck-topbar--collapsed {
    position: relative;
  }

  .deck-topbar--collapsed :is(.deck-actions-wrap, [data-auto-pane-add]) {
    position: static;
  }

  .deck-topbar--collapsed :is(.deck-actions-wrap > .deck-add-menu--compact, [data-auto-pane-add] > .deck-add-menu--header-add) {
    top: calc(100% + 8px);
    right: 12px;
    width: min(320px, calc(100% - 24px));
    min-width: 0;
    max-width: calc(100% - 24px);
  }

  .deck-topbar--collapsed .deck-topbar-copy {
    flex: 1 1 0;
    overflow: hidden;
  }

  .deck-topbar--collapsed .deck-topbar-copy h1 {
    display: flex;
    min-width: 0;
    max-width: 100%;
    overflow: hidden;
    white-space: nowrap;
  }

  .deck-topbar--collapsed .deck-topbar-copy h1 > span:first-child {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .deck-topbar--collapsed .deck-version {
    font-size: calc(10px * var(--deck-font-scale));
  }

  .deck-status-badge--compact { max-width: 104px; padding-inline: 5px; }
  .deck-status-badge--compact:is(.deck-status-badge--healthy, .deck-status-badge--pending) { padding: 0; }

  .deck-topbar--collapsed .deck-topbar-actions .deck-add-wrap:not(.deck-actions-wrap) {
    flex: 0 0 36px;
    width: 36px;
  }

  .deck-topbar--collapsed .deck-topbar-button {
    width: 36px;
    min-width: 36px;
    padding: 0;
    gap: 0;
    justify-content: center;
  }

  .deck-topbar--collapsed .deck-topbar-button .deck-button-label {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  .deck-plus-icon {
    width: 12px;
    height: 12px;
    stroke: currentColor;
    stroke-width: 1.8;
    fill: none;
    stroke-linecap: round;
  }

  .deck-views-icon {
    width: 14px;
    height: 14px;
    stroke: currentColor;
    stroke-width: 1.4;
    fill: none;
  }

  .deck-button:disabled,
  .deck-icon-button:disabled,
  .deck-select:disabled {
    opacity: 0.55;
    cursor: default;
  }

  .deck-icon-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 36px;
    height: 36px;
    padding: 0 10px;
    line-height: 1;
  }

  .deck-icon-button > svg,
  .deck-topbar-button > svg,
  .deck-drawer-toggle > svg,
  .deck-column-add-button > svg {
    display: block;
    flex: none;
  }

  .deck-chevron {
    width: 12px;
    height: 12px;
    stroke: currentColor;
    stroke-width: 1.7;
    fill: none;
    stroke-linecap: round;
    stroke-linejoin: round;
    transform: rotate(90deg);
    transition: transform 140ms ease;
  }

  .deck-chevron--expanded {
    transform: rotate(-90deg);
  }

  .deck-close-icon {
    width: 12px;
    height: 12px;
    stroke: currentColor;
    stroke-width: 1.7;
    fill: none;
    stroke-linecap: round;
  }

  .deck-arrow-icon {
    width: 12px;
    height: 12px;
    stroke: currentColor;
    stroke-width: 1.7;
    fill: none;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .deck-arrow-icon--left {
    transform: rotate(180deg);
    transform-origin: 50% 50%;
  }

  .deck-settings-icon {
    width: 16px;
    height: 16px;
    stroke: currentColor;
    stroke-width: 1.4;
    fill: none;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .deck-menu-inline-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 16px;
    height: 16px;
    flex: none;
  }

  .deck-hamburger-icon {
    width: 16px;
    height: 16px;
    stroke: currentColor;
    stroke-width: 1.6;
    fill: none;
    stroke-linecap: round;
  }

  .deck-refresh-icon {
    width: 14px;
    height: 14px;
    stroke: currentColor;
    stroke-width: 1.5;
    fill: none;
    stroke-linecap: round;
    stroke-linejoin: round;
    flex: none;
  }

  .deck-refresh-icon--spinning {
    animation: deck-spin 0.9s linear infinite;
  }

  .deck-drawer-icon {
    width: 12px;
    height: 12px;
    stroke: currentColor;
    stroke-width: 1.7;
    fill: none;
    stroke-linecap: round;
    stroke-linejoin: round;
    transform: rotate(180deg);
    transform-origin: 50% 50%;
  }

  .deck-drawer-icon--open {
    transform: none;
  }

  .deck-icon-button--ghost {
    background: rgba(255, 255, 255, 0.08);
    color: var(--deck-topbar-text);
    box-shadow: none;
    border: 1px solid var(--deck-border);
  }

  .deck-topbar-actions .deck-actions-button {
    width: var(--deck-topbar-action-height);
    min-width: var(--deck-topbar-action-height);
    height: var(--deck-topbar-action-height);
    padding: 0;
    color: var(--deck-text);
    background: var(--deck-panel);
  }

  /* Give each action the same centered icon slot. The plus needs a small
     optical inset to match the visible strokes of Views and More. */
  .deck-topbar-actions :is(.deck-topbar-button, .deck-actions-button) > svg {
    width: var(--deck-topbar-icon-size);
    height: var(--deck-topbar-icon-size);
  }
  .deck-topbar-actions .deck-topbar-button > .deck-plus-icon { padding: 1px; }

  .deck-topbar-actions :is(.deck-topbar-button.deck-button--secondary, .deck-actions-button):hover:not(:disabled, [aria-expanded="true"]) {
    background: color-mix(in srgb, var(--deck-text) 10%, var(--deck-panel));
  }
  .deck-topbar-actions :is(.deck-topbar-button.deck-button--secondary, .deck-actions-button)[aria-expanded="true"] {
    background: var(--deck-selection-fill); border-color: var(--deck-selection-border);
  }

  .deck-topbar-actions :is(.deck-topbar-button, .deck-actions-button):focus-visible {
    outline: 2px solid var(--deck-accent);
    outline-offset: 2px;
  }

  .deck-shell:is([data-theme="mattermost"], [data-theme="preset"]) .deck-topbar-actions :is(.deck-topbar-button, .deck-actions-button):focus-visible {
    outline-color: var(--deck-topbar-text);
  }

  /* Pane-area and floating-menu buttons sit over the center-channel background,
     so use --deck-text (center-channel text color) instead of --deck-topbar-text
     (sidebar text color, which is white in many Mattermost themes). */
  .deck-column .deck-icon-button--ghost,
  .deck-add-menu .deck-icon-button--ghost {
    color: var(--deck-text);
    background: color-mix(in srgb, var(--deck-text) 5%, transparent);
  }

  .deck-add-menu .deck-saved-set-remove {
    flex: 0 0 36px;
    width: 36px;
    height: 36px;
    min-width: 36px;
    padding: 0;
    border-color: transparent;
    background: transparent;
  }

  .deck-save-set-label {
    min-width: 0;
    flex: 1;
    overflow-wrap: anywhere;
  }

  .deck-saved-set-info {
    display: inline-flex;
    flex: none;
  }

  .deck-icon-button--active {
    background: var(--deck-selection-fill);
    color: var(--deck-selection-ink);
    border-color: var(--deck-selection-border);
  }

  .deck-icon-button--plain {
    background: transparent;
    color: var(--deck-topbar-text);
    box-shadow: none;
    border: 0;
  }

  .deck-meta {
    margin-top: 2px;
    font-size: calc(11px * var(--deck-font-scale));
    line-height: 1.15;
    color: var(--deck-topbar-text-soft);
  }

  .deck-meta--compact {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .deck-shell[data-theme="light"] .deck-meta,
  .deck-shell[data-theme="light"] .deck-column-header p,
  .deck-shell[data-theme="light"] .deck-log-time,
  .deck-shell[data-theme="light"] .deck-settings-copy p,
  .deck-shell[data-theme="light"] .deck-field {
    color: var(--deck-text-soft);
  }

  .deck-status-inline {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    max-width: 180px;
    padding: 8px 10px;
    border-radius: 999px;
    background: var(--deck-bg-soft);
    border: 1px solid var(--deck-border);
    font-size: calc(12px * var(--deck-font-scale));
    color: var(--deck-text-soft);
  }

  .deck-status-inline span:last-child {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .deck-status-inline--hidden {
    display: none;
  }

  .deck-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--deck-success);
    flex: none;
  }

  .deck-scroll-wrap {
    /* Keep pane resize handles below menus outside the scrolling content. */
    isolation: isolate;
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-height: 0;
    overflow-x: auto;
    overflow-y: hidden;
    --deck-pane-gap: ${DEFAULT_DECK_PANE_GAP}px;
    padding: var(--deck-pane-gap);
    scrollbar-color: rgba(143, 164, 193, 0.45) transparent;
  }

  .deck-settings-panel {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    margin: 0 0 12px;
    padding: 12px 14px;
    border-radius: 12px;
    background: var(--deck-panel);
    border: 1px solid var(--deck-border);
  }

  .deck-settings-copy {
    min-width: 0;
  }

  .deck-settings-copy strong,
  .deck-settings-copy p {
    margin: 0;
  }

  .deck-settings-copy p {
    margin-top: 4px;
    font-size: 12px;
    color: #88a6cf;
  }

  .deck-settings-controls {
    display: flex;
    align-items: end;
    gap: 10px;
    flex-wrap: wrap;
    flex: none;
  }

  .deck-log-panel {
    margin: 0 0 12px;
    padding: 10px 12px;
    border-radius: 12px;
    background: var(--deck-panel);
    border: 1px solid var(--deck-border);
    color: var(--deck-text);
  }

  .deck-shell[data-theme="light"] .deck-log-panel,
  .deck-shell[data-theme="light"] .deck-settings-panel {
    background: var(--deck-panel);
    border-color: var(--deck-border);
  }

  .deck-log-title {
    font-size: 11px;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--deck-text-faint);
    margin-bottom: 8px;
  }

  .deck-log-list {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .deck-log-entry {
    display: flex;
    gap: 10px;
    font-size: 12px;
    line-height: 1.4;
    min-width: 0;
    align-items: flex-start;
  }

  .deck-log-entry--warn .deck-log-text {
    color: #d99a1e;
  }

  .deck-log-entry--error .deck-log-text {
    color: var(--deck-danger);
  }

  .deck-log-time {
    flex: none;
    color: var(--deck-text-faint);
  }

  .deck-log-text {
    color: var(--deck-text);
    flex: 1 1 auto;
    min-width: 0;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .deck-log-count {
    flex: none;
    min-width: 24px;
    text-align: right;
    color: var(--deck-text-faint);
    font-size: 11px;
  }

  .deck-columns {
    display: flex;
    align-items: stretch;
    flex: 1 1 auto;
    gap: var(--deck-pane-gap);
    height: 100%;
    min-height: 0;
  }

  .deck-columns--focus {
    min-width: 100% !important;
  }

  .deck-columns--focus .deck-column-tail {
    display: none;
  }

  .deck-column-tail {
    position: relative;
    display: flex;
    align-items: flex-start;
    justify-content: center;
    flex: none;
    width: 44px;
    padding-top: 12px;
    z-index: 1;
  }

  .deck-column-tail { flex-direction: column; align-items: center; justify-content: flex-start; gap: 8px; }
  .deck-row-add-target { display: flex; }
  .deck-row-add-button .deck-add-row-icon {
    display: block; width: 22px; height: 22px; flex: none;
    fill: currentColor; stroke: none;
  }
  .deck-row-add-button:focus-visible { outline: 2px solid var(--deck-accent); outline-offset: 2px; }
  .deck-row-add-button:disabled { opacity: .5; cursor: not-allowed; pointer-events: none; }

  .deck-column-add-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    border-radius: 999px;
    border: 1px solid var(--deck-border);
    background: var(--deck-panel);
    color: var(--deck-text);
    cursor: pointer;
    position: relative;
    z-index: 2;
    pointer-events: auto;
  }

  .deck-column-motion {
    display: flex;
    flex: none;
    height: 100%;
    min-height: 0;
    will-change: transform;
  }

  .deck-columns--focus .deck-column-motion--hidden {
    display: none;
  }

  .deck-columns--focus .deck-column-motion--focused {
    flex: 1 1 auto;
    width: 100%;
    min-width: 0;
  }

  .deck-column {
    --deck-pane-corner-radius: 10px;
    --deck-pane-border-width: 1px;
    --deck-pane-pad-inline-start: 8px;
    --deck-pane-pad-inline-end: 12px;
    --deck-pane-pad-end: 12px;
    --deck-post-list-bleed-start: 4px;
    --deck-post-list-bleed-end: calc(var(--deck-pane-pad-inline-end) - 1px);
    --deck-pane-content-gap: 10px;
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    gap: var(--deck-pane-content-gap);
    height: 100%;
    min-height: 0;
    width: var(--deck-column-width);
    min-width: var(--deck-column-width);
    max-width: var(--deck-column-width);
    padding-block: var(--deck-pane-top-inset, 6px) var(--deck-pane-pad-end);
    padding-inline: var(--deck-pane-pad-inline-start) var(--deck-pane-pad-inline-end);
    border-radius: var(--deck-pane-corner-radius);
    background: var(--deck-panel);
    border: var(--deck-pane-border-width) solid var(--deck-border);
    overflow: hidden;
    position: relative;
  }

  .deck-columns--focus .deck-column-motion--focused .deck-column {
    width: 100%;
    min-width: 0;
    max-width: none;
  }

  .deck-column::before {
    content: none;
  }

  .deck-shell[data-column-color-enabled="true"] .deck-column-header .deck-title-type-glyph {
    color: var(--deck-column-accent);
  }

  .deck-shell[data-theme="light"] .deck-column {
    background: var(--deck-panel);
    border-color: var(--deck-border);
  }

  .deck-stack--controls {
    flex: 0 0 auto;
    padding: 6px 0 8px;
    border-bottom: 1px solid var(--deck-border);
    margin-bottom: 4px;
  }

  .deck-inline-actions {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .deck-column:has(> .deck-column-header) {
    --deck-pane-content-gap: 6px;
  }

  .deck-column-header, .deck-pane-order-grip {
    --deck-pane-tool-target: 36px;
    /* A single title/action row is shared by both the one- and two-line panes. */
    --deck-pane-title-height: max(30px, calc(20px * var(--deck-font-scale) + 2px));
    --deck-pane-tools-height: max(var(--deck-pane-title-height), var(--deck-pane-tool-target));
    --deck-pane-meta-height: max(16px, calc(16px * var(--deck-font-scale) + 1px));
  }
  .deck-column-header {
    --deck-pane-title-inset: 3px;
    /* Give the icon and subtitle one shared leading edge, a little further in. */
    --deck-pane-label-start: calc(var(--deck-pane-title-inset) + 3px);
    --deck-pane-title-glyph-size: 14px;
    --deck-pane-title-glyph-gap: 6px;
    min-block-size: calc(var(--deck-pane-title-height) + var(--deck-pane-meta-height));
    display: flex;
    flex: none;
    justify-content: space-between;
    align-items: flex-start;
    gap: 8px;
  }

  .deck-column-header[data-pane-single-line] { min-block-size: var(--deck-pane-title-height); }

  /* Paint the Mattermost-style divider in the existing gap without changing the pane geometry. */
  .deck-column > .deck-column-header {
    --deck-pane-divider-gap: calc(var(--deck-pane-content-gap) / 2);
    --deck-pane-header-bleed-start: var(--deck-pane-pad-inline-start);
    --deck-pane-header-bleed-end: var(--deck-pane-pad-inline-end);
    position: relative;
  }

  .deck-column > .deck-column-header::after {
    --deck-pane-separator-ink: color-mix(in srgb, var(--deck-text) 18%, var(--deck-panel));
    content: "";
    position: absolute;
    inset-inline: 0;
    inset-block-end: calc(0px - var(--deck-pane-divider-gap));
    block-size: 1px;
    background: var(--deck-pane-separator-ink);
    /* Ink-only bleed reaches the pane edges without expanding scrollWidth. */
    box-shadow:
      calc(0px - var(--deck-pane-header-bleed-start)) 0 var(--deck-pane-separator-ink),
      var(--deck-pane-header-bleed-end) 0 var(--deck-pane-separator-ink);
    pointer-events: none;
  }
  @media (forced-colors: active) {
    .deck-column > .deck-column-header::after {
      --deck-pane-separator-ink: GrayText;
      forced-color-adjust: none;
    }
  }

  .deck-column-heading {
    min-width: 0;
    flex: 0 1 auto;
  }

  .deck-column-actions {
    display: flex;
    align-items: center;
    flex: none;
    /* Adjacent hit targets still leave room between the smaller visible surfaces. */
    gap: 0;
    margin-inline-start: auto;
  }
  .deck-column-header > .deck-column-actions {
    /* A larger hit target can overhang the optical row while staying within the pane. */
    block-size: var(--deck-pane-title-height);
    --deck-pane-tool-surface-size: 28px;
    --deck-pane-tool-end-inset: calc(var(--deck-pane-top-inset, 6px) + var(--deck-pane-title-shift, 0px)
      + (var(--deck-pane-title-height) - var(--deck-pane-tool-surface-size)) / 2);
    margin-inline-end: calc(var(--deck-pane-tool-end-inset) - var(--deck-pane-header-bleed-end)
      - (var(--deck-pane-tool-target) - var(--deck-pane-tool-surface-size)) / 2);
  }
  @media (pointer: coarse) {
    .deck-column-header, .deck-pane-order-grip {
      --deck-pane-title-height: max(var(--deck-pane-tool-target), calc(20px * var(--deck-font-scale) + 8px));
      --deck-pane-meta-height: max(24px, calc(18px * var(--deck-font-scale) + 3px));
    }
  }
  @media not (pointer: coarse) {
    /* Balance the title and its tools between the pane rim and its divider gap;
       metadata below that row does not move the controls. */
    .deck-column-header {
      --deck-pane-title-shift: calc((var(--deck-pane-divider-gap) - var(--deck-pane-top-inset, 6px)) / 2);
    }
    .deck-column-header > .deck-column-actions { align-self: flex-start; }
    .deck-column-header h2,
    .deck-column-header > .deck-column-actions,
    .deck-column--mentions > .deck-column-header > .deck-badge {
      position: relative;
      inset-block-start: var(--deck-pane-title-shift, 0px);
    }
    .deck-column-header .deck-pane-title-trigger { padding-block: 1px; }
  }
  .deck-column-header > .deck-badge { flex: none; margin-top: 6px; }
  /* The theme's mention colour can match the pane background, so use the accent for counts. */
  .deck-column-header > .deck-badge {
    min-width: 16px; height: 16px; padding: 0 5px; font-size: calc(10px * var(--deck-font-scale)); font-weight: 600;
    background: color-mix(in srgb, var(--deck-accent) 22%, transparent); color: var(--deck-accent-strong);
  }
  .deck-column-header > .deck-badge[data-empty] { background: var(--deck-card); color: var(--deck-text-soft); box-shadow: inset 0 0 0 1px var(--deck-border); font-weight: 600; }

  .deck-inline-actions {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .deck-review-create { padding: 6px 10px; font-size: inherit; flex-basis: 100%; justify-content: center; }
  .deck-review-feedback { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 8px; color: var(--deck-text-soft); font-size: calc(12px * var(--deck-font-scale)); line-height: 1.5; }
  .deck-review-undo { padding: 0; border: 0; background: transparent; color: var(--deck-accent); font: inherit; text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }
  .deck-review-undo:focus-visible { outline: 2px solid var(--deck-accent); outline-offset: 3px; border-radius: 2px; }
  .deck-review-undo:disabled { opacity: .5; cursor: default; }
  .deck-review-mode-actions { display: grid; gap: 8px; min-width: 0; }
  .deck-controls-disclosure { min-width: 0; border-top: 1px solid var(--deck-border); padding-top: 8px; }
  .deck-controls-disclosure > summary, .deck-exclusion-settings > summary {
    width: fit-content; max-width: 100%; color: var(--deck-text-soft); font-size: calc(12px * var(--deck-font-scale));
    line-height: 1.5; cursor: pointer; overflow-wrap: anywhere;
  }
  .deck-controls-disclosure > summary:focus-visible, .deck-exclusion-settings > summary:focus-visible {
    outline: 2px solid var(--deck-accent); outline-offset: 3px; border-radius: 2px;
  }
  .deck-controls-disclosure[open] > summary, .deck-exclusion-settings[open] > summary { margin-bottom: 8px; }
  .deck-controls-disclosure > .deck-review-mode-actions { margin-top: 8px; }
  .deck-mention-scope-disclosure > .deck-card { margin-top: 8px; }
  .deck-review-mode-action { position: relative; display: flex; align-items: center; gap: 4px; min-width: 0; }
  .deck-review-mode-action .deck-review-create { flex: 1 1 auto; min-width: 0; white-space: normal; overflow-wrap: anywhere; }
  .deck-review-info { flex: none; font-size: 18px; }
  .deck-review-explanation { position: absolute; z-index: 10; inset: calc(100% + 4px) 0 auto; padding: 12px; border: 1px solid var(--deck-border-strong); border-radius: 4px; background: var(--deck-panel); color: var(--deck-text); box-shadow: 0 4px 12px rgb(0 0 0 / 18%); font-size: calc(12px * var(--deck-font-scale)); line-height: 1.6; overflow-wrap: anywhere; }
  .deck-review-note { margin: 0 0 12px; color: var(--deck-text-soft); font-size: calc(12px * var(--deck-font-scale)); line-height: 1.5; }
  .deck-review-post-meta { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; }
  .deck-review-post-meta > span { min-width: 0; overflow-wrap: anywhere; }
  .deck-post-action-group { display: flex; align-items: center; gap: 4px; }
  .deck-column .deck-review-confirm {
    flex: none;
    width: 26px;
    min-width: 26px;
    height: 26px;
    margin: 0;
    padding: 3px;
    background: color-mix(in srgb, var(--deck-text) 5%, var(--deck-card));
  }
  .deck-exclusion-settings { min-width: 0; padding: 12px 0; border-top: 1px solid var(--deck-border); }
  .deck-exclusion-content { padding-top: 8px; }
  .deck-exclusion-heading { display: flex; align-items: baseline; justify-content: space-between; flex-wrap: wrap; gap: 6px; }
  .deck-exclusion-heading > span, .deck-exclusion-note, .deck-exclusion-empty { color: var(--deck-text-soft); font-size: calc(11px * var(--deck-font-scale)); line-height: 1.5; }
  .deck-exclusion-note { margin: 7px 0 12px; }
  .deck-exclusion-settings h3 { margin: 14px 0 8px; font-size: calc(12px * var(--deck-font-scale)); }
  .deck-exclusion-settings input[type="search"] { box-sizing: border-box; width: 100%; min-width: 0; padding: 9px 10px; border: 1px solid var(--deck-border); border-radius: 4px; color: var(--deck-text); background: var(--deck-panel); font: inherit; }
  .deck-exclusion-search-results { margin-top: 4px; border: 1px solid var(--deck-border); border-radius: 4px; background: var(--deck-panel); max-height: 220px; overflow: auto; }
  .deck-exclusion-search-results p { margin: 8px; font-size: calc(11px * var(--deck-font-scale)); color: var(--deck-text-soft); }
  .deck-exclusion-search-result { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; padding: 9px 10px; border: 0; text-align: left; color: var(--deck-text); background: transparent; font: inherit; cursor: pointer; }
  .deck-exclusion-search-result > span { min-width: 0; overflow-wrap: anywhere; }
  .deck-exclusion-search-result:is(:hover, :focus-visible):not(:disabled),
  .deck-mention-post-menu-items button:is(:hover, :focus-visible):not(:disabled) {
    background: color-mix(in srgb, var(--deck-text) 6%, var(--deck-panel));
    color: var(--deck-text);
  }
  .deck-exclusion-search-result small, .deck-exclusion-link { color: var(--deck-accent); }
  .deck-exclusion-list { display: grid; gap: 8px; margin-top: 10px; }
  .deck-exclusion-row { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .deck-exclusion-avatar { display: grid; place-items: center; flex: none; width: 28px; height: 28px; border-radius: 50%; background: var(--deck-panel); color: var(--deck-text-soft); font-size: 16px; }
  .deck-exclusion-label { display: grid; gap: 3px; flex: 1; min-width: 0; font-size: calc(12px * var(--deck-font-scale)); overflow-wrap: anywhere; }
  .deck-exclusion-label > strong { font-weight: 500; }
  .deck-exclusion-label small { color: var(--deck-text-soft); font-size: calc(10px * var(--deck-font-scale)); }
  .deck-exclusion-link { flex: none; border: 0; background: transparent; padding: 5px 2px; text-decoration: underline; text-underline-offset: 3px; font: inherit; font-size: calc(11px * var(--deck-font-scale)); cursor: pointer; }
  .deck-exclusion-link:focus-visible, .deck-exclusion-search-result:focus-visible, .deck-mention-post-menu-items button:focus-visible { outline: 2px solid var(--deck-accent); outline-offset: 2px; }
  .deck-exclusion-link:disabled, .deck-exclusion-search-result:disabled, .deck-mention-post-menu-items button:disabled { opacity: .5; cursor: default; }
  .deck-exclusion-reveal { margin-top: 14px; font-size: calc(12px * var(--deck-font-scale)); }
  .deck-shell[data-theme="light"] .deck-exclusion-reveal input { color-scheme: light; }
  .deck-exclusion-feedback, .deck-exclusion-error { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin: 0 0 8px; font-size: calc(11px * var(--deck-font-scale)); overflow-wrap: anywhere; }
  .deck-exclusion-error { color: var(--deck-danger, var(--deck-text)); }
  .deck-card--mention-actions { position: relative; }
  .deck-mention-actions { position: absolute; top: 5px; right: 5px; z-index: 2; }
  @media (hover: hover) and (pointer: fine) {
    .deck-mention-actions { opacity: 0; pointer-events: none; }
    .deck-card--mention-actions:hover .deck-mention-actions,
    .deck-mention-actions:has(button:focus-visible),
    .deck-card--mention-actions:has(.deck-mention-post-menu-items) .deck-mention-actions { opacity: 1; pointer-events: auto; }
  }
  .deck-mention-post-menu { position: relative; }
  .deck-column .deck-mention-post-menu > .deck-icon-button { width: 26px; min-width: 26px; height: 26px; padding: 3px; background: color-mix(in srgb, var(--deck-text) 5%, var(--deck-card)); }
  .deck-mention-post-menu-items { position: absolute; top: 100%; right: 0; z-index: 5; width: min(235px, 65vw); padding: 4px; border: 1px solid var(--deck-border-strong); border-radius: 4px; background: var(--deck-panel); box-shadow: 0 4px 12px rgb(0 0 0 / 18%); }
  .deck-mention-post-menu-items button { display: block; width: 100%; border: 0; text-align: left; padding: 9px 8px; color: var(--deck-text); background: transparent; font: inherit; font-size: calc(12px * var(--deck-font-scale)); white-space: normal; cursor: pointer; }
  .deck-card--mention-actions:has(.deck-mention-post-menu-items) { content-visibility: visible; z-index: 4; }
  .deck-card--excluded { border-style: dashed; background: var(--deck-panel); }
  .deck-card--excluded > p, .deck-card--excluded > .deck-post-reply-body > p, .deck-card--excluded .deck-post-disclosure-body, .deck-card--excluded .deck-card-header { color: var(--deck-text-soft); }
  .deck-excluded-badge { display: inline-block; margin-left: 7px; padding: 1px 5px; border: 1px solid var(--deck-border); border-radius: 3px; color: var(--deck-text-soft); font-size: calc(10px * var(--deck-font-scale)); white-space: nowrap; }

  .deck-column-header h2 {
    font-size: calc(16px * var(--deck-font-scale));
    display: flex;
    align-items: center;
    min-block-size: var(--deck-pane-title-height);
    line-height: 1.25;
    margin: 0;
    padding-inline: var(--deck-pane-label-start) var(--deck-pane-title-inset);
    color: var(--deck-text);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .deck-column-heading h2:focus { outline: none; }
  .deck-column-heading h2:focus-visible:not([data-pointer-focus])
  {
    outline: 2px solid var(--deck-accent-strong);
    outline-offset: -2px;
    border-radius: 4px;
  }
  @media (forced-colors: active) {
    .deck-column-heading h2:focus-visible:not([data-pointer-focus]) { outline-color: Highlight; }
  }

  .deck-title-with-icon {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    max-width: 100%;
  }
  .deck-column-heading .deck-title-with-icon > span:last-child:not(:first-child) {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .deck-search-icon {
    width: 14px;
    height: 14px;
    flex: none;
    stroke: currentColor;
    stroke-width: 1.5;
    fill: none;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .deck-column-header p {
    block-size: var(--deck-pane-meta-height);
    padding-inline-start: var(--deck-pane-label-start);
    font-size: calc(12px * var(--deck-font-scale));
    line-height: calc(16px * var(--deck-font-scale));
    color: var(--deck-text-faint);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .deck-focus-icon {
    width: 14px;
    height: 14px;
    stroke: currentColor;
    stroke-width: 1.5;
    fill: none;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .deck-controls {
    display: grid;
    grid-template-columns: 1fr;
    gap: 8px;
  }

  .deck-field {
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: calc(12px * var(--deck-font-scale));
    color: var(--deck-text-soft);
  }

  .deck-toggle {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    color: var(--deck-text);
  }

  /* The rail chrome and the pane surface can have different brightness.
     Keep the browser's accessible checkbox, using the pane's color scheme. */
  .deck-pane-settings .deck-toggle > input[type="checkbox"] {
    color-scheme: var(--deck-pane-control-scheme, inherit);
    accent-color: var(--deck-selection-hue);
  }

  .deck-field--inline {
    min-width: 280px;
  }

  .deck-shell .mm-custom-select {
    position: relative;
  }

  .deck-shell .mm-custom-select-button {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    width: 100%;
    min-height: 42px;
    padding: 10px 12px;
    border: 1px solid var(--deck-border);
    border-radius: 10px;
    background: var(--deck-card);
    color: var(--deck-text);
    text-align: left;
    cursor: pointer;
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.04);
    transition: border-color 140ms ease, box-shadow 140ms ease, background-color 140ms ease;
  }

  .deck-shell .mm-custom-select-button:hover {
    border-color: color-mix(in srgb, var(--deck-border) 56%, var(--deck-accent) 44%);
  }

  .deck-shell .mm-custom-select-button:focus-visible {
    outline: none;
    border-color: color-mix(in srgb, var(--deck-border) 40%, var(--deck-accent) 60%);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--deck-accent) 22%, transparent);
  }

  .deck-shell .mm-custom-select-button:disabled {
    opacity: 0.55;
    cursor: default;
  }

  .deck-shell .mm-custom-select-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .deck-shell .mm-custom-select-label--placeholder {
    color: var(--deck-text-faint);
  }

  .deck-shell .mm-custom-select-chevron {
    width: 12px;
    height: 12px;
    stroke: currentColor;
    stroke-width: 1.7;
    fill: none;
    stroke-linecap: round;
    stroke-linejoin: round;
    transform: rotate(90deg);
    transition: transform 140ms ease;
  }

  .deck-shell .mm-custom-select-chevron--expanded {
    transform: rotate(-90deg);
  }

  .deck-shell .mm-custom-select-menu {
    position: absolute;
    top: calc(100% + 8px);
    left: 0;
    right: 0;
    max-height: 240px;
    overflow-y: auto;
    padding: 6px;
    border: 1px solid var(--deck-border-strong);
    border-radius: 12px;
    background: var(--deck-panel);
    box-shadow:
      var(--deck-shadow),
      inset 0 1px 0 rgba(255, 255, 255, 0.04);
    backdrop-filter: blur(10px);
    z-index: 8;
  }

  .deck-shell .mm-custom-select-current {
    padding: 6px 8px 8px;
  }

  .deck-shell .mm-custom-select-current-label {
    display: block;
    padding: 9px 12px;
    border-radius: 8px;
    background: var(--deck-card);
    color: var(--deck-text-soft);
    font-size: calc(12px * var(--deck-font-scale));
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .deck-shell .mm-custom-select-current-label--placeholder {
    color: var(--deck-text-faint);
  }

  .deck-shell .mm-custom-select-divider {
    height: 1px;
    margin: 2px 8px 8px;
    background: var(--deck-border);
  }

  .deck-shell .mm-custom-select-option {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 10px 12px;
    border: 1px solid transparent;
    border-radius: 8px;
    background: transparent;
    color: var(--deck-text);
    text-align: left;
    cursor: pointer;
    transition: background 140ms ease, border-color 140ms ease, box-shadow 140ms ease;
  }

  .deck-shell .mm-custom-select-option-check { width: 14px; height: 14px; flex: 0 0 14px; }

  .deck-shell .mm-custom-select-option:hover {
    background: color-mix(in srgb, var(--deck-panel) 97%, var(--deck-text) 3%);
  }

  .deck-shell .mm-custom-select-option--selected {
    background: var(--deck-selection-fill);
    font-weight: 650;
  }
  .deck-shell .mm-custom-select-option--selected .mm-custom-select-option-check { color: var(--deck-selection-ink); }

  /* Active descendant has no DOM focus of its own. Keep its ring independent
     of the saved selection, even when the pointer and keyboard cross paths. */
  .deck-shell .mm-custom-select-option:is(:focus-visible, .mm-custom-select-option--focused) {
    outline: 2px solid var(--deck-text);
    outline-offset: -2px;
  }

  .deck-shell .mm-custom-select-option--placeholder {
    color: var(--deck-text-faint);
  }

  .deck-shell .mm-custom-select-search {
    padding: 4px 6px 6px;
  }

  .deck-shell .mm-custom-select-search-input {
    width: 100%;
    padding: 7px 10px;
    border: 1px solid var(--deck-border);
    border-radius: 7px;
    background: var(--deck-bg-soft);
    color: var(--deck-text);
    font-size: calc(12px * var(--deck-font-scale));
    outline: none;
    box-sizing: border-box;
  }

  .deck-shell .mm-custom-select-search-input:focus {
    border-color: color-mix(in srgb, var(--deck-border) 40%, var(--deck-accent) 60%);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--deck-accent) 22%, transparent);
  }

  .deck-shell .mm-custom-select-empty {
    padding: 10px 12px;
    color: var(--deck-text-faint);
    font-size: calc(12px * var(--deck-font-scale));
    text-align: center;
  }

  .deck-shell[data-theme="light"] .mm-custom-select-button {
    background: var(--deck-card);
  }

  .deck-shell[data-theme="light"] .mm-custom-select-menu {
    background: var(--deck-panel);
  }

  .deck-select {
    width: 100%;
    padding: 10px 12px;
    background: var(--deck-bg-soft);
    border: 1px solid var(--deck-border);
    color: var(--deck-text);
    border-radius: 8px;
    appearance: auto;
    color-scheme: dark;
  }

  .deck-shell[data-theme="light"] .deck-select,
  .deck-shell[data-theme="light"] .deck-input {
    background: var(--deck-bg-elevated);
    color: var(--deck-text);
    border-color: var(--deck-border);
    color-scheme: light;
  }

  .deck-select option {
    background: var(--deck-panel);
    color: var(--deck-text);
  }

  .deck-shell[data-theme="light"] .deck-select option {
    background: var(--deck-panel);
    color: var(--deck-text);
  }

  .deck-input {
    width: 100%;
    padding: 10px 12px;
    background: var(--deck-bg-soft);
    border: 1px solid var(--deck-border);
    color: var(--deck-text);
    border-radius: 8px;
    outline: none;
  }

  .deck-input::placeholder {
    color: var(--deck-text-faint);
  }

  .deck-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .deck-list--post-compact {
    gap: 2px;
  }

  .deck-list-separator {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 2px 0 0;
    color: var(--deck-text-faint);
    font-size: calc(11px * var(--deck-font-scale));
    line-height: 1;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    list-style: none;
  }

  .deck-list-separator::before,
  .deck-list-separator::after {
    content: "";
    flex: 1 1 auto;
    height: 1px;
    background: var(--deck-border);
  }

  .deck-list-separator span {
    flex: none;
  }

  .deck-unread-mark-read-toggle {
    border: 1px solid transparent;
    background: transparent;
    color: inherit;
    border-radius: 999px;
    padding: 2px 10px;
    font: inherit;
    font-size: 11px;
    line-height: 1.35;
    cursor: pointer;
    transition: background 120ms ease, border-color 120ms ease, color 120ms ease;
  }

  .deck-unread-mark-read-toggle-label {
    display: inline-block;
  }

  .deck-unread-mark-read-toggle-label--action {
    display: none;
  }

  .deck-list-separator--unread:hover .deck-unread-mark-read-toggle-label--idle,
  .deck-list-separator--unread:focus-within .deck-unread-mark-read-toggle-label--idle,
  .deck-list-separator--unread.deck-list-separator--preview-active .deck-unread-mark-read-toggle-label--idle {
    display: none;
  }

  .deck-list-separator--unread:hover .deck-unread-mark-read-toggle-label--action,
  .deck-list-separator--unread:focus-within .deck-unread-mark-read-toggle-label--action,
  .deck-list-separator--unread.deck-list-separator--preview-active .deck-unread-mark-read-toggle-label--action {
    display: inline-block;
  }

  .deck-list-separator--unread:hover .deck-unread-mark-read-toggle,
  .deck-list-separator--unread:focus-within .deck-unread-mark-read-toggle,
  .deck-list-separator--unread.deck-list-separator--preview-active .deck-unread-mark-read-toggle {
    background: color-mix(in srgb, var(--deck-danger) 18%, var(--deck-panel));
    border-color: color-mix(in srgb, var(--deck-danger) 68%, var(--deck-border));
    color: color-mix(in srgb, var(--deck-danger) 82%, var(--deck-text));
  }

  .deck-unread-mark-read-toggle:focus-visible {
    outline: none;
  }

  .deck-list-separator--unread {
    color: #e8574a;
    font-weight: 600;
  }

  .deck-list-separator--unread::before,
  .deck-list-separator--unread::after {
    background: #e8574a;
  }

  .deck-list-separator--arrival {
    color: color-mix(in srgb, var(--deck-danger) 72%, var(--deck-text)); font-weight: 700;
  }
  .deck-list-separator--arrival::before, .deck-list-separator--arrival::after {
    background: currentColor; opacity: .58;
  }

  .deck-post-list {
    position: relative;
    display: flex;
    flex: 1 1 auto;
    min-height: 0;
    flex-direction: column;
    gap: 10px;
  }

  .deck-post-list--content-fit {
    flex: 0 0 auto;
  }


  .deck-post-surrounding-base { display: contents; }
  .deck-post-surrounding-base[inert] { visibility: hidden; }
  .deck-post-surrounding {
    position: absolute; inset: 0; z-index: 7; display: flex; flex-direction: column;
    min-width: 0; min-height: 0; background: var(--deck-panel); color: var(--deck-text);
  }
  .deck-post-thread-heading { padding: 3px 3px 6px; border-bottom: 1px solid var(--deck-border); }
  .deck-post-detail-actions { display: flex; align-items: center; justify-content: space-between; gap: 6px; inline-size: 100%; }
  .deck-column .deck-native-post-jump { flex: none; inline-size: 28px; min-inline-size: 28px; block-size: 28px; padding: 5px; text-decoration: none; }
  .deck-native-post-jump > svg { inline-size: 16px; block-size: 16px; }
  @media (pointer: coarse) {
    .deck-column .deck-native-post-jump { inline-size: 36px; min-inline-size: 36px; block-size: 36px; }
  }
  .deck-post-thread-preview > .deck-channel-pins-scroll { padding-top: 4px; }
  .deck-shell .deck-post-thread-preview .deck-post-item[data-deck-post-thread-selected] > .deck-card--post {
    background: color-mix(in srgb, var(--deck-selection-hue) 5%, var(--deck-panel));
  }
  .deck-post-thread-preview .deck-list-separator--thread-replies { margin-block: 4px; }
  .deck-post-thread-more { align-self: center; flex: none; margin: 4px 0; }
  .deck-post-surrounding-header {
    display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap;
    gap: 5px 8px; padding: 3px 3px 7px; border-bottom: 1px solid var(--deck-border);
  }
  .deck-post-surrounding-header .deck-button {
    display: inline-flex; align-items: center; justify-content: center; gap: 4px;
    min-height: 27px; padding: 4px 6px; font-size: calc(11px * var(--deck-font-scale)); min-width: 0;
  }
  .deck-post-surrounding-header .deck-button:focus-visible { outline: 2px solid var(--deck-accent); outline-offset: 1px; }
  .deck-post-surrounding-header svg { flex: none; }
  .deck-post-surrounding-heading { display: grid; flex: 1 1 70px; gap: 2px; min-width: 0; color: var(--deck-text-soft);
    font-size: calc(11px * var(--deck-font-scale)); overflow-wrap: anywhere; }
  .deck-post-surrounding-heading > strong { color: var(--deck-text); font-weight: 650; }
  .deck-post-surrounding-viewport {
    flex: 1 1 auto; min-width: 0; min-height: 0; overflow-y: auto; overscroll-behavior: contain;
    scrollbar-width: thin; scrollbar-gutter: stable; padding: 4px 2px;
  }
  .deck-post-surrounding-viewport:focus-visible { outline: 2px solid var(--deck-accent); outline-offset: -2px; }
  .deck-post-surrounding-message { margin: 8px 3px 0; line-height: 1.45; color: var(--deck-text-soft);
    font-size: calc(12px * var(--deck-font-scale)); overflow-wrap: anywhere; }
  .deck-post-surrounding-items { display: grid; gap: 3px; min-width: 0; }
  .deck-post-surrounding-item {
    display: flex; gap: 6px; padding: 5px 4px; min-width: 0;
    border: 1px solid transparent; border-radius: 5px; font-size: calc(13px * var(--deck-font-scale));
  }
  /* The native-style card avatar is absolute; context rows use a flex byline. */
  .deck-shell .deck-post-surrounding .deck-post-surrounding-item > .deck-card-avatar {
    position: static; inset: auto; align-self: flex-start;
    flex: 0 0 22px; width: 22px; height: 22px;
  }
  .deck-post-surrounding-item[data-deck-post-surrounding-selected] {
    background: var(--deck-selection-fill);
    border-color: var(--deck-selection-border);
  }
  .deck-post-surrounding-copy { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
  .deck-post-surrounding-byline { display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 6px; line-height: 1.35; }
  .deck-post-surrounding-byline > b { min-width: 0; font-size: calc(12px * var(--deck-font-scale)); overflow-wrap: anywhere; }
  .deck-post-surrounding-byline > time, .deck-post-surrounding-target {
    font-size: calc(10px * var(--deck-font-scale)); color: var(--deck-text-soft);
  }
  .deck-post-surrounding-target { margin-inline-start: auto; color: var(--deck-accent-strong); font-weight: 700; }
  .deck-post-surrounding-item .deck-post-disclosure-body,
  .deck-post-surrounding-snippet { margin: 2px 0 0; font-size: inherit; line-height: 1.45; }
  .deck-post-surrounding--compact .deck-post-surrounding-item { padding-block: 3px; font-size: calc(12px * var(--deck-font-scale)); }

  .deck-list-viewport {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
  }

  .deck-list-viewport--content-fit {
    flex: 0 0 auto;
    overflow-y: auto;
  }

  .deck-list-footer {
    display: flex;
    justify-content: center;
    padding: 8px 0;
  }

  .deck-list-end {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 14px 16px;
    color: rgba(143, 172, 213, 0.45);
    font-size: 11px;
  }

  .deck-list-end::before,
  .deck-list-end::after {
    content: "";
    flex: 1;
    height: 1px;
    background: rgba(123, 178, 255, 0.1);
  }

  .deck-shell[data-theme="light"] .deck-list-end,
  .deck-shell:is([data-theme="mattermost"], [data-theme="preset"]) .deck-list-end {
    color: var(--deck-text-faint);
  }

  .deck-shell[data-theme="light"] .deck-list-end::before,
  .deck-shell[data-theme="light"] .deck-list-end::after,
  .deck-shell:is([data-theme="mattermost"], [data-theme="preset"]) .deck-list-end::before,
  .deck-shell:is([data-theme="mattermost"], [data-theme="preset"]) .deck-list-end::after {
    background: var(--deck-border);
  }

  .deck-list-floating-action {
    position: absolute;
    right: 14px;
    bottom: 14px;
    z-index: 2;
  }

  .deck-new-posts-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 34px;
    height: 34px;
    padding: 0;
    border-radius: 50%;
    border: 1px solid color-mix(in srgb, var(--deck-border) 68%, transparent);
    background: color-mix(in srgb, var(--deck-panel) 74%, transparent);
    color: var(--deck-text);
    cursor: pointer;
    box-shadow: var(--deck-shadow);
    backdrop-filter: blur(10px);
    opacity: 0.78;
  }

  .deck-list-floating-action--notice {
    inset: 8px 12px auto;
    display: flex;
    align-items: stretch;
    border-radius: var(--deck-radius-sm, 7px);
    background: var(--deck-button-bg);
    color: var(--deck-button-text);
    box-shadow: var(--deck-shadow);
  }

  .deck-list-floating-action--notice.deck-list-floating-action--bottom {
    inset: auto 12px 8px;
  }

  .deck-list-floating-action--notice .deck-new-posts-button,
  .deck-list-floating-action--notice .deck-new-posts-dismiss {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 30px;
    height: auto;
    padding: 4px 8px;
    border: 0;
    border-radius: inherit;
    background: transparent;
    color: inherit;
    box-shadow: none;
    opacity: 1;
    cursor: pointer;
  }

  .deck-list-floating-action--notice .deck-new-posts-button {
    flex: 1;
    gap: 6px;
    width: auto;
    min-width: 0;
    justify-content: flex-start;
  }

  .deck-list-floating-action--notice .deck-new-posts-button span {
    min-width: 0;
    text-align: start;
    white-space: normal;
    overflow-wrap: anywhere;
    line-height: 1.25;
  }

  .deck-list-floating-action--notice :is(.deck-new-posts-dismiss, .deck-jump-latest-icon) {
    flex-shrink: 0;
  }

  .deck-list-floating-action--notice :is(.deck-new-posts-dismiss, .deck-new-posts-button):focus-visible {
    outline: 2px solid currentColor;
    outline-offset: -3px;
  }

  .deck-new-posts-button:hover,
  .deck-new-posts-button:focus-visible {
    opacity: 1;
    outline: none;
  }

  .deck-jump-latest-icon {
    width: 16px;
    height: 16px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .deck-jump-latest-icon--reversed {
    transform: rotate(180deg);
  }

  .deck-load-more {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-width: 120px;
    height: 34px;
    padding: 0 14px;
    border-radius: 999px;
    border: 1px solid var(--deck-border);
    background: rgba(255, 255, 255, 0.08);
    color: var(--deck-text-soft);
    cursor: pointer;
  }

  .deck-load-more:disabled {
    opacity: 0.55;
    cursor: default;
  }

  @keyframes deck-spin {
    from {
      transform: rotate(0deg);
    }
    to {
      transform: rotate(360deg);
    }
  }

  .deck-card {
    padding: 12px;
    border-radius: 10px;
    background: var(--deck-card);
    border: 1px solid var(--deck-border);
    font-size: calc(13px * var(--deck-font-scale));
    line-height: 1.45;
    color: var(--deck-text);
  }

  .deck-card-caption {
    margin: 8px 0 0;
    color: var(--deck-text-faint);
    font-size: calc(11px * var(--deck-font-scale));
  }

  .deck-metric-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }

  .deck-card--metric strong {
    display: block;
    margin-bottom: 6px;
  }

  .deck-card--metric p {
    margin: 0;
    font-size: calc(18px * var(--deck-font-scale));
    font-weight: 700;
    line-height: 1.1;
  }

  .deck-card--metric span {
    display: block;
    margin-top: 6px;
    color: var(--deck-text-faint);
    font-size: calc(11px * var(--deck-font-scale));
  }

  .deck-metric-chart-header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 10px;
  }

  .deck-metric-chart-header span {
    color: var(--deck-text-faint);
    font-size: calc(11px * var(--deck-font-scale));
  }

  .deck-sparkline {
    display: block;
    width: 100%;
    height: 42px;
    overflow: visible;
  }

  .deck-sparkline-line {
    fill: none;
    stroke: var(--deck-accent);
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .deck-sparkline-hover-line {
    stroke: var(--deck-text-muted);
    stroke-width: 1;
    stroke-dasharray: 2 2;
    pointer-events: none;
  }

  .deck-sparkline-hover-dot {
    fill: var(--deck-accent);
    stroke: var(--deck-card);
    stroke-width: 1.5;
    pointer-events: none;
  }

  .deck-sparkline-hover-label {
    fill: var(--deck-text);
    font-size: 9px;
    font-family: var(--deck-font);
    pointer-events: none;
    dominant-baseline: auto;
  }

  .deck-shell[data-theme="light"] .deck-card {
    background: var(--deck-card);
    border-color: var(--deck-border);
  }

  .deck-card--muted {
    background: color-mix(in srgb, var(--deck-text) 6%, var(--deck-panel));
  }

  .deck-card strong {
    display: block;
    margin-bottom: 4px;
  }

  .search-highlight {
    display: inline-block;
    padding: 1px 4px;
    border-radius: 4px;
    background: var(--deck-highlight-bg);
    color: var(--deck-highlight-text);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--deck-highlight-text) 22%, transparent);
    font-weight: 700;
  }

  .search-highlight--mention { font-weight: inherit; }

  .deck-inline-mention { color: var(--deck-mention-link, var(--deck-accent)); }

  .deck-card--post p {
    margin-top: 8px;
    overflow-wrap: anywhere;
    word-break: break-word;
  }

  .deck-card--post {
    content-visibility: auto;
    contain-intrinsic-block-size: auto 120px;
  }

  .deck-post-placeholder {
    display: block;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    color: var(--deck-text-faint);
    font-size: calc(12px * var(--deck-font-scale));
    line-height: 1.5;
  }

  .deck-card--post-compact {
    padding: 5px 0;
    border: none;
    border-radius: 0;
    background: transparent;
    contain-intrinsic-block-size: auto 34px;
  }

  .deck-card--post-compact p {
    margin-top: 1px;
    font-size: calc(12px * var(--deck-font-scale));
    line-height: 1.28;
  }

  /* Keep the thread line next to its text; it must not cover the avatar, time, or action rail. */
  .deck-post-reply-body { display: flow-root; min-inline-size: 0; }
  [data-deck-reply-body] {
    border-inline-start: 4px solid color-mix(in srgb, var(--deck-text) 20%, transparent);
    padding-inline-start: 3px;
  }
  [data-deck-reply-body="emphasis"] { border-inline-start-color: var(--deck-highlight-bg, var(--deck-accent)); }
  .deck-shell[data-post-style="mattermost"] .deck-post-reply-body {
    --deck-reply-content-gap: 2px;
    padding-inline-start: 5px;
  }
  @media (forced-colors: active) {
    [data-deck-reply-body] { forced-color-adjust: none; color: CanvasText; border-inline-start-color: GrayText; }
    [data-deck-reply-body="emphasis"] { border-inline-start-color: Highlight; }
  }

  .deck-post-reply-context {
    display: inline-flex; align-items: center; gap: 3px;
    min-inline-size: 0; max-inline-size: 100%; overflow: hidden;
  }

  .deck-post-reply-source {
    display: block; min-inline-size: 0;
    overflow: hidden; white-space: nowrap; text-overflow: ellipsis;
    font-size: calc(10px * var(--deck-font-scale));
    color: color-mix(in srgb, var(--deck-text-soft) 86%, var(--deck-panel));
  }

  .deck-post-reply-footer { display: flex; margin-block-start: 5px; }
  .deck-post-time-meta--reply > .deck-post-reply-context { min-inline-size: calc(12px * var(--deck-font-scale)); }

  /* Only a reply reserves its shortcut width. The hover controls can appear beside
     it without moving the post or sitting on top of the shortcut. */
  .deck-card--post-compact[data-deck-feed-reply] {
    --deck-compact-reply-slot: max(26px, calc(22px * var(--deck-font-scale)));
    padding-inline-end: calc(var(--deck-compact-reply-slot) + 3px);
    min-block-size: var(--deck-compact-reply-slot);
  }
  @media (hover: none), (pointer: coarse) {
    .deck-card--post-compact[data-deck-feed-reply] {
      --deck-compact-reply-slot: max(36px, calc(22px * var(--deck-font-scale)));
    }
  }

  button.deck-post-reply-context {
    appearance: none; border: 0; border-radius: 2px; padding: 0;
    background: transparent; font: inherit; text-align: start; cursor: pointer;
  }
  button.deck-post-reply-context:is(:hover, :focus-visible) .deck-post-reply-source {
    color: var(--deck-text-soft); text-decoration: underline; text-underline-offset: 2px;
  }
  button.deck-post-reply-context:is(:hover, :focus-visible) .deck-post-reply-indicator { color: var(--deck-text); }
  button.deck-post-reply-context:focus-visible { outline: 2px solid var(--deck-accent); outline-offset: 1px; }
  .deck-post-reply-context.deck-post-reply-context--compact {
    position: absolute; z-index: 2; inset-block-start: 0; inset-inline-end: 0;
    inline-size: var(--deck-compact-reply-slot); block-size: var(--deck-compact-reply-slot);
    justify-content: center; border-radius: 5px;
  }
  button.deck-post-reply-context--compact:is(:hover, :focus-visible, :active) {
    background: var(--deck-overlay-action-hover);
  }
  button.deck-post-reply-context--compact:focus-visible { outline-offset: -2px; }


  .deck-post-reply-indicator {
    flex: 0 0 auto;
    inline-size: calc(12px * var(--deck-font-scale));
    block-size: calc(12px * var(--deck-font-scale));
    color: var(--deck-text-soft);
  }

  .deck-card--post-grouped {
    /* Grouping changes the header, not the spacing between card borders. */
    padding-top: 10px;
  }

  .deck-card--post-grouped .deck-card-meta {
    margin-top: 0;
  }

  .deck-card--post-grouped p {
    margin-top: 4px;
  }

  .deck-card--post-compact.deck-card--post-grouped {
    margin-top: 0;
    padding-top: 5px;
  }

  .deck-inline-link,
  .deck-inline-ellipsis {
    display: inline-block;
    max-width: min(100%, 32rem);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    vertical-align: bottom;
  }

  .deck-inline-link {
    color: var(--deck-accent);
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .deck-inline-link:hover {
    color: var(--deck-accent-strong);
  }

  .deck-post-open-dialog {
    box-sizing: border-box;
    padding: 16px;
    color: var(--deck-text);
    background: var(--deck-panel);
    border: 1px solid var(--deck-border);
    border-radius: 10px;
    box-shadow: 0 12px 36px rgb(0 0 0 / 24%);
  }

  .deck-post-open-dialog::backdrop { background: rgb(0 0 0 / 26%); }
  .deck-post-open-dialog p { margin: 0 0 14px; }
  .deck-post-open-actions { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 8px; }
  .deck-post-open-actions > .deck-button { justify-content: center; text-align: center; }
  .deck-post-open-actions--reply { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .deck-post-open-actions--reply > button { min-inline-size: 0; white-space: normal; overflow-wrap: anywhere; }
  .deck-post-open-actions--reply > [data-deck-post-open-cancel] { grid-column: 1 / -1; grid-row: 2; justify-self: end; }
  .deck-post-open-actions--reply > [data-deck-post-open-in-deck]:last-child { grid-column: 1 / -1; }

  .deck-card--clickable {
    cursor: pointer;
  }

  .deck-card--clickable:hover {
    border-color: color-mix(in srgb, var(--deck-border) 52%, var(--deck-accent) 48%);
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--deck-accent) 18%, transparent);
  }

  .deck-card--clickable:focus-visible {
    outline: 2px solid var(--deck-accent);
    outline-offset: 2px;
  }

  .deck-card--post-compact.deck-card--clickable:hover {
    border-color: transparent;
    box-shadow: none;
    background: color-mix(in srgb, var(--deck-text) 5%, var(--deck-panel));
  }

  .deck-card-meta {
    margin-top: 6px;
    font-size: calc(11px * var(--deck-font-scale));
    color: var(--deck-text-faint);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .deck-card--post-compact .deck-card-meta {
    margin-top: 1px;
    font-size: calc(10px * var(--deck-font-scale));
  }

  .deck-card-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    color: var(--deck-text-faint);
    font-size: calc(12px * var(--deck-font-scale));
  }

  .deck-card-author {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .deck-card-author-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .deck-card-avatar {
    width: 16px;
    height: 16px;
    border-radius: 999px;
    flex: none;
    object-fit: cover;
    background: color-mix(in srgb, var(--deck-card) 80%, var(--deck-text) 20%);
    border: 1px solid color-mix(in srgb, var(--deck-border) 60%, transparent);
  }

  .deck-card-avatar--system {
    display: inline-grid; place-items: center; color: var(--deck-text-soft);
    width: 20px; height: 20px;
    background: color-mix(in srgb, var(--deck-text) 6%, var(--deck-panel));
  }
  .deck-post-system-icon {
    display: inline-grid; place-items: center; flex: none;
    inline-size: 16px; block-size: 16px; color: var(--deck-text-soft);
  }
  .deck-post-system-icon > svg { inline-size: 100%; block-size: 100%; }
  .deck-card--join-leave .deck-card-author { gap: 5px; }
  .deck-card--join-leave :is(.deck-card-author-label, .deck-post-compact-author, .deck-post-disclosure-body, .deck-post-compact-body) {
    color: var(--deck-text-soft);
  }
  .deck-shell[data-post-style="mattermost"] .deck-card--join-leave .deck-card-author-label { color: var(--deck-text-soft); }

  .deck-card-avatar--placeholder {
    display: inline-block;
    background: linear-gradient(
      135deg,
      color-mix(in srgb, var(--deck-card) 82%, var(--deck-text) 18%),
      color-mix(in srgb, var(--deck-card) 68%, var(--deck-text) 32%)
    );
  }

  ${compactPostLineCss}

  .deck-post-time-meta {
    display: inline-flex; flex-wrap: wrap; align-items: baseline; gap: 0 5px; min-inline-size: 0;
    color: var(--deck-text-soft);
  }
  .deck-post-time-meta--reply { flex-wrap: nowrap; align-items: center; }
  .deck-post-time-meta--reply > :is(strong, .deck-post-compact-time, .deck-post-edited) { flex: none; }
  .deck-card .deck-post-time-meta--reply > strong { margin: 0; }
  .deck-post-edited {
    border-inline-start: 1px solid var(--deck-border); padding-inline-start: 5px;
    font-size: calc(11px * var(--deck-font-scale)); line-height: 1.2;
    color: var(--deck-text-soft); white-space: nowrap; font-weight: 400;
  }
  .deck-card--post-compact .deck-post-edited { font-size: calc(10px * var(--deck-font-scale)); }
  :is(.deck-post-priority, .deck-post-pinned) {
    display: inline-flex; align-items: center; gap: 3px; flex: none; vertical-align: middle;
    border-radius: 4px; padding: 1px 4px;
    font-size: calc(10px * var(--deck-font-scale)); line-height: 1.2; font-weight: 700; white-space: nowrap;
  }
  .deck-post-priority { color: #fff; background: #405fc2; }
  .deck-post-priority[data-deck-post-priority="urgent"] { background: #b73136; }
  .deck-post-pinned {
    color: var(--deck-text);
    background: color-mix(in srgb, var(--deck-accent) 8%, var(--deck-panel));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--deck-accent) 26%, transparent);
  }
  :is(.deck-post-priority, .deck-post-pinned) > svg { width: 1em; height: 1em; flex: none; }
  .deck-post-time-meta:has(> :is(.deck-post-priority, .deck-post-pinned)) { align-items: center; gap: 2px 5px; }
  .deck-card .deck-post-time-meta:has(> :is(.deck-post-priority, .deck-post-pinned)) > strong { margin: 0; white-space: nowrap; }
  @media (forced-colors: active) {
    :is(.deck-post-priority, .deck-post-pinned) { border: 1px solid CanvasText; }
  }
  .deck-post-time-meta--grouped { font-size: calc(11px * var(--deck-font-scale)); line-height: 1.3; }
  .deck-shell[data-theme="light"] .deck-card-header {
    color: var(--deck-text-faint);
  }

  .deck-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 22px;
    height: 22px;
    padding: 0 7px;
    border-radius: 999px;
    background: var(--deck-badge-bg);
    color: var(--deck-badge-text);
    font-weight: 700;
    font-size: calc(12px * var(--deck-font-scale));
    line-height: 1;
  }

  .deck-stack {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  /* File attachments */
  .deck-post-files {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 6px;
  }

  .deck-file-attachment {
    position: relative;
    display: inline-flex;
    min-width: 0;
    max-width: 100%;
  }

  .deck-attachment-download {
    display: grid;
    place-items: center;
    position: absolute;
    inset-block-start: 3px;
    inset-inline-end: 3px;
    z-index: 1;
    width: 24px;
    height: 24px;
    padding: 0;
    border: 1px solid var(--deck-border);
    border-radius: 5px;
    background: var(--deck-panel);
    color: var(--deck-text);
    opacity: 0;
    pointer-events: none;
    cursor: pointer;
  }

  /* File cards use the same right edge as the post text. Keep thumbnails
     intrinsic, and pack multiple file cards when the pane is wide enough. */
  .deck-file-attachment:has(> .deck-file-card) { flex: 1 1 min(260px, 100%); }

  .deck-file-card + .deck-attachment-download {
    inset-block-start: 50%;
    transform: translateY(-50%);
  }
  .deck-attachment-download:is(:hover, :focus-visible) {
    background: color-mix(in srgb, var(--deck-text) 12%, var(--deck-panel));
  }

  .deck-attachment-download svg { width: 15px; height: 15px; }
  /* The preview opener regains focus on close. Only hovering the attachment
     or tabbing to the download button should reveal the overlay. */
  .deck-file-attachment:hover > .deck-attachment-download,
  .deck-attachment-download:focus-visible { opacity: 1; pointer-events: auto; }
  .deck-attachment-download:focus-visible { outline: 2px solid var(--deck-accent); outline-offset: 1px; }

  .deck-file-attachment:hover > .deck-file-card:has(+ .deck-attachment-download),
  .deck-file-card:has(+ .deck-attachment-download:focus-visible) {
    padding-inline-end: 32px;
  }

  .deck-file-thumb-wrap {
    display: inline-block;
    min-width: 0;
    max-width: 100%;
    cursor: zoom-in;
    background: none;
    border: none;
    padding: 0;
    border-radius: 8px;
    transition: opacity 0.12s;
  }

  .deck-file-thumb-wrap:hover {
    opacity: 0.85;
  }

  .deck-file-thumb {
    display: block;
    width: 80px;
    max-width: 100%;
    height: 60px;
    object-fit: cover;
    box-sizing: border-box;
    border: 1px solid var(--deck-border);
    border-radius: 8px;
    background: var(--deck-border);
    background-clip: padding-box;
  }

  .deck-lightbox-backdrop {
    --deck-preview-bar: #14161b;
    container: deck-preview / inline-size;
    display: flex;
    flex-direction: column;
    position: fixed;
    inset: 0;
    z-index: 2147483647;
    background: rgba(0, 0, 0, 0.88);
  }

  .deck-lightbox-backdrop[data-preview-scope="deck"] { position: absolute; }
  /* Match the native PDF lightbox in tab view. The Deck-only view
     leaves a little more of the covered pane visible behind the page. */
  .deck-pdf-viewer { background: rgba(0, 0, 0, 0.9); color: #f7f8fa; }
  .deck-pdf-viewer[data-preview-scope="deck"] { background: rgba(0, 0, 0, 0.84); }
  .deck-pdf-stage { display: flex; flex-direction: column; flex: 1; min-height: 0; overflow: auto; overscroll-behavior: contain; padding: 12px; }
  /* Auto block margins center a short page but become zero on overflow,
     keeping the top of a tall page reachable without negative scroll. */
  .deck-pdf-page { display: block; flex: none; height: auto; margin: auto; background: white; border-radius: 6px; cursor: grab; user-select: none; touch-action: none; }
  .deck-pdf-stage--grabbing, .deck-pdf-stage--grabbing .deck-pdf-page { cursor: grabbing; }
  .deck-pdf-status { text-align: center; font-size: 13px; line-height: 1.5; margin: auto 8px; }

  /* Top-right toolbar */
  .deck-lightbox-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex: none;
    gap: 8px;
    padding: 8px 12px;
    background: var(--deck-preview-bar);
  }

  .deck-lightbox-author {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    color: #f7f8fa;
    font-size: calc(13px * var(--deck-font-scale));
    font-weight: 600;
  }

  .deck-lightbox-author-avatar { width: 28px; height: 28px; object-fit: cover; border-radius: 50%; flex: none; }
  .deck-lightbox-author-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .deck-lightbox-toolbar-actions { display: flex; align-items: center; gap: 4px; flex: none; }

  .deck-lightbox-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    border-radius: 6px;
    background: rgba(255, 255, 255, 0.12);
    border: none;
    color: rgba(255, 255, 255, 0.85);
    cursor: pointer;
    text-decoration: none;
    transition: background 0.12s, color 0.12s;
    line-height: 0;
  }

  .deck-lightbox-btn:hover {
    background: rgba(255, 255, 255, 0.22);
    color: #fff;
  }

  .deck-lightbox-btn--close:hover {
    background: rgba(220, 53, 69, 0.75);
  }

  /* Image stage */
  .deck-lightbox-stage {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow: hidden;
    user-select: none;
  }

  .deck-lightbox-stage--grabbing {
    cursor: grabbing;
  }

  .deck-lightbox-img {
    position: absolute;
    top: 50%;
    left: 50%;
    width: auto;
    height: auto;
    transform-origin: center center;
    cursor: zoom-in;
    user-select: none;
    touch-action: none;
    -webkit-user-drag: none;
  }

  .deck-lightbox-stage--grabbing .deck-lightbox-img {
    cursor: grabbing;
  }

  /* Bottom controls */
  .deck-lightbox-controls {
    flex: none;
    min-height: 52px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 6px 16px;
    gap: 8px;
    background: var(--deck-preview-bar);
  }

  .deck-pdf-footer-actions { display: flex; flex: 0 1 auto; flex-wrap: wrap; justify-content: flex-end; min-width: 0; gap: 4px 8px; }

  .deck-lightbox-filename {
    flex: 1;
    min-width: 0;
    font-size: calc(12px * var(--deck-font-scale));
    color: rgba(255, 255, 255, 0.65);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .deck-lightbox-zoom-group {
    display: flex;
    align-items: center;
    gap: 2px;
    flex: none;
  }

  .deck-lightbox-ctrl {
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: 32px;
    height: 32px;
    padding: 0 8px;
    border-radius: 5px;
    background: rgba(255, 255, 255, 0.1);
    border: none;
    color: rgba(255, 255, 255, 0.85);
    font-size: 14px;
    cursor: pointer;
    transition: background 0.12s;
    white-space: nowrap;
    line-height: 0;
  }

  .deck-lightbox-ctrl:not([aria-disabled="true"]):hover {
    background: rgba(255, 255, 255, 0.22);
    color: #fff;
  }

  .deck-lightbox-ctrl[aria-disabled="true"] { opacity: .4; cursor: default; }
  .deck-pdf-page-number {
    min-width: 56px;
    text-align: center;
    font-size: calc(12px * var(--deck-font-scale));
    font-variant-numeric: tabular-nums;
  }

  .deck-lightbox-ctrl--scale {
    min-width: 56px;
    font-size: calc(12px * var(--deck-font-scale));
    font-variant-numeric: tabular-nums;
  }

  @container deck-preview (max-width: 350px) {
    .deck-lightbox-toolbar, .deck-lightbox-controls { padding-inline: 8px; gap: 4px; }
    .deck-lightbox-toolbar-actions { gap: 2px; }
    .deck-lightbox-toolbar-actions .deck-lightbox-btn { width: 30px; height: 30px; }
    .deck-lightbox-author { gap: 4px; }
    .deck-lightbox-author-avatar { width: 22px; height: 22px; }
    .deck-pdf-footer-actions .deck-lightbox-ctrl { min-width: 26px; padding-inline: 4px; }
    .deck-pdf-footer-actions .deck-lightbox-ctrl--scale, .deck-pdf-page-number { min-width: 38px; }
  }

  .deck-file-card {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 5px 8px;
    background: var(--deck-surface);
    border: 1px solid var(--deck-border);
    border-radius: 6px;
    text-decoration: none;
    color: var(--deck-text);
    min-width: 0;
    width: 100%;
    font-size: calc(12px * var(--deck-font-scale));
    font-family: inherit;
    cursor: pointer;
    transition: background 0.12s;
  }

  .deck-file-card:hover {
    background: var(--deck-surface-hover, rgba(255,255,255,0.06));
  }

  .deck-file-icon {
    /* Hue reference only (Mattermost v12.1.1 attachment palette). Blend
       toward the pane ink so the fine Deck strokes stay legible in both
       light and dark themes. No upstream artwork is used. */
    --deck-file-hue: #338aff;
    flex: none;
    display: flex;
    align-items: center;
    color: color-mix(in srgb, var(--deck-file-hue) 72%, var(--deck-text));
    line-height: 0;
  }

  .deck-file-icon[data-file-tone="pdf"] { --deck-file-hue: #ee4f5c; }
  .deck-file-icon[data-file-tone="slides"] { --deck-file-hue: #ed522a; }
  .deck-file-icon[data-file-tone="spreadsheet"] { --deck-file-hue: #1ca660; }
  .deck-file-icon[data-file-tone="plain"] { --deck-file-hue: #999999; }
  @media (forced-colors: active) {
    .deck-file-icon { color: ButtonText; }
  }

  .deck-file-details {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
    line-height: 1.2;
    text-align: start;
  }

  .deck-file-name, .deck-file-extension {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .deck-file-name { font-weight: 500; }
  .deck-file-extension { max-inline-size: 6em; }

  .deck-file-meta {
    display: flex;
    align-items: baseline;
    gap: 4px;
    font-size: calc(10px * var(--deck-font-scale));
    color: var(--deck-text-soft);
  }

  .deck-file-size {
    flex: none;
    white-space: nowrap;
  }

  /* Wider panes can fit metadata alongside the filename. Use the same
     pane container as other layout breakpoints, including during resizing. */
  @container deck-pane (min-width: 280px) {
    .deck-file-details {
      flex-direction: row;
      align-items: baseline;
      gap: 6px;
    }
    .deck-file-meta { flex: none; }
  }

  /* Saved searches list */
  .deck-saved-searches {
    margin-top: 4px;
  }

  .deck-saved-searches-label {
    font-size: calc(11px * var(--deck-font-scale));
    color: var(--deck-text-faint);
    display: block;
    margin-bottom: 4px;
  }

  .deck-saved-searches-list {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .deck-saved-search-chip {
    display: flex;
    align-items: center;
    background: var(--deck-accent-soft);
    border: 1px solid rgba(255,255,255,0.08);
    border-radius: 999px;
    overflow: hidden;
  }

  .deck-saved-search-apply {
    padding: 3px 8px 3px 10px;
    background: none;
    border: none;
    color: var(--deck-text);
    font-size: calc(12px * var(--deck-font-scale));
    cursor: pointer;
    max-width: 140px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .deck-saved-search-apply:hover {
    color: var(--deck-accent);
  }

  .deck-saved-search-delete {
    padding: 3px 7px 3px 3px;
    background: none;
    border: none;
    color: var(--deck-text-faint);
    font-size: 14px;
    cursor: pointer;
    line-height: 1;
  }

  .deck-saved-search-delete:hover {
    color: var(--deck-danger);
  }

  .deck-column--diagnostics .deck-stack {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    padding-right: 2px;
  }

  .deck-column--diagnostics .deck-stack--controls {
    flex: 0 0 auto;
    min-height: 0;
    overflow-y: visible;
  }

  .deck-menu-row {
    display: flex;
    align-items: stretch;
    gap: 8px;
  }

  .deck-resizer {
    position: absolute;
    top: 0;
    left: -7px;
    width: 14px;
    height: 100%;
    padding: 0;
    background: transparent;
    border: 0;
    cursor: col-resize;
    touch-action: none;
    /* Only the handle's neighborhood straddles the seam. Keep the rest of
       the drag strip on Deck's side, away from native Mattermost controls. */
    --deck-grip-hit-top: max(52px, calc(50% - 28px));
    --deck-grip-hit-bottom: max(52px, calc(50% + 28px));
    clip-path: polygon(50% 0, 100% 0, 100% 100%, 50% 100%,
      50% var(--deck-grip-hit-bottom), 0 var(--deck-grip-hit-bottom),
      0 var(--deck-grip-hit-top), 50% var(--deck-grip-hit-top));
    z-index: 2;
  }

  .deck-resizer:disabled { pointer-events: none; }

  .deck-drawer-toggle,
  .deck-drawer-reopen {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    border-radius: 999px;
    background: var(--deck-panel);
    color: var(--deck-text-soft);
    line-height: 1;
    border: 1px solid var(--deck-border);
  }
  .deck-drawer-toggle {
    position: absolute;
    top: 12px;
    left: 12px;
    z-index: 3;
    cursor: pointer;
  }

  .deck-shell--collapsed .deck-drawer-toggle {
    inset: 0; width: 100%; height: 100%;
    flex-direction: column; gap: 9px; padding: 6px 0;
    border: 0; border-radius: 0;
    background: transparent; color: var(--deck-topbar-text-soft);
  }
  /* The cap is only an affordance; the full rail remains a single button. */
  .deck-drawer-reopen {
    position: absolute;
    inset-block-start: 12px;
    inset-inline: 0;
    margin-inline: auto;
    pointer-events: none;
  }
  .deck-shell--collapsed .deck-drawer-toggle:hover {
    background: color-mix(in srgb, currentColor 8%, transparent);
  }
  .deck-shell--collapsed .deck-drawer-toggle:is(:hover, :focus-visible) .deck-drawer-reopen {
    background: var(--deck-selection-fill);
    border-color: var(--deck-selection-border);
    color: var(--deck-selection-ink);
  }
  .deck-shell--collapsed .deck-drawer-toggle:focus-visible {
    outline: 2px solid var(--deck-accent); outline-offset: -3px;
  }
  .deck-drawer-brand { display: block; flex: none; width: 28px; height: 28px; image-rendering: auto; }
  @media (max-height: 280px) {
    .deck-shell--collapsed .deck-collapsed-banner { display: none; }
  }

  .deck-topbar--collapsed .deck-topbar-actions > .deck-add-wrap:not(.deck-actions-wrap, [data-auto-pane-add]),
  .deck-topbar--collapsed .deck-eyebrow {
    display: none;
  }

  @media (max-width: 1100px) {
    .deck-status-inline {
      max-width: none;
    }

    .deck-settings-panel {
      flex-direction: column;
      align-items: stretch;
    }

    .deck-settings-controls {
      align-items: stretch;
    }

    .deck-field--inline {
      min-width: 0;
    }
  }
  .deck-loading-state {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 14px;
    border: 1px solid var(--deck-border);
    border-radius: 14px;
    background: var(--deck-card);
    color: var(--deck-text);
  }

  .deck-loading-state--column {
    margin: 0;
  }

  /* Keep title/badge/actions on one line, and give the status a separate
     full-width row so a longer language cannot push those controls around. */
  .deck-column--mentions > .deck-column-header {
    display: grid;
    grid-template-columns: minmax(0, max-content) max-content minmax(max-content, 1fr);
    grid-template-rows: var(--deck-pane-title-height) var(--deck-pane-meta-height);
    align-items: center;
    gap: 0 6px;
  }
  .deck-column--mentions > .deck-column-header .deck-title-with-icon {
    display: flex;
    max-width: 100%;
  }
  .deck-column--mentions > .deck-column-header .deck-title-with-icon > span:last-child {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .deck-column--mentions > .deck-column-header > .deck-badge { margin-top: 0; }
  .deck-column--mentions > .deck-column-header > .deck-column-actions { align-self: start; justify-self: end; }

  @media not (pointer: coarse) {
    /* At smaller widths the controls move to the title menu. */
    .deck-column--mentions > .deck-column-header > .deck-column-actions { grid-column: 3; grid-row: 1; align-self: center; }
  }

  /* Keep a single compact slot in both states so reading never jumps. */
  .deck-mention-subtitle {
    grid-column: 1 / -1;
    align-self: stretch;
    contain: inline-size;
    min-width: 0;
    display: flex;
    align-items: center;
  }
  .deck-mention-subtitle > :is(.deck-column-loading-status, .deck-mention-updates, p) {
    width: 100%;
    margin: 0;
  }
  /* Leave the subtitle slot fixed, but keep loading copy close to the cards. */
  .deck-mention-subtitle > .deck-column-loading-status { align-self: flex-end; }

  .deck-column-loading-status {
    position: relative;
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    height: calc(18px * var(--deck-font-scale));
    margin-top: 2px;
    padding-bottom: 3px;
    color: var(--deck-text-faint);
  }

  .deck-column-loading-status .deck-loading-spinner {
    width: 11px;
    height: 11px;
    flex: none;
    border-width: 1.5px;
  }

  .deck-column-loading-copy {
    min-width: 0;
    flex: 1 1 auto;
    overflow: hidden;
    font-size: calc(11px * var(--deck-font-scale));
    line-height: 1.2;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .deck-column-loading-copy strong {
    color: var(--deck-text);
    font-weight: 600;
  }

  .deck-column-loading-track {
    position: absolute;
    right: 0;
    bottom: 0;
    left: 0;
    height: 2px;
    overflow: hidden;
    border-radius: 999px;
    background: color-mix(in srgb, var(--deck-accent) 15%, transparent);
  }

  .deck-column-loading-track > span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--deck-accent);
    transition: width 140ms ease-out;
  }

  .deck-mention-updates {
    display: flex;
    align-items: center;
    min-width: 0;
  }

  .deck-mention-updates-button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    max-width: 100%;
    box-sizing: border-box;
    block-size: var(--deck-pane-meta-height);
    padding: 0 8px;
    border: 1px solid var(--deck-button-bg);
    border-radius: 6px;
    background: var(--deck-button-bg);
    color: var(--deck-button-text);
    cursor: pointer;
    font: inherit;
    font-size: calc(11px * var(--deck-font-scale));
    font-weight: 600;
    line-height: 1.2;
    text-align: left;
  }

  .deck-mention-updates-button-label {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .deck-mention-updates-button-icon {
    display: grid;
    place-items: center;
    flex: 0 0 13px;
    width: 13px;
    height: 13px;
  }

  .deck-mention-updates-button-icon svg {
    display: block;
    width: 100%;
    height: 100%;
  }

  .deck-mention-updates-button:hover {
    background: color-mix(in srgb, var(--deck-button-bg) 86%, var(--deck-button-text));
  }

  .deck-mention-updates-button:focus-visible {
    border-radius: 3px;
    outline: 2px solid var(--deck-accent);
    outline-offset: 2px;
  }

  .deck-loading-state p {
    margin: 0;
    color: var(--deck-text-faint);
    font-size: calc(12px * var(--deck-font-scale));
    line-height: 1.5;
  }

  .deck-loading-spinner {
    width: 18px;
    height: 18px;
    border-radius: 999px;
    border: 2px solid color-mix(in srgb, var(--deck-accent) 22%, transparent);
    border-top-color: var(--deck-accent);
    animation: deck-spin 0.85s linear infinite;
  }

  .deck-loading-skeletons {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .deck-loading-skeleton {
    height: 58px;
    border-radius: 12px;
    background: linear-gradient(
      90deg,
      color-mix(in srgb, var(--deck-card) 88%, var(--deck-text) 12%) 0%,
      color-mix(in srgb, var(--deck-card) 76%, var(--deck-text) 24%) 50%,
      color-mix(in srgb, var(--deck-card) 88%, var(--deck-text) 12%) 100%
    );
    background-size: 200% 100%;
    animation: deck-skeleton-wave 1.2s ease-in-out infinite;
  }

  @keyframes deck-spin {
    to {
      transform: rotate(360deg);
    }
  }

  @keyframes deck-skeleton-wave {
    0% {
      background-position: 200% 0;
    }
    100% {
      background-position: -200% 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    * {
      scroll-behavior: auto !important;
      animation-duration: 0.01ms !important;
      animation-iteration-count: 1 !important;
      transition-duration: 0.01ms !important;
    }

    .deck-loading-spinner,
    .deck-refresh-icon--spinning,
    .deck-loading-skeleton {
      animation: none;
    }

    .deck-column-loading-track > span {
      transition: none;
    }
  }
  .deck-virtual-list [data-item-index] { padding-bottom: 8px; }
  .deck-virtual-list--compact [data-item-index] { padding-bottom: 2px; }
  .deck-virtual-list .deck-card--post { content-visibility: visible; }
  /* Informational feed states sit on the pane surface, not in a post/error card. */
  .deck-shell[data-post-style="mattermost"] [data-deck-feed-state] {
    display: grid;
    justify-items: center;
    align-content: start;
    gap: 3px;
    min-inline-size: 0;
    padding: 20px 8px 12px;
    border: 0;
    border-radius: 0;
    background: transparent;
    color: var(--deck-text-soft);
    text-align: center;
    overflow-wrap: anywhere;
  }
  .deck-shell[data-post-style="mattermost"] [data-deck-feed-state] > strong {
    margin: 0;
    font-size: calc(13px * var(--deck-font-scale));
    line-height: 1.4;
    font-weight: 600;
  }
  .deck-shell[data-post-style="mattermost"] [data-deck-feed-state] > p {
    max-inline-size: 34ch;
    text-wrap: balance;
    color: inherit;
    font-size: calc(12px * var(--deck-font-scale));
    line-height: 1.45;
  }
  .deck-feed-loading-heading { display: contents; }
  .deck-shell[data-post-style="mattermost"] .deck-feed-loading-heading {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-inline-size: 0;
    max-inline-size: 100%;
    gap: 6px;
    font-size: calc(13px * var(--deck-font-scale));
    line-height: 1.4;
  }
  .deck-shell[data-post-style="mattermost"] .deck-feed-loading-heading > strong {
    min-inline-size: 0;
    font-weight: 550;
    text-align: start;
  }
  .deck-shell[data-post-style="mattermost"]
    :is(.deck-feed-loading-heading, .deck-mention-loading-title) > .deck-loading-spinner {
    flex: none;
    inline-size: calc(12px * var(--deck-font-scale));
    block-size: calc(12px * var(--deck-font-scale));
    border-width: 1.5px;
    border-color: color-mix(in srgb, var(--deck-button-bg) 22%, transparent);
    border-block-start-color: var(--deck-button-bg);
  }
  /* Mattermost-style conversation rows use the host's adapted surface tokens. */
  .deck-shell[data-post-style="mattermost"] .deck-post-list {
    --deck-native-avatar: clamp(22px, calc(29px * var(--deck-font-scale)), 35px);
    --deck-native-gutter: calc(var(--deck-native-avatar) + 13px);
  }
  .deck-shell[data-post-style="mattermost"] .deck-card--post[data-deck-post-avatar="small"] {
    --deck-native-avatar: clamp(12px, calc(16px * var(--deck-font-scale)), 22px);
    --deck-native-gutter: calc(var(--deck-native-avatar) + 13px);
  }
  .deck-shell[data-post-style="mattermost"] .deck-card--post:is(.deck-card--join-leave, [data-deck-post-avatar="none"]) {
    --deck-native-gutter: 9px;
  }
  /* Keep post width steady as history starts to overflow. Virtuoso and the
     latest-edge handler own scroll anchoring for these variable-height rows. */
  .deck-shell[data-post-style="mattermost"] .deck-list-viewport {
    scrollbar-gutter: stable;
    scrollbar-width: thin;
    overflow-anchor: none;
  }
  /* Keep the header and controls in their existing positions. Only the
     conversation can use some of the pane padding, at every pane width. */
  .deck-shell[data-post-style="mattermost"] .deck-list-viewport:not(.deck-channel-pins-scroll *) {
    margin-inline: calc(-1 * var(--deck-post-list-bleed-start)) calc(-1 * var(--deck-post-list-bleed-end));
  }
  @media (forced-colors: active) {
    .deck-shell[data-post-style="mattermost"] .deck-list-viewport { scrollbar-width: auto; }
  }
  .deck-shell[data-post-style="mattermost"] .deck-virtual-list [data-item-index] { padding-bottom: 0; }
  .deck-shell[data-post-style="mattermost"] .deck-post-item > .deck-card--post {
    position: relative;
    margin: 0;
    border: 1px solid transparent;
    border-radius: 0;
    background: transparent;
    box-shadow: none;
    padding-block: 8px 4px;
    padding-inline: var(--deck-native-gutter) 3px;
  }
  .deck-shell[data-post-style="mattermost"] .deck-channel-pins-scroll .deck-post-item > .deck-card--post { padding-inline-end: 6px; }
  .deck-shell[data-post-style="mattermost"] .deck-post-item > .deck-card--post-grouped { padding-top: 0; }
  .deck-grouped-post-time {
    position: absolute;
    inset-block-start: 2px;
    inset-inline-start: 2px;
    inline-size: calc(var(--deck-native-gutter) - 9px);
    color: var(--deck-text-soft);
    font-size: calc(10px * var(--deck-font-scale));
    line-height: 1;
    font-variant-numeric: tabular-nums;
    text-align: end;
    overflow-wrap: anywhere;
    opacity: 0;
    pointer-events: none;
  }
  .deck-card--post[data-deck-post-avatar="small"] > .deck-grouped-post-time {
    inline-size: calc(var(--deck-native-gutter) - 5px);
    font-size: calc(9px * var(--deck-font-scale));
  }
  .deck-card--post[data-deck-post-avatar="none"] > .deck-grouped-post-time {
    /* No avatar gutter: keep the time readable without covering the message. */
    position: static; display: block; inline-size: auto; opacity: 1;
    text-align: start; line-height: 1.3;
  }
  @media (any-hover: hover) {
    .deck-card--post-grouped:hover > .deck-grouped-post-time { opacity: 1; }
  }
  .deck-card--post-grouped:is(:focus-visible, :has(:focus-visible)) > .deck-grouped-post-time { opacity: 1; }
  .deck-shell[data-post-style="mattermost"] .deck-post-item > .deck-card--clickable:hover {
    background: color-mix(in srgb, var(--deck-text) 5%, var(--deck-panel));
  }
  .deck-shell[data-post-style="mattermost"] .deck-post-item > .deck-card--clickable:focus-visible { outline-offset: -2px; }
  .deck-shell[data-post-style="mattermost"] .deck-post-item > .deck-card--excluded { border-color: var(--deck-border-strong); border-style: dashed; }
  .deck-shell[data-post-style="mattermost"] .deck-card-header { justify-content: flex-start; gap: 7px; min-height: 17px; }
  .deck-shell[data-post-style="mattermost"] .deck-card-header > :is(strong, .deck-post-time-meta) {
    order: 1; margin: 0; font-size: calc(11px * var(--deck-font-scale)); font-weight: 400; color: var(--deck-text-soft); white-space: nowrap;
  }
  .deck-shell[data-post-style="mattermost"] .deck-card-header:has(> .deck-post-time-meta) {
    flex-wrap: wrap;
    column-gap: 7px;
    row-gap: 2px;
  }
  .deck-shell[data-post-style="mattermost"] .deck-card-header > .deck-post-time-meta {
    max-inline-size: 100%;
    flex-wrap: wrap;
    align-items: center;
    row-gap: 2px;
  }
  .deck-shell[data-post-style="mattermost"] .deck-card-header > .deck-post-time-meta--reply { flex: 1 1 auto; }
  .deck-shell[data-post-style="mattermost"] .deck-card-header:has(> .deck-post-time-meta--reply) > .deck-card-author { max-inline-size: 50%; }
  .deck-shell[data-post-style="mattermost"] .deck-card-header > .deck-post-time-meta > .deck-post-reply-context:has(> .deck-post-reply-source) {
    flex: 1 1 0;
  }
  .deck-shell[data-post-style="mattermost"] .deck-post-time-meta > strong { font-weight: 400; }
  .deck-shell[data-post-style="mattermost"] .deck-card-author-label { font-size: calc(13px * var(--deck-font-scale)); font-weight: 650; color: var(--deck-text); }
  .deck-shell[data-post-style="mattermost"] .deck-card-avatar {
    --deck-native-avatar-extra: 0px;
    position: absolute;
    inset-block-start: 8px;
    inset-inline-start: calc(7px - var(--deck-native-avatar-extra) / 2);
    width: calc(var(--deck-native-avatar) + var(--deck-native-avatar-extra));
    height: calc(var(--deck-native-avatar) + var(--deck-native-avatar-extra));
    border-radius: 50%;
  }
  /* The separate surrounding-post reader retains its own avatar treatment. */
  .deck-shell[data-post-style="mattermost"] .deck-card-avatar--system {
    --deck-native-avatar-extra: 3px;
    inset-block-start: 7px;
  }
  .deck-shell[data-post-style="mattermost"] .deck-card--post:has(.deck-card-header):not(.deck-card--post-grouped, .deck-card--join-leave, [data-deck-post-avatar="none"]) {
    min-height: calc(var(--deck-native-avatar) + 10px);
  }
  .deck-shell[data-post-style="mattermost"] .deck-card--post p,
  .deck-shell[data-post-style="mattermost"] .deck-post-disclosure-body { margin: 2px 0 0; font-size: calc(13px * var(--deck-font-scale)); line-height: 1.45; }
  .deck-post-disclosure { position: relative; min-width: 0; }
  .deck-post-disclosure-body { white-space: pre-wrap; overflow-wrap: anywhere; }
  .deck-shell[data-post-style="standard"] .deck-post-disclosure-body { margin: 8px 0 0; line-height: 1.45; }
  /* The gap below the header belongs outside the line, not inside the reply body. */
  .deck-post-reply-body:has(> :is(p, .deck-post-disclosure):first-child) {
    margin-block-start: var(--deck-reply-content-gap, 8px);
  }
  .deck-post-reply-body:has(> .deck-post-files:first-child) { margin-block-start: 6px; }
  .deck-card--post > .deck-post-reply-body > :is(p, .deck-post-files):first-child,
  .deck-card--post > .deck-post-reply-body > .deck-post-disclosure:first-child > .deck-post-disclosure-body {
    margin-block-start: 0;
  }
  .deck-post-disclosure-content { display: flow-root; }
  .deck-post-disclosure-body:not([data-deck-preview-expanded]) {
    position: relative;
    --deck-post-fold-height: calc(var(--deck-post-fold-lines, 6) * 1lh);
    max-block-size: var(--deck-post-fold-height);
    overflow: clip;
  }
  .deck-post-disclosure[data-deck-preview-clipped] .deck-post-disclosure-content {
    mask-image: linear-gradient(to bottom, #000 calc(var(--deck-post-fold-height) - 1.25lh), rgba(0,0,0,.18) var(--deck-post-fold-height));
  }
  /* Ensure the reading cue remains usable without transparency. */
  @media (forced-colors: active) {
    .deck-post-disclosure[data-deck-preview-clipped] .deck-post-disclosure-content { mask-image: none; }
  }
  /* Card titles are blocks, but emphasis within posts must stay on the line. */
  .deck-card .deck-post-disclosure-body strong,
  .deck-card .deck-post-compact-body strong,
  .deck-card--post > p strong, .deck-card--post > .deck-post-reply-body > p strong { display: inline; margin: 0; }
  .deck-markdown-list {
    margin: .12em 0;
    padding-inline-start: 1.6em;
    white-space: normal;
  }
  .deck-markdown-list li {
    margin: 0;
    padding-inline-start: .08em;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .deck-markdown-code {
    font-family: ui-monospace, Consolas, monospace;
    font-size: .94em;
    background-color: color-mix(in srgb, currentColor 8%, transparent);
    border-radius: 3px;
    padding-inline: .22em;
    overflow-wrap: anywhere;
  }
  .deck-markdown-pre {
    margin: .2em 0;
    padding: .28em .48em;
    border-radius: 5px;
    background-color: color-mix(in srgb, currentColor 7%, transparent);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    tab-size: 4;
    min-width: 0;
    max-inline-size: 100%;
    box-sizing: border-box;
  }
  .deck-markdown-pre > .deck-markdown-code { background-color: transparent; padding: 0; }
  .deck-post-disclosure-body .deck-inline-link {
    display: inline;
    overflow-wrap: anywhere;
    white-space: inherit;
  }
  .deck-post-compact-line[data-deck-compact-preview] .search-highlight,
  .deck-post-disclosure-body .search-highlight {
    display: inline;
    padding-block: 0;
    box-decoration-break: clone;
    -webkit-box-decoration-break: clone;
  }
  .deck-post-disclosure-controls {
    display: grid;
    grid-template-columns: minmax(0,1fr) auto minmax(0,1fr);
    align-items: center;
    inline-size: min(100%, 520px);
    margin: 4px auto 3px;
    gap: 8px;
    overflow-anchor: none;
  }
  .deck-post-disclosure-controls::before,
  .deck-post-disclosure-controls::after {
    content: "";
    block-size: 1px;
    background: var(--deck-border);
  }
  .deck-post-disclosure-toggle {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    max-inline-size: 100%;
    min-block-size: 23px;
    padding: 2px 7px;
    border: 1px solid var(--deck-border);
    border-radius: 3px;
    background-color: color-mix(in srgb, var(--deck-text) 3%, transparent);
    color: var(--deck-accent);
    font: inherit;
    font-size: calc(12px * var(--deck-font-scale));
    font-weight: 600;
    line-height: 1.25;
    white-space: normal;
    overflow-wrap: anywhere;
    cursor: pointer;
  }
  .deck-post-disclosure-toggle .deck-chevron { flex: none; inline-size: 11px; block-size: 11px; transform: rotate(90deg); }
  .deck-post-disclosure-toggle[aria-expanded="true"] .deck-chevron { transform: rotate(-90deg); }
  @media (hover: hover) and (pointer: fine) {
    .deck-post-disclosure-toggle:hover {
      background-color: color-mix(in srgb, var(--deck-accent) 13%, transparent);
    }
    @media (forced-colors: active) {
      .deck-post-disclosure-toggle:hover { outline: 1px solid Highlight; outline-offset: -1px; }
    }
  }
  .deck-post-disclosure-toggle:focus-visible { outline: 1px solid currentColor; outline-offset: 1px; }
  .deck-post-keyboard-open {
    position: absolute;
    z-index: 1;
    inset-block-start: 2px;
    inset-inline-start: var(--deck-native-gutter, 8px);
    max-inline-size: calc(100% - var(--deck-native-gutter, 8px) - 6px);
    padding: 2px 4px;
    border: 1px solid currentColor;
    border-radius: 4px;
    background: var(--deck-panel);
    color: var(--deck-accent);
    font: inherit;
    font-size: calc(11px * var(--deck-font-scale));
    overflow-wrap: anywhere;
    cursor: pointer;
  }
  .deck-post-keyboard-open:not(:focus-visible) {
    inline-size: 1px;
    block-size: 1px;
    padding: 0;
    clip-path: inset(50%);
    /* Clip the label's layout overflow as well as its paint. Otherwise it
       wraps at 1px and extends the scroll range below the final visible post. */
    overflow: hidden;
    white-space: nowrap;
    pointer-events: none;
  }
  .deck-post-reactions {
    container: deck-post-reactions / inline-size;
    min-inline-size: 0;
    margin-block-start: 3px;
    font-size: calc(11px * var(--deck-font-scale));
    line-height: 1.3;
  }
  .deck-card--post:has(.deck-post-keyboard-open) { position: relative; }
  .deck-reaction-summary {
    display: flex;
    align-items: center;
    gap: 3px;
    max-inline-size: 100%;
    padding: 0;
    border: 0;
    background: none;
    color: var(--deck-text);
    font: inherit;
    cursor: pointer;
  }
  .deck-reaction-chip, .deck-reaction-overflow {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    min-inline-size: 0;
    min-block-size: 18px;
    padding: 1px 4px;
    border: 1px solid var(--deck-border);
    border-radius: 6px;
    /* The host sidebar can be dark while its post surface is light. */
    background: color-mix(in srgb, var(--deck-text) 6%, var(--deck-panel));
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .deck-reaction-chip[data-mine] {
    background: var(--deck-selection-fill);
    border-color: var(--deck-selection-border);
  }
  .deck-reaction-summary:hover :is(.deck-reaction-chip, .deck-reaction-overflow) { border-color: var(--deck-accent); }
  .deck-reaction-summary:focus-visible { outline: 1px solid var(--deck-accent); outline-offset: 2px; border-radius: 5px; }
  .deck-reaction-glyph {
    display: inline-block;
    max-inline-size: 1.6em;
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    vertical-align: middle;
  }
  img.deck-reaction-glyph { width: 1.3em; height: 1.3em; object-fit: contain; }
  .deck-reaction-chip--2, .deck-reaction-chip--3, .deck-reaction-chip--4,
  .deck-reaction-overflow--2, .deck-reaction-overflow--3, .deck-reaction-overflow--4 { display: none; }
  @container deck-post-reactions (min-width: 7.5em) {
    .deck-reaction-chip--2, .deck-reaction-overflow--2 { display: inline-flex; }
    .deck-reaction-overflow--1 { display: none; }
  }
  @container deck-post-reactions (min-width: 11.7em) {
    .deck-reaction-chip--3, .deck-reaction-overflow--3 { display: inline-flex; }
    .deck-reaction-overflow--2 { display: none; }
  }
  @container deck-post-reactions (min-width: 15.8em) {
    .deck-reaction-chip--4, .deck-reaction-overflow--4 { display: inline-flex; }
    .deck-reaction-overflow--3 { display: none; }
  }
  .deck-reaction-popover {
    --deck-reaction-detail-chip-width: max(48px, calc(52px * var(--deck-font-scale)));
    position: fixed;
    inset: auto;
    margin: 0;
    padding: 8px;
    box-sizing: border-box;
    overflow: auto;
    overscroll-behavior: contain;
    color: var(--deck-text);
    background: var(--deck-panel);
    border: 1px solid var(--deck-border-strong);
    border-radius: 8px;
    box-shadow: 0 8px 24px rgb(0 0 0 / 20%);
    font-size: calc(12px * var(--deck-font-scale));
  }
  .deck-reaction-popover header, .deck-reaction-detail-row { display: flex; align-items: center; gap: 8px; }
  .deck-reaction-popover header { justify-content: space-between; margin-block-end: 4px; }
  .deck-reaction-popover header button {
    font: inherit;
    min-width: 26px;
    min-height: 26px;
    padding: 0;
    color: inherit;
    background: none;
    border: 1px solid transparent;
    border-radius: 5px;
    cursor: pointer;
  }
  .deck-reaction-popover header button:hover, .deck-reaction-popover header button:focus-visible {
    border-color: var(--deck-border-strong);
  }
  .deck-reaction-popover ul { list-style: none; margin: 0; padding: 0; }
  .deck-reaction-popover li { min-height: 25px; padding: 4px 6px; border-radius: 4px; }
  .deck-reaction-detail-chip {
    box-sizing: border-box;
    flex: 0 0 var(--deck-reaction-detail-chip-width);
    inline-size: var(--deck-reaction-detail-chip-width);
    block-size: max(28px, 2em);
    justify-content: center;
    gap: 4px;
    color: var(--deck-text);
    font: inherit;
    font-variant-numeric: tabular-nums;
  }
  .deck-reaction-detail-chip[data-mine] {
    background: var(--deck-selection-fill);
    border-color: var(--deck-selection-border);
  }
  button.deck-reaction-detail-chip { cursor: pointer; }
  button.deck-reaction-detail-chip[aria-disabled="true"] { cursor: default; opacity: 0.6; }
  button.deck-reaction-detail-chip:not([aria-disabled="true"]):hover { border-color: var(--deck-accent); }
  button.deck-reaction-detail-chip:focus-visible { outline: 2px solid var(--deck-accent); outline-offset: 2px; }
  .deck-reaction-detail-glyph { display: inline-flex; flex: 0 0 auto; align-items: center; }
  .deck-reaction-detail-count { min-inline-size: 0; overflow: hidden; text-overflow: ellipsis; }
  @media (pointer: coarse) { .deck-reaction-detail-chip { block-size: max(36px, 2em); } }
  .deck-reaction-name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .deck-reaction-users, .deck-reaction-user-status { color: var(--deck-text-soft); font-size: 0.92em; }
  .deck-reaction-user-status { padding: 4px 6px; }
  .deck-reaction-users { display: flex; flex-wrap: wrap; gap: 2px 8px; margin-block-start: 3px; margin-inline-start: calc(var(--deck-reaction-detail-chip-width) + 8px); }
  .deck-reaction-users > * { min-width: 0; overflow-wrap: anywhere; }
  .deck-shell[data-post-style="mattermost"] .deck-card--post .deck-card-meta { margin-top: 2px; }
  .deck-shell[data-post-style="mattermost"] .deck-virtual-list .deck-list-separator { margin: 7px 6px; }
  @media (hover: none), (pointer: coarse) {
    .deck-shell[data-post-style="mattermost"] .deck-post-item > .deck-card--post {
      padding-bottom: 42px;
    }
  }

  .deck-virtual-list .deck-list-separator { margin: 0; }
  .deck-post-item { position: relative; list-style: none; }
  .deck-shell[data-post-style="mattermost"] .deck-post-item {
    --deck-post-overlay-inset: 4px;
    --deck-post-overlay-size: 26px;
  }
  /* The pane/card reveals its controls; only the pointed or focused control gets a surface. */
  .deck-column {
    --deck-overlay-action-hover: color-mix(in srgb, var(--deck-accent) 13%, var(--deck-panel));
    --deck-overlay-action-radius: 5px;
  }
  .deck-column .deck-pane-search-toggle {
    min-width: 28px;
    width: 28px;
    padding: 0;
    border-color: transparent;
    background: transparent;
    box-shadow: none;
  }
  .deck-pane-search { flex: none; min-width: 0; }
  .deck-pane-search-row {
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 32px;
    padding: 0 6px 0 9px;
    border: 1px solid var(--deck-border);
    border-radius: 8px;
    background: var(--deck-panel);
  }
  .deck-pane-search-row:focus-within { border-color: var(--deck-accent); }
  .deck-pane-search-row > svg { flex: none; width: 14px; height: 14px; }
  .deck-pane-search-row input {
    flex: 1;
    min-width: 0;
    width: 0;
    padding: 6px 0;
    border: 0;
    outline: none;
    background: transparent;
    color: var(--deck-text);
    font: inherit;
    font-size: calc(12px * var(--deck-font-scale));
  }
  .deck-pane-search-row input::placeholder { color: var(--deck-text-soft); }
  .deck-pane-search-count { flex: none; font-size: 11px; color: var(--deck-text-soft); white-space: nowrap; }
  .deck-pane-search-row .deck-icon-button { min-width: 24px; width: 24px; height: 24px; padding: 0; border-color: transparent; }
  .deck-pane-search-hint { margin: 5px 0 0; font-size: 11px; color: var(--deck-text-soft); }
  .deck-pane-search-empty { padding: 24px 8px; text-align: center; font-size: 13px; }
  .deck-pane-search-empty p { margin: 0 0 12px; }
  .deck-pane-search-empty .deck-button { background: transparent; color: var(--deck-text-soft); border: 1px solid var(--deck-border); box-shadow: none; }
  .deck-column .deck-favorite-button {
    position: absolute;
    bottom: 6px;
    right: 6px;
    min-width: 28px;
    width: 28px;
    height: 28px;
    padding: 0;
    color: var(--deck-text);
    border-color: transparent;
    box-shadow: none;
    opacity: 0;
    pointer-events: none;
  }
  .deck-favorite-star { width: 16px; height: 16px; }
  .deck-shell[data-post-style="mattermost"] .deck-favorite-star { width: 14px; height: 14px; }
  @media (hover: hover) and (pointer: fine) {
    .deck-shell[data-post-style="mattermost"] .deck-post-item > .deck-favorite-button {
      inset-block: var(--deck-post-overlay-inset) auto;
      inset-inline: auto var(--deck-post-overlay-inset);
      width: var(--deck-post-overlay-size);
      min-width: var(--deck-post-overlay-size);
      height: var(--deck-post-overlay-size);
      max-height: calc(100% - var(--deck-post-overlay-inset));
      z-index: 1;
    }
  }
  .deck-post-item:hover .deck-favorite-button,
  .deck-post-item .deck-favorite-button:focus-visible {
    opacity: 1;
    pointer-events: auto;
  }
  @media (hover: none), (pointer: coarse) {
    .deck-post-item > .deck-card { padding-bottom: 44px; }
    .deck-column .deck-favorite-button {
      min-width: 36px;
      width: 36px;
      height: 36px;
      opacity: 1;
      pointer-events: auto;
    }
    .deck-shell[data-post-style="mattermost"] .deck-favorite-star { width: 16px; height: 16px; }
  }
  /* Keep all Mattermost-style mention actions in a single overlay so they
     cannot occupy the same coordinates or change the post's text width. */
  @media (hover: none), (pointer: coarse) {
    .deck-column .deck-post-thread-overlay { display: none; }
  }
  @container (max-width: 240px) {
    .deck-column .deck-post-thread-overlay { display: none; }
  }
  .deck-column .deck-mention-actions--with-favorite {
    --deck-combined-post-action-size: var(--deck-post-overlay-size, 26px);
    display: flex;
    align-items: center;
    gap: 4px;
    /* This overlay sits inside the card's 1px border; the solo star is outside it. */
    --deck-combined-post-action-inset: calc(var(--deck-post-overlay-inset, 4px) - 1px);
    inset-block: var(--deck-combined-post-action-inset) auto;
    inset-inline: auto var(--deck-combined-post-action-inset);
  }
  .deck-column .deck-mention-actions--with-favorite :is(.deck-favorite-button, .deck-review-confirm, .deck-post-thread-overlay, .deck-mention-post-menu > button) {
    width: var(--deck-combined-post-action-size);
    min-width: var(--deck-combined-post-action-size);
    height: var(--deck-combined-post-action-size);
  }
  .deck-column .deck-mention-actions--with-favorite :is(.deck-review-confirm, .deck-mention-post-menu > button) {
    background: var(--deck-panel);
  }
  @media (hover: hover) and (pointer: fine) {
    /* These controls are overlays. Reserve their slot before hover, focus or menu
       open so revealing them never reflows the post or moves a reply shortcut. */
    .deck-card--post {
      --deck-reply-thread-buttons: 0;
      --deck-reply-review-buttons: 0;
      --deck-post-action-reserve: calc((var(--deck-post-overlay-size, 26px) + 4px) * (2 + var(--deck-reply-thread-buttons) + var(--deck-reply-review-buttons)) + 2px);
    }
    .deck-card--post:has(> .deck-mention-actions .deck-post-thread-overlay) { --deck-reply-thread-buttons: 1; }
    .deck-card--post:has(> .deck-mention-actions .deck-review-confirm) { --deck-reply-review-buttons: 1; }
    @container (max-width: 240px) {
      .deck-card--post:has(> .deck-mention-actions .deck-post-thread-overlay) { --deck-reply-thread-buttons: 0; }
    }
    .deck-shell[data-post-style="mattermost"] .deck-column .deck-card--post > .deck-card-header:has(> .deck-post-time-meta) {
      padding-inline-end: var(--deck-post-action-reserve);
    }
    .deck-column .deck-card--post > .deck-post-reply-footer {
      padding-inline-end: min(55%, var(--deck-post-action-reserve));
    }
    @container (max-width: 310px) {
      /* On a narrow pane only the name shares its line with the overlay.
         The second line has the full width for time, badges and reply. */
      .deck-shell[data-post-style="mattermost"] .deck-column .deck-card--post > .deck-card-header:has(> .deck-post-time-meta) {
        padding-inline-end: 0;
      }
      .deck-shell[data-post-style="mattermost"] .deck-column .deck-card-header:has(> .deck-post-time-meta) > .deck-card-author {
        flex-basis: 100%;
        max-inline-size: 100%;
        min-block-size: var(--deck-post-overlay-size, 26px);
        padding-inline-end: var(--deck-post-action-reserve);
      }
    }
    /* Short grouped rows must not put a clickable button over the next post. */
    .deck-column .deck-mention-actions--with-favorite {
      height: min(var(--deck-combined-post-action-size), calc(100% - var(--deck-combined-post-action-inset)));
    }
    .deck-column .deck-mention-actions--with-favorite :is(.deck-favorite-button, .deck-review-confirm, .deck-post-thread-overlay, .deck-mention-post-menu, .deck-mention-post-menu > button) {
      height: 100%;
    }
  }
  .deck-column .deck-mention-actions--with-favorite > .deck-favorite-button {
    position: static;
    flex: none;
    opacity: 1;
    pointer-events: inherit;
  }
  .deck-column .deck-mention-actions--with-favorite :is(.deck-review-confirm, .deck-post-thread-overlay, .deck-mention-post-menu > button):is(:hover, :focus-visible, :active):not(:disabled) {
    background: var(--deck-overlay-action-hover);
  }
  @media (hover: none), (pointer: coarse) {
    .deck-column .deck-mention-actions--with-favorite {
      --deck-combined-post-action-size: 36px;
      inset-block: auto 3px;
      inset-inline-end: 5px;
    }
  }
  .deck-favorites-status { margin: 8px 12px; font-size: 12px; }
  .deck-favorites-unavailable { max-height: 30%; overflow: auto; }
  .deck-favorites-error { position: fixed; bottom: 16px; right: 16px; z-index: 2147483647; max-width: min(360px, 90vw); padding: 12px; border: 1px solid currentColor; border-radius: 8px; background: var(--deck-bg); color: var(--deck-text); }
  .deck-post-navigation-notice {
    display: flex;
    align-items: center;
    gap: 12px;
    background: var(--deck-panel);
    border-color: var(--deck-border-strong);
    box-shadow: 0 4px 16px rgb(0 0 0 / 20%);
  }
  .deck-post-navigation-notice .deck-button { flex: 0 0 auto; }


  .deck-columns { width: max-content; }
  .deck-pane-frame { --deck-pane-top-inset: 6px; position: relative; container: deck-pane / inline-size; }
  .deck-columns:not(.deck-columns--two-rows):not(.deck-columns--focus) .deck-column-row:nth-child(2) { display: none; }
  .deck-column-row { display: flex; gap: var(--deck-pane-gap); flex: none; width: max-content; height: 100%; min-height: 0; }
  .deck-columns--focus .deck-column-row { flex: 1 1 auto; width: 100%; min-width: 0; }
  .deck-columns--focus .deck-column-row:not(:has(.deck-column-motion--focused)) { display: none; }
  .deck-columns--two-rows {
    flex-direction: column;
    position: relative;
    padding-right: 0;
  }
  .deck-columns--two-rows .deck-column-row {
    display: flex; flex: 1 1 0; min-height: 0; width: max-content;
  }

  .deck-width-guide {
    --deck-width-guide-ink: var(--deck-text-soft);
    position: absolute; inset-inline: 0; inset-block-start: calc(100% + 9px);
    z-index: 6; block-size: 24px; pointer-events: none; contain: layout style;
    color: var(--deck-width-guide-ink);
  }
  .deck-width-guide:not([hidden]) { display: grid; place-items: center; }
  /* A paint-only tint behind the ruler, not a backdrop filter or another row. */
  @media (forced-colors: none) {
    .deck-width-guide:not([hidden])::before {
      content: ""; position: absolute; inset: -13px -4px;
      background: linear-gradient(to bottom, transparent 0%,
        color-mix(in srgb, var(--deck-panel) 84%, transparent) 35%,
        color-mix(in srgb, var(--deck-panel) 94%, transparent) 58%,
        color-mix(in srgb, var(--deck-panel) 72%, transparent) 74%, transparent 100%);
      pointer-events: none;
    }
  }
  .deck-width-guide[data-width-guide="active"] { --deck-width-guide-ink: var(--deck-interaction-cue); }
  .deck-width-guide-axis {
    position: absolute; inset-inline: 3px; inset-block-start: 50%;
    border-block-start: 1px solid currentColor;
  }
  .deck-width-guide[data-width-guide="auto"] .deck-width-guide-axis { border-block-start-style: dashed; }
  .deck-width-guide-axis::before, .deck-width-guide-axis::after {
    content: ""; position: absolute; inset-block-start: -4px;
    inline-size: 6px; block-size: 6px; border: solid currentColor; border-width: 1px 0 0 1px;
  }
  .deck-width-guide-axis::before { left: 0; transform: rotate(-45deg); }
  .deck-width-guide-axis::after { right: 0; transform: rotate(135deg); }
  .deck-width-guide-chip, .deck-width-guide-hint {
    position: relative; max-inline-size: 100%;
    border-radius: 4px; padding: 2px 6px;
    background: var(--deck-panel); color: var(--deck-text);
    font-size: max(11px, calc(11px * var(--deck-font-scale))); line-height: 1.25;
    text-align: center; overflow-wrap: anywhere; font-variant-numeric: tabular-nums;
  }
  .deck-width-guide-chip { border: 1px solid var(--deck-border-strong); font-weight: 650; }
  .deck-width-guide[data-width-guide="active"] .deck-width-guide-chip { border-color: var(--deck-width-guide-ink); }
  .deck-width-guide-hint { position: absolute; inset-block-start: 100%; color: var(--deck-text-soft); }
  @media (forced-colors: active) {
    .deck-width-guide { --deck-width-guide-ink: CanvasText; }
    .deck-width-guide[data-width-guide="active"] { --deck-width-guide-ink: Highlight; }
    .deck-width-guide-chip, .deck-width-guide-hint { background: Canvas; color: CanvasText; }
  }

  .deck-column-resize {
    /* Keep the existing overlap on the scrollable side; only move the cue. */
    --deck-column-resize-reach: 4px;
    --deck-column-resize-cue: calc(var(--deck-column-resize-reach) + var(--deck-pane-gap) / 2);
    position: absolute; top: 0; left: calc(100% - var(--deck-column-resize-reach)); width: 20px; height: 100%;
    z-index: 9; cursor: col-resize; touch-action: none;
    border-radius: 6px; background: transparent;
  }
  /* Keep the whole resize target, but emphasize only the small grip until drag. */
  :is(.deck-resizer, .deck-column-resize)[data-resizing]::before {
    content: ""; position: absolute; inset: 0 auto 0 50%; width: 2px;
    pointer-events: none; background: var(--deck-interaction-cue);
  }
  .deck-column-resize[data-resizing]::before { left: var(--deck-column-resize-cue); transform: translateX(-50%); }
  .deck-resizer > span, .deck-column-resize > span {
    position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%);
    width: 2px; height: 28px; border-radius: 2px;
    background: var(--deck-border-strong); pointer-events: none;
  }
  .deck-column-resize > span { left: var(--deck-column-resize-cue); }
  :is(.deck-resizer, .deck-column-resize, .deck-row-resize):focus-visible { outline: none; }
  :is(.deck-resizer:not(:disabled), .deck-column-resize, .deck-row-resize):is(:hover, :focus-visible) > span {
    background: var(--deck-interaction-cue);
  }
  :is(.deck-resizer, .deck-column-resize, .deck-row-resize):focus-visible > span {
    outline: 2px solid var(--deck-interaction-cue); outline-offset: 2px;
  }
  :is(.deck-resizer, .deck-column-resize, .deck-row-resize)[data-resizing] > span { visibility: hidden; }
  :is(.deck-layout-mode, .deck-pane-width-modes) { display: flex; gap: 6px; }
  :is(.deck-layout-mode, .deck-pane-width-modes) .deck-add-item {
    flex: 1 1 0;
    min-width: 0;
    justify-content: center;
    text-align: center;
    overflow-wrap: anywhere;
  }
  .deck-layout-mode [aria-pressed="true"] {
    color: var(--deck-selection-ink);
    background: var(--deck-selection-fill);
    border-color: var(--deck-selection-border);
  }
  .deck-column-header { flex-wrap: wrap; }
  .deck-column-actions { flex-wrap: wrap; flex-shrink: 0; max-width: 100%; }
  .deck-column .deck-field, .deck-column .deck-field--inline,
  .deck-column .deck-controls, .deck-column .mm-custom-select { min-width: 0; max-width: 100%; }
  .deck-column .deck-field--inline { flex: 1 1 180px; }
  .deck-column .deck-inline-actions { flex-wrap: wrap; min-width: 0; }
  .deck-column .deck-select, .deck-column input { min-width: 0; max-width: 100%; }
  .deck-column .mm-custom-select-chevron { flex-shrink: 0; }
  @container (max-width: 330px) {
    .deck-column-header { gap: 6px; flex-wrap: nowrap; }
    .deck-column-heading { flex: 1 1 0; min-width: 0; }
    .deck-column-actions { width: auto; flex: none; flex-wrap: nowrap; }
    .deck-column-heading .deck-title-with-icon { max-width: 100%; }
    .deck-column-heading .deck-title-with-icon > span:last-child:not(:first-child) {
      min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }
    .deck-column .deck-stack--controls > .deck-inline-actions:first-child { gap: 4px; flex-wrap: nowrap; }
    .deck-column .deck-stack--controls > .deck-inline-actions:first-child .deck-icon-button {
      width: 32px; min-width: 32px; height: 32px; padding: 0; flex: none;
    }
  }

  .deck-column-body { display: contents; }
  .deck-columns--two-rows .deck-column { overflow: hidden; }
  .deck-columns--two-rows .deck-column-body {
    display: flex; flex-direction: column; gap: 10px;
    flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden;
  }
  /* Widen the clipping box, not the controls, when the feed uses the side padding. */
  .deck-shell[data-post-style="mattermost"] .deck-columns--two-rows .deck-column-body:has(.deck-post-list) {
    margin-inline: calc(-1 * var(--deck-post-list-bleed-start)) calc(-1 * var(--deck-post-list-bleed-end));
    padding-inline: var(--deck-post-list-bleed-start) var(--deck-post-list-bleed-end);
  }
  .deck-columns--two-rows .deck-post-list { min-height: 120px; }
  .deck-columns--two-rows .mm-custom-select-menu { position: relative; top: auto; margin-top: 8px; }

  .deck-columns--two-rows .deck-column-row { position: relative; }
  .deck-columns--two-rows[data-row-count="2"] .deck-column-row:first-child { flex-grow: var(--deck-top-row-grow, 50); }
  .deck-columns--two-rows[data-row-count="2"] .deck-column-row:nth-child(2) { flex-grow: var(--deck-bottom-row-grow, 50); }
  .deck-scroll-wrap--multi { overflow-x: hidden; overflow-y: auto; overscroll-behavior-y: contain; }
  .deck-scroll-wrap--multi .deck-columns { flex: 1 0 auto; min-height: var(--deck-multi-min-height); }
  .deck-scroll-wrap--multi .deck-column-row { min-height: 248px; }
  .deck-scroll-wrap--multi .deck-row-scroll { height: auto; }
  .deck-scroll-wrap--multi .deck-columns[data-row-sizing] { flex: 0 0 auto; height: auto; min-height: 0; }
  .deck-scroll-wrap--multi .deck-columns[data-row-sizing] .deck-column-row {
    flex: 0 0 var(--deck-row-height, 248px);
    height: var(--deck-row-height, 248px);
  }
  .deck-scroll-wrap--multi:has(.deck-columns[data-row-sizing="dragging"]) { overflow-anchor: none; }
  .deck-scroll-wrap--multi .deck-column-row:last-of-type > .deck-row-resize--individual {
    bottom: 0; --deck-row-resize-cue: 50%;
  }
  .deck-row-resize {
    /* Do not move the hit area up onto this row's horizontal scrollbar. */
    --deck-row-resize-cue: calc(var(--deck-pane-gap) / 2);
    position: absolute; left: 0; right: 0; bottom: -12px; height: 12px;
    cursor: row-resize; touch-action: none; z-index: 10;
  }
  .deck-row-resize > span {
    position: absolute; top: var(--deck-row-resize-cue); left: 50%; transform: translate(-50%, -50%);
    width: 28px; height: 2px; border-radius: 2px;
    background: var(--deck-border-strong); pointer-events: none;
  }
  .deck-row-resize[data-resizing]::before {
    content: ""; position: absolute; inset: var(--deck-row-resize-cue) 0 auto; height: 2px;
    transform: translateY(-50%); pointer-events: none; background: var(--deck-interaction-cue);
  }

  .deck-row-scroll { display: flex; gap: var(--deck-pane-gap); flex: none; width: max-content; height: 100%; min-height: 0; }
  .deck-columns--focus .deck-row-scroll { flex: 1 1 auto; width: 100%; min-width: 0; }
  .deck-columns--two-rows { width: 100%; max-width: 100%; }
  .deck-columns--two-rows .deck-column-row { width: 100%; min-width: 0; }
  .deck-columns--two-rows .deck-row-scroll {
    display: flex; flex: 1 1 auto; min-width: 0; height: 100%;
    /* The workspace already provides the outer gutter. */
    overflow-x: auto; overflow-y: hidden;
    overscroll-behavior-x: contain;
    scrollbar-color: rgba(143, 164, 193, 0.45) transparent;
  }

  /* The row hands its remaining space to equally sized panes. Keep the
     persisted manual width untouched, and scroll if minimum widths do not fit. */
  .deck-columns[data-auto-pane-widths="true"] { width: 100%; }
  .deck-columns[data-auto-pane-widths="true"] :is(.deck-column-row, .deck-row-scroll) { width: 100%; min-width: 0; }
  .deck-columns[data-auto-pane-widths="true"] .deck-pane-frame:not([data-pane-full-height]) {
    flex: 1 0 ${MIN_PREFERRED_COLUMN_WIDTH}px;
    min-width: ${MIN_PREFERRED_COLUMN_WIDTH}px;
  }
  .deck-columns[data-auto-pane-widths="true"] .deck-pane-frame:not([data-pane-full-height]):is([data-pane-width-locked], [data-pane-width-preview]) {
    flex: 0 0 var(--deck-column-width);
    /* Keep saved wide locks reversible when the window shrinks. */
    max-width: 100%;
  }
  .deck-columns[data-auto-pane-widths="true"] .deck-pane-frame:not([data-pane-full-height]) > .deck-column {
    width: 100%; min-width: 0; max-width: 100%;
  }
  .deck-full-height-slot { display: none; }
  .deck-spanning-rows { display: contents; }
  .deck-columns--full-height { flex-direction: row; }
  .deck-columns--full-height .deck-full-height-slot {
    display: flex; align-self: stretch; flex: 0 1 auto; min-width: ${MIN_PREFERRED_COLUMN_WIDTH}px;
    max-width: calc(100% - ${MIN_PREFERRED_COLUMN_WIDTH}px - var(--deck-pane-gap)); min-height: 0;
  }
  .deck-columns--full-height .deck-full-height-slot > .deck-pane-frame { height: auto; min-height: 0; max-width: 100%; }
  .deck-full-height-slot > .deck-pane-frame > .deck-column { width: 100%; min-width: 0; max-width: 100%; }

  /* Size the shared left pane from the fullest row, then let the normal row
     flex rules distribute the remaining width independently in each row. */
  .deck-columns--full-height[data-auto-pane-widths="true"] {
    container-type: inline-size;
    --deck-auto-span-track: max(${MIN_PREFERRED_COLUMN_WIDTH}px,
      calc((100cqw - var(--deck-ordinary-columns) * var(--deck-pane-gap)) / (1 + var(--deck-ordinary-columns))));
  }
  .deck-columns--full-height[data-auto-pane-widths="true"]
    > .deck-full-height-slot:has(> .deck-pane-frame:not([data-pane-width-locked], [data-pane-width-preview])) {
    flex: 0 0 var(--deck-auto-span-track);
  }
  .deck-columns--full-height[data-auto-pane-widths="true"]
    > .deck-full-height-slot > .deck-pane-frame:not([data-pane-width-locked], [data-pane-width-preview]) {
    width: 100%;
  }
  .deck-columns--full-height .deck-spanning-rows {
    display: flex; flex: 1 1 0; min-width: 0; min-height: 0; flex-direction: column; gap: var(--deck-pane-gap);
  }
  /* Native outer scrolling just reveals a fixed-width workspace. Keep the row
     scrollers separate, so the post and pane widths do not change per scroll tick. */
  .deck-scroll-wrap[data-full-height-scroll] {
    overflow-x: auto;
    overscroll-behavior-x: contain;
  }
  .deck-scroll-wrap[data-full-height-scroll]:focus-visible {
    outline: 1px solid var(--deck-border-strong); outline-offset: -1px;
  }
  .deck-scroll-wrap[data-full-height-scroll] .deck-columns--full-height .deck-full-height-slot {
    flex-shrink: 0;
    /* The right side has a separate viewport now. Keep the preferred tall
       width where possible, while leaving a glimpse of the right-hand rows. */
    max-width: calc(100% - 32px);
  }
  .deck-scroll-wrap[data-full-height-scroll] .deck-columns--full-height .deck-spanning-rows {
    flex: 0 0 100%;
    /* The padding is part of the scrollable box but does not narrow the rows.
       Keep both insets when the left pane has scrolled fully out of view. */
    box-sizing: content-box;
    padding-inline-end: var(--deck-pane-gap);
  }
  .deck-view-section {
    flex: none; min-width: 0; display: flex; flex-direction: column; gap: 6px;
    border-block-start: 1px solid var(--deck-border); padding-block-start: 8px;
  }
  .deck-view-section-title, .deck-pane-width-hint {
    padding-inline: 6px; font-size: calc(11px * var(--deck-font-scale));
    line-height: 1.45; color: var(--deck-text-soft); overflow-wrap: anywhere;
  }
  .deck-view-section-title { font-weight: 600; }
  .deck-pane-width-hint { margin: 0; }
  :is(.deck-add-menu--views, .deck-add-menu--compact)
    :is(.deck-pane-width-modes, .deck-layout-mode:not(.deck-add-placement)) [aria-pressed="true"] {
    color: var(--deck-selection-ink);
    background: var(--deck-menu-selection-fill);
    border-color: var(--deck-selection-border);
    font-weight: 600;
  }
  .deck-pane-width-modes .deck-add-item { gap: 6px; padding-inline: 8px; }
  .deck-pane-width-modes .deck-add-item > span { min-inline-size: 0; }
  :is(.deck-add-menu--views, .deck-add-menu--compact)
    :is(.deck-pane-width-modes, .deck-layout-mode:not(.deck-add-placement)) [aria-pressed="false"]:not(:disabled):hover {
    background: color-mix(in srgb, var(--deck-text) 9%, var(--deck-menu-surface));
    border-color: var(--deck-border-strong);
  }
  :is(.deck-add-menu--views, .deck-add-menu--compact)
    :is(.deck-pane-width-modes, .deck-layout-mode:not(.deck-add-placement)) [aria-pressed="true"]:not(:disabled):hover {
    background: color-mix(in srgb, var(--deck-selection-hue) 19%, var(--deck-menu-surface));
  }
  .deck-pane-width-modes .deck-add-item:focus-visible {
    outline: 2px solid var(--deck-accent); outline-offset: -2px;
  }
  .deck-pane-width-modes .deck-add-item:disabled,
  .deck-add-menu .deck-layout-action:disabled {
    opacity: .58; cursor: default;
  }

  .deck-columns[data-pane-header-drag] .deck-pane-frame:not([data-pane-full-height]) .deck-column-heading h2 {
    user-select: none; touch-action: none;
  }
  @media (any-hover: hover) and (any-pointer: fine) {
    .deck-columns[data-pane-header-drag] .deck-pane-frame:not([data-pane-full-height])
      :is(.deck-column-header, .deck-column-header [data-pane-reorder-trigger]) { cursor: grab; }
    /* Non-drag controls retain their own cursor instead of inheriting the header's. */
    :where(.deck-columns[data-pane-header-drag] .deck-column-header)
      :where(button:not([data-pane-reorder-trigger]), a, input, textarea, select, label, summary, [tabindex],
        [role="button"], [role="link"], [contenteditable]:not([contenteditable="false"]),
        :is(p, [data-deck-tooltip]):not(.deck-column-heading > p, .deck-mention-subtitle > p),
        .deck-badge, .deck-column-loading-status) { cursor: auto; }
  }
  .deck-columns--dragging, .deck-columns--dragging * { cursor: grabbing !important; user-select: none; }
  .deck-columns--dragging:focus { outline: none; }
  .deck-pane-frame--dragging { display: none; }
  .deck-pane-frame--dragging[data-pane-full-height] { display: flex; opacity: .38; pointer-events: none; }
  /* Keep the move placeholder and both pair zones on the same outer footprint. */
  .deck-drop-placeholder, .deck-pane-frame[data-pane-pair-action]::after {
    box-sizing: border-box; border: 2px dashed var(--deck-accent); border-radius: 12px;
  }
  .deck-pane-frame[data-pane-pair-action]::after {
    content: ""; position: absolute; inset: 0; z-index: 12; pointer-events: none;
    border-style: solid;
  }
  .deck-drop-placeholder {
    flex: none; height: 100%; min-width: 0;
    background-color: color-mix(in srgb, var(--deck-accent) 24%, var(--deck-panel));
    background-image: repeating-linear-gradient(135deg, transparent 0 10px, color-mix(in srgb, var(--deck-accent) 10%, transparent) 10px 20px);
    color: var(--deck-text); padding: 18px; overflow: hidden;
    text-overflow: ellipsis; white-space: nowrap; pointer-events: none;
  }
  .deck-drop-placeholder[data-full-height-drop] { max-width: 280px; }
  .deck-full-height-drop-hint {
    display: block; margin-block-start: 6px; white-space: normal; overflow-wrap: anywhere;
    line-height: 1.35; font-size: calc(12px * var(--deck-font-scale)); font-weight: 600;
  }
  .deck-drop-placeholder--outside { opacity: 0.35; }
  .deck-drop-placeholder--swap-origin {
    display: grid; place-items: center; padding: 10px;
    border-color: color-mix(in srgb, var(--deck-accent) 72%, var(--deck-border-strong));
    background: color-mix(in srgb, var(--deck-accent) 11%, var(--deck-panel));
    white-space: normal;
  }
  .deck-pane-full-height-swap-vacancy {
    display: grid; gap: 4px; justify-items: center; min-inline-size: 0; max-inline-size: 100%;
    text-align: center; overflow-wrap: anywhere; font-size: calc(12px * var(--deck-font-scale)); line-height: 1.35;
  }
  .deck-pane-full-height-swap-vacancy > span { color: var(--deck-text-soft); font-weight: 600; }
  .deck-pane-full-height-swap-vacancy > strong {
    display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
  }
  /* Use one visual layer in both modes. The real grip remains in place. */
  [data-pane-full-height-swap-target] > .deck-pane-order-grip,
  [data-pane-pair-action] > .deck-pane-order-grip { opacity: 0; }
  .deck-pane-full-height-swap-hint {
    position: absolute; inset: 2px; z-index: 12; display: grid; place-items: center; padding: 8px;
    border: 2px solid var(--deck-button-bg); border-radius: 10px;
    background: color-mix(in srgb, color-mix(in srgb, var(--deck-accent) 24%, var(--deck-panel)) 86%, transparent);
    pointer-events: none; text-align: center; font-size: calc(12px * var(--deck-font-scale)); font-weight: 700;
  }
  .deck-pane-full-height-swap-hint > span {
    min-width: 0; max-width: 100%; overflow-wrap: anywhere; border-radius: 7px; padding: 9px 13px;
    color: var(--deck-button-text); background: var(--deck-button-bg);
  }
  @media (forced-colors: active) {
    .deck-pane-full-height-swap-hint, .deck-drop-placeholder--swap-origin { border-color: Highlight; background: Canvas; }
    .deck-pane-full-height-swap-hint > span { forced-color-adjust: none; background: Highlight; color: HighlightText; }
  }
  .deck-drag-ghost, .deck-pane-pair-cursor {
    position: fixed; left: 0; top: 0; z-index: 10000; pointer-events: none;
    width: max-content; max-width: 280px; padding: 12px 16px;
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    border: 1px solid var(--deck-accent); border-radius: 10px;
    background: var(--deck-panel); color: var(--deck-text);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.22); font-weight: 600;
  }
  .deck-pane-pair-cursor { display: flex; align-items: center; gap: 6px; }
  .deck-pane-pair-cursor-action, .deck-pane-pair-cursor-separator { flex: none; }
  .deck-pane-pair-cursor-separator { opacity: .65; }
  .deck-pane-pair-cursor-destination { min-inline-size: 0; overflow: hidden; text-overflow: ellipsis; }
  .deck-drag-ghost--outside { opacity: 0.5; }
  /* Both drop zones get a fill; the pointer strengthens just one zone. */
  [data-pane-pair-action] {
    --deck-pair-inactive-fill: color-mix(in srgb, var(--deck-selection-hue) 18%, transparent);
    --deck-pair-active-fill: color-mix(in srgb, var(--deck-selection-hue) 36%, transparent);
  }
  /* Paint the pane's top padding as part of the header. The .deck-column
     border and overflow clip supply the same inner corner shape in every
     layout, including the narrower container-query header. */
  .deck-pane-merge-preview {
    inset-block: calc(0px - var(--deck-pane-top-inset)) 0;
    inset-inline-start: calc(0px - var(--deck-pane-header-bleed-start));
    inset-inline-end: calc(0px - var(--deck-pane-header-bleed-end));
    position: absolute; z-index: 3;
    overflow: hidden; pointer-events: none;
    display: grid; place-items: center; padding-inline: 8px;
    background: linear-gradient(var(--deck-pair-inactive-fill), var(--deck-pair-inactive-fill)), var(--deck-panel);
    color: var(--deck-text);
    box-shadow: inset 0 -1px 0 var(--deck-selection-border);
  }
  [data-pane-merge-header] > .deck-pane-merge-preview {
    background: linear-gradient(var(--deck-pair-active-fill), var(--deck-pair-active-fill)), var(--deck-panel);
  }
  .deck-pane-merge-icon { flex: none; position: relative; inline-size: 17px; block-size: 17px; }
  .deck-pane-merge-icon::before, .deck-pane-merge-icon::after {
    content: ""; position: absolute; inline-size: 11px; block-size: 10px; border: 1.5px solid currentColor; border-radius: 2px;
  }
  .deck-pane-merge-icon::before { inset-inline-start: 0; inset-block-start: 0; }
  .deck-pane-merge-icon::after { inset-inline-end: 0; inset-block-end: 0; background: var(--deck-panel); }
  .deck-pane-merge-labels { display: grid; justify-items: center; gap: 3px; min-inline-size: 0; max-inline-size: 100%; }
  .deck-pane-merge-labels > strong { display: flex; align-items: center; gap: 6px; min-inline-size: 0; max-inline-size: 100%; font-size: calc(13px * var(--deck-font-scale)); }
  .deck-pane-merge-labels > span, .deck-pane-merge-labels > strong > span:last-child {
    min-inline-size: 0; max-inline-size: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .deck-pane-merge-labels > span { font-size: calc(11px * var(--deck-font-scale)); }
  .deck-pane-merge-summary { display: flex; align-items: baseline; gap: 5px; }
  .deck-pane-merge-summary > span:last-child { flex: none; }
  .deck-pane-merge-destination {
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-inline-size: 0;
    padding-inline-end: 5px; border-inline-end: 1px solid var(--deck-selection-border);
  }
  .deck-pane-pair-body-preview {
    position: absolute; z-index: 3; inset-inline: 0; inset-block-end: 0;
    --deck-pair-inner-radius: calc(var(--deck-pane-corner-radius) - var(--deck-pane-border-width));
    border-end-start-radius: var(--deck-pair-inner-radius);
    border-end-end-radius: var(--deck-pair-inner-radius);
    pointer-events: none;
    background: var(--deck-pair-inactive-fill);
  }
  [data-pane-pair-action="swap"] .deck-pane-pair-body-preview {
    background: var(--deck-pair-active-fill);
  }
  .deck-pane-merge-body-hint {
    position: absolute; inset: 0; margin: auto; inline-size: max-content; block-size: max-content;
    display: flex; align-items: center; gap: 6px; box-sizing: border-box; padding-block: 8px;
    max-inline-size: calc(100% - 24px); pointer-events: none;
    color: var(--deck-text); font-size: calc(13px * var(--deck-font-scale)); font-weight: 650;
  }
  .deck-pane-merge-body-hint::before {
    content: ""; position: absolute; z-index: -1; inset: 0 -10px;
    background: radial-gradient(ellipse at center, color-mix(in srgb, var(--deck-selection-hue) 18%, var(--deck-panel)) 35%, transparent 75%);
  }
  [data-pane-pair-action="swap"] .deck-pane-merge-body-hint::before {
    background: radial-gradient(ellipse at center, color-mix(in srgb, var(--deck-selection-hue) 36%, var(--deck-panel)) 35%, transparent 75%);
  }
  .deck-pane-merge-body-icon { flex: none; font-size: calc(17px * var(--deck-font-scale)); line-height: 1; }
  .deck-pane-merge-body-hint > span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  @media (forced-colors: active) {
    .deck-pane-frame[data-pane-pair-action]::after { border-color: Highlight; }
  }
  .deck-drop-placeholder--merge {
    opacity: .7; border: 1px solid var(--deck-border); background: var(--deck-panel); color: var(--deck-text-soft);
  }
  /* The source remains identified in its original slot. A cursor ghost
     over the pair would obscure the centered legend on normal mouse paths. */
  .deck-drag-ghost--merge { visibility: hidden; }
  .deck-pane-merge-preview[data-pane-duplicate-header] {
    background: var(--deck-panel); color: var(--deck-text-soft);
    box-shadow: inset 0 -1px 0 var(--deck-border);
  }
  [data-pane-pair-cursor-action="duplicate"] .deck-pane-pair-cursor-action {
    min-inline-size: 0; flex: 0 1 auto; overflow: hidden; text-overflow: ellipsis;
  }
  .deck-pane-merge-feedback {
    position: absolute; z-index: 20; inset-inline-end: 12px; inset-block-end: 12px;
    max-inline-size: calc(100% - 24px); display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
    padding: 6px 8px 6px 10px;
    background-color: var(--deck-panel);
    color: var(--deck-text);
    border: 1px solid var(--deck-border-strong); border-radius: 7px;
    box-shadow: 0 4px 14px rgba(0, 0, 0, .18); font-size: calc(12px * var(--deck-font-scale));
  }
  .deck-pane-merge-feedback button {
    cursor: pointer; border: 1px solid var(--deck-border); border-radius: 4px;
    padding: 3px 6px; background: var(--deck-panel); color: var(--deck-text); font: inherit;
  }
  .deck-pane-merge-feedback button:focus-visible { outline: 2px solid var(--deck-accent); outline-offset: 1px; }
  .deck-pane-merge-dismiss svg { inline-size: 12px; block-size: 12px; vertical-align: middle; }
  @media (forced-colors: active) {
    .deck-pane-merge-preview { border-block-end: 1px solid Highlight; }
    .deck-pane-merge-body-hint::before { display: none; }
    [data-pane-merge-header] > .deck-pane-merge-preview,
    [data-pane-pair-action="swap"] .deck-pane-pair-body-preview {
      forced-color-adjust: none; background: Highlight; color: HighlightText;
    }
    [data-pane-pair-action="swap"] .deck-pane-merge-body-hint { color: inherit; }
    [data-pane-merge-header] .deck-pane-merge-icon::after { background: Highlight; }
  }
  /* An unobtrusive cue only while this scroll port is actually moving. */
  .deck-drag-scroll-edges {
    position: fixed; pointer-events: none; z-index: 9999; contain: strict;
  }
  .deck-drag-scroll-edges::before, .deck-drag-scroll-edges::after {
    position: absolute; top: calc(50% - 14px); width: 5px; height: 28px;
    pointer-events: none; border-radius: 3px;
    background: color-mix(in srgb, var(--deck-text) 44%, var(--deck-panel));
  }
  .deck-drag-scroll-edges[data-scroll-edges~="left"]::before { content: ""; left: 0; }
  .deck-drag-scroll-edges[data-scroll-edges~="right"]::after { content: ""; right: 0; }
  @media (forced-colors: active) {
    .deck-drag-scroll-edges::before, .deck-drag-scroll-edges::after { background: Highlight; }
  }

  /* Keep header tools in their own stable slot across hover and focus states. */
  @media (hover: hover) and (pointer: fine) {
    .deck-column-header { flex-wrap: nowrap; }
    .deck-column-heading { flex: 0 1 auto; }
    .deck-column-heading .deck-title-with-icon { max-width: 100%; }
    .deck-column-heading .deck-title-with-icon > span:last-child:not(:first-child) {
      min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }
    .deck-column-actions { flex-wrap: nowrap; width: auto; max-width: none; }
    /* Opacity keeps the controls reachable by Tab without changing the title's width. */
    .deck-column-actions > button { opacity: 0; pointer-events: none; }
    .deck-column:hover > .deck-column-header:not(:has(.deck-column-heading h2:focus-visible:not([data-pointer-focus]), .deck-pane-title-trigger:focus-visible)) > .deck-column-actions > button,
    .deck-column-actions:has(> button:focus-visible) > button,
    /* Keep only the active popover trigger or the way back from a focused pane.
       The search field has its own close button; typing must not pin the header. */
    .deck-column-actions > [data-pane-control="focus"][aria-pressed="true"] {
      opacity: 1; pointer-events: auto;
    }
    .deck-column-header > .deck-badge { flex: none; }
  }

.deck-rename-dialog {
  width: min(360px, calc(100vw - 48px)); max-height: calc(100vh - 48px);
  box-sizing: border-box; border: 1px solid var(--deck-border); border-radius: 12px;
  padding: 20px; background: var(--deck-panel); color: var(--deck-text);
  box-shadow: 0 12px 40px #0004;
}
.deck-rename-dialog::backdrop { background: #0005; }
.deck-area-dialog {
  position: fixed; inset: auto; margin: 0;
  left: var(--deck-dialog-x, 50vw); top: var(--deck-dialog-y, 50vh); transform: translate(-50%, -50%);
  width: min(360px, var(--deck-dialog-width, calc(100vw - 24px)));
  max-height: var(--deck-dialog-height, calc(100vh - 24px));
  padding: 16px; overflow-wrap: anywhere;
}
.deck-area-dialog::backdrop { clip-path: var(--deck-dialog-mask, inset(50%)); }
.deck-area-dialog form > div { flex-wrap: wrap; }
.deck-area-dialog input { min-width: 0; }
.deck-rename-dialog form { display: flex; flex-direction: column; gap: 12px; }
.deck-rename-dialog label { font-weight: 600; }
.deck-rename-dialog input { width: 100%; box-sizing: border-box; padding: 8px; font: inherit; background: var(--deck-panel-2); color: var(--deck-text); border: 1px solid var(--deck-border-strong); border-radius: 6px; }
.deck-rename-dialog p { margin: 0; font-size: 12px; }
.deck-rename-dialog form > div { display: flex; justify-content: flex-end; gap: 8px; }
.deck-rename-dialog button { padding: 6px 12px; font: inherit; cursor: pointer; border-radius: 6px; border: 1px solid var(--deck-border-strong); background: var(--deck-panel-2); color: var(--deck-text); }
.deck-rename-dialog button[type="submit"] { background: var(--deck-accent); color: var(--deck-panel); }
.deck-delete-view-dialog p { overflow-wrap: anywhere; }
.deck-delete-view-dialog button[type="submit"] { background: var(--deck-danger); color: var(--deck-panel); }
.deck-save-view-dialog button[type="submit"]:disabled { opacity: .55; cursor: not-allowed; }

.deck-layout-tip { container-type: inline-size; display: flex; align-items: center; flex: 0 0 auto; gap: 10px; padding: 7px 12px; border-bottom: 1px solid var(--deck-border); background: linear-gradient(100deg, color-mix(in srgb, var(--deck-accent) 9%, var(--deck-panel)), var(--deck-panel)); }
.deck-layout-tip-preview { display: grid; place-items: center; width: 32px; height: 32px; flex-shrink: 0; border-radius: 8px; color: var(--deck-accent); background: color-mix(in srgb, var(--deck-accent) 10%, var(--deck-panel)); }
.deck-layout-tip-copy { display: flex; flex-direction: column; gap: 2px; flex: 1; min-width: 0; }
.deck-layout-tip-copy strong { font-size: 12px; font-weight: 600; }
.deck-feature-update { column-gap: 7px; padding-block: 5px; margin-block-start: 8px; }
.deck-feature-update .deck-layout-tip-copy strong { white-space: normal; overflow-wrap: anywhere; }
.deck-feature-update .deck-layout-tip-try { flex-shrink: 0; max-width: min(42%, 180px); }
.deck-feature-update .deck-layout-tip-try span { white-space: normal; overflow-wrap: anywhere; }
.deck-feature-update button.deck-feature-update-secondary { background: var(--deck-panel); }
.deck-feature-update button.deck-feature-update-secondary:hover { background: color-mix(in srgb, var(--deck-accent) 10%, var(--deck-panel)); }
.deck-feature-update button:disabled { opacity: .58; cursor: wait; }
@container (max-width: 350px) {
  .deck-feature-update .deck-layout-tip-preview { display: none; }
  .deck-feature-update .deck-layout-tip-copy { display: flex; }
  .deck-feature-update .deck-layout-tip-try { flex: 0 1 auto; }
}
.deck-layout-tip-copy small { color: var(--deck-text-soft); font-size: 11px; }
.deck-layout-tip-copy strong, .deck-layout-tip-copy small { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.deck-layout-tip button { color: var(--deck-text); font: inherit; cursor: pointer; min-height: 30px; border-radius: 7px; }
.deck-layout-tip .deck-layout-tip-try { display: flex; align-items: center; justify-content: center; gap: 7px; flex: 0 1 auto; min-width: 0; padding: 4px 10px; font-size: 12px; font-weight: 600; border: 1px solid color-mix(in srgb, var(--deck-accent) 35%, var(--deck-border)); background: color-mix(in srgb, var(--deck-accent) 10%, var(--deck-panel)); }
.deck-layout-tip-try span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.deck-layout-tip .deck-layout-tip-dismiss { display: grid; place-items: center; width: 28px; padding: 0; flex-shrink: 0; border: 0; background: transparent; color: var(--deck-text-soft); font-size: 16px; }
.deck-layout-tip button:hover { background: color-mix(in srgb, var(--deck-accent) 18%, var(--deck-panel)); }
.deck-layout-tip button:focus-visible { outline: 2px solid var(--deck-accent); outline-offset: 2px; }
@container (max-width: 500px) { .deck-layout-tip-copy small { display: none; } }
@container (max-width: 350px) { .deck-layout-tip:not(.deck-feature-update) .deck-layout-tip-copy { display: none; } .deck-layout-tip .deck-layout-tip-try { flex: 1; } }
.deck-feature-update:has(.deck-feature-update-secondary) .deck-layout-tip-preview { display: none; }

${tooltipCss}

/* Editing owns the header interaction until its dialog closes. */
.deck-column:has(.deck-rename-dialog:not(.deck-pane-remove-dialog)[open]) > .deck-column-header > .deck-column-actions {
  visibility: hidden; opacity: 0; pointer-events: none;
}

  .deck-pane-settings:popover-open {
    --deck-pane-settings-gap: 10px;
    --deck-pane-divider-gap: 5px;
    position: fixed;
    inset: auto;
    margin: 0;
    box-sizing: border-box;
    width: 290px;
    outline: none;
    padding: 12px;
    gap: var(--deck-pane-settings-gap);
    overflow: auto;
    overscroll-behavior: contain;
    color: var(--deck-text);
    background: var(--deck-panel);
    border: 1px solid var(--deck-border-strong);
    border-radius: 9px;
    box-shadow: 0 8px 24px rgba(8, 20, 40, .22);
  }
  .deck-pane-settings:not(:popover-open) { display: none; }
  .deck-pane-settings::backdrop { background: transparent; pointer-events: none; }
  .deck-pane-settings-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .deck-pane-settings-title { margin: 0; font-size: 14px; line-height: 1.4; }
  .deck-pane-settings-header:has(.deck-pane-remove-shortcut) { position: relative; }
  .deck-pane-remove-shortcut {
    display: grid; place-items: center; flex: none; inline-size: 30px; block-size: 30px; padding: 0;
    border: 0; border-radius: 6px; color: var(--deck-text-soft); background: transparent; cursor: pointer;
  }
  .deck-pane-remove-shortcut > svg { inline-size: 14px; block-size: 14px; }
  .deck-pane-remove-shortcut:is(:hover, :focus-visible) {
    color: color-mix(in srgb, var(--deck-danger) 84%, var(--deck-text));
    background: color-mix(in srgb, var(--deck-danger) 10%, var(--deck-panel));
  }
  .deck-pane-remove-shortcut:focus-visible { outline: 2px solid var(--deck-accent); outline-offset: -2px; }
  /* Keep this hint in its native settings popover's top layer. */
  .deck-pane-remove-shortcut-hint {
    position: absolute; inset-block-start: calc(100% + 4px); inset-inline-end: 0; z-index: 1;
    inline-size: max-content; max-inline-size: 100%; pointer-events: none; visibility: hidden;
  }
  .deck-pane-remove-shortcut:focus-visible + .deck-pane-remove-shortcut-hint { visibility: visible; }
  @media (hover: hover) and (pointer: fine) {
    .deck-pane-remove-shortcut:hover + .deck-pane-remove-shortcut-hint { visibility: visible; transition: visibility 0s .45s; }
  }
  @media (hover: none), (pointer: coarse) {
    .deck-pane-remove-shortcut { inline-size: 44px; block-size: 44px; }
  }
  .deck-pane-settings-group {
    min-width: 0; display: flex; flex-direction: column; gap: 7px;
    border-block-start: 1px solid var(--deck-border); padding-block-start: 8px;
  }
  .deck-pane-settings-group-title {
    margin: 0; padding-inline: 3px; font-size: calc(11px * var(--deck-font-scale));
    line-height: 1.4; font-weight: 650; color: var(--deck-text-soft);
  }
  .deck-pane-settings-group .deck-pane-rename-action {
    align-self: flex-start; margin-inline-start: 0;
  }
  .deck-pane-settings-group .deck-pane-reorder-section { border-block-start: 0; padding-block-start: 0; }
  .deck-pane-settings-group[data-pane-settings-section="management"] + .deck-pane-settings-footer {
    margin-block-start: calc(var(--deck-pane-divider-gap) - var(--deck-pane-settings-gap));
  }
  .deck-pane-settings .deck-pane-rename-action { color: var(--deck-accent); }
  .deck-pane-settings .deck-pane-rename-action:focus-visible { outline: 2px solid var(--deck-accent); outline-offset: 1px; }
  @media (pointer: coarse) { .deck-pane-settings .deck-pane-rename-action { min-block-size: 40px; } }
  .deck-column-header { flex-wrap: nowrap; gap: 6px; }
  .deck-column-heading { flex: 1 1 0; min-width: 0; }
  .deck-column-heading h2 { inline-size: max-content; max-inline-size: 100%; }
  .deck-column-header > .deck-column-actions { flex: none; flex-wrap: nowrap; }
  .deck-pane-title-trigger {
    display: inline-flex; align-items: center; gap: 3px; min-width: 0; flex: 1 1 auto;
    padding: 3px 4px; margin-inline-start: -4px; border: 0; border-radius: 5px;
    color: inherit; background: transparent; font: inherit; text-align: start; cursor: pointer;
  }
  /* The glyph wrapper must not add a text baseline below its SVG. */
  .deck-pane-title-trigger .deck-title-type-glyph {
    display: inline-flex; align-items: center; justify-content: center; flex: none;
    inline-size: var(--deck-pane-title-glyph-size);
  }
  .deck-pane-title-trigger > svg { flex: none; width: 13px; height: 13px; }
  .deck-pane-title-trigger > .deck-chevron { width: 12px; height: 12px; stroke-width: 1.15; }
  .deck-pane-title-trigger > :is(.deck-pane-refresh-paused, .deck-pane-arrival-muted) { color: var(--deck-text-soft); width: 12px; height: 12px; }
  .deck-arrival-mute-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; min-width: 0; padding-inline: 3px; }
  .deck-pane-settings .deck-arrival-mute-actions button {
    min-height: 26px; min-width: 0; padding: 3px 8px; font-size: calc(11px * var(--deck-font-scale));
    white-space: normal; overflow-wrap: anywhere; line-height: 1.4;
  }
  .deck-arrival-mute-actions time { min-width: 0; color: var(--deck-text); font-size: calc(11px * var(--deck-font-scale));
    line-height: 1.4; overflow-wrap: anywhere; }
  .deck-arrival-mute .deck-arrival-mute-hint { margin: 0; padding-inline: 3px; color: var(--deck-text-soft);
    font-size: calc(11px * var(--deck-font-scale)); line-height: 1.4; overflow-wrap: anywhere; }
  .deck-column-heading .deck-pane-title-trigger > .deck-title-with-icon {
    min-width: 0; max-width: none; overflow: hidden; gap: var(--deck-pane-title-glyph-gap);
  }
  .deck-pane-title-trigger:is(:hover, [aria-expanded="true"]) {
    background: var(--deck-selection-fill);
  }
  .deck-pane-title-trigger:focus-visible { outline: 2px solid var(--deck-accent); outline-offset: -2px; }
  .deck-channel-heading-line { display: flex; align-items: center; gap: 3px; min-width: 0; block-size: var(--deck-pane-title-height); }
  [data-pane-single-line] .deck-channel-heading-line { block-size: var(--deck-pane-title-height); }
  .deck-channel-heading-line > h2 { min-width: 0; flex: 0 1 max-content; }
  @container (max-width: 240px) {
    .deck-column > .deck-column-header {
      --deck-pane-header-narrow-offset: 5px;
      --deck-pane-title-inset: 2px;
      --deck-pane-title-glyph-gap: 3px;
      --deck-pane-header-bleed-start: calc(var(--deck-pane-pad-inline-start) - var(--deck-pane-header-narrow-offset));
      --deck-pane-header-bleed-end: calc(var(--deck-pane-pad-inline-end) - var(--deck-pane-header-narrow-offset));
      margin-inline: calc(0px - var(--deck-pane-header-narrow-offset));
      column-gap: 3px;
    }
    .deck-channel-heading-line { gap: 1px; }
    .deck-column-heading h2 { font-size: calc(14px * var(--deck-font-scale)); }
    .deck-pane-title-trigger { padding-inline: 2px; margin-inline-start: -2px; gap: 2px; }
  }

  .deck-channel-details-actions { border-block: 1px solid var(--deck-border); padding: 4px 0; }
  .deck-channel-details-action {
    display: flex; align-items: center; gap: 7px; inline-size: 100%; box-sizing: border-box;
    min-height: 28px; padding: 3px 5px; border: 0; border-radius: 5px;
    color: var(--deck-text); background: transparent; text-decoration: none; text-align: start; font: inherit;
    font-size: 12px; cursor: pointer;
  }
  .deck-pane-quick-actions { display: none; }
  .deck-pane-quick-actions > button > svg { width: 15px; height: 15px; }
  .deck-pane-quick-actions > button { font-size: calc(12px * var(--deck-font-scale)); }
  .deck-pane-quick-actions > button:focus-visible { outline: 2px solid var(--deck-accent); outline-offset: -2px; }
  @media (pointer: coarse) { .deck-pane-quick-actions > button { min-block-size: 40px; } }
  .deck-pane-team-context { display: flex; justify-content: space-between; gap: 8px;
    color: var(--deck-text-soft); font-size: calc(12px * var(--deck-font-scale)); }
  .deck-pane-team-context > strong { min-width: 0; overflow-wrap: anywhere; color: var(--deck-text); }
  @container (max-width: 280px) {
    /* Let the title use the space even when header icons would be transparent. */
    .deck-column > .deck-column-header > .deck-column-actions { display: none; }
    .deck-pane-quick-actions { display: grid; gap: 2px; }
  }
  @media (pointer: coarse) { .deck-channel-members-menu-action { min-block-size: 40px; } }
  .deck-channel-members-menu-action:focus-visible { outline: 2px solid var(--deck-accent); outline-offset: -2px; }
  .deck-channel-details-action > span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .deck-channel-details-action > svg { flex: none; }
  .deck-channel-details-action[aria-expanded="true"] > svg:last-child { transform: rotate(90deg); }
  .deck-channel-details-action:is(:hover, [aria-expanded="true"]) {
    background: color-mix(in srgb, var(--deck-selection-hue) 11%, var(--deck-panel));
  }
  .deck-channel-info-body { padding: 5px 8px 8px; min-width: 0; overflow-wrap: anywhere; font-size: 12px; }
  .deck-channel-info-body dl { margin: 0 0 7px; }
  .deck-channel-info-body dt { font-weight: 650; margin-top: 4px; }
  .deck-channel-info-body dd { margin: 1px 0 4px; white-space: pre-wrap; }
  .deck-channel-copy-fallback { display: block; width: 100%; margin-top: 4px; }
  .deck-channel-details-status { margin: 3px 0; font-size: 12px; }
  .deck-channel-details-message { padding: 4px; font-size: 12px; }
  .deck-channel-details-message p { margin: 0 0 6px; }
  .deck-channel-member-list { padding: 0; margin: 0; list-style: none; }
  .deck-channel-member-row { border-block-start: 1px solid var(--deck-border); }
  .deck-channel-member-entry {
    display: flex; align-items: center; gap: 7px; min-height: 38px; inline-size: 100%;
    box-sizing: border-box; padding: 5px 2px; text-align: start;
  }
  .deck-channel-member-toggle {
    border: 0; border-radius: 5px; color: inherit; background: transparent; font: inherit; cursor: pointer;
  }
  .deck-channel-member-toggle:is(:hover, [aria-expanded="true"]) {
    background: color-mix(in srgb, var(--deck-selection-hue) 11%, var(--deck-panel));
  }
  .deck-channel-member-toggle:focus-visible, .deck-channel-member-actions a:focus-visible {
    outline: 2px solid var(--deck-accent); outline-offset: -2px;
  }
  .deck-channel-member-toggle > svg { flex: none; width: 12px; height: 12px; }
  .deck-channel-member-toggle[aria-expanded="true"] > svg { transform: rotate(90deg); }
  .deck-channel-member-actions { padding: 0 0 4px 29px; }
  .deck-channel-member-actions a { color: var(--deck-accent); }
  .deck-channel-member-avatar {
    display: grid; place-items: center; position: relative; width: 27px; height: 27px; flex: none; border-radius: 50%;
    background: color-mix(in srgb, var(--deck-accent) 17%, var(--deck-panel));
    color: var(--deck-text); font-weight: 700; font-size: 12px;
  }
  .deck-channel-member-avatar > img {
    position: absolute; inset: 0; display: block; width: 100%; height: 100%;
    border-radius: inherit; object-fit: cover;
  }
  .deck-channel-member-name { flex: 1; min-width: 0; }
  .deck-channel-member-name-line { display: flex; align-items: baseline; gap: 5px; min-inline-size: 0; }
  .deck-channel-member-name-line > strong { min-inline-size: 0; }
  .deck-channel-member-self {
    flex: none; white-space: nowrap; padding-inline: 4px; border-radius: 3px;
    color: var(--deck-text-soft); background: color-mix(in srgb, var(--deck-text) 7%, transparent);
    font-size: 10px; font-weight: 600; line-height: 1.3;
  }
  .deck-channel-member-row strong, .deck-channel-member-row small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .deck-channel-member-row small { font-size: 11px; }

  .deck-channel-feed { display: contents; }

  .deck-merged-watch-chips {
    display: flex; flex-wrap: wrap; gap: 5px; margin: 0; padding: 0;
    min-width: 0; list-style: none; flex: none;
  }
  .deck-column--merged-watch .deck-column-header > .deck-column-heading {
    flex: 1 1 auto;
  }
  .deck-merged-watch-filter-slot { min-inline-size: 0; max-inline-size: 100%; }
  .deck-merged-watch-filter-select {
    display: none; block-size: 24px; max-inline-size: 100%; padding-inline: 5px;
    border: 1px solid var(--deck-border-strong); border-radius: 4px;
    background: var(--deck-panel); color: var(--deck-text); font: inherit; font-size: calc(11px * var(--deck-font-scale));
  }
  .deck-merged-watch-filter-select:focus-visible { outline: 2px solid var(--deck-accent-strong); outline-offset: -2px; }
  .deck-merged-watch-filter-slot[data-many] > .deck-merged-watch-chips--header { display: none; }
  .deck-merged-watch-filter-slot[data-many] > .deck-merged-watch-filter-select { display: block; }
  @container (max-width: 209px) {
    .deck-merged-watch-filter-slot > .deck-merged-watch-chips--header { display: none; }
    .deck-merged-watch-filter-slot > .deck-merged-watch-filter-select { display: block; }
  }
  .deck-merged-watch-chips--header {
    flex-wrap: nowrap; overflow-x: auto; scrollbar-width: thin; padding: 0 0 2px;
    max-width: 100%; overscroll-behavior-x: contain;
  }
  .deck-merged-watch-chip, .deck-merged-watch-post-source {
    box-sizing: border-box; display: inline-flex; align-items: center; gap: 4px;
    min-width: 0; max-width: 100%; padding: 2px 7px; border-radius: 4px;
    font: inherit; font-size: calc(11px * var(--deck-font-scale)); line-height: 1.4;
    background: var(--deck-accent-soft); color: var(--deck-text); border: 1px solid transparent;
  }
  .deck-merged-watch-chip > span, .deck-merged-watch-post-source {
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .deck-merged-watch-post-source { display: inline-block; vertical-align: top; padding: 1px 5px; font-size: calc(10px * var(--deck-font-scale)); }
  .deck-card-header > .deck-merged-watch-post-source {
    flex: 0 1 auto; max-inline-size: 48%; line-height: 1.2;
  }
  .deck-shell[data-post-style="mattermost"] .deck-card-header > .deck-merged-watch-post-source { order: 2; }
  .deck-shell:not([data-post-style="mattermost"]) .deck-card-header:has(> .deck-merged-watch-post-source) {
    justify-content: flex-start; gap: 5px;
  }
  .deck-shell:not([data-post-style="mattermost"]) .deck-card-header:has(> .deck-merged-watch-post-source) > .deck-card-author {
    order: 1; margin-inline-start: auto;
  }
  .deck-post-compact-line > .deck-merged-watch-post-source { vertical-align: baseline; max-inline-size: min(42%, 13em); }
  .deck-merged-watch-filter {
    flex: none; max-width: min(100%, 15em); min-block-size: 24px;
    color: var(--deck-text); background: var(--deck-panel); border-color: var(--deck-border-strong);
    cursor: pointer;
  }
  .deck-merged-watch-filter[aria-pressed="false"]:not(:disabled):hover {
    background: color-mix(in srgb, var(--deck-text) 6%, var(--deck-panel));
  }
  .deck-merged-watch-filter[aria-pressed="true"] {
    background: var(--deck-selection-fill); border-color: var(--deck-selection-border);
    color: var(--deck-selection-ink); font-weight: 650;
  }
  .deck-merged-watch-filter:focus-visible { outline: 2px solid var(--deck-accent-strong); outline-offset: -2px; }
  .deck-merged-watch-filter:disabled { opacity: .65; cursor: default; }
  @media (forced-colors: active) {
    .deck-merged-watch-filter[aria-pressed="true"] { background: Highlight; color: HighlightText; border-color: Highlight; forced-color-adjust: none; }
    .deck-merged-watch-filter:focus-visible { outline-color: ButtonText; }
    .deck-merged-watch-filter[aria-pressed="true"]:focus-visible { outline-color: HighlightText; }
  }
  .deck-merged-watch-sources { grid-column: 1 / -1; display: grid; gap: 4px; min-inline-size: 0; }
  .deck-merged-watch-source {
    display: flex; align-items: center; gap: 4px; min-inline-size: 0;
    padding-block: 2px; border-block-end: 1px solid var(--deck-border);
  }
  .deck-merged-watch-source-name {
    flex: 1 1 auto; min-inline-size: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .deck-merged-watch-source-heading { font-size: calc(11px * var(--deck-font-scale)); }
  :is(.deck-merged-watch-source-split, .deck-merged-watch-source-more) {
    flex: 0 1 auto; border: none; border-radius: 4px; background: transparent; font: inherit;
    font-size: calc(11px * var(--deck-font-scale)); min-block-size: 28px; padding: 3px 5px; cursor: pointer;
  }
  .deck-merged-watch-source-split { color: var(--deck-selection-ink); }
  .deck-merged-watch-source-split--all { justify-self: start; font-weight: 650; }
  .deck-merged-watch-source-menu { flex: none; position: relative; }
  .deck-merged-watch-source-more { color: var(--deck-text-soft); min-inline-size: 28px; font-size: 16px; line-height: 1; }
  :is(.deck-merged-watch-source-split, .deck-merged-watch-source-more):hover:not(:disabled) { background: var(--deck-overlay-action-hover); }
  :is(.deck-merged-watch-source-split, .deck-merged-watch-source-more):focus-visible { outline: 2px solid var(--deck-accent-strong); outline-offset: 1px; }
  .deck-merged-watch-source-menu-popover {
    position: absolute; z-index: 1; inset-inline-end: 0; inset-block-start: 100%;
    padding: 4px; border: 1px solid var(--deck-border);
    background: var(--deck-menu-surface); border-radius: 6px; box-shadow: 0 4px 14px rgb(0 0 0 / 20%);
    inline-size: max-content; max-inline-size: 180px;
  }
  .deck-merged-watch-source-menu-popover > button {
    padding: 6px 8px; border: none; border-radius: 4px; background: transparent;
    color: var(--deck-text); font: inherit; text-align: start; cursor: pointer;
  }
  .deck-merged-watch-source-menu-popover > button:is(:hover, :focus-visible) {
    outline: 1px solid var(--deck-accent-strong); background: var(--deck-overlay-action-hover);
  }
  .deck-merged-watch-source-split:disabled { color: var(--deck-text-faint); opacity: .65; cursor: default; }
  .deck-merged-watch-split-unavailable { color: var(--deck-text-soft); }
  .deck-merged-watch-status { color: var(--deck-text-soft); font-size: calc(11px * var(--deck-font-scale)); flex: none; }
  .deck-channel-feed[inert] > * { visibility: hidden; }
  .deck-channel-pins-view {
    position: absolute; inset-inline: var(--deck-pane-pad-inline-start) var(--deck-pane-pad-inline-end); inset-block-end: var(--deck-pane-pad-end);
    z-index: 6; display: flex; flex-direction: column; gap: 7px; min-width: 0;
    background: var(--deck-panel); color: var(--deck-text);
  }
  .deck-channel-pins-heading { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; }
  .deck-channel-pins-heading h3 { margin: 0; font-size: 13px; line-height: 1.4; overflow-wrap: anywhere; }
  .deck-channel-pins-heading .deck-channel-pins-back {
    display: inline-flex; gap: 4px; align-items: center; max-width: 100%; min-height: 28px;
    padding-inline: 5px 8px; white-space: normal; text-align: start;
  }
  .deck-channel-pins-back svg { width: 13px; height: 13px; flex: none; }
  .deck-channel-pins-back span { min-width: 0; overflow-wrap: anywhere; }
  .deck-channel-pins-back:focus-visible {
    outline: 2px solid var(--deck-accent); outline-offset: 2px;
  }
  .deck-channel-pins-scroll {
    flex: 1 1 auto; min-height: 0; min-width: 0;
    display: flex; flex-direction: column; gap: 5px; overflow: hidden;
  }
  .deck-channel-pins-scroll > .deck-post-list { flex: 1 1 auto; min-height: 0; }
  .deck-channel-pagination { flex: none; display: flex; justify-content: space-between; gap: 5px; }

  .deck-pane-members-close {
    display: grid; place-items: center; inline-size: 32px; block-size: 32px; padding: 0; flex: none;
    border: 1px solid var(--deck-border); border-radius: 7px; background: var(--deck-card);
    color: var(--deck-text); cursor: pointer;
  }
  .deck-pane-members-close:hover { background: color-mix(in srgb, var(--deck-text) 8%, var(--deck-panel)); }
  .deck-pane-settings-footer { border-block-start: 1px solid var(--deck-border); padding-block-start: var(--deck-pane-divider-gap); }
  .deck-pane-settings .deck-pane-remove {
    width: 100%; min-height: 32px; padding: 5px 6px; font-weight: 600;
    color: color-mix(in srgb, var(--deck-danger) 84%, var(--deck-text)); overflow-wrap: anywhere;
  }
  .deck-pane-settings .deck-pane-remove:hover { background: color-mix(in srgb, var(--deck-danger) 10%, var(--deck-panel)); }
  .deck-pane-members-close:focus-visible, .deck-pane-remove:focus-visible, .deck-area-dialog :is(button,input):focus-visible {
    outline: 2px solid var(--deck-accent); outline-offset: 1px;
  }
  .deck-pane-remove-dialog p { overflow-wrap: anywhere; line-height: 1.6; }
  .deck-pane-remove-dialog button.deck-pane-remove-confirm {
    background: #a72e37; color: #fff; border-color: #a72e37; font-weight: 600;
  }
  .deck-pane-remove-dialog button.deck-pane-remove-confirm:hover { background: #89252d; }
  @media (hover: none), (pointer: coarse) {
    .deck-pane-members-close { inline-size: 40px; block-size: 40px; }
    .deck-pane-settings .deck-pane-remove, .deck-area-dialog button { min-height: 44px; }
  }
  .deck-pane-settings :is(.deck-field, .deck-controls, .deck-card) { min-width: 0; }
  .deck-pane-settings .deck-controls { width: 100%; }
  .deck-shell .deck-pane-settings .deck-input {
    display: block; width: 100%; min-width: 0; min-height: 36px; padding: 7px 9px;
    border: 1px solid var(--deck-border); border-radius: 7px;
    background: var(--deck-card); color: var(--deck-text);
    font: inherit; font-size: calc(13px * var(--deck-font-scale)); line-height: 1.4;
  }
  .deck-shell .deck-pane-settings .deck-input::placeholder { color: var(--deck-text-soft); opacity: 1; }
  .deck-shell .deck-pane-settings .deck-input:focus { outline: 2px solid var(--deck-accent); outline-offset: -2px; }
  @media (hover: none), (pointer: coarse) {
    .deck-shell .deck-pane-settings .deck-input { min-height: 44px; font-size: max(16px, calc(13px * var(--deck-font-scale))); }
  }
  /* Keep both fields in place; give the open list a full-width row below them.
     The DOM stays nested so select focus, keyboard navigation, and dismissal are unchanged. */
  .deck-pane-settings .deck-pane-targets { display: grid; grid-template-columns: minmax(0, 47fr) minmax(0, 53fr); align-items: start; gap: 6px 8px; }
  .deck-pane-settings .deck-pane-targets > .deck-field,
  .deck-pane-settings .deck-pane-targets > .deck-field > .mm-custom-select { display: contents; }
  .deck-pane-settings .deck-pane-targets > .deck-field > span { grid-row: 1; }
  .deck-pane-settings .deck-pane-targets .mm-custom-select-button { grid-row: 2; min-height: 36px; padding: 6px 7px; gap: 4px; }
  .deck-pane-settings .deck-pane-targets > .deck-field:first-child > span,
  .deck-pane-settings .deck-pane-targets > .deck-field:first-child .mm-custom-select-button { grid-column: 1; }
  .deck-pane-settings .deck-pane-targets > .deck-field:nth-child(2) > span,
  .deck-pane-settings .deck-pane-targets > .deck-field:nth-child(2) .mm-custom-select-button { grid-column: 2; }
  .deck-pane-settings .deck-pane-targets > .deck-field:only-child > span,
  .deck-pane-settings .deck-pane-targets > .deck-field:only-child .mm-custom-select-button,
  .deck-pane-settings .deck-pane-targets .mm-custom-select-menu { grid-column: 1 / -1; }
  .deck-shell .deck-pane-settings .deck-pane-targets .mm-custom-select-menu { grid-row: 3; margin-block-start: 0; }

  .deck-shell .mm-custom-select-menu--pane-target .mm-custom-select-search {
    position: relative; padding: 0; margin-block-end: 5px;
  }
  .mm-custom-select-menu--pane-target .mm-custom-select-filter-icon {
    position: absolute; inset-inline-start: 10px; inset-block-start: 50%; transform: translateY(-50%);
    display: flex; inline-size: 14px; block-size: 14px; color: var(--deck-text-soft); pointer-events: none;
  }
  .mm-custom-select-menu--pane-target .mm-custom-select-filter-icon svg { inline-size: 100%; block-size: 100%; }
  .deck-shell .mm-custom-select-menu--pane-target .mm-custom-select-search-input {
    display: block; inline-size: 100%; min-inline-size: 0; min-height: 36px;
    padding: 7px 9px; padding-inline-start: 31px;
    background: var(--deck-card); color: var(--deck-text);
    font: inherit; font-size: calc(13px * var(--deck-font-scale)); line-height: 1.4;
  }
  .deck-shell .mm-custom-select-menu--pane-target .mm-custom-select-search-input:focus {
    outline: 2px solid var(--deck-accent); outline-offset: -2px; box-shadow: none;
  }
  .deck-shell .mm-custom-select-menu--pane-target .mm-custom-select-search-input::placeholder {
    color: var(--deck-text-soft); opacity: 1;
  }
  .deck-shell .mm-custom-select-menu--pane-target .mm-custom-select-option,
  .deck-shell .mm-custom-select-clear-action {
    display: flex; align-items: center; gap: 7px; min-height: 34px;
    padding: 6px 9px; border: 1px solid transparent; border-radius: 6px;
    font-size: calc(12px * var(--deck-font-scale)); line-height: 1.45; overflow-wrap: anywhere;
  }
  .deck-shell .mm-custom-select-menu--pane-target .mm-custom-select-option--selected {
    background: var(--deck-selection-fill);
    font-weight: 600;
  }
  .deck-shell .mm-custom-select-menu--pane-target .mm-custom-select-option--focused,
  .deck-shell .mm-custom-select-clear-action:focus-visible {
    outline: 1px solid var(--deck-accent); outline-offset: -1px;
  }
  .mm-custom-select-clear-footer {
    border-block-start: 1px solid var(--deck-border); margin-block-start: 4px; padding-block-start: 4px;
  }
  .deck-shell .mm-custom-select-clear-action {
    inline-size: 100%; background: transparent; color: var(--deck-text-soft); font: inherit;
    font-size: calc(12px * var(--deck-font-scale)); text-align: start; cursor: pointer;
  }
  .deck-shell .mm-custom-select-clear-action:hover {
    background: var(--deck-card); color: var(--deck-text);
  }
  .mm-custom-select-clear-action > span:first-child {
    inline-size: 14px; block-size: 14px; display: flex; flex: 0 0 14px;
  }
  .mm-custom-select-clear-action svg { inline-size: 100%; block-size: 100%; }
  @media (hover: none), (pointer: coarse) {
    .deck-shell .mm-custom-select-menu--pane-target .mm-custom-select-search-input {
      min-height: 44px; font-size: max(16px, calc(13px * var(--deck-font-scale)));
    }
    .deck-shell .mm-custom-select-menu--pane-target .mm-custom-select-option,
    .deck-shell .mm-custom-select-clear-action { min-height: 40px; }
  }
  .deck-shell .deck-pane-settings .mm-custom-select-menu { position: relative; inset: auto; margin-top: 5px; min-width: 0; width: 100%; box-shadow: none; }
  .deck-pane-settings .deck-watch-current-section { margin: 0; padding: 0 0 8px; border-bottom: 1px solid var(--deck-border); }
  .deck-pane-update-controls { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
  .deck-pane-periodic-switch, .deck-pane-remove {
    display: inline-flex; align-items: center; gap: 7px; min-height: 30px;
    border: 0; border-radius: 5px; padding: 2px 3px; color: var(--deck-text);
    background: transparent; cursor: pointer; font: inherit; font-size: 12px; text-align: start;
  }
  .deck-pane-periodic-switch:hover, .deck-pane-remove:hover {
    background: color-mix(in srgb, var(--deck-text) 6%, transparent);
  }
  /* A link accent can be white in Mattermost dark themes. Use the primary
     control colors as a pair so the switch thumb remains distinct. */
  .deck-pane-switch-track {
    display: inline-block; flex: 0 0 auto; width: 28px; height: 16px; position: relative;
    border-radius: 99px; background: color-mix(in srgb, var(--deck-text) 58%, var(--deck-panel));
  }
  .deck-pane-switch-track::before {
    content: ""; position: absolute; top: 3px; inset-inline-start: 3px;
    width: 10px; height: 10px; border-radius: 50%; background: var(--deck-panel);
  }
  .deck-pane-periodic-switch[aria-checked="true"] .deck-pane-switch-track { background: var(--deck-button-bg); }
  .deck-pane-periodic-switch[aria-checked="true"] .deck-pane-switch-track::before {
    inset-inline-start: 15px; background: var(--deck-button-text);
  }
  @media (forced-colors: active) {
    .deck-pane-switch-track { forced-color-adjust: none; background: Canvas; outline: 1px solid ButtonText; outline-offset: -1px; }
    .deck-pane-switch-track::before { background: ButtonText; }
    .deck-pane-periodic-switch[aria-checked="true"] .deck-pane-switch-track { background: Highlight; outline-color: Highlight; }
    .deck-pane-periodic-switch[aria-checked="true"] .deck-pane-switch-track::before { background: HighlightText; }
  }
  .deck-pane-settings button.deck-pane-refresh, .deck-pane-move-controls > button {
    display: inline-flex; align-items: center; justify-content: center; gap: 5px; min-height: 30px;
    padding: 4px 7px; font-size: 12px; white-space: normal;
  }
  .deck-pane-settings button.deck-pane-refresh svg, .deck-pane-move-controls svg, .deck-pane-remove svg {
    width: 14px; height: 14px; flex: 0 0 14px;
  }
  .deck-pane-reorder-section { border-block-start: 1px solid var(--deck-border); padding-block-start: var(--deck-pane-divider-gap); }
  .deck-pane-reorder-section + .deck-pane-settings-footer {
    margin-block-start: calc(var(--deck-pane-divider-gap) - var(--deck-pane-settings-gap));
  }
  @media (hover: none), (pointer: coarse) {
    .deck-pane-settings :is(.deck-pane-reorder-entry, [data-pane-control="unlock-width"]) { min-block-size: 40px; }
  }
  .deck-pane-reorder-toolbar {
    /* Replacing the normal actions must not shift the pane workspace. */
    display: flex; align-items: center; justify-content: end; flex-wrap: wrap; gap: 5px;
    min-height: var(--deck-topbar-action-height); color: var(--deck-topbar-text);
  }
  .deck-pane-reorder-status { font-size: 12px; font-weight: 550; }
  .deck-pane-reorder-toolbar .deck-button { justify-content: center; min-height: 30px; height: auto; padding: 5px 10px; white-space: nowrap; }
  .deck-pane-reorder-toolbar .deck-button--secondary:hover { background: color-mix(in srgb, var(--deck-text) 10%, var(--deck-panel)); }
  .deck-pane-reorder-toolbar .deck-button:focus-visible { outline: 2px solid var(--deck-topbar-text); outline-offset: 2px; }
  .deck-topbar--compact .deck-pane-reorder-toolbar { max-width: 62%; }
  .deck-topbar--compact .deck-pane-reorder-status { display: none; }
  .deck-pane-order-grip {
    appearance: none; position: absolute; inset: 2px; z-index: 10; display: grid; place-items: center;
    box-sizing: border-box; margin: 0; padding: 6px; overflow: hidden;
    border: 1px dashed color-mix(in srgb, var(--deck-accent) 72%, var(--deck-border-strong)); border-radius: 9px;
    --deck-order-shade: color-mix(in srgb, var(--deck-panel) 55%, transparent);
    color: var(--deck-text); background: var(--deck-order-shade);
    font: inherit; cursor: grab; touch-action: none; user-select: none;
  }
  .deck-column:has(> .deck-column-header) ~ .deck-pane-order-grip {
    /* Align the grip tint with the header divider (top inset + 3px gap - 2px grip inset). */
    background: linear-gradient(transparent calc(var(--deck-pane-title-height) + var(--deck-pane-meta-height) + var(--deck-pane-top-inset) + 1px),
      var(--deck-order-shade) 0);
  }
  .deck-pane-order-grip:hover {
    --deck-order-shade: color-mix(in srgb, color-mix(in srgb, var(--deck-accent) 16%, var(--deck-panel)) 65%, transparent);
  }
  .deck-pane-order-grip:focus-visible { outline: 2px solid var(--deck-accent); outline-offset: -2px; }
  .deck-pane-order-grip:active { cursor: grabbing; }
  .deck-pane-order-handle {
    display: inline-flex; align-items: center; justify-content: center; gap: 5px;
    box-sizing: border-box; min-width: 0; max-width: 100%; padding: 6px 9px;
    border: 1px solid var(--deck-border-strong); border-radius: 6px; background: var(--deck-panel);
    box-shadow: 0 1px 3px rgb(0 0 0 / 14%); font-size: 12px; font-weight: 600; line-height: 1.3;
    overflow-wrap: anywhere; pointer-events: none;
  }
  .deck-pane-order-handle > svg { flex: none; }
  .deck-pane-order-grip[data-pane-order-source] {
    border-color: var(--deck-selection-hue); border-style: solid;
    --deck-order-shade: color-mix(in srgb, var(--deck-selection-hue) 15%, var(--deck-panel) 40%);
  }
  .deck-pane-order-grip[data-pane-order-source] .deck-pane-order-handle {
    border-color: var(--deck-selection-hue);
    background: color-mix(in srgb, var(--deck-selection-hue) 12%, var(--deck-panel));
  }
  @media (forced-colors: active) {
    .deck-pane-order-grip[data-pane-order-source],
    .deck-pane-order-grip[data-pane-order-source] .deck-pane-order-handle { border-color: Highlight; }
  }
  .deck-pane-settings .deck-pane-full-height-toggle { width: 100%; text-align: start; }
  .deck-pane-full-height-toggle > span:first-of-type { flex: 1 1 auto; }
  .deck-pane-full-height-toggle > .deck-pane-full-height-switch-track {
    display: block; position: relative; flex: none; width: 28px; height: 16px;
    margin-inline-start: auto; border-radius: 99px; border: 1px solid var(--deck-border-strong);
    background: var(--deck-panel-2);
  }
  .deck-pane-full-height-switch-track::before {
    content: ""; position: absolute; inset-block-start: 2px; inset-inline-start: 2px;
    width: 10px; height: 10px; border-radius: 100%; background: var(--deck-text-soft);
  }
  .deck-pane-full-height-toggle[aria-checked="true"] .deck-pane-full-height-switch-track { background: var(--deck-button-bg); }
  .deck-pane-full-height-toggle[aria-checked="true"] .deck-pane-full-height-switch-track::before {
    inset-inline-start: 14px; background: var(--deck-button-text);
  }
  .deck-pane-full-height-toggle:focus-visible, .deck-pane-order-full-height:focus-visible {
    outline: 2px solid var(--deck-accent); outline-offset: 1px;
  }
  .deck-pane-full-height-hint {
    display: block; padding: 0 6px 4px 30px; font-size: calc(11px * var(--deck-font-scale));
    color: var(--deck-text-soft); line-height: 1.35; overflow-wrap: anywhere;
  }
  .deck-pane-frame:has(> .deck-pane-order-full-height) {
    --deck-pane-order-height-max: min(53cqi, calc(185px * var(--deck-font-scale)));
  }
  .deck-pane-frame:has(> .deck-pane-order-full-height) > .deck-column > .deck-column-header {
    padding-inline-end: var(--deck-pane-order-height-max);
  }
  .deck-pane-frame:has(> .deck-pane-order-full-height) > .deck-column > .deck-column-header > .deck-column-actions {
    display: none;
  }
  .deck-pane-order-full-height {
    position: absolute; z-index: 11; inset-block-start: 10px; inset-inline-end: 10px;
    display: inline-flex; align-items: center; justify-content: center; gap: 5px;
    max-inline-size: var(--deck-pane-order-height-max); padding: 4px 8px; min-block-size: 28px;
    border: 1px solid var(--deck-button-bg); border-radius: 6px;
    background: var(--deck-panel); color: var(--deck-accent-strong); font: inherit;
    font-size: calc(11px * var(--deck-font-scale)); line-height: 1.25; font-weight: 600; cursor: pointer;
  }
  .deck-pane-order-full-height > svg { flex: none; width: 13px; height: 13px; }
  .deck-pane-order-full-height > span { min-inline-size: 0; overflow-wrap: anywhere; }
  .deck-pane-order-full-height > .deck-pane-order-action-icon { display: none; }
  /* Follow the header's actual, auto-fitted width. Return and swap must
     remain distinguishable without relying on a label or the accent fill. */
  @container (max-width: 280px) {
    .deck-pane-frame:has(> .deck-pane-order-full-height) > .deck-column > .deck-column-header {
      padding-inline-end: 44px;
    }
    .deck-pane-order-full-height { inline-size: 34px; padding-inline: 0; }
    .deck-pane-order-full-height > span, .deck-pane-order-full-height > svg:not(:last-of-type) { display: none; }
    .deck-pane-order-full-height > svg:last-of-type { display: block; width: 16px; height: 16px; }
  }
  .deck-pane-order-full-height:hover { background: var(--deck-accent-soft); }
  .deck-pane-order-full-height[data-pane-order-full-height-active] { background: var(--deck-button-bg); color: var(--deck-button-text); }
  .deck-pane-order-full-height[data-pane-order-full-height-active]:hover {
    background: color-mix(in srgb, var(--deck-button-bg) 88%, var(--deck-button-text));
  }
  @media (forced-colors: active) {
    .deck-pane-order-full-height { border-color: ButtonText; }
  }
  @media (pointer: coarse) {
    .deck-pane-order-full-height { min-block-size: 34px; }
  }
  .deck-empty-add-surface { flex: 1 1 100%; display: grid; place-items: center; }
  /* The placeholder owns an empty row during a drag, as in Views move mode. */
  .deck-columns--dragging .deck-row-scroll > .deck-empty-add-surface { display: none; }
  .deck-column-row:has(> .deck-reorder-add-surface) { position: relative; }
  .deck-reorder-add-surface { position: absolute; inset-inline-end: 16px; inset-block-end: 16px; z-index: 12; }
  .deck-columns--dragging .deck-reorder-add-surface { visibility: hidden; }
  .deck-reorder-add-surface > button {
    display: inline-flex; align-items: center; gap: 5px; min-block-size: 30px; padding: 5px 8px;
    color: var(--deck-accent-strong); font-size: calc(11px * var(--deck-font-scale));
  }
  .deck-reorder-add-surface > button > svg { width: 13px; height: 13px; }
  .deck-reorder-add-surface > button:focus-visible { outline: 2px solid var(--deck-accent); outline-offset: 2px; }
  @media (pointer: coarse) {
    .deck-reorder-add-surface > button { min-block-size: 40px; }
  }
  .deck-columns[data-pane-reordering] .deck-column-actions { visibility: hidden; }
  .deck-columns[data-pane-reordering] :is(.deck-column-tail, .deck-row-resize, .deck-row-splitter) { visibility: hidden; }
  .deck-pane-settings :is(button[data-pane-control], summary):focus-visible { outline: 2px solid var(--deck-accent, #2f6fed); outline-offset: 1px; }
  .deck-pane-setup-empty { padding: 14px 2px; }
  .deck-column-actions > [data-pane-control="focus"] .deck-focus-icon { width: 15px; height: 15px; }
  .deck-column .deck-column-actions > .deck-icon-button,
  .deck-column .deck-post-item :is(.deck-favorite-button, .deck-post-thread-overlay) {
    background: transparent;
    border-color: transparent;
    border-radius: var(--deck-overlay-action-radius);
  }
  /* A stable hit box keeps the painted surface aligned on both axes. */
  .deck-column .deck-column-header > .deck-column-actions > .deck-icon-button {
    inline-size: var(--deck-pane-tool-target);
    min-inline-size: var(--deck-pane-tool-target);
    block-size: var(--deck-pane-tool-target);
    padding: 0;
    position: relative;
    isolation: isolate;
    box-shadow: none;
  }
  .deck-column .deck-column-actions > .deck-icon-button::before {
    content: "";
    position: absolute;
    inset: 0;
    margin: auto;
    inline-size: var(--deck-pane-tool-surface-size);
    block-size: var(--deck-pane-tool-surface-size);
    border-radius: inherit;
    background: var(--deck-pane-tool-surface, transparent);
    pointer-events: none;
    z-index: -1;
  }
  .deck-column .deck-column-actions > [data-pane-control="focus"][aria-pressed="true"] {
    --deck-pane-tool-surface: var(--deck-selection-fill);
    color: var(--deck-selection-ink);
  }
  .deck-column .deck-post-item .deck-favorite-button[aria-pressed="true"] { color: var(--deck-selection-ink); }
  .deck-column .deck-column-actions > .deck-icon-button:is(:hover, :focus-visible, :active):not(:disabled) {
    --deck-pane-tool-surface: var(--deck-overlay-action-hover);
  }
  .deck-column .deck-post-item .deck-favorite-button:is(:hover, :focus-visible, :active):not(:disabled) {
    background: var(--deck-overlay-action-hover);
  }
  .deck-column .deck-column-actions > .deck-icon-button:focus-visible { outline: none; }
  .deck-column .deck-column-actions > .deck-icon-button:focus-visible::before,
  .deck-column .deck-post-item :is(.deck-favorite-button, .deck-post-thread-overlay):focus-visible {
    outline: 2px solid var(--deck-accent);
    outline-offset: -2px;
  }
  .deck-search-filters { display: grid; gap: 6px; min-width: 0; }
  .deck-search-filters-title { color: var(--deck-text-soft); font-size: calc(11px * var(--deck-font-scale)); font-weight: 650; }
  .deck-search-filter-chips, .deck-search-filter-actions {
    display: flex; flex-wrap: wrap; align-items: center; gap: 4px; min-width: 0;
  }
  .deck-search-filter-chip {
    display: inline-flex; align-items: center; gap: 4px; max-width: 100%; min-width: 0; padding: 2px 3px 2px 7px;
    border: 1px solid var(--deck-selection-border); border-radius: 5px;
    background: var(--deck-selection-fill); color: var(--deck-text); font-size: calc(11px * var(--deck-font-scale));
  }
  .deck-search-filter-chip-label { text-overflow: ellipsis; white-space: nowrap; overflow: hidden; }
  .deck-search-filter-remove, .deck-search-filter-trigger {
    border: 1px solid var(--deck-border); border-radius: 5px; padding: 4px 6px; min-height: 26px;
    color: var(--deck-text); background: var(--deck-card); font: inherit;
    font-size: calc(11px * var(--deck-font-scale)); cursor: pointer;
  }
  .deck-search-filter-remove { display: inline-grid; place-items: center; flex: none; padding: 1px; width: 22px; min-height: 22px; background: transparent; border-color: transparent; }
  .deck-search-filter-remove svg { width: 12px; height: 12px; }
  .deck-search-filter-trigger:hover, .deck-search-filter-remove:hover { background: var(--deck-overlay-action-hover); }
  .deck-search-filter-trigger[aria-expanded="true"] {
    color: var(--deck-selection-ink); background: var(--deck-selection-fill); border-color: var(--deck-selection-border);
  }
  .deck-search-filter-editor { display: grid; gap: 6px; min-width: 0; border: 1px solid var(--deck-border); border-radius: 6px; padding: 7px; background: var(--deck-panel); }
  .deck-search-filter-editor .deck-field { min-width: 0; }
  .deck-search-filter-options { display: grid; gap: 3px; max-height: 156px; overflow: auto; min-width: 0; }
  .deck-search-filter-option { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 3px 8px; padding: 5px 7px; border-radius: 4px; color: var(--deck-text); overflow-wrap: anywhere; font-size: calc(12px * var(--deck-font-scale)); cursor: pointer; }
  .deck-search-filter-option:hover { background: color-mix(in srgb, var(--deck-text) 6%, var(--deck-panel)); }
  .deck-search-filter-option[aria-selected="true"] { background: var(--deck-selection-fill); font-weight: 600; }
  .deck-review-create[data-deck-review-history][aria-pressed="true"] {
    color: var(--deck-selection-ink); background: var(--deck-selection-fill); border-color: var(--deck-selection-border);
  }
  .deck-search-filter-option > small { color: var(--deck-text-soft); }
  .deck-search-filter-editor-actions { display: flex; justify-content: end; flex-wrap: wrap; gap: 6px; }
  .deck-search-filter-editor-actions button { justify-content: center; min-height: 30px; }
  .deck-search-filters :is(button,input):focus-visible { outline: 2px solid var(--deck-accent); outline-offset: 1px; }
  .deck-search-filter-editor .deck-load-more:disabled { opacity: .58; }
  .deck-column .deck-post-actions--bottom { inset-block: auto 4px; }
  .deck-column .deck-card--post-compact[data-deck-feed-reply] .deck-post-actions--bottom {
    inset-block: 0 auto; inset-inline-end: calc(var(--deck-compact-reply-slot) + 4px);
  }
  .deck-card--mention-actions:has(.deck-post-link-feedback) .deck-mention-actions { opacity: 1; pointer-events: auto; }
  .deck-mention-post-menu-items { border-radius: 7px; }
  .deck-mention-post-menu-items > button { border-radius: 5px; }
  .deck-mention-post-menu-items .deck-native-save-action { display: flex; align-items: center; gap: 6px; }
  .deck-native-save-action > svg { flex: 0 0 auto; width: 14px; height: 14px; }
  .deck-native-save-action[aria-disabled="true"] { opacity: .68; cursor: default; }
  .deck-native-save-error { display: block; padding: 2px 8px 5px; color: var(--deck-text-soft); font-size: .9em; }
  .deck-mention-post-menu-items[data-deck-post-actions-popup] {
    position: fixed; inset: auto; margin: 0; min-width: 0; max-width: none;
    overflow-y: auto; overscroll-behavior: contain; overflow-wrap: anywhere;
    color: var(--deck-text);
  }
  .deck-post-link-feedback { width: max-content; max-width: min(160px, 65vw); }
  .deck-post-link-fallback { display: grid; gap: 4px; min-width: 0; padding: 5px; color: var(--deck-text-soft); font-size: calc(11px * var(--deck-font-scale)); }
  .deck-post-link-fallback input { box-sizing: border-box; width: 100%; min-width: 0; }
  .deck-post-link-feedback { position: absolute; inset-inline-end: 0; inset-block-start: 100%; z-index: 5;
    padding: 5px 7px; border: 1px solid var(--deck-border); border-radius: 5px; background: var(--deck-panel);
    color: var(--deck-text); font-size: calc(11px * var(--deck-font-scale)); white-space: nowrap; }
  .deck-post-actions--bottom .deck-post-link-feedback,
  .deck-post-link-feedback[data-above] { inset-block: auto 100%; }
  ${diagnosticsPaneBodyCss}
  ${postMarkdownStyles}
  ${postCodeBlockCss}
  ${mentionPaneEmptyCss}
`;
