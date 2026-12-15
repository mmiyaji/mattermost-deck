/** Deck settings: the same navy chrome, quiet surfaces and readable rows as the app. */
export const settingsShellCss = `
  html, body { width: 100%; height: 100%; margin: 0; padding: 0; }
  /* Only the sidebar and panel scroll. hidden would let scrollIntoView move
     these shells too, shifting the fixed header/footer and leaving a gap. */
  #options-root { position: fixed; inset: 0; overflow: clip; }
  .options-app { height: 100%; min-height: 0; overflow: clip; }
  .options-body { overflow: clip; }
  :root { font-family: "Segoe UI", "Yu Gothic UI", Meiryo, sans-serif; }
  body {
    --settings-bg: #171a1f; --settings-surface: #242a33; --settings-subtle: #1c2129;
    --settings-text: #e8edf3; --settings-muted: #b3bdca; --settings-border: #3a4554;
    --settings-accent: #8ab4f8; --settings-focus: #8ab4f8; --settings-selected: #2b3c52;
    --settings-primary: #8ab4f8; --settings-primary-text: #171a1f;
    --settings-inset: 40px; --settings-panel-max: 1120px; --settings-section-gap: 24px;
    --settings-switch-off: #687585; --settings-switch-thumb: #fff;
    --perf-axis: var(--settings-muted); --perf-grid: var(--settings-border);
  }
  body[data-theme="light"] {
    --settings-bg: #ffffff; --settings-surface: #ffffff; --settings-subtle: #f6f7f9;
    --settings-text: #252a34; --settings-muted: #5d6573; --settings-border: #dce0e6;
    --settings-accent: #214a8d; --settings-focus: #315faa; --settings-selected: #e7edf6;
    --settings-primary: #182948; --settings-primary-text: #ffffff; --settings-switch-off: #626e7e;
  }
  body[data-theme="dark"] { color-scheme: dark; }
  body[data-theme="light"] { color-scheme: light; }
  body[data-theme] { background: var(--settings-bg); color: var(--settings-text); font-family: inherit; }
  body[data-theme] .options-topbar {
    background: #16233f; color: #f5f7fc; border-bottom: 1px solid #283854;
    min-height: 66px; padding: 14px 28px; gap: 18px 28px; backdrop-filter: none;
  }
  body[data-theme="dark"] .options-topbar { background: #202735; color: var(--settings-text); border-bottom-color: var(--settings-border); }
  .options-topbar-brand { gap: 12px; }
  .options-topbar-brand h1 { font-size: 19px; font-weight: 650; letter-spacing: .01em; }
  body[data-theme] .options-topbar .options-version { background: #293750; color: #e2e8f3; font-size: 12px; padding: 4px 10px; }
  body[data-theme] .options-topbar .options-editing-target { color: #e2e8f3; border-left: 1px solid #536078; padding-left: 24px; }
  body[data-theme] .options-topbar .options-editing-target > span:first-child { color: #bac7dd; }
  .options-editing-target > strong { max-width: min(45vw, 650px); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .options-theme-control { margin-left: auto; display: flex; align-items: center; gap: 10px; position: relative; font-size: 12px; }
  .options-theme-buttons { display: flex; gap: 3px; padding: 3px; border: 1px solid #67768e; border-radius: 8px; background: #101c32; }
  .options-theme-buttons button { display: inline-flex; justify-content: center; align-items: center; width: 34px; height: 32px; padding: 0; border: 1px solid transparent; border-radius: 5px; background: transparent; color: #c7d2e4; cursor: pointer; }
  .options-theme-buttons button:hover { background: #2d405f; color: #fff; }
  .options-theme-buttons button[aria-pressed="true"] { background: #dce7ff; color: #172845; border-color: #fff; }
  .options-theme-buttons button:disabled { cursor: wait; }
  @media (forced-colors: active) { .options-theme-buttons button[aria-pressed="true"] { border-color: Highlight; color: Highlight; } }
  .options-theme-error { position: absolute; top: calc(100% + 8px); right: 0; width: 260px; padding: 10px; background: var(--settings-surface); color: var(--settings-text); border: 1px solid var(--settings-border); border-radius: 6px; z-index: 20; }
  @media (max-width: 900px) { .options-theme-control > span:first-child { display: none; } }
  @media (max-width: 720px) { .options-theme-control { order: 2; } .options-editing-target { order: 3; } .options-topbar-brand { flex-wrap: wrap; } }
  body[data-theme] .options-sidebar {
    width: 224px; background: var(--settings-subtle); border-right: 1px solid var(--settings-border);
  }
  body[data-theme="dark"] .options-theme-buttons { border-color: var(--settings-border); background: var(--settings-bg); }
  body[data-theme="dark"] .options-theme-buttons button { color: var(--settings-muted); }
  body[data-theme="dark"] .options-theme-buttons button:hover { background: var(--settings-selected); color: var(--settings-text); }
  body[data-theme="dark"] .options-theme-buttons button[aria-pressed="true"] { background: var(--settings-selected); color: var(--settings-text); border-color: var(--settings-accent); }
  .options-sidebar-nav { padding: 18px 14px; }
  body[data-theme] .options-nav-group > h2 { color: var(--settings-muted); font-size: 12px; padding: 10px 12px; }
  body[data-theme] .options-nav-group + .options-nav-group { border-color: var(--settings-border); margin-top: 18px; padding-top: 18px; }
  body[data-theme] .options-nav-item {
    min-height: 43px; padding: 11px 12px; gap: 12px; border-radius: 7px;
    color: var(--settings-text); font-size: 14px; line-height: 1.35;
  }
  body[data-theme] .options-nav-item:hover { background: var(--settings-selected); color: var(--settings-text); }
  body[data-theme] .options-nav-item.active { background: var(--settings-selected); color: var(--settings-accent); font-weight: 650; }
  body[data-theme] .options-sidebar-footer { border-color: var(--settings-border); gap: 9px; padding: 16px; }
  body[data-theme] .options-sidebar-footer a, body[data-theme] .options-sidebar-copyright { color: var(--settings-muted); }
  body[data-theme] .options-sidebar-open-btn { background: var(--settings-surface); border: 1px solid var(--settings-border); color: var(--settings-text); }
  .options-store-review {
    box-sizing: border-box; align-self: stretch; min-width: 0; padding: 10px;
    display: grid; gap: 6px; border: 1px solid var(--settings-border); border-radius: 8px;
    background: color-mix(in srgb, var(--settings-surface) 70%, var(--settings-selected));
  }
  .options-store-review-title { display: flex; align-items: center; gap: 6px; color: var(--settings-text); font-size: 13px; line-height: 1.45; }
  .options-store-review-title svg { color: var(--settings-accent); }
  .options-store-review svg { flex: none; }
  .options-store-review strong, .options-store-review p, .options-store-review-link span { min-width: 0; overflow-wrap: anywhere; }
  .options-store-review p { margin: 0; color: var(--settings-muted); font-size: 12px; line-height: 1.5; }
  body[data-theme] .options-store-review .options-store-review-link {
    display: inline-flex; align-items: center; justify-content: space-between; gap: 4px;
    box-sizing: border-box; width: fit-content; max-width: 100%; min-height: 32px; margin-top: 2px; padding: 4px 7px;
    border: 1px solid var(--settings-border); border-radius: 6px; background: var(--settings-surface);
    color: var(--settings-accent); font-size: 12px; font-weight: 600; line-height: 1.4; text-decoration: none;
  }
  body[data-theme] .options-store-review .options-store-review-link:hover {
    background: var(--settings-selected); border-color: var(--settings-accent);
  }
  @media (max-width: 720px) {
    .options-store-review { flex: 1 0 100%; max-width: 100%; }
    body[data-theme] .options-store-review .options-store-review-link { min-height: 36px; }
  }

  .options-content, .options-panel-scroll { min-width: 0; }
  .options-panel-scroll { scroll-padding: 28px; }
  .options-panel, .options-panel--appearance {
    max-width: var(--settings-panel-max); margin: 0; padding: 30px var(--settings-inset) 40px;
    gap: var(--settings-section-gap); min-width: 0;
  }
  .options-panel--wide { max-width: none; }
  .options-panel--wide > .options-panel-header { max-width: calc(var(--settings-panel-max) - 2 * var(--settings-inset)); }
  .options-panel-header-actions { display: flex; min-width: 0; flex-wrap: wrap; justify-content: start; align-items: center; gap: 8px; }
  body[data-theme] .options-panel-header { border-bottom-color: var(--settings-border); padding-bottom: 24px; gap: 10px; }
  .options-panel-header h2 { font-size: 24px; font-weight: 650; letter-spacing: .015em; line-height: 1.4; }
  body[data-theme] .options-panel-header p { color: var(--settings-muted); font-size: 14px; line-height: 1.7; margin-top: 6px; }
  body[data-theme] .options-label { color: var(--settings-text); font-size: 13px; font-weight: 600; line-height: 1.5; }
  body[data-theme] .options-hint, body[data-theme] .options-copy, body[data-theme] .options-status { color: var(--settings-muted); font-size: 12px; line-height: 1.65; }
  body[data-theme] .options-input {
    background: var(--settings-surface); border: 1px solid var(--settings-border); border-radius: 6px;
    color: var(--settings-text); min-width: 0; font-size: 14px;
  }
  body[data-theme] .options-input:focus { border-color: var(--settings-focus); box-shadow: 0 0 0 2px color-mix(in srgb, var(--settings-focus) 18%, transparent); }
  body[data-theme] .options-content .mm-custom-select-button,
  body[data-theme] .options-content .mm-custom-select-search-input {
    background: var(--settings-surface); color: var(--settings-text); border-color: var(--settings-border); border-radius: 6px;
  }
  body[data-theme] .options-content .mm-custom-select-menu { background: var(--settings-surface); color: var(--settings-text); border-color: var(--settings-border); }
  body[data-theme] .options-content .mm-custom-select-current-label,
  body[data-theme] .options-content .mm-custom-select-label--placeholder,
  body[data-theme] .options-content .mm-custom-select-empty { color: var(--settings-muted); }
  body[data-theme] .options-content .mm-custom-select-option { display: flex; align-items: center; gap: 8px; }
  .options-content .mm-custom-select-option-check { width: 14px; height: 14px; flex: 0 0 14px; }
  body[data-theme] .options-content .mm-custom-select-option:hover {
    background: color-mix(in srgb, var(--settings-surface) 96%, var(--settings-text) 4%);
    color: var(--settings-text);
  }
  body[data-theme] .options-content .mm-custom-select-option--selected {
    background: var(--settings-selected);
    color: var(--settings-text);
    font-weight: 650;
  }
  body[data-theme] .options-content .mm-custom-select-option--focused {
    outline: 2px solid var(--settings-focus);
    outline-offset: -2px;
  }
  body[data-theme] .options-content .mm-custom-select-divider { border-color: var(--settings-border); }
  body[data-theme] .options-button {
    background: var(--settings-primary); color: var(--settings-primary-text); border: 1px solid transparent;
    border-radius: 6px; min-height: 38px; height: auto; padding: 9px 16px; line-height: 1.35; font-size: 13px;
    max-width: 100%; white-space: normal; overflow-wrap: anywhere;
  }
  .options-inline { flex-wrap: wrap; min-width: 0; }
  .options-inline .options-input { min-width: 0; }
  body[data-theme] .options-button:hover:not(:disabled) { filter: brightness(.96); }
  body[data-theme] .options-button--ghost,
  body[data-theme] [data-testid="options-clear-body-cache"],
  body[data-theme] .options-panel-expand {
    background: var(--settings-surface); border: 1px solid var(--settings-border); color: var(--settings-text);
  }
  body[data-theme] .options-choice { line-height: 1.65; }
  body[data-theme] .options-choice input { accent-color: var(--settings-accent); }
  body[data-theme] .options-field, .options-inline, .options-grid > *, .options-panel-header-copy { min-width: 0; }
  body[data-theme] .options-callout { background: var(--settings-subtle); border-color: var(--settings-border); border-radius: 6px; }
  body[data-theme] .options-callout strong, body[data-theme] .options-callout p { color: var(--settings-text); }
  body[data-theme] .options-connection-advanced,
  body[data-theme] .options-width-diagram,
  body[data-theme] .options-subsection,
  body[data-theme] .options-appearance-group > h3 { border-color: var(--settings-border); }
  .options-width-diagram-details { margin-top: -8px; padding-top: 0; border: 0; }
  .options-width-diagram-details > summary { width: fit-content; color: var(--settings-muted); font-size: 12px; cursor: pointer; }
  .options-width-diagram-details .options-width-diagram { margin-top: 8px; }
  body[data-theme] .settings-section-heading {
    margin: 0; color: var(--settings-text); font-size: 15px; font-weight: 650; line-height: 1.4;
    letter-spacing: normal; text-transform: none;
  }
  body[data-theme] .options-inline-links a, body[data-theme] .options-mobile-links a { color: var(--settings-accent); }
  body[data-theme] .options-divider { background: var(--settings-border); }
  body[data-theme] .options-color-item { background: var(--settings-surface); border-color: var(--settings-border); }
  .options-banner-stack { max-width: var(--settings-panel-max); margin: 0; padding: 24px var(--settings-inset) 0; }
  body[data-theme] .options-metric-card, body[data-theme] .options-analysis-card { background: var(--settings-subtle); color: var(--settings-text); border-color: var(--settings-border); border-radius: 7px; }
  body[data-theme] .options-table-main, body[data-theme] .options-log-main, body[data-theme] .options-table-sort:hover { color: var(--settings-text); }
  body[data-theme] .options-table-url, body[data-theme] .options-table-heading, body[data-theme] .options-table-sort,
  body[data-theme] .options-log-meta { color: var(--settings-muted); }
  body[data-theme] .options-table th, body[data-theme] .options-table td { border-color: var(--settings-border); }
  body[data-theme] .options-save-footer { background: var(--settings-surface); border-top: 1px solid var(--settings-border); padding: 16px var(--settings-inset); backdrop-filter: none; }
  body[data-theme="dark"] .options-save-footer { background: #202735; }
  body[data-theme] .options-save-footer[data-state="dirty"] {
    border-top-color: var(--settings-accent);
    background: color-mix(in srgb, var(--settings-surface) 95%, var(--settings-accent));
  }
  .options-save-footer-inner { max-width: none; margin: 0; min-width: 0; }
  .options-save-message { display: grid; flex: 1 1 180px; gap: 2px; min-width: 0; overflow-wrap: anywhere; }
  .options-save-footer[data-state="dirty"] .options-status { color: var(--settings-text); font-weight: 700; }
  .options-save-footer[data-state="dirty"] .options-status::before {
    content: ""; display: inline-block; inline-size: 7px; block-size: 7px; border-radius: 50%;
    margin-inline-end: 7px; background: var(--settings-accent); vertical-align: .12em;
  }
  .options-save-guidance { color: var(--settings-muted); font-size: 11px; line-height: 1.45; }
  .options-save-actions .options-button { min-width: 86px; }
  body[data-theme] .options-status--error, body[data-theme] .options-required-hint { color: #ffb5af; }
  body[data-theme="light"] .options-status--error, body[data-theme="light"] .options-required-hint { color: #b33a35; }
  body[data-theme="light"] .options-required-badge { color: #a8322c; background: #ffedea; }
  body[data-theme] .options-switch-dialog, body[data-theme] .options-modal { background: var(--settings-surface); color: var(--settings-text); border-color: var(--settings-border); }
  body[data-theme] :is(button, input, select, summary, a):focus-visible { outline: 2px solid var(--settings-focus); outline-offset: 3px; }
  .options-required-note { margin: 0 0 16px; font-size: 12px; color: var(--settings-muted); }
  body[data-theme] .options-required-marker { color: #ffb5af; font-weight: 700; }
  body[data-theme="light"] .options-required-marker { color: #b33a35; }
  .options-setting-list { display: flex; flex-direction: column; gap: 0; }
  .options-setting-list > .options-field { padding: 20px 0; gap: 10px; border-bottom: 1px solid var(--settings-border); }
  .options-setting-list > .options-field:first-child { padding-top: 0; }
  .options-setting-list > .options-field:last-child { border-bottom: 0; }
  .options-setting-list > .options-field > .options-label,
  .options-setting-toggle-copy > .options-label { font-size: 15px; font-weight: 650; }
  .options-setting-list .options-choice { font-size: 13px; align-items: center; }
  .options-setting-list .options-button { align-self: start; }
  .options-setting-list .options-field--toggle {
    display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: start; gap: 12px;
  }
  .options-setting-toggle-copy { display: grid; gap: 5px; min-width: 0; }
  .options-setting-toggle-copy > label { cursor: pointer; }
  .options-switch {
    appearance: none; position: relative; flex: none; inline-size: 42px; block-size: 24px;
    border: 1px solid transparent; border-radius: 999px; background: var(--settings-switch-off); margin: 0; cursor: pointer;
  }
  .options-switch::after {
    content: ""; position: absolute; inset-block-start: 2px; inset-inline-start: 2px;
    inline-size: 18px; block-size: 18px; border-radius: 50%; background: var(--settings-switch-thumb);
  }
  .options-switch:checked { background: var(--settings-accent); }
  .options-switch:checked::after { inset-inline-start: auto; inset-inline-end: 2px; background: var(--settings-primary-text); }
  @media (forced-colors: active) {
    .options-switch { forced-color-adjust: none; border-color: ButtonText; background: Canvas; }
    .options-switch::after { background: ButtonText; }
    .options-switch:checked { border-color: Highlight; background: Highlight; }
    .options-switch:checked::after { background: HighlightText; }
    .options-switch:focus-visible { outline-color: Highlight; }
  }
  .options-post-highlight-controls { display: grid; gap: 6px; min-width: 0; }
  .options-highlight-keywords, .options-highlight-preview { width: min(100%, 620px); }
  .options-highlight-switch { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 32px; cursor: pointer; font-size: 13px; }
  .options-highlight-switch small { margin-inline-start: 5px; font-size: 11px; color: var(--settings-muted); }
  .options-highlight-keywords { display: grid; gap: 8px; margin-top: 5px; min-width: 0; }
  .options-highlight-keyword-label { font-size: 13px; font-weight: 600; }
  .options-highlight-chips { display: flex; flex-wrap: wrap; gap: 5px; margin: 0; padding: 0; list-style: none; }
  .options-highlight-chips > li {
    display: flex; align-items: center; gap: 3px; max-width: 100%; padding: 0 2px 0 8px; border-radius: 6px;
    background: var(--settings-selected); color: var(--settings-text); font-size: 12px;
  }
  .options-highlight-chips > li span { min-width: 0; overflow-wrap: anywhere; }
  .options-highlight-chips button {
    display: grid; place-items: center; flex: 0 0 24px; width: 24px; height: 26px; padding: 0;
    border: 1px solid transparent; border-radius: 4px; background: transparent; color: var(--settings-text); cursor: pointer;
  }
  .options-highlight-entry { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .options-highlight-entry > .options-input { flex: 1; width: 0; min-width: 0; }
  .options-highlight-entry > button { flex: none; }
  .options-highlight-preview { min-width: 0; margin-top: 4px; padding: 8px 10px; border-radius: 7px; background: var(--settings-subtle); font-size: 12px; }
  .options-highlight-preview > span { color: var(--settings-muted); font-size: 11px; }
  .options-highlight-preview > p { margin: 2px 0 0; overflow-wrap: anywhere; }
  .options-highlight-preview .search-highlight:not(.search-highlight--mention) { font-weight: 700; }
  .options-highlight-preview .search-highlight { border-radius: 2px; color: var(--settings-text); background: color-mix(in srgb, var(--settings-accent) 28%, var(--settings-surface)); }
  @media (forced-colors: active) {
    .options-highlight-preview .search-highlight { color: HighlightText; background: Highlight; forced-color-adjust: none; }
  }
  .options-toggle-state { align-self: start; font-size: 12px; font-weight: 650; color: var(--settings-text); }
  .options-toggle-state > span { font-weight: 400; color: var(--settings-muted); }
  .options-cache-retention { border: 0; margin: 8px 0 0; padding: 0; min-width: 0; }
  .options-cache-retention legend { font-weight: 600; margin-bottom: 6px; font-size: 12px; }
  .options-cache-retention-choices { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 6px; }
  .options-cache-retention-choices label { display: flex; align-items: center; gap: 8px; min-height: 38px; padding: 6px 12px; border: 1px solid var(--settings-border); border-radius: 6px; background: var(--settings-surface); cursor: pointer; }
  .options-cache-retention-choices label.is-selected { border-color: var(--settings-accent); background: var(--settings-selected); }
  .options-cache-retention-choices input { appearance: auto; width: 16px; height: 16px; margin: 0; accent-color: var(--settings-accent); flex-shrink: 0; }
  .performance-controls-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 12px; align-items: start; }
  .performance-controls-grid > .performance-preset,
  .performance-controls-grid > [data-testid="performance-settings"] { grid-column: 1 / -1; }
  .performance-controls-grid > .options-cache-purpose,
  .performance-controls-grid > .performance-trace-capture { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 4px 12px; padding: 10px 12px; min-width: 0; }
  .performance-controls-grid > .options-cache-purpose > strong,
  .performance-controls-grid > .performance-trace-capture > strong { grid-column: 1; grid-row: 1; margin: 0; }
  .performance-controls-grid > .options-cache-purpose > p { grid-column: 1; grid-row: 2; font-size: 12px; line-height: 1.4; }
  .performance-controls-grid > .options-cache-purpose > details { grid-column: 1; grid-row: 3; margin-top: 2px; padding-top: 4px; }
  .performance-controls-grid > .options-cache-purpose > fieldset { grid-column: 2; grid-row: 1 / 4; margin: 0; align-self: center; }
  @media (min-width: 901px) {
    .performance-controls-grid > .options-cache-purpose > details[open] { grid-column: 1 / -1; grid-row: 4; }
  }
  .performance-trace-capture > .options-trace-controls { display: block; grid-column: 2; grid-row: 1 / 3; margin: 0; }
  .performance-trace-capture .options-cache-retention-choices { gap: 4px; margin: 0; }
  .performance-trace-capture .options-cache-retention-choices label { min-height: 32px; padding: 4px 8px; font-size: 12px; }
  .performance-trace-capture [data-testid="trace-capture-state"] { display: block; margin: 4px 0 0; font-size: 12px; }
  .performance-trace-capture > .performance-help-details { grid-column: 1 / -1; grid-row: 3; margin-top: 2px; padding-top: 4px; }
  .performance-trace-capture > [role="alert"] { grid-column: 1 / -1; }
  .performance-preset { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.35fr); grid-template-rows: auto auto auto; align-items: center; gap: 6px 12px; padding: 8px 10px; }
  .performance-preset > strong { grid-column: 1; grid-row: 1; }
  .performance-preset > p { grid-column: 1; grid-row: 2; margin: 0; font-size: 12px; line-height: 1.4; }
  .performance-preset > .performance-preset-status { grid-column: 2; grid-row: 1; }
  .performance-preset-choices { grid-column: 2; grid-row: 2; min-width: 0; margin: 0; padding: 0; border: 0; }
  .performance-preset-choices legend { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .performance-preset > .performance-help-details { grid-column: 1 / -1; grid-row: 3; margin: 0; padding-top: 4px; }
  .performance-preset > .performance-preset-custom-hint,
  .performance-preset > .performance-preset-preview { grid-column: 1 / -1; }
  .performance-preset-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
  .performance-preset-card { display: flex; align-items: center; gap: 8px; min-width: 0; min-height: 38px; padding: 6px 10px; border: 1px solid var(--settings-border); border-radius: 6px; background: var(--settings-surface); color: var(--settings-text); cursor: pointer; }
  .performance-preset-card:has(input:checked) { border-color: var(--settings-accent); background: var(--settings-selected); box-shadow: inset 0 0 0 1px var(--settings-accent); }
  .performance-preset-card:focus-within { outline: 2px solid var(--settings-focus); outline-offset: 2px; }
  .performance-preset-card input { width: 16px; height: 16px; margin: 0; accent-color: var(--settings-accent); flex: none; }
  .performance-preset-card strong { margin: 0; font-size: 13px; line-height: 1.4; }
  .performance-preset-card span { display: none; }
  .performance-preset-status { display: flex; flex-wrap: wrap; gap: 4px 16px; padding: 0; border: 0; background: transparent; color: var(--settings-muted); font-size: 12px; }
  .performance-preset-status strong { display: inline; margin: 0; color: var(--settings-text); }
  .performance-preset-preview { min-width: 0; padding: 12px; border: 1px solid var(--settings-border); border-radius: 7px; background: var(--settings-subtle); }
  .performance-help-details { margin-top: 4px; border-top: 1px solid var(--settings-border); padding-top: 6px; font-size: 12px; }
  .performance-help-details > summary { color: var(--settings-muted); cursor: pointer; }
  .performance-help-details p { margin: 8px 0; color: var(--settings-muted); line-height: 1.55; }
  .performance-preset-explanations { margin: 8px 0; padding-left: 20px; color: var(--settings-muted); line-height: 1.6; }
  .options-trace-controls > fieldset { flex-basis: auto; }
  .options-trace-tools { gap: 8px; margin-top: 8px; }
  .options-connection-advanced.options-team-help { margin-top: 2px; }
  .options-connection-advanced.options-team-help > .options-copy { margin: 8px 0 0; }
  .performance-preset-preview h3 { margin: 0 0 8px; font-size: 14px; }
  .performance-preset-preview p { margin: 0 0 10px; color: var(--settings-muted); font-size: 12px; }
  .performance-preset-table-wrap { max-width: 100%; overflow-x: auto; margin-bottom: 12px; }
  .performance-preset-table { width: 100%; border-collapse: collapse; color: var(--settings-text); font-size: 12px; }
  .performance-preset-table th, .performance-preset-table td { padding: 8px 10px; border-bottom: 1px solid var(--settings-border); text-align: left; vertical-align: top; }
  .performance-preset-table th { color: var(--settings-muted); font-weight: 650; white-space: nowrap; }
  .performance-preset-table td:not(:first-child) { font-variant-numeric: tabular-nums; white-space: nowrap; }
  .performance-preset-custom-hint { margin: 0; color: var(--settings-muted); font-size: 12px; }
  @media (max-width: 900px) {
    .performance-preset-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .performance-controls-grid { grid-template-columns: minmax(0, 1fr); }
    .performance-controls-grid > .performance-preset,
    .performance-controls-grid > [data-testid="performance-settings"] { grid-column: auto; }
    .performance-controls-grid > .options-cache-purpose,
    .performance-controls-grid > .performance-trace-capture { grid-template-columns: minmax(0, 1fr); }
    .performance-controls-grid > .options-cache-purpose > fieldset,
    .performance-trace-capture > .options-trace-controls { grid-column: 1; grid-row: auto; }
    .performance-controls-grid > .options-cache-purpose > details,
    .performance-trace-capture > .performance-help-details { grid-column: 1; grid-row: auto; }
    .performance-preset { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto; }
    .performance-preset > strong, .performance-preset > p, .performance-preset > .performance-preset-status,
    .performance-preset-choices, .performance-preset > .performance-help-details { grid-column: 1; grid-row: auto; }
  }
  @media (max-width: 560px) {
    .performance-preset-grid { grid-template-columns: minmax(0, 1fr); }
    .performance-preset-card { min-height: 0; }
    .performance-preset-table thead { display: none; }
    .performance-preset-table, .performance-preset-table tbody { display: block; }
    .performance-preset-table tbody { display: grid; gap: 8px; }
    .performance-preset-table tr { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); border: 1px solid var(--settings-border); border-radius: 5px; }
    .performance-preset-table td { min-width: 0; border: 0; padding: 7px 8px; white-space: normal !important; overflow-wrap: anywhere; }
    .performance-preset-table td:first-child { grid-column: 1 / -1; padding-bottom: 3px; font-weight: 650; }
    .performance-preset-table td:not(:first-child) { display: grid; gap: 2px; }
    .performance-preset-table td:not(:first-child)::before { content: attr(data-label); color: var(--settings-muted); font-size: 10px; }
  }
  .options-cache-clear { border-top: 1px solid var(--settings-border); margin-top: 20px; padding-top: 18px; }
  .options-cache-clear .options-button { align-self: flex-start; }
  .options-trace-controls { align-items: center; }
  .options-trace-controls > fieldset { flex-basis: auto; }
  .options-diagnostics-title { margin: 16px 0 8px; font-size: 16px; }
  @media (max-width: 480px) { .options-cache-retention-choices { flex-direction: column; } }
  .options-cache-fetch-preset { border-top: 1px solid var(--settings-border); margin-top: 20px; padding-top: 18px; }
  .options-cache-fetch-preset p { margin: 8px 0 12px !important; }
  .options-cache-fetch-preset > .options-hint { display: block; margin-top: 8px; }
  .options-setting-list .options-input, .options-setting-list .mm-custom-select { width: min(100%, 620px); }
  .options-panel :is(button, input, select, summary):disabled { opacity: .55; cursor: not-allowed; }
  .options-panel :is(button, summary):hover:not(:disabled) { border-color: var(--settings-accent); }
  .options-panel :is(input, select):focus-visible { outline: 2px solid var(--settings-focus); outline-offset: 2px; }
  @media (max-width: 1100px) {
    body { --settings-inset: 28px; }
    .options-panel, .options-panel--appearance { padding-block: 28px; }
    .options-topbar-brand h1 { font-size: 17px; }
    body[data-theme] .options-sidebar { width: 196px; }
  }
  @media (min-width: 960px) {
    .options-appearance-body { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(280px, .9fr); gap: 20px; align-items: start; }
    .options-appearance-body > .options-appearance-preview { grid-area: 1 / 2; position: sticky; inset-block-start: 16px; }
    .options-appearance-controls { grid-area: 1 / 1; }
  }
  @media (min-width: 1200px) {
    .options-appearance-controls .options-appearance-theme-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; }
    .options-appearance-theme-grid > .options-appearance-range { grid-column: 1 / -1; }
  }
  @media (max-width: 959px) {
    .options-preview-toggle {
      display: inline-block; margin-inline-start: auto; min-block-size: 26px; padding: 2px 7px;
      background: var(--settings-surface); color: var(--settings-text);
      border: 1px solid var(--settings-border); border-radius: 5px; font: inherit; font-size: 11px; cursor: pointer;
    }
    .options-appearance-preview[data-collapsed="true"] .options-preview-content { display: none; }
    .options-appearance-preview { padding: 8px; }
    .options-preview-scroll { max-block-size: min(27svh, 210px); overscroll-behavior-block: contain; }
    .options-preview-scroll[data-actual-size="false"] .options-preview-pane { padding: 6px; }
    .options-preview-scroll[data-actual-size="false"] .options-preview-pane h4 { margin-bottom: 4px; line-height: 1.3; }
    .options-preview-scroll[data-actual-size="false"] .options-preview-post { padding: 5px; margin-top: 5px; line-height: 1.3; }
    .options-preview-scroll[data-actual-size="false"] .options-preview-post--mattermost { padding: 3px 2px 3px 20px; }
    .options-preview-scroll[data-actual-size="false"] .options-preview-post--mattermost > .options-preview-avatar { width: 16px; height: 16px; inset: 3px auto auto 0; font-size: 9px; }
    .options-preview-scroll[data-actual-size="false"] .options-preview-post--mattermost[data-post-avatar="small"] { padding-inline-start: 16px; }
    .options-preview-scroll[data-actual-size="false"] .options-preview-post--mattermost[data-post-avatar="small"] > .options-preview-avatar { width: 12px; height: 12px; font-size: 7px; }
    .options-preview-scroll[data-actual-size="false"] .options-preview-post--mattermost[data-post-avatar="none"] { padding-inline-start: 3px; }
    .options-preview-scroll[data-actual-size="false"] .options-preview-post p:not(.deck-post-compact-line) {
      display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; margin-block-start: 2px;
    }
    .options-preview-scroll[data-actual-size="false"] [data-preview-media="false"] p:not(.deck-post-compact-line) { -webkit-line-clamp: 1; }
    .options-preview-scroll[data-actual-size="false"] .options-preview-post img { inline-size: auto; max-block-size: 34px; margin-block-start: 4px; }
    .options-preview-scroll[data-actual-size="false"] .options-preview-file { margin-block-start: 4px; }
    .options-preview-scroll[data-actual-size="false"] .options-preview-file > span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  }
  @media (max-width: 959px) and (min-height: 620px) {
    .options-appearance-body > .options-appearance-preview { position: sticky; inset-block-start: 0; z-index: 2; }
    .options-panel-scroll:has(.options-appearance-preview[data-collapsed="false"]) {
      scroll-padding-block-start: min(calc(27svh + 72px), 285px);
    }
    .options-panel-scroll:has(.options-appearance-preview[data-collapsed="true"]) { scroll-padding-block-start: 48px; }
  }
  @media (max-width: 720px) {
    body[data-theme] .options-topbar { padding: 12px 16px; min-height: 58px; gap: 8px; }
    .options-topbar-brand h1 { font-size: 16px; }
    body[data-theme] .options-topbar .options-editing-target { border-left: 0; padding-left: 0; font-size: 11px; }
    .options-editing-target > strong { max-width: 66vw; }
    body[data-theme] .options-sidebar { width: 52px; }
    .options-sidebar-nav { padding: 12px 5px; }
    body[data-theme] .options-nav-item { padding: 11px 8px; justify-content: center; }
    body { --settings-inset: 16px; --settings-section-gap: 20px; }
    .options-panel, .options-panel--appearance { padding-block: 24px; }
    .options-panel-header h2 { font-size: 21px; }
    .options-grid { grid-template-columns: minmax(0, 1fr); }
    body[data-theme] .options-save-footer { padding-block: 12px; }
    .options-save-footer-inner { gap: 5px 10px; }
    .options-save-message { flex: 1 1 100%; }
    .options-save-guidance { display: none; }
  }
`;
