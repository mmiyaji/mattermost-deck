import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { persistUiSetting } from "./storageFailure";
import { usePointerTooltip } from "./usePointerTooltip";

export function PostStyleUpdateBar({ applied, toggle, dismiss }: {
  applied: boolean; toggle: () => Promise<void>; dismiss: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const [pending, setPending] = useState(false);
  const tooltip = usePointerTooltip();
  const tryDescription = t("deck.postStyleNoticeDescription");
  const action = (run: () => Promise<void>) => {
    setPending(true);
    void persistUiSetting(run().finally(() => setPending(false)));
  };
  return <aside className="deck-layout-tip deck-post-style-update" aria-label={t("deck.postStyleNoticeLabel")} aria-busy={pending}>
    <span className="deck-layout-tip-preview" aria-hidden="true">
      <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
        <path d="M4 5h16v11H9l-5 4V5Z M8 9h8m-8 3h5" />
      </svg>
    </span>
    <span className="deck-layout-tip-copy" role="status"><strong>{t(applied ? "deck.postStyleTrialApplied" : "deck.postStyleNoticeTitle")}</strong></span>
    <button type="button" className="deck-layout-tip-try" disabled={pending}
      aria-description={applied ? undefined : tryDescription}
      onPointerEnter={event => { if (!applied && !pending) tooltip.show(event, event.currentTarget, tryDescription); }}
      onPointerLeave={tooltip.dismiss}
      onFocus={event => { if (!applied && !pending) tooltip.showForFocus(event.currentTarget, tryDescription); }}
      onBlur={tooltip.dismiss}
      onClick={() => { tooltip.dismiss(); action(toggle); }}>
      <span>{t(applied ? "deck.postStyleTrialUndo" : "deck.postStyleTrialTry")}</span>
    </button>
    {!applied && tooltip.node}
    <button type="button" className="deck-layout-tip-dismiss" disabled={pending}
      aria-label={t("deck.postStyleNoticeDismiss")} title={t("deck.postStyleNoticeDismiss")} onClick={() => action(dismiss)}>{"\u00d7"}</button>
  </aside>;
}
