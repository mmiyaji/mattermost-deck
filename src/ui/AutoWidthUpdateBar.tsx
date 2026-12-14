import React from "react";
import { useTranslation } from "react-i18next";
import { FeatureUpdateBar } from "./FeatureUpdateBar";
import { ViewMenuIcon } from "./icons";

export function AutoWidthUpdateBar({ previewing, start, undo, keep, dismiss }: {
  previewing: boolean;
  start: () => Promise<void>;
  undo: () => Promise<void>;
  keep: () => Promise<void>;
  dismiss: () => Promise<void>;
}) {
  const { t } = useTranslation();
  return <FeatureUpdateBar
    title={t(previewing ? "deck.autoWidthTrialActive" : "deck.autoWidthNoticeTitle")}
    description={previewing ? undefined : t("deck.autoWidthNoticeDescription")}
    showDescription
    icon={<ViewMenuIcon kind="width" />}
    action={{ label: t(previewing ? "deck.autoWidthTrialKeep" : "deck.autoWidthTrialTry"), run: previewing ? keep : start,
      singleActivation: previewing, focusPreviewOnKeyboard: !previewing }}
    secondaryAction={previewing ? { label: t("deck.autoWidthTrialUndo"), run: undo, singleActivation: true } : undefined}
    dismiss={dismiss}
  />;
}
