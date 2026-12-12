import React from "react";
import { useTranslation } from "react-i18next";
import { getMattermostPostPermalink } from "./postPermalink";

/** An explicit jump in the host page. The open Deck pane stays mounted. */
export function jumpToNativePost(postId: string): void {
  const url = new URL(getMattermostPostPermalink(postId));
  // The native permalink router owns access, channel membership, and the exact reply.
  if (window.location.pathname !== url.pathname || window.location.search || window.location.hash) {
    window.history.pushState({}, "", url.pathname);
  }
  window.dispatchEvent(new PopStateEvent("popstate", { state: window.history.state }));
}

export function NativePostJump({ postId }: { postId: string }) {
  const { t } = useTranslation();
  const label = t("deck.postOpenInMattermost");
  return <a href={getMattermostPostPermalink(postId)} className="deck-icon-button deck-icon-button--ghost deck-native-post-jump"
    data-deck-native-post-jump="" aria-label={label} title={label}
    onClick={event => {
      if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      jumpToNativePost(postId);
    }}>
    <svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 2.75h4.25V7m0-4.25L7 9m5.25-.25v3.5H3.75v-8.5h3.5" />
    </svg>
  </a>;
}
