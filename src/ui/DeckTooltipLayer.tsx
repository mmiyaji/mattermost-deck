import { useEffect } from "react";
import { usePointerTooltip } from "./usePointerTooltip";

const selector = "[data-deck-tooltip]";
const feedbackEvent = "deck-tooltip-feedback";

/** Show a transient visual confirmation; controls keep their own accessible status. */
export function showDeckTooltipFeedback(anchor: HTMLElement, text: string) {
  anchor.dispatchEvent(new CustomEvent(feedbackEvent, { bubbles: true, detail: text }));
}
function anchorFrom(target: EventTarget | null): HTMLElement | null {
  return target instanceof Element ? target.closest<HTMLElement>(selector) : null;
}

/** One delegated tooltip for Deck-owned controls and truncated labels. */
export function DeckTooltipLayer({ root }: { root: ShadowRoot | HTMLElement | null }) {
  const { show, showForFocus, showFeedback, dismiss, dismissHover, dismissIfShownFor, node } = usePointerTooltip({ root });
  useEffect(() => {
    if (!root) return;
    const pointerOver = (event: Event) => {
      const pointer = event as PointerEvent;
      const anchor = anchorFrom(pointer.target);
      const title = anchor?.dataset.deckTooltip?.trim();
      if (!anchor || !title || anchor === anchorFrom(pointer.relatedTarget)) return;
      show(pointer, anchor, title);
    };
    const pointerOut = (event: Event) => {
      const pointer = event as PointerEvent;
      const anchor = anchorFrom(pointer.target);
      if (anchor && anchor !== anchorFrom(pointer.relatedTarget)) dismissHover(anchor);
    };
    const focusIn = (event: Event) => {
      const anchor = anchorFrom(event.target);
      const title = anchor?.dataset.deckTooltip?.trim();
      if (anchor && title && event.target instanceof HTMLElement) showForFocus(anchor, title, event.target);
    };
    const focusOut = (event: Event) => {
      const anchor = anchorFrom(event.target);
      if (anchor) dismissHover(anchor);
    };
    const feedback = (event: Event) => {
      const anchor = anchorFrom(event.target);
      const text: unknown = (event as CustomEvent).detail;
      if (anchor && typeof text === "string" && text) showFeedback(anchor, text);
    };
    const keyDown = (event: Event) => {
      if ((event as KeyboardEvent).key !== "Escape") return;
      const anchor = anchorFrom(event.target);
      // Focused controls in a detail pane can dismiss their visible hint first.
      // A second Escape retains the surrounding pane's own Back behavior.
      if (!anchor?.hasAttribute("data-deck-tooltip-escape-first") || !dismissIfShownFor(anchor)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    const subscriptions: [string, EventListener][] = [
      ["pointerover", pointerOver], ["pointerout", pointerOut], ["focusin", focusIn],
      ["focusout", focusOut], ["pointerdown", dismiss], ["click", dismiss], ["scroll", dismiss], ["keydown", keyDown],
      [feedbackEvent, feedback],
    ];
    for (const [name, handle] of subscriptions) root.addEventListener(name, handle, true);
    return () => {
      for (const [name, handle] of subscriptions) root.removeEventListener(name, handle, true);
    };
  }, [root, dismiss, dismissHover, dismissIfShownFor, show, showForFocus, showFeedback]);
  return node;
}
