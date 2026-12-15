export const compactPostLineCss = `
  .deck-post-compact-line {
    /* Use a shared line box so the body can start beside its author. */
    font-size: calc(12px * var(--deck-font-scale));
    line-height: 1.28;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .deck-post-compact-line[data-deck-compact-preview] {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    overflow: clip;
  }
  .deck-post-compact-line[data-deck-compact-preview] .deck-inline-link {
    display: inline;
    white-space: inherit;
  }

  .deck-post-compact-time {
    color: var(--deck-text-faint);
    white-space: nowrap;
    font-size: calc(10px * var(--deck-font-scale));
  }

  .deck-post-compact-author {
    color: var(--deck-text);
    font-weight: 600;
  }

  .deck-post-compact-author > .deck-card-avatar {
    display: inline-block; inline-size: .9em; block-size: .9em;
    margin-inline-end: .3em; vertical-align: -.07em; object-fit: cover;
  }

  .deck-post-compact-body {
    min-width: 0;
    overflow-wrap: anywhere;
    word-break: break-word;
  }

`;
