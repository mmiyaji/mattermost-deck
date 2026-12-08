import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { persistUiSetting } from "./storageFailure";

export function FeatureUpdateBar({ title, description, icon, action, dismiss }: {
  title: string;
  description?: string;
  icon?: React.ReactNode;
  action?: { label: string; run: () => Promise<void> };
  dismiss: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const [pending, setPending] = useState(false);
  const run = (operation: () => Promise<void>) => {
    setPending(true);
    void persistUiSetting(operation().finally(() => setPending(false)));
  };
  const dismissLabel = t("deck.postStyleNoticeDismiss");
  return <aside className="deck-layout-tip deck-feature-update" aria-label={t("deck.postStyleNoticeLabel")} aria-busy={pending}
    data-deck-tooltip={!pending ? description : undefined}>
    {icon ? <span className="deck-layout-tip-preview" aria-hidden="true">{icon}</span> : null}
    <span className="deck-layout-tip-copy" role="status"><strong>{title}</strong></span>
    {action ? <button type="button" className="deck-layout-tip-try" disabled={pending}
      aria-description={description} onClick={() => run(action.run)}><span>{action.label}</span></button> : null}
    <button type="button" className="deck-layout-tip-dismiss" disabled={pending}
      aria-label={dismissLabel} data-deck-tooltip={dismissLabel} onClick={() => run(dismiss)}>{"\u00d7"}</button>
  </aside>;
}
