export const diagnosticsPaneBodyCss = `
  .deck-column--diagnostics .deck-diagnostics-body {
    gap: 8px;
    overscroll-behavior: contain;
  }

  .deck-diagnostics-status {
    --deck-diagnostic-indicator: var(--deck-accent);
    display: grid;
    gap: 8px;
    padding: 11px 10px;
    min-width: 0;
    border-radius: 8px;
    background: var(--deck-card-soft);
    border: 1px solid var(--deck-border);
  }
  .deck-diagnostics-status[data-state="healthy"] { --deck-diagnostic-indicator: var(--deck-success); }
  .deck-diagnostics-status[data-state="degraded"] { --deck-diagnostic-indicator: var(--deck-warn); }
  .deck-diagnostics-status[data-state="error"] { --deck-diagnostic-indicator: var(--deck-danger); }

  .deck-diagnostics-status-main { display: flex; align-items: flex-start; gap: 8px; min-width: 0; }
  .deck-diagnostics-status-icon {
    display: grid;
    flex: 0 0 28px;
    height: 28px;
    place-items: center;
    color: color-mix(in srgb, var(--deck-diagnostic-indicator) 55%, var(--deck-text));
    background: color-mix(in srgb, var(--deck-diagnostic-indicator) 15%, transparent);
    border-radius: 50%;
  }
  .deck-diagnostics-status-icon svg { height: 17px; width: 17px; }
  .deck-diagnostics-status-copy { min-width: 0; display: grid; gap: 2px; }
  .deck-diagnostics-status-copy strong { font-size: calc(14px * var(--deck-font-scale)); line-height: 1.25; color: var(--deck-text); }
  .deck-diagnostics-status-copy span {
    color: var(--deck-text-soft);
    font-size: calc(11px * var(--deck-font-scale));
    line-height: 1.35;
    overflow-wrap: anywhere;
  }

  .deck-diagnostics-status-content {
    display: flex;
    flex-wrap: wrap;
    min-width: 0;
    align-items: center;
    gap: 5px 8px;
    padding-inline-start: 36px;
    color: var(--deck-text-soft);
    font-size: calc(11px * var(--deck-font-scale));
    line-height: 1.4;
  }
  .deck-diagnostics-status-content time { min-width: 0; overflow-wrap: anywhere; }
  .deck-column--diagnostics .deck-diagnostics-status-retry {
    min-width: 0;
    min-height: 26px;
    padding: 3px 8px;
    font-size: calc(11px * var(--deck-font-scale));
    line-height: 1.35;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .deck-diagnostics-recent-failure {
    min-width: 0;
    padding: 7px 9px;
    border: 1px solid var(--deck-border);
    border-radius: 7px;
    background: var(--deck-card);
    color: var(--deck-text);
    font-size: calc(11px * var(--deck-font-scale));
    line-height: 1.4;
    overflow-wrap: anywhere;
  }
  .deck-diagnostics-recent-failure-label { font-weight: 650; }
  .deck-diagnostics-recent-failure-meta {
    display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 6px;
    margin-block-start: 2px; color: var(--deck-text-soft);
  }
  .deck-diagnostics-recent-failure-meta time { font-variant-numeric: tabular-nums; }

  .deck-diagnostics-disclosures {
    border: 1px solid var(--deck-border);
    border-radius: 8px;
  }
  .deck-diagnostics-disclosure + .deck-diagnostics-disclosure { border-top: 1px solid var(--deck-border); }
  .deck-diagnostics-disclosure:first-child > summary { border-radius: 7px 7px 0 0; }
  .deck-diagnostics-disclosure:last-child:not([open]) > summary { border-radius: 0 0 7px 7px; }
  .deck-diagnostics-disclosure > summary {
    display: flex;
    cursor: pointer;
    align-items: center;
    justify-content: space-between;
    gap: 7px;
    min-height: 33px;
    box-sizing: border-box;
    list-style: none;
    color: var(--deck-text);
    padding: 7px 10px;
    font-size: calc(12px * var(--deck-font-scale));
    line-height: 1.4;
    font-weight: 600;
  }
  .deck-diagnostics-disclosure > summary::-webkit-details-marker { display: none; }
  .deck-diagnostics-disclosure > summary:hover { background: var(--deck-accent-soft); }
  .deck-diagnostics-disclosure > summary:focus-visible,
  .deck-diagnostics-body .deck-log-text:focus-visible {
    outline: 2px solid var(--deck-accent);
    outline-offset: -2px;
  }
  .deck-diagnostics-disclosure-icon { width: 13px; height: 13px; color: var(--deck-text-soft); flex: none; }
  .deck-diagnostics-disclosure[open] > summary .deck-diagnostics-disclosure-icon { transform: rotate(180deg); }

  .deck-diagnostics-disclosure .deck-log-list { padding: 0 10px 8px; margin: 0; }
  .deck-diagnostics-empty, .deck-diagnostics-performance-note {
    padding: 0 10px 9px;
    margin: 0;
    color: var(--deck-text-soft);
    font-size: calc(11px * var(--deck-font-scale));
    line-height: 1.45;
  }
  .deck-diagnostics-metrics { margin: 0; padding: 0 10px 8px; }
  .deck-diagnostics-metric {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: baseline;
    gap: 5px 10px;
    padding: 6px 0;
    border-top: 1px solid var(--deck-border);
    font-size: calc(11px * var(--deck-font-scale));
    overflow-wrap: anywhere;
  }
  .deck-diagnostics-metric dt { grid-column: 1; grid-row: 1; color: var(--deck-text); }
  .deck-diagnostics-metric dd { display: contents; }
  .deck-diagnostics-metric-value { grid-column: 2; grid-row: 1; text-align: right; font-variant-numeric: tabular-nums; }
  .deck-diagnostics-metric-detail { grid-column: 1 / -1; display: grid; gap: 2px; min-width: 0; color: var(--deck-text-soft); }
`;
