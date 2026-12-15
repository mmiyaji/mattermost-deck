import { compactPostLineCss } from "../ui/compactPostLineStyles";
import { tooltipCss } from "../ui/tooltipCss";
import { deckBaseDarkTokens, deckBaseLightTokens } from "../ui/deckBaseThemeCss";

export const settingsExperienceCss = `
  ${tooltipCss}
  .perf-overview { display: grid; gap: 20px; }
  .perf-finding { padding: 18px 20px; border: 1px solid #496583; border-radius: 8px; }
  .perf-finding h3 { font-size: 18px; margin: 8px 0; }
  .perf-finding p { margin: 8px 0 0; line-height: 1.6; }
  .perf-finding--errors { border-color: #e59b94; }
  .perf-finding--queue, .perf-finding--network { border-color: #c6a664; }
  .perf-period { font-size: 12px; }
  .perf-metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 12px; }
  .perf-facts { display: flex; flex-wrap: wrap; gap: 12px 24px; font-size: 12px; line-height: 1.6; }
  .perf-charts { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 430px), 1fr)); gap: 16px; }
  .perf-charts figure { margin: 0; min-width: 0; }
  .perf-charts figcaption strong { font-size: 14px; }
  .perf-charts figcaption p { margin-top: 6px; }
  .perf-chart { width: 100%; height: auto; display: block; }
  .perf-chart text { fill: #b9cbe3; font-size: 12px; }
  .perf-grid { stroke: #496583; fill: none; stroke-width: 1; }
  .perf-bar-network { fill: #4f95d1; }
  .perf-bar-wait { fill: #bc9251; }
  .perf-bar-error { fill: #ce6960; }
  .perf-hit { fill: transparent; }
  .perf-chart g:focus { outline: 2px solid #7bc8ff; }
  .perf-legend { display: flex; flex-wrap: wrap; gap: 16px; margin: 12px 0; font-size: 12px; }
  .perf-key::before { content: ''; display: inline-block; width: 10px; height: 10px; margin-right: 6px; background: #4f95d1; }
  .perf-key--wait::before { background: #bc9251; }
  .perf-key--error::before { background: #ce6960; }
  body[data-theme="light"] .perf-chart text { fill: #496583; }
  body[data-theme="light"] .perf-overview .options-hint { color: #496583; }
  body[data-theme="light"] .perf-overview .options-metric-card strong { color: #365471; }
  body[data-theme="light"] .perf-overview figcaption strong { color: #365471; }
  .options-content { min-width: 0; }
  .options-topbar-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 12px; max-width: 100%; }
  .options-language-shortcut { display: inline-flex; align-items: center; gap: 5px; padding: 5px 8px; min-height: 30px; border: 1px solid color-mix(in srgb, currentColor 35%, transparent); border-radius: 7px; background: transparent; color: inherit; font: inherit; font-size: 12px; cursor: pointer; }
  .options-language-shortcut svg { flex: none; }
  .options-language-shortcut:is(:hover, :focus-visible) { background: color-mix(in srgb, currentColor 12%, transparent); }
  .options-topbar { height: auto; min-height: 54px; flex-wrap: wrap; gap: 10px 24px; padding: 12px 20px; }
  .options-editing-target { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; font-size: 12px; min-width: 0; }
  .options-editing-target > strong { overflow-wrap: anywhere; }
  .options-editing-target > span:first-child { color: #8facd5; }
  .options-nav-group { display: flex; flex-direction: column; gap: 2px; }
  .options-nav-group + .options-nav-group { border-top: 1px solid rgba(123,178,255,.2); margin-top: 12px; padding-top: 12px; }
  .options-nav-group > h2 { font-size: 11px; font-weight: 600; color: #8facd5; padding: 8px 12px; }
  .options-save-footer-inner { gap: 12px; flex-wrap: wrap; }
  .options-save-actions, .options-switch-actions { display: flex; flex-wrap: wrap; gap: 8px; }
  .options-save-actions { flex: none; max-inline-size: 100%; }
  .options-save-actions:empty { display: none; }
  .options-switch-actions { justify-content: flex-end; }
  .options-switch-dialog { margin: auto; max-width: min(540px, calc(100vw - 32px)); padding: 24px; border-radius: 12px; border: 1px solid #496583; background: #142237; color: #e5eefb; }
  .options-switch-dialog::backdrop { background: rgba(0,0,0,.55); }
  .options-switch-dialog h2 { font-size: 18px; }
  .options-switch-dialog p { margin: 16px 0; line-height: 1.6; overflow-wrap: anywhere; }
  .options-switch-dialog button:focus-visible { outline: 2px solid #1f9dff; outline-offset: 3px; }
  .options-appearance-group { display: flex; flex-direction: column; gap: 14px; border: 0; padding: 0; margin: 0; min-width: 0; }
  .options-appearance-group > h3 { font-size: 15px; padding-bottom: 9px; border-bottom: 1px solid var(--settings-border); }
  .options-appearance-preview {
    display: flex; flex-direction: column; gap: 8px; min-width: 0; max-width: 100%;
    padding: 12px; border: 1px solid var(--settings-border); border-radius: 9px; background: var(--settings-surface);
  }
  .options-preview-heading { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }
  .options-preview-heading h3 { font-size: 15px; line-height: 1.35; margin: 0; }
  .options-preview-state, .options-default-value {
    padding: 2px 6px; border-radius: 4px; background: var(--settings-subtle); color: var(--settings-muted);
    font-size: 11px; line-height: 1.4; font-weight: 500; overflow-wrap: anywhere;
  }
  .options-default-value { border: 1px solid transparent; text-align: start; }
  .options-default-value:not(:disabled) { color: var(--settings-accent); border-color: var(--settings-border); cursor: pointer; }
  .options-default-value:not(:disabled):is(:hover, :focus-visible) { background: var(--settings-selected); text-decoration: underline; }
  .options-preview-state[data-draft="true"] { background: var(--settings-selected); color: var(--settings-text); font-weight: 650; }
  .options-preview-toggle { display: none; }
  .options-preview-content, .options-preview-footer { display: grid; gap: 7px; min-width: 0; }
  .options-preview-footer .options-choice { font-size: 12px; color: var(--settings-muted); }
  .options-appearance-body, .options-appearance-controls { display: flex; flex-direction: column; gap: 24px; min-width: 0; }
  .options-appearance-body > * { min-width: 0; max-width: 100%; }
  .options-panel--appearance { width: 100%; margin: 0; }
  .options-appearance-controls .options-grid { grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .options-appearance-field-heading { display: flex; align-items: center; gap: 4px 8px; flex-wrap: wrap; }
  .options-segmented { display: flex; flex-wrap: wrap; gap: 6px; min-inline-size: 0; }
  .options-segment { position: relative; min-inline-size: 0; max-inline-size: 100%; }
  .options-segment > input {
    position: absolute; inset: 0; margin: 0; inline-size: 100%; block-size: 100%; opacity: 0; cursor: pointer;
  }
  .options-segment > span {
    display: flex; box-sizing: border-box; align-items: center; justify-content: center; text-align: center;
    min-block-size: 36px; min-inline-size: min(78px, 100%); max-inline-size: 100%; padding: 4px 11px;
    border: 1px solid var(--settings-border); border-radius: 6px; background: var(--settings-surface);
    color: var(--settings-text); font-size: 13px; line-height: 1.35; overflow-wrap: anywhere;
  }
  .options-segment > input:hover + span { background: var(--settings-subtle); }
  .options-segment > input:checked + span {
    border-color: var(--settings-accent); background: var(--settings-selected); color: var(--settings-text);
    box-shadow: inset 0 0 0 1px var(--settings-accent);
  }
  .options-segment > input:focus-visible + span { outline: 2px solid var(--settings-accent); outline-offset: 2px; }
  @media (forced-colors: active) {
    .options-segment > input:checked + span { border-color: Highlight; outline: 1px solid Highlight; outline-offset: -2px; }
    .options-segment > input:focus-visible + span { outline-color: Highlight; }
  }
  .options-appearance-range-row { display: flex; align-items: center; min-width: 0; gap: 12px; }
  .options-appearance-range-row > input[type="range"] {
    flex: 1 1 auto; min-width: 0; margin: 0; block-size: 28px; accent-color: var(--settings-accent);
  }
  .options-appearance-range-number, .options-appearance-range-readout {
    display: flex; align-items: center; flex: none; gap: 5px; color: var(--settings-muted); font-size: 12px; font-variant-numeric: tabular-nums;
  }
  .options-appearance-range-number .options-input[type="number"] { width: 66px; height: 32px; padding: 4px 6px; text-align: end; }
  .options-appearance-range-readout { min-inline-size: 54px; justify-content: end; font-weight: 650; color: var(--settings-text); }
  .options-appearance-range-readout[data-reserve-value] { display: grid; justify-items: end; }
  .options-appearance-range-readout[data-reserve-value] > span,
  .options-appearance-range-readout[data-reserve-value]::after { grid-area: 1 / 1; }
  .options-appearance-range-readout[data-reserve-value]::after { content: attr(data-reserve-value); visibility: hidden; }
  .options-appearance-toggle {
    display: flex; justify-content: space-between; gap: 10px; align-items: center;
    padding: 9px 11px; border: 1px solid var(--settings-border); border-radius: 6px;
  }
  .options-appearance-toggle label, .options-appearance-toggle > input { cursor: pointer; }
  .options-appearance-toggle-copy { display: grid; gap: 3px; min-inline-size: 0; }
  .options-appearance-details { padding: 0; border: 1px solid var(--settings-border); border-radius: 6px; }
  .options-appearance-details > summary { padding: 9px 11px; cursor: pointer; color: var(--settings-text); font-size: 13px; font-weight: 600; }
  .options-appearance-details > .options-grid { padding: 2px 11px 12px; }
  .options-appearance-width-intro { margin: 0; }
  .options-preview-scroll {
    ${deckBaseDarkTokens}
    box-sizing: border-box; width: 100%; min-width: 0; max-width: 100%; overflow: auto; overscroll-behavior-inline: contain;
    border: 1px solid var(--deck-border-strong); border-radius: 10px; background: var(--deck-bg);
  }
  .options-preview-scroll[data-theme="light"] { ${deckBaseLightTokens} }
  .options-preview-scroll:focus-visible { outline: 2px solid var(--deck-accent); outline-offset: 3px; }
  .options-preview-deck {
    box-sizing: border-box; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: stretch; gap: 12px; padding: 8px;
    overflow: visible; background: var(--deck-bg); color: var(--deck-text);
  }
  .options-preview-pane {
    box-sizing: border-box; flex: none; min-width: 0; border-radius: 7px; background: var(--deck-panel); padding: 8px;
  }
  .options-preview-scroll[data-actual-size="true"] .options-preview-deck { display: flex; }
  .mm-custom-select-group-title { padding: 8px 10px 4px; border-top: 1px solid var(--settings-border); color: var(--settings-muted); font-size: 11px; font-weight: 700; }
  .options-content .options-deck-theme .mm-custom-select-menu { max-height: none; overflow: visible; }
  .options-content .options-deck-theme [role="listbox"] { max-height: min(40vh, 380px); overflow-y: auto; overscroll-behavior: contain; }
  .options-content .options-deck-theme .mm-custom-select-option--swatched { display: flex; align-items: center; gap: 8px; }
  .mm-custom-select-swatches { display: inline-flex; flex: none; }
  .options-deck-theme .mm-custom-select-swatches { margin-inline-start: auto; }
  .mm-custom-select-swatches > span { width: 12px; height: 12px; border: 1px solid #9299a3; }
  .mm-custom-select-swatches > span:first-child { border-radius: 4px 0 0 4px; }
  .mm-custom-select-swatches > span:last-child { border-radius: 0 4px 4px 0; }
  .options-preview-type-icon { display: inline-flex; flex: none; margin-top: .15em; }
  .options-preview-type-icon .deck-type-icon { width: 14px; height: 14px; stroke: currentColor; stroke-width: 1.5; fill: none; stroke-linecap: round; stroke-linejoin: round; }
  .options-preview-type-icon .deck-type-glyph { width: 14px; font-size: 13px; font-weight: 700; text-align: center; }
  .options-preview-pane h4 { display: flex; align-items: flex-start; gap: 8px; margin: 0 0 12px; font-size: 1em; line-height: 1.4; }
  .options-preview-pane-title { min-width: 0; overflow-wrap: anywhere; }
  .options-preview-post {
    box-sizing: border-box; min-width: 0; border: 1px solid var(--deck-border); border-radius: 8px;
    background: var(--deck-card); margin-top: 10px; line-height: 1.6; padding: 12px; overflow-wrap: anywhere;
  }
  .options-preview-post-meta { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 0 5px; font-size: .8em; color: var(--deck-text-faint); }
  .options-preview-post-meta > strong { flex: none; white-space: nowrap; }
  .options-preview-post-meta > span { min-width: 0; text-align: right; overflow-wrap: anywhere; }
  .options-preview-post p { margin: 8px 0 0; }
  .options-preview-fold-demo { grid-column: span 2; }
  .options-preview-fold-body { line-height: 1.45; }
  .options-preview-fold-body[data-expanded="false"] {
    max-block-size: calc(var(--options-fold-lines) * 1lh);
    overflow: clip;
    mask-image: linear-gradient(to bottom, #000 calc(100% - 1.25lh), rgba(0,0,0,.18));
  }
  @media (forced-colors: active) { .options-preview-fold-body[data-expanded="false"] { mask-image: none; } }
  .options-preview-fold-controls {
    margin-block-start: 4px;
    display: grid;
    grid-template-columns: minmax(0,1fr) auto minmax(0,1fr);
    gap: 6px;
    align-items: center;
  }
  .options-preview-fold-controls::before,
  .options-preview-fold-controls::after { content: ""; height: 1px; background: var(--deck-border); }
  .options-preview-fold-button {
    display: inline-flex; align-items: center; gap: 4px; padding: 2px 6px;
    border: 1px solid var(--deck-border); border-radius: 3px; color: var(--deck-accent);
    background: transparent; font: inherit; font-size: .84em; cursor: pointer;
  }
  .options-preview-fold-button svg {
    width: 10px; height: 10px; stroke: currentColor; stroke-width: 1.7; fill: none; transform: rotate(90deg);
  }
  .options-preview-fold-button[aria-expanded="true"] svg { transform: rotate(-90deg); }
  .options-preview-footer .options-preview-fold-switch {
    display: inline-flex;
    justify-self: start;
    border: 1px solid var(--settings-border);
    border-radius: 6px;
    background: transparent;
    color: var(--settings-text);
    padding: 3px 8px;
    font: inherit;
    font-size: 12px;
    cursor: pointer;
  }
  .options-preview-fold-switch[aria-pressed="true"] { font-weight: 650; }

  .options-preview-reactions { display: flex; gap: 3px; margin-block-start: 4px; }
  .options-preview-reactions span { border: 1px solid currentColor; border-radius: 5px; padding: 1px 4px; font-size: .75em; white-space: nowrap; }
  .options-preview-post--compact .options-preview-reactions { margin-block-start: 4px; }
  .options-preview-post--compact .options-preview-reactions span + span { display: none; }
  .options-preview-post img { display: block; max-inline-size: 100%; height: auto; margin-top: 7px; border: 1px solid var(--deck-border); border-radius: 4px; object-fit: contain; }
  .options-preview-file { display: flex; align-items: center; gap: 5px; min-inline-size: 0; border: 1px solid var(--deck-border); border-radius: 4px; padding: 4px; margin-top: 7px; font-size: .78em; }
  .options-preview-file .deck-file-icon { flex: none; line-height: 0; color: color-mix(in srgb, #338aff 72%, var(--deck-text)); }
  .options-preview-file small { display: block; color: var(--deck-text-soft); }
  .options-preview-deck .options-preview-post--mattermost { position: relative; border: 0; border-radius: 0; background: transparent; padding: 5px 5px 5px 29px; }
  .options-preview-post--mattermost .options-preview-post-meta { flex-direction: row-reverse; justify-content: flex-end; gap: 5px; color: var(--deck-text-soft); }
  .options-preview-post--mattermost .options-preview-post-meta > strong { font-weight: 400; }
  .options-preview-post--mattermost .options-preview-post-meta > span { color: var(--deck-text); font-weight: 650; }
  .options-preview-avatar {
    position: absolute; inset: 5px auto auto 2px; display: grid; place-items: center; width: 21px; height: 21px;
    border-radius: 50%; background: color-mix(in srgb, var(--deck-card) 80%, var(--deck-text) 20%);
    color: var(--deck-text); font-weight: 650; font-size: 11px;
  }
  .options-preview-deck .options-preview-post--mattermost[data-post-avatar="small"] { padding-inline-start: 24px; }
  .options-preview-deck .options-preview-post--mattermost[data-post-avatar="small"] > .options-preview-avatar { width: 16px; height: 16px; font-size: 9px; }
  .options-preview-deck .options-preview-post--mattermost[data-post-avatar="none"] { padding-inline-start: 5px; }
  .options-preview-post-meta .options-preview-avatar {
    position: static; display: inline-flex; align-items: center; justify-content: center;
    width: 16px; height: 16px; margin-inline-end: 4px; font-size: 9px; vertical-align: middle;
  }
  ${compactPostLineCss}
  .options-preview-post--compact { background: transparent; border: 0; border-radius: 0; margin-top: 2px; padding: 4px 0; }
  .options-preview-post--compact .deck-post-compact-line { margin: 1px 0 0; }
  .options-preview-post--compact .options-preview-compact-avatar { position: static; font-size: inherit; text-align: center; }
  .options-preview-compact-avatar > span { display: block; font-size: .7em; line-height: 1.28; }
  .options-width-diagram { box-sizing: border-box; width: 100%; min-width: 0; margin: 0; padding: 16px; border: 1px solid rgba(123,178,255,.25); border-radius: 10px; }
  .options-width-track { box-sizing: border-box; height: 42px; min-width: 0; overflow: hidden; background: rgba(123,178,255,.08); border-radius: 6px; }
  .options-width-deck { box-sizing: border-box; max-width: 100%; height: 100%; border: 2px solid #1f9dff; border-radius: 6px; padding: 4px; }
  .options-width-pane { box-sizing: border-box; max-width: 100%; height: 100%; background: #1f9dff; border: 2px solid #7bc8ff; border-radius: 3px; }
  .options-width-diagram figcaption { display: flex; flex-wrap: wrap; gap: 8px 20px; margin-top: 12px; font-size: 12px; line-height: 1.5; }
  .options-width-diagram small { flex-basis: 100%; }
  .options-method-status { display: flex; flex-wrap: wrap; gap: 8px; align-items: baseline; }
  .options-realtime-details > .options-subsection { gap: 18px; }
  body[data-theme="light"] .options-nav-group > h2,
  body[data-theme="light"] .options-editing-target > span:first-child { color: #496583; }
  body[data-theme="light"] .options-switch-dialog { background: #fff; color: #16263b; }
  @media (max-width: 720px) {
    .options-nav-group > h2 { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
    .options-topbar { padding: 10px 12px; }
    .options-editing-target { flex-basis: 100%; font-size: 11px; }
    .options-switch-actions { flex-direction: column; }
    .options-switch-actions button { justify-content: center; }
  }
`;
