import React, { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronIcon } from "./icons";

export function FirstUseSetup({ ready, onApply, onSkip, showPostStyleHint = false }: {
  ready: boolean;
  onApply: () => void;
  onSkip: () => void;
  showPostStyleHint?: boolean;
}): React.JSX.Element {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const group = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const bodyId = useId();
  const titleId = useId();
  const label = t("deck.firstUseSetup");
  useEffect(() => {
    if (!expanded) return;
    const root = group.current?.getRootNode();
    const outside = (event: Event) => {
      const path = event.composedPath();
      if (event.currentTarget === document && root instanceof ShadowRoot && path.includes(root.host)) return;
      if (group.current && !path.includes(group.current)) setExpanded(false);
    };
    document.addEventListener("pointerdown", outside, true);
    if (root instanceof ShadowRoot) root.addEventListener("pointerdown", outside, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      if (root instanceof ShadowRoot) root.removeEventListener("pointerdown", outside, true);
    };
  }, [expanded]);
  return <div className="deck-first-use" ref={group}
    onBlur={event => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setExpanded(false);
    }}
    onKeyDown={event => {
      if (event.key === "Escape" && expanded) {
        event.preventDefault();
        event.stopPropagation();
        setExpanded(false);
        trigger.current?.focus({ preventScroll: true });
      }
    }}>
    <button type="button" ref={trigger} className="deck-first-use-toggle" aria-expanded={expanded}
      aria-controls={bodyId} aria-label={label} data-deck-tooltip={label} onClick={() => setExpanded(open => !open)}>
      <span>{label}</span><ChevronIcon expanded={expanded} />
      <svg className="deck-first-use-compact-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
        <rect x="2" y="3" width="12" height="10" rx="2" /><path d="M2 6h12M8 6v7" />
      </svg>
    </button>
    <section id={bodyId} className="deck-first-use-details" aria-labelledby={titleId} hidden={!expanded}>
      <strong id={titleId}>{t("deck.firstUseTitle")}</strong>
      <p>{t("deck.firstUseDescription")}</p>
      {showPostStyleHint && <p>{t("deck.firstUsePostStyleHint")}</p>}
      <div className="deck-first-use-actions">
        <button type="button" className="deck-first-use-apply" disabled={!ready} onClick={onApply}>{t("deck.firstUseApply")}</button>
        <button type="button" className="deck-first-use-skip" onClick={onSkip}>{t("deck.firstUseSkip")}</button>
      </div>
    </section>
  </div>;
}
