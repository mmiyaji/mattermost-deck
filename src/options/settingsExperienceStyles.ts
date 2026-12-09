import { tooltipCss } from "../ui/tooltipCss";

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
  .options-save-actions, .options-switch-actions { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; }
  .options-save-actions { margin-left: auto; }
  .options-switch-dialog { margin: auto; max-width: min(540px, calc(100vw - 32px)); padding: 24px; border-radius: 12px; border: 1px solid #496583; background: #142237; color: #e5eefb; }
  .options-switch-dialog::backdrop { background: rgba(0,0,0,.55); }
  .options-switch-dialog h2 { font-size: 18px; }
  .options-switch-dialog p { margin: 16px 0; line-height: 1.6; overflow-wrap: anywhere; }
  .options-switch-dialog button:focus-visible { outline: 2px solid #1f9dff; outline-offset: 3px; }
  .options-appearance-group { display: flex; flex-direction: column; gap: 18px; border: 0; padding: 0; margin: 0; min-width: 0; }
  .options-appearance-group > h3 { font-size: 15px; padding-bottom: 10px; border-bottom: 1px solid rgba(123,178,255,.2); }
  .options-appearance-preview { display: flex; flex-direction: column; gap: 10px; min-width: 0; max-width: 100%; }
  .options-appearance-body, .options-appearance-controls { display: flex; flex-direction: column; gap: 24px; min-width: 0; }
  .options-appearance-body > * { min-width: 0; max-width: 100%; }
  /* Panel alignment must not depend on the old 740px form width. The sample
     keeps its real pixel dimensions inside its own bounded scroll viewport. */
  .options-panel--appearance { width: 100%; max-width: none; margin: 0; }
  .options-appearance-preview > h3 { font-size: 15px; }
  .options-preview-scroll { box-sizing: border-box; width: 100%; min-width: 0; overflow: auto; overscroll-behavior-inline: contain; border: 1px solid #496583; border-radius: 10px; max-width: 100%; background: #101b2b; }
  .options-preview-scroll[data-theme="light"] { background: #edf2f8; }
  .options-preview-scroll:focus-visible { outline: 2px solid #1f9dff; outline-offset: 3px; }
  .options-preview-deck { box-sizing: border-box; display: flex; align-items: flex-start; gap: 12px; padding: 12px; overflow: visible; background: #101b2b; color: #e5eefb; }
  .options-preview-deck[data-theme="light"] { background: #edf2f8; color: #1f2d3d; }
  .options-preview-pane { box-sizing: border-box; flex: none; min-width: 0; border-radius: 8px; background: #18263a; padding: 12px; }
  .options-preview-deck[data-theme="light"] .options-preview-pane { background: #fff; }
  .options-preview-scroll[data-theme="preset"], .options-preview-deck[data-theme="preset"] { background: var(--deck-bg); color: var(--deck-text); }
  .options-preview-deck[data-theme="preset"] .options-preview-pane { background: var(--deck-panel); }
  .options-preview-deck[data-theme="preset"] :is(.options-preview-post, .options-preview-file) { border-color: var(--deck-border); }
  .options-preview-deck[data-theme="preset"] .options-preview-post { background: var(--deck-card); }
  .options-preview-deck[data-theme="preset"] .options-preview-post--compact { background: transparent; }
  .options-preview-deck[data-theme="preset"] .options-preview-post-meta { color: var(--deck-text-soft); }
  .options-preview-deck[data-theme="preset"] .options-preview-post-meta strong { color: var(--deck-accent); }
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
  .options-preview-post { box-sizing: border-box; min-width: 0; border: 1px solid #496583; border-radius: 8px; margin-top: 10px; line-height: 1.6; padding: 12px; overflow-wrap: anywhere; }
  .options-preview-deck[data-theme="light"] .options-preview-post { border-color: #dce3eb; }
  .options-preview-post-meta { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; font-size: .8em; }
  .options-preview-post-meta > strong { flex: none; }
  .options-preview-post-meta > span { min-width: 0; text-align: right; overflow-wrap: anywhere; }
  .options-preview-post p { margin: 8px 0 0; }
  .options-preview-reactions { display: flex; gap: 3px; margin-block-start: 4px; }
  .options-preview-reactions span { border: 1px solid currentColor; border-radius: 5px; padding: 1px 4px; font-size: .75em; white-space: nowrap; }
  .options-preview-post--compact .options-preview-reactions { flex: none; margin: 0; }
  .options-preview-post--compact .options-preview-reactions span + span { display: none; }
  .options-preview-post img { margin-top: 8px; object-fit: contain; }
  .options-preview-file { display: block; border: 1px solid #496583; border-radius: 4px; padding: 8px; margin-top: 8px; font-size: .85em; }
  .options-preview-deck .options-preview-post--mattermost { position: relative; border: 0; border-radius: 0; background: transparent; padding: 5px 5px 5px 29px; }
  .options-preview-post--mattermost .options-preview-post-meta { flex-direction: row-reverse; justify-content: flex-end; gap: 5px; }
  .options-preview-avatar { position: absolute; inset: 5px auto auto 2px; display: grid; place-items: center; width: 21px; height: 21px; border-radius: 50%; background: #2469ba; color: white; font-weight: 650; font-size: 11px; }
  .options-preview-post--compact { display: flex; align-items: baseline; gap: 6px; border: 0; border-radius: 0; margin-top: 2px; padding: 4px 0; }
  .options-preview-post--compact .options-preview-post-meta { flex: none; gap: 6px; }
  .options-preview-post--compact p { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin: 0; }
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
  @media (min-width: 1280px) {
    .options-appearance-body { display: grid; grid-template-columns: minmax(0, 1fr) minmax(320px, .9fr); gap: 32px; align-items: start; }
    .options-appearance-body > .options-appearance-preview { position: sticky; top: 24px; }
    .options-appearance-controls .options-grid { grid-template-columns: minmax(0, 1fr); }
  }
  @media (max-width: 720px) {
    .options-nav-group > h2 { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
    .options-topbar { padding: 10px 12px; }
    .options-editing-target { flex-basis: 100%; font-size: 11px; }
    .options-switch-actions { flex-direction: column; }
    .options-switch-actions button { justify-content: center; }
  }
`;
