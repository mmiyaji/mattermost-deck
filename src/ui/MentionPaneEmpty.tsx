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
