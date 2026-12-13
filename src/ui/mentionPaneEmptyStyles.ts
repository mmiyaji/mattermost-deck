export const mentionPaneEmptyCss = `
  .deck-mention-empty,
  .deck-mention-loading {
    display: grid;
    justify-items: center;
    gap: 3px;
    min-inline-size: 0;
    padding: 20px 8px 12px;
    color: var(--deck-text-soft);
    text-align: center;
    overflow-wrap: anywhere;
  }

  .deck-mention-empty-title,
  .deck-mention-loading-title {
    display: flex;
    align-items: baseline;
    justify-content: center;
    gap: 6px;
    min-inline-size: 0;
    max-inline-size: 100%;
    font-size: calc(13px * var(--deck-font-scale));
    line-height: 1.4;
  }

  .deck-mention-empty-title .deck-type-glyph {
    flex: none;
    color: var(--deck-text-faint);
  }

  .deck-mention-empty-title strong {
    min-inline-size: 0;
    font-weight: 600;
  }

  .deck-mention-loading-title { align-items: center; font-weight: 550; text-align: start; }

  .deck-mention-loading .deck-loading-spinner {
    flex: none;
    inline-size: calc(12px * var(--deck-font-scale));
    block-size: calc(12px * var(--deck-font-scale));
    border-width: 1.5px;
    border-color: color-mix(in srgb, var(--deck-button-bg) 22%, transparent);
    border-block-start-color: var(--deck-button-bg);
  }

  .deck-mention-empty > p,
  .deck-mention-loading > p {
    max-inline-size: 34ch;
    text-wrap: balance;
    margin: 0;
    font-size: calc(12px * var(--deck-font-scale));
    line-height: 1.45;
  }
`;
