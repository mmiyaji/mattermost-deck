import React from "react";
import { useTranslation } from "react-i18next";
import type { MattermostPost } from "../mattermost/api";
import { ChannelPaneGlyph } from "./ChannelPaneDetails";

/** Mattermost channel pinning is independent of a user's saved posts and Deck favorites. */
export function isPostPinned(post: Pick<MattermostPost, "is_pinned" | "delete_at">): boolean {
  return post.is_pinned === true && !((post.delete_at ?? 0) > 0);
}

export function PostPinnedBadge(): React.JSX.Element {
  const { t } = useTranslation();
  const label = t("deck.postPinned");
  return (
    <span className="deck-post-pinned" data-deck-post-pinned="" data-deck-tooltip={label}>
      <ChannelPaneGlyph name="pin" />{label}
    </span>
  );
}
