import React from "react";
import { useTranslation } from "react-i18next";
import { ColumnTypeIcon } from "../ui/ColumnTypeIcon";
import type { DeckColumnType } from "../ui/layout";

const paneTypes: ReadonlyArray<readonly [DeckColumnType, string, string]> = [
  ["mentions", "options.paneTypeMentions", "options.paneTypeMentionsDesc"],
  ["channelWatch", "options.paneTypeChannelWatch", "options.paneTypeChannelWatchDesc"],
  ["mergedWatch", "deck.addMergedWatch", "deck.addMergedWatchHint"],
  ["dmWatch", "options.paneTypeDmWatch", "options.paneTypeDmWatchDesc"],
  ["keywordWatch", "options.paneTypeKeywordWatch", "options.paneTypeKeywordWatchDesc"],
  ["search", "options.paneTypeSearch", "options.paneTypeSearchDesc"],
  ["saved", "options.paneTypeSaved", "options.paneTypeSavedDesc"],
];

export function SettingsGuide({ language, canOpenMattermost, onOpenMattermost, onShowSettings }: {
  language: string;
  canOpenMattermost: boolean;
  onOpenMattermost: () => void;
  onShowSettings: (section: "conn" | "appearance" | "realtime") => void;
}) {
  const { t } = useTranslation();
  const screenshotLanguage = language === "ja" ? "ja" : "en";
  const setupActions = [
    <button type="button" className="options-button" onClick={() => onShowSettings("conn")}>{t("options.connTitle")}</button>,
    <button type="button" className="options-button options-button--ghost" disabled={!canOpenMattermost}
      onClick={onOpenMattermost}>{t("options.openMattermost")}</button>,
  ];
  return <>
    <section className="options-guide-section" aria-labelledby="options-guide-setup">
      <h3 id="options-guide-setup" className="settings-section-heading">{t("options.guideSetupLabel")}</h3>
      <ol className="options-guide-steps">
        {[1, 2, 3].map((step) => <li key={step} className="options-guide-card options-guide-step">
          <span className="options-guide-step-number" aria-hidden="true">{step}</span>
          <div>
            <h4>{t(`options.guideStep${step}Title`)}</h4>
            <p>{t(`options.guideStep${step}Desc`)}</p>
            {setupActions[step - 1]}
          </div>
        </li>)}
      </ol>
    </section>
    <figure className="options-guide-screenshot">
      {(["light", "dark"] as const).map(theme =>
        <img key={theme} data-example-theme={theme} src={`./assets/guide/deck-${theme}-${screenshotLanguage}.webp`}
          alt={t("options.guideLayoutAlt")} width={1720} height={620} loading="lazy" />)}
      <figcaption>{t("options.guideExampleCaption")}</figcaption>
    </figure>
    <section className="options-guide-section" aria-labelledby="options-guide-panes">
      <h3 id="options-guide-panes" className="settings-section-heading">{t("options.guidePaneTypesLabel")}</h3>
      <ul className="options-guide-panes">
        {paneTypes.map(([type, title, description]) => <li key={type} className="options-guide-card options-guide-pane" data-guide-pane={type}>
          <span className="options-guide-pane-icon"><ColumnTypeIcon type={type} /></span>
          <div>
            <h4>{t(title)}</h4>
            <p>{t(description)}</p>
          </div>
        </li>)}
      </ul>
    </section>
    <section className="options-guide-section" aria-labelledby="options-guide-daily">
      <h3 id="options-guide-daily" className="settings-section-heading">{t("options.guideDailyTitle")}</h3>
      <div className="options-guide-tips">
        <article className="options-guide-card">
          <h4>{t("deck.layoutLabel")}</h4>
          <p>{t("options.guideLayoutTip")}</p>
        </article>
        <article className="options-guide-card">
          <h4>{t("options.appearanceTitle")}</h4>
          <p>{t("options.guideAppearanceTip")}</p>
          <button type="button" className="options-button options-button--ghost"
            onClick={() => onShowSettings("appearance")}>{t("options.appearanceTitle")}</button>
        </article>
        <article className="options-guide-card">
          <h4>{t("options.realtimeTitle")}</h4>
          <p>{t("options.guideUpdatesTip")}</p>
          <button type="button" className="options-button options-button--ghost"
            onClick={() => onShowSettings("realtime")}>{t("options.realtimeTitle")}</button>
        </article>
      </div>
    </section>
  </>;
}

export const settingsGuideCss = `
  .options-guide-section { display: grid; gap: 12px; min-width: 0; }
  .options-guide-steps, .options-guide-panes, .options-guide-tips {
    list-style: none; margin: 0; padding: 0; display: grid; gap: 10px;
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .options-guide-card {
    min-width: 0; padding: 14px; background: var(--settings-subtle); border: 1px solid var(--settings-border);
    border-radius: 8px; overflow-wrap: anywhere;
  }
  .options-guide-card h4 { margin: 0 0 4px; color: var(--settings-text); font-size: 13px; font-weight: 650; }
  .options-guide-card p { margin: 0; color: var(--settings-muted); font-size: 12px; line-height: 1.6; }
  .options-guide-card .options-button { margin-block-start: 9px; max-inline-size: 100%; }
  .options-guide-step, .options-guide-pane { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 10px; align-items: start; }
  .options-guide-step-number, .options-guide-pane-icon {
    display: grid; place-items: center; inline-size: 24px; block-size: 24px; border-radius: 6px;
    color: var(--settings-accent); background: var(--settings-selected); font: 650 13px/1 system-ui, sans-serif;
  }
  .options-guide-pane-icon svg {
    inline-size: 15px; block-size: 15px; stroke: currentColor; stroke-width: 1.5; fill: none; stroke-linecap: round; stroke-linejoin: round;
  }
  .options-guide-screenshot { margin: 0; min-width: 0; }
  .options-guide-screenshot img {
    display: block; inline-size: 100%; block-size: auto; border: 1px solid var(--settings-border); border-radius: 8px;
  }
  body[data-theme="light"] .options-guide-screenshot img[data-example-theme="dark"],
  body:not([data-theme="light"]) .options-guide-screenshot img[data-example-theme="light"] { display: none; }
  .options-guide-screenshot figcaption { margin-block-start: 6px; color: var(--settings-muted); font-size: 12px; }
  @media (max-width: 1080px) {
    .options-guide-steps, .options-guide-panes, .options-guide-tips { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  @media (max-width: 720px) {
    .options-guide-steps, .options-guide-panes, .options-guide-tips { grid-template-columns: minmax(0, 1fr); }
  }
`;
