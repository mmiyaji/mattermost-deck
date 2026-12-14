import React, { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { persistUiSetting } from "./storageFailure";

type NoticeAction = { label: string; run: () => Promise<void>; singleActivation?: boolean; focusPreviewOnKeyboard?: boolean };

export function FeatureUpdateBar({ title, description, showDescription, icon, action, secondaryAction, dismiss }: {
  title: string;
  description?: string;
  showDescription?: boolean;
  icon?: React.ReactNode;
  action?: NoticeAction;
  secondaryAction?: NoticeAction;
  dismiss: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const [pending, setPending] = useState(false);
  const running = useRef(false);
  const noticeCopy = useRef<HTMLSpanElement | null>(null);
  const focusPreview = useRef(false);
  useLayoutEffect(() => {
    if (!pending && focusPreview.current && secondaryAction) {
      focusPreview.current = false;
      // A keyboard activation must not retain focus on the new Keep action.
      noticeCopy.current?.focus({ preventScroll: true });
    }
  }, [pending, secondaryAction]);
  const run = (operation: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setPending(true);
    void persistUiSetting(operation().finally(() => {
      running.current = false;
      setPending(false);
    }));
  };
  const dismissLabel = t("deck.featureNoticeDismiss");
  return <aside className="deck-layout-tip deck-feature-update" aria-label={t("deck.featureNoticeLabel")} aria-busy={pending}
    data-deck-tooltip={!pending ? description : undefined}>
    {icon ? <span className="deck-layout-tip-preview" aria-hidden="true">{icon}</span> : null}
    <span className="deck-layout-tip-copy" role="status" ref={noticeCopy} tabIndex={-1}>
      <strong>{title}</strong>
      {showDescription && description ? <small>{description}</small> : null}
    </span>
    {action ? <button type="button" className="deck-layout-tip-try" disabled={pending}
      aria-description={description}
      onKeyDown={event => {
        if (action.singleActivation && event.repeat && (event.key === "Enter" || event.key === " ")) event.preventDefault();
      }}
      onClick={event => {
        if (action.singleActivation && event.detail > 1) return;
        if (event.detail === 0 && action.focusPreviewOnKeyboard) focusPreview.current = true;
        run(action.run);
      }}><span>{action.label}</span></button> : null}
    {secondaryAction ? <button type="button" className="deck-layout-tip-try deck-feature-update-secondary" disabled={pending}
      onClick={event => {
        if (!secondaryAction.singleActivation || event.detail <= 1) run(secondaryAction.run);
      }}><span>{secondaryAction.label}</span></button> : null}
    <button type="button" className="deck-layout-tip-dismiss" disabled={pending}
      aria-label={dismissLabel} data-deck-tooltip={dismissLabel} onClick={() => run(dismiss)}>{"\u00d7"}</button>
  </aside>;
}
