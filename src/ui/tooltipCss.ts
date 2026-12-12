export const tooltipCss = `.deck-tooltip-surface {
  box-sizing: border-box;
  padding: 7px 10px;
  border: 1px solid var(--deck-border-strong, #4b5563);
  border-radius: 7px;
  background: var(--deck-panel, #20252d);
  color: var(--deck-text, #fff);
  box-shadow: 0 4px 14px rgb(0 0 0 / 24%);
  font: calc(12px * var(--deck-font-scale, 1))/1.45 system-ui, sans-serif;
  overflow-wrap: anywhere;
  white-space: pre-line;
}
.deck-pointer-tooltip {
  position: fixed;
  z-index: 2147483647;
  max-width: min(300px, calc(100vw - 16px));
  pointer-events: none;
}
.deck-pointer-tooltip[data-deck-tooltip-feedback] { padding: 4px 8px; border-radius: 999px; }
.deck-pointer-tooltip strong { display: block; margin-bottom: 2px; }`;
