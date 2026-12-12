import type { MouseEvent } from "react";

/** Scope Chromium mouse Back to the nearest open Deck detail, even inside another detail. */
export function handlePaneMouseBack(event: MouseEvent<HTMLElement>, close: () => void): void {
  if (event.button !== 3 || event.defaultPrevented || !(event.target instanceof Element) ||
      event.target.closest("[data-deck-pane-back-surface]") !== event.currentTarget) return;
  // The browser performs Back on mouseup, not auxclick. Leave its history alone.
  event.preventDefault();
  event.stopPropagation();
  close();
}
