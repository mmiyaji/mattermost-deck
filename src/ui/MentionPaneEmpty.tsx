import React from "react";
import { ColumnTypeIcon } from "./ColumnTypeIcon";

/** Shown only for an empty regular Mentions feed, not search or review states. */
export function MentionPaneEmpty({ title, detail }: { title: string; detail: string }): React.JSX.Element {
  return (
    <article className="deck-mention-empty">
      <div className="deck-mention-empty-title">
        <ColumnTypeIcon type="mentions" />
        <strong>{title}</strong>
      </div>
      <p>{detail}</p>
    </article>
  );
}

/** The cold Mattermost-style feed keeps its subtitle and announces loading once. */
export function MentionPaneLoading({ title, detail }: { title: string; detail?: string }): React.JSX.Element {
  return (
    <article className="deck-mention-loading" role="status" aria-live="polite" aria-atomic="true">
      <div className="deck-mention-loading-title">
        <span className="deck-loading-spinner" aria-hidden="true" />
        <span>{title}</span>
      </div>
      {detail ? <p>{detail}</p> : null}
    </article>
  );
}
