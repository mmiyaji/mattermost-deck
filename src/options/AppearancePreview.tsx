import { getDeckThemePresetStyle, isDeckThemePreset } from "../ui/deckThemePresets";
import { ColumnTypeIcon } from "../ui/ColumnTypeIcon";
import { FileTypeIcon } from "../ui/fileIcons";
import { ChevronIcon } from "../ui/icons";
import React, { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { DeckLanguage } from "../ui/language";
import { CompactPostLine } from "../ui/CompactPostLine";
import { createPostClock } from "../ui/postClock";
import { POST_AVATAR_KEYS } from "../ui/postAvatars";
import { useLiveAppearancePreview } from "./useLiveAppearancePreview";
import { MAX_POST_FOLD_LINES, MAX_PREFERRED_RAIL_WIDTH, POST_FOLD_DISABLED, resolveTheme, type ColumnColorKey, type DeckSettings } from "../ui/settings";

export function WidthDiagram({ settings }: { settings: DeckSettings }) {
  const { t } = useTranslation();
  const railPercent = Math.min(100, Math.max(0, settings.preferredRailWidth / MAX_PREFERRED_RAIL_WIDTH * 100));
  const panePercent = Math.min(100, Math.max(0, settings.preferredColumnWidth / Math.max(1, settings.preferredRailWidth) * 100));
  return <figure className="options-width-diagram">
    <div className="options-width-track" aria-hidden="true">
      <div className="options-width-deck" style={{ width: `${railPercent}%` }}>
        <div className="options-width-pane" style={{ width: `${panePercent}%` }} />
      </div>
    </div>
    <figcaption>
      <span>{t("options.paneWidthLabel")}: <strong>{settings.preferredRailWidth}px</strong></span>
      <span>{t("options.columnWidthLabel")}: <strong>{settings.preferredColumnWidth}px</strong></span>
      <small>{t("options.widthDiagramHint")}</small>
    </figcaption>
  </figure>;
}

const SAMPLE_ATTACHMENT = "review-summary.png";
// Deterministic preview: no account data or network fetch.
const SAMPLE_THUMBNAIL = "data:image/svg+xml," + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 72"><rect width="160" height="72" fill="#e8eef7"/><rect x="9" y="8" width="142" height="56" rx="4" fill="white"/><path d="M17 18h36m-36 6h22" stroke="#8093af" stroke-width="2" stroke-linecap="round"/><path d="M21 55h119m-119-12h119m-119-12h119" stroke="#e6ebf4"/><path d="M25 49l23-7 25 3 22-14 20 6 19-12" stroke="#386fe5" stroke-width="3" stroke-linejoin="round" fill="none"/><circle cx="134" cy="25" r="3" fill="#386fe5"/></svg>',
);

export function AppearancePreview({ settings, columnType, activeProfileId, savedServerUrl, language, draft, foldSample, onFoldSampleChange }: {
  settings: DeckSettings;
  columnType: ColumnColorKey;
  activeProfileId: string;
  savedServerUrl: string;
  language: DeckLanguage;
  draft: boolean;
  foldSample: boolean;
  onFoldSampleChange: (enabled: boolean) => void;
}) {
  const { t } = useTranslation();
  const [actualSize, setActualSize] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [sampleExpanded, setSampleExpanded] = useState(false);
  const foldingDisabled = settings.postFoldLines === POST_FOLD_DISABLED;
  const fullSample = foldingDisabled || sampleExpanded;
  useEffect(() => { setSampleExpanded(false); }, [settings.postFoldLines]);
  const [, refreshTheme] = useState(0);
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: light)");
    const update = () => refreshTheme((revision) => revision + 1);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const followsHost = settings.theme === "mattermost" || settings.postClockPreference === "mattermost" || settings.postTimeZonePreference === "mattermost";
  const live = useLiveAppearancePreview(settings.serverUrl, savedServerUrl, activeProfileId, followsHost);
  const theme = isDeckThemePreset(settings.theme) ? "preset" : resolveTheme(settings.theme);
  const palette = settings.theme === "mattermost" ? live?.theme : getDeckThemePresetStyle(settings.theme);
  const hour12 = settings.postClockPreference === "mattermost" ? live?.hour12 ?? false : settings.postClockPreference === "12h";
  const timeZone = settings.postTimeZonePreference === "mattermost" ? live?.timeZone : settings.postTimeZonePreference;
  const clock = useMemo(() => createPostClock(language, hour12, timeZone), [language, hour12, timeZone]);
  const sampleTimes = useMemo(() => {
    const today = new Date();
    // Use today's date, so the examples and the picker follow the same DST season.
    return [16, 4].map(hour => Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate(), hour, 30));
  }, []);
  const typeLabels = {
    mentions: "options.paneTypeMentions", channelWatch: "options.paneTypeChannelWatch",
    dmWatch: "options.paneTypeDmWatch", keywordWatch: "options.paneTypeKeywordWatch",
    search: "options.paneTypeSearch", saved: "options.paneTypeSaved", diagnostics: "options.paneTypeDiagnostics",
  } as const;
  const compact = settings.postDisplayStyle === "compact";
  const native = settings.postDisplayStyle === "mattermost";
  const avatarMode = settings[POST_AVATAR_KEYS[settings.postDisplayStyle]];
  const avatar = avatarMode === "none" ? null : <span className="options-preview-avatar" aria-hidden="true">S</span>;
  const newestAtBottom = native || settings.reversedPostOrder;
  const types: ColumnColorKey[] = [columnType, columnType === "channelWatch" ? "mentions" : "channelWatch"];
  const sampleName = settings.teammateNamePreference === "full_name" ? "Aki Sato"
    : settings.teammateNamePreference === "nickname_full_name" ? "Aki" : "@sample";
  return <section className="options-appearance-preview" aria-labelledby="appearance-preview-title" data-collapsed={collapsed}>
    <div className="options-preview-heading">
      <h3 id="appearance-preview-title">{t("options.appearancePreviewTitle")}</h3>
      <span className="options-preview-state" data-draft={draft}>{t(draft ? "options.appearanceDraftPreview" : "options.appearanceSavedPreview")}</span>
      <button type="button" className="options-preview-toggle" aria-expanded={!collapsed}
        aria-controls="appearance-preview-content" onClick={() => setCollapsed(value => !value)}>
        {t(collapsed ? "options.appearanceShowPreview" : "options.appearanceHidePreview")}
      </button>
    </div>
    <div id="appearance-preview-content" className="options-preview-content">
    <div className="options-preview-scroll" data-testid="appearance-preview-viewport" data-theme={theme} style={palette}
      data-actual-size={actualSize} tabIndex={0} role="region" aria-label={t("options.appearancePreviewTitle")}>
      <div className="options-preview-deck" data-theme={theme}
        data-testid="appearance-preview-deck"
        data-configured-rail-width={settings.preferredRailWidth}
        style={{ width: actualSize ? settings.preferredRailWidth : undefined,
          gap: settings.paneGap, padding: settings.paneGap, fontSize: 14 * settings.fontScalePercent / 100,
          "--deck-font-scale": settings.fontScalePercent / 100 } as React.CSSProperties}>
        {foldSample && !compact ? (
          <article className="options-preview-pane options-preview-fold-demo" data-testid="appearance-preview-fold">
            <h4>{t("options.postFoldLineCountLabel")}</h4>
            <div className="options-preview-post">
              <div id="appearance-preview-fold-copy" className="options-preview-fold-body" data-testid="appearance-preview-fold-body"
                style={{ "--options-fold-lines": settings.postFoldLines } as React.CSSProperties}
                data-expanded={fullSample}>
                {Array.from({ length: MAX_POST_FOLD_LINES + 2 }, (_, index) =>
                  <div key={index} aria-hidden={!fullSample && index >= settings.postFoldLines || undefined}>
                    {t("options.previewFoldDemoLine", { line: index + 1 })}
                  </div>)}
              </div>
              {!foldingDisabled && <div className="options-preview-fold-controls">
                <button type="button" className="options-preview-fold-button" aria-expanded={sampleExpanded}
                  aria-controls="appearance-preview-fold-copy" onClick={() => setSampleExpanded(!sampleExpanded)}>
                  <ChevronIcon expanded={sampleExpanded} />
                  {t(sampleExpanded ? "deck.postShowLess" : "deck.postReadMore")}
                </button>
              </div>}
            </div>
          </article>
        ) : types.map((type) => (
          <article key={type} className="options-preview-pane" data-testid="appearance-preview-pane"
            data-configured-column-width={settings.preferredColumnWidth}
            style={{ width: actualSize ? settings.preferredColumnWidth : undefined }}>
            <h4><span className="options-preview-type-icon" data-testid="appearance-preview-type-icon"
              style={{ color: settings.columnColorEnabled ? settings.columnColors[type] : "inherit" }}><ColumnTypeIcon type={type} /></span><span className="options-preview-pane-title">{t(typeLabels[type])}</span></h4>
            {(newestAtBottom ? [1, 0] : [0, 1]).map((post) => <div key={post} data-preview-media={post === 0}
              data-post-avatar={avatarMode} className={`options-preview-post${compact ? " options-preview-post--compact" : native ? " options-preview-post--mattermost" : ""}`}>
              {compact ? <CompactPostLine time={clock.time(sampleTimes[post]).replace(/[\u00a0\u202f]/g, " ")}
                author={sampleName} authorColor="var(--deck-accent)" clamp
                avatar={avatarMode !== "none" ? <span className="deck-card-avatar options-preview-avatar options-preview-compact-avatar" aria-hidden="true"><span>S</span></span> : undefined}
                body={t(post === 0 ? "options.previewMessage" : "options.previewReply")} /> : <>
                {native && avatar}
                <div className="options-preview-post-meta"><strong>{clock.time(sampleTimes[post]).replace(/[\u00a0\u202f]/g, " ")}</strong>
                  <span>{!native && avatar}{sampleName}</span>
                </div>
                <p>{t(post === 0 ? "options.previewMessage" : "options.previewReply")}</p>
              </>}
              {post === 0 && (settings.showImagePreviews
                ? <img src={SAMPLE_THUMBNAIL} width="116" height="52" alt={SAMPLE_ATTACHMENT} data-testid="appearance-preview-thumbnail" />
                : <span className="options-preview-file" data-testid="appearance-preview-file">
                  <FileTypeIcon mimeType="image/png" extension="png" />
                  <span>{SAMPLE_ATTACHMENT}<small>PNG · 18 KB</small></span>
                </span>)}
              {post === 0 && settings.showPostReactions && (
                <div className="options-preview-reactions" aria-hidden="true" data-testid="appearance-preview-reactions">
                  <span>👍 2</span><span>🎉 1</span>
                </div>
              )}
            </div>)}
          </article>
        ))}
      </div>
    </div>
    <div className="options-preview-footer">
      {!compact && <button type="button" className="options-preview-toggle options-preview-fold-switch"
        aria-pressed={foldSample} onClick={() => { onFoldSampleChange(!foldSample); setSampleExpanded(false); }}>
        {t("options.previewFoldDemoToggle")}
      </button>}
      <label className="options-choice"><input type="checkbox" checked={actualSize} data-testid="appearance-preview-actual-size"
        onChange={(event) => setActualSize(event.currentTarget.checked)} />{t("options.appearanceActualSize")}</label>
      {settings.theme === "mattermost" && !live?.theme && <p className="options-hint" data-testid="appearance-preview-theme-fallback">{t("options.previewThemeHint")}</p>}
    </div>
    </div>
  </section>;
}
