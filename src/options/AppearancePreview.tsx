import { getDeckThemePresetStyle, isDeckThemePreset } from "../ui/deckThemePresets";
import { ColumnTypeIcon } from "../ui/ColumnTypeIcon";
import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { MAX_PREFERRED_RAIL_WIDTH, resolveTheme, type ColumnColorKey, type DeckSettings } from "../ui/settings";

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

/** A local sample: it never reads posts or writes the user's Deck settings. */
export function AppearancePreview({ settings, columnType }: { settings: DeckSettings; columnType: ColumnColorKey }) {
  const { t } = useTranslation();
  const [, refreshTheme] = useState(0);
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: light)");
    const update = () => refreshTheme((revision) => revision + 1);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const theme = isDeckThemePreset(settings.theme) ? "preset" : resolveTheme(settings.theme) === "light" ? "light" : "dark";
  const palette = getDeckThemePresetStyle(settings.theme);
  const typeLabels = {
    mentions: "options.paneTypeMentions", channelWatch: "options.paneTypeChannelWatch",
    dmWatch: "options.paneTypeDmWatch", keywordWatch: "options.paneTypeKeywordWatch",
    search: "options.paneTypeSearch", saved: "options.paneTypeSaved", diagnostics: "options.paneTypeDiagnostics",
  } as const;
  const compact = settings.postDisplayStyle === "compact";
  const native = settings.postDisplayStyle === "mattermost";
  const newestAtBottom = native || settings.reversedPostOrder;
  const types: ColumnColorKey[] = [columnType, columnType === "channelWatch" ? "mentions" : "channelWatch"];
  return <section className="options-appearance-preview" aria-labelledby="appearance-preview-title">
    <h3 id="appearance-preview-title">{t("options.appearancePreviewTitle")}</h3>
    <p className="options-hint">{t("options.appearancePreviewHint")}</p>
    {settings.theme === "mattermost" && <p className="options-hint">{t("options.previewThemeHint")}</p>}
    <div className="options-preview-scroll" data-testid="appearance-preview-viewport" data-theme={theme} style={palette}
      tabIndex={0} role="region" aria-label={t("options.appearancePreviewTitle")}>
      <div className="options-preview-deck" data-theme={theme}
        data-testid="appearance-preview-deck"
        data-configured-rail-width={settings.preferredRailWidth}
        style={{ width: settings.preferredRailWidth, fontSize: 14 * settings.fontScalePercent / 100 }}>
        {types.map((type) => (
          <article key={type} className="options-preview-pane" data-testid="appearance-preview-pane"
            data-configured-column-width={settings.preferredColumnWidth}
            style={{ width: settings.preferredColumnWidth }}>
            <h4><span className="options-preview-type-icon" data-testid="appearance-preview-type-icon"
              style={{ color: settings.columnColorEnabled ? settings.columnColors[type] : "inherit" }}><ColumnTypeIcon type={type} /></span><span className="options-preview-pane-title">{t(typeLabels[type])}</span></h4>
            {(newestAtBottom ? [1, 0] : [0, 1]).map((post) => <div key={post} className={`options-preview-post${compact ? " options-preview-post--compact" : native ? " options-preview-post--mattermost" : ""}`}>
              {native && <span className="options-preview-avatar" aria-hidden="true">S</span>}
              <div className="options-preview-post-meta"><strong>{post === 0 ? "10:30" : "10:15"}</strong><span>@sample</span></div>
              <p>{t(post === 0 ? "options.previewMessage" : "options.previewReply")}</p>
              {!compact && post === 0 && (settings.showImagePreviews
                ? <img src="assets/icons/icon-48.png" width="48" height="48" alt="Mattermost Deck" />
                : <span className="options-preview-file">icon-48.png</span>)}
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
  </section>;
}
