export const postCodeBlockCss = `
  .deck-post-code-block {
    --deck-code-copy-size: 24px;
    --deck-code-copy-inset: 3px;
    position: relative;
    min-inline-size: 0;
    margin: .2em 0;
    border-radius: 5px;
    background: color-mix(in srgb, currentColor 7%, transparent);
  }
  .deck-post-code-block > .deck-markdown-pre {
    margin: 0; background: transparent;
    min-block-size: calc(var(--deck-code-copy-size) + 2 * var(--deck-code-copy-inset));
  }
  /* Theme-aware color only; leave font metrics and wrapping unchanged (Chrome 120). */
  .deck-post-code-block .deck-code-keyword { color: color-mix(in srgb, var(--deck-text) 52%, #b059dc); }
  .deck-post-code-block .deck-code-string { color: color-mix(in srgb, var(--deck-text) 52%, #239954); }
  .deck-post-code-block .deck-code-literal { color: color-mix(in srgb, var(--deck-text) 52%, #cd762f); }
  .deck-post-code-block .deck-code-comment { color: var(--deck-text-soft); }
  .deck-post-code-block .deck-code-name { color: color-mix(in srgb, var(--deck-text) 52%, #378fdf); }
  .deck-post-code-block .deck-code-meta { color: color-mix(in srgb, var(--deck-text) 52%, #b19138); }
  .deck-post-code-block .deck-code-deletion { color: color-mix(in srgb, var(--deck-text) 52%, #d74a55); }
  /* Clear the overlay only for the lines alongside it. Later lines retain full width. */
  .deck-post-code-block > .deck-markdown-pre::before {
    content: ""; float: inline-end;
    inline-size: calc(var(--deck-code-copy-size) + var(--deck-code-copy-inset) + 3px);
    block-size: calc(var(--deck-code-copy-size) + var(--deck-code-copy-inset));
  }
  .deck-post-code-copy {
    position: absolute; z-index: 1;
    inset-block-start: var(--deck-code-copy-inset); inset-inline-end: var(--deck-code-copy-inset);
    inline-size: var(--deck-code-copy-size); block-size: var(--deck-code-copy-size); padding: 0;
    display: grid; place-items: center;
    border: 1px solid transparent; border-radius: 4px;
    background: transparent; color: var(--deck-text-soft); cursor: pointer;
  }
  .deck-post-code-copy svg { width: 14px; height: 14px; }
  .deck-post-code-copy[data-deck-code-copied] { color: var(--deck-accent-strong); }
  .deck-post-code-copy:hover { border-color: var(--deck-border); background: var(--deck-panel); color: var(--deck-text); }
  .deck-post-code-copy:focus-visible, .deck-post-code-fallback textarea:focus-visible {
    outline: 2px solid var(--deck-accent); outline-offset: 1px;
  }
  .deck-post-code-fallback {
    display: grid; gap: 3px; min-inline-size: 0; padding: 4px 6px;
    color: var(--deck-text-soft); font-size: calc(11px * var(--deck-font-scale)); overflow-wrap: anywhere;
  }
  .deck-post-code-fallback textarea {
    display: block; width: 100%; min-inline-size: 0; resize: vertical;
    border: 1px solid var(--deck-border); border-radius: 4px; padding: 4px;
    font-family: ui-monospace, Consolas, monospace; color: var(--deck-text); background: var(--deck-panel);
  }
  @media (pointer: coarse) { .deck-post-code-block { --deck-code-copy-size: 32px; } }
`;
