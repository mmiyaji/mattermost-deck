import React from "react";
import { useTranslation } from "react-i18next";
import type { PostPriority } from "./postPriority";

export function PostPriorityBadge({ priority }: { priority: PostPriority }): React.JSX.Element {
  const { t } = useTranslation();
  return (
    <span className="deck-post-priority" data-deck-post-priority={priority}>
      <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        {priority === "urgent" ? <path d="M5.24 1.8a.88.88 0 0 1 1.52 0l4.02 7a.88.88 0 0 1-.76 1.32H1.98a.88.88 0 0 1-.76-1.32zM6 4.4v2.05m0 1.5v.05" /> :
          <><circle cx="6" cy="6" r="4.55" /><path d="M6 3.5v2.9m0 1.65v.05" /></>}
      </svg>
      {t(priority === "important" ? "deck.postPriorityImportant" : "deck.postPriorityUrgent")}
    </span>
  );
}
