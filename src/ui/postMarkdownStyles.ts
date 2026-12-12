export const postMarkdownStyles = `
  .deck-markdown-heading {
    margin: 0 0 .18em; font-size: 1.05em; line-height: 1.35; font-weight: 650;
    overflow-wrap: anywhere;
  }
  .deck-markdown-heading:is(h1, h2) { font-size: 1.16em; }
  .deck-post-disclosure-body .deck-markdown-quote {
    margin: .14em 0; padding-inline: .62em .14em;
    border-inline-start: 3px solid var(--deck-border, currentColor); color: var(--deck-text-soft);
  }
  .deck-post-disclosure-body .deck-markdown-quote .deck-markdown-paragraph { font: inherit; margin: 0; }
  .deck-post-disclosure-body .deck-markdown-quote .deck-markdown-paragraph + .deck-markdown-paragraph { margin-block-start: .22em; }
  .deck-markdown-list li.deck-markdown-task { list-style: none; }
  .deck-markdown-task > input[type="checkbox"] {
    inline-size: 1em; block-size: 1em; margin: 0 .4em 0 0; margin-inline: 0 .45em;
    vertical-align: -.11em; accent-color: var(--deck-accent);
    color-scheme: var(--deck-pane-control-scheme, inherit);
  }
  .deck-markdown-task > input[type="checkbox"] + .deck-markdown-paragraph { display: inline; }
  .deck-markdown-table-scroll {
    max-inline-size: 100%; min-inline-size: 0; overflow-x: auto; overscroll-behavior-inline: contain;
    margin-block: .35em; scrollbar-width: thin;
  }
  .deck-markdown-table-scroll:focus-visible { outline: 2px solid var(--deck-accent); outline-offset: -2px; }
  .deck-markdown-table {
    inline-size: max-content; max-inline-size: none; border-collapse: collapse; white-space: normal;
    font-size: inherit; text-align: start;
  }
  .deck-markdown-table :is(th, td) {
    min-inline-size: 5rem; max-inline-size: 16rem; padding: .32em .62em; text-align: start;
    vertical-align: top; overflow-wrap: anywhere; border: 1px solid var(--deck-border);
  }
  .deck-markdown-table th { font-weight: 650; background: var(--deck-card); }
`;
