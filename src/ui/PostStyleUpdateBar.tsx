import React from "react";
import { useTranslation } from "react-i18next";
import { FeatureUpdateBar } from "./FeatureUpdateBar";

export function PostStyleUpdateBar({ applied, toggle, dismiss }: {
  applied: boolean; toggle: () => Promise<void>; dismiss: () => Promise<void>;
}) {
  const { t } = useTranslation();
  return <FeatureUpdateBar
    title={t(applied ? "deck.postStyleTrialApplied" : "deck.postStyleNoticeTitle")}
    description={applied ? undefined : t("deck.postStyleNoticeDescription")}
    icon={<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
      <path d="M4 5h16v11H9l-5 4V5Z M8 9h8m-8 3h5" />
    </svg>}
    action={{ label: t(applied ? "deck.postStyleTrialUndo" : "deck.postStyleTrialTry"), run: toggle }}
    dismiss={dismiss}
  />;
}
