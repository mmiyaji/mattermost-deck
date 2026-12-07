import { useEffect } from "react";
import { usePointerTooltip } from "./usePointerTooltip";

const selector = "[data-deck-tooltip]";
function anchorFrom(target: EventTarget | null): HTMLElement | null {
  return target instanceof Element ? target.closest<HTMLElement>(selector) : null;
}

/** One delegated tooltip for Deck-owned controls and truncated labels. */
export function DeckTooltipLayer({ root }: { root: ShadowRoot | HTMLElement | null }) {
  const { show, showForFocus, dismiss, node } = usePointerTooltip({ root });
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
      if (anchor && anchor !== anchorFrom(pointer.relatedTarget)) dismiss();
    };
    const focusIn = (event: Event) => {
      const anchor = anchorFrom(event.target);
      const title = anchor?.dataset.deckTooltip?.trim();
      if (anchor && title && event.target instanceof HTMLElement) showForFocus(anchor, title, event.target);
    };
    const focusOut = (event: Event) => { if (anchorFrom(event.target)) dismiss(); };
    const subscriptions: [string, EventListener][] = [
      ["pointerover", pointerOver], ["pointerout", pointerOut], ["focusin", focusIn],
      ["focusout", focusOut], ["pointerdown", dismiss], ["click", dismiss], ["scroll", dismiss],
    ];
    for (const [name, handle] of subscriptions) root.addEventListener(name, handle, true);
    return () => {
      for (const [name, handle] of subscriptions) root.removeEventListener(name, handle, true);
    };
  }, [root, dismiss, show, showForFocus]);
  return node;
}
