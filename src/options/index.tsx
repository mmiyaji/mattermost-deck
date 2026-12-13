import { RELEASE_NOTICE_STORAGE_KEY } from "../featureUpdateNotices";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { useTranslation } from "react-i18next";
import { DECK_THEME_PRESETS, DECK_THEME_PRESET_IDS } from "../ui/deckThemePresets";
import { DECK_PANE_GAPS, normaliseDeckPaneGap } from "../ui/columnWidth";
import { CustomSelect, type CustomSelectOption } from "../ui/CustomSelect";
import { IconExternalLink } from "../ui/fileIcons";
import i18n from "../ui/i18n";
import {
  DEFAULT_COLUMN_COLORS,
  DEFAULT_SETTINGS,
  MAX_FONT_SCALE_PERCENT,
  MAX_PREFERRED_COLUMN_WIDTH,
  MAX_PREFERRED_RAIL_WIDTH,
  MIN_POLLING_INTERVAL_SECONDS,
  MIN_FONT_SCALE_PERCENT,
  MIN_POST_FOLD_LINES,
  MAX_POST_FOLD_LINES,
  MIN_PREFERRED_COLUMN_WIDTH,
  MIN_PREFERRED_RAIL_WIDTH,
  loadDeckSettings,
  normaliseFontScalePercent,
  normalisePostFoldLines,
  normaliseHealthCheckPath,
  normalisePollingIntervalSeconds,
  normalisePreferredColumnWidth,
  normalisePreferredRailWidth,
  normaliseServerUrl,
  changeDeckServerUrl,
  originToPermissionPattern,
  resolvePostDisplayStyle,
  saveDeckSettings,
  type ColumnColorKey,
  type DeckSettings,
  type LoadedDeckSettings,
  type AppearancePatch,
  type DeckTheme,
  type PostClickAction,
} from "../ui/settings";
import { normaliseDeckLanguagePreference, SUPPORTED_LANGUAGES } from "../ui/language";
import { useResolvedLanguage } from "../ui/useResolvedLanguage";
import { DeckTooltipLayer } from "../ui/DeckTooltipLayer";
import {
  createDeckProfile,
  deleteDeckProfile,
  duplicateDeckProfile,
  loadDeckProfiles,
  renameDeckProfile,
  switchDeckProfile,
  type DeckProfileSummary,
} from "../ui/profiles";
import { getTraceEntries, isTraceCaptureEnabled, refreshTraceEntries, setTraceCaptureEnabled, subscribeTraceEntries, type TraceLogEntry } from "../traceLog";
import { TRACE_STORAGE_MESSAGE } from "../traceProtocol";
import { localizePerformancePurpose } from "./performancePurpose";
import { appearanceChanges, hasSettingsChanges } from "./settingsDraft";
import { useAppearanceAutosave } from "./useAppearanceAutosave";
import { clearBodyCaches } from "../bodyCachePrivacyClient";
import { MENTION_CACHE_STORAGE_MESSAGE } from "../mentionCacheProtocol";
import { AppearancePreview, WidthDiagram } from "./AppearancePreview";
import { AppearanceColor, AppearanceRange, AppearanceToggle, DefaultValue } from "./AppearanceSettingControls";
import { PerformanceOverview } from "./PerformanceOverview";
import { settingsExperienceCss } from "./settingsExperienceStyles";
import { settingsShellCss } from "./settingsShellStyles";
import { SettingsThemeControl } from "./SettingsThemeControl";
import { PostHighlightSettings } from "./PostHighlightSettings";
import { DisplayPreferenceControls } from "./DisplayPreferenceControls";
import { performanceDrilldownCss } from "./performanceDrilldownStyles";
import { PERFORMANCE_DEFAULTS, PERFORMANCE_LIMITS, PERFORMANCE_PRESETS, matchPerformancePreset, normalizePerformanceSettings, type PerformancePresetId, type PerformanceSettings } from "../performanceSettings";

const PRODUCT_SITE_URL = "https://mattermost-deck.ruhenheim.org/";
const REPO_URL = "https://github.com/mmiyaji/mattermost-deck";
const PRIVACY_URL = `${PRODUCT_SITE_URL}privacy/`;
const TERMS_URL = `${PRODUCT_SITE_URL}terms/`;
const PAT_ENABLE_URL = "https://docs.mattermost.com/administration-guide/configure/integrations-configuration-settings.html";
const PAT_GUIDE_URL = "https://docs.mattermost.com/agents/mcpserver/README.html";
const STORE_URL = "https://chromewebstore.google.com/detail/mattermost-deck/imbnblgiedelpebcfkenbhomcibomdpi";
const STORE_REVIEWS_URL = `${STORE_URL}/reviews`;
const AUTHOR_NAME = "mmiyaji";
const COPYRIGHT_YEAR = "2026";
const CHANGELOG_URL = "https://github.com/mmiyaji/mattermost-deck/blob/main/CHANGELOG.md";

function StoreReviewCard({ title, description, label }: { title: string; description: string; label: string }) {
  return (
    <div className="options-store-review">
      <div className="options-store-review-title">
        <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m10 2.5 2.34 4.75 5.24.76-3.79 3.69.9 5.21L10 14.45l-4.69 2.46.9-5.21-3.79-3.69 5.24-.76L10 2.5Z" />
        </svg>
        <strong>{title}</strong>
      </div>
      <p>{description}</p>
      <a className="options-store-review-link" href={STORE_REVIEWS_URL} target="_blank" rel="noopener noreferrer">
        <span>{label}</span>
        <IconExternalLink />
      </a>
    </div>
  );
}

type ActivePanel = "guide" | "conn" | "profiles" | "realtime" | "appearance" | "behavior" | "performance" | "security";

/** Panels that only read: the trace switch writes on the spot, not on save. */
const READ_ONLY_PANELS: ReadonlySet<ActivePanel> = new Set<ActivePanel>([
  "guide",
  "security",
]);

const PERFORMANCE_FIELDS = Object.keys(PERFORMANCE_DEFAULTS) as (keyof PerformanceSettings)[];

function PerformanceNumberInput({ field, value, onChange }: {
  field: keyof PerformanceSettings;
  value: number;
  onChange: (value: number) => void;
}) {
  const { t } = useTranslation();
  const [input, setInput] = useState(String(value));
  useEffect(() => setInput(String(value)), [value]);
  const { min, max } = PERFORMANCE_LIMITS[field];
  const hintId = `performance-${field}-hint`;
  return (
    <label className="options-field">
      <span className="options-label">{t(`options.performanceSettings.fields.${field}`)}</span>
      <input
        className="options-input"
        type="number"
        min={min}
        max={max}
        step={1}
        value={input}
        aria-describedby={hintId}
        onChange={(event) => {
          const raw = event.target.value;
          setInput(raw);
          if (raw !== "" && Number.isFinite(Number(raw))) onChange(Number(raw));
        }}
        onBlur={() => {
          const normalized = normalizePerformanceSettings({ [field]: input === "" ? value : Number(input) })[field];
          setInput(String(normalized));
          onChange(normalized);
        }}
      />
      <span id={hintId} className="options-hint">{t("options.performanceSettings.range", { min, max })}</span>
    </label>
  );
}

type ReleaseNotice = {
  version: string;
  previousVersion: string | null;
  seen: boolean;
};

type ReleaseNotes = {
  title: string;
  added: string[];
  changed: string[];
  fixed: string[];
};

const RELEASE_NOTES_BY_VERSION: Record<string, ReleaseNotes> = {
  "0.2.5": {
    title: "v0.2.5",
    added: [],
    changed: [],
    fixed: [
      "Refreshed already-open Mattermost tabs after extension updates so the deck header shows the newly installed version",
    ],
  },
  "0.2.4": {
    title: "v0.2.4",
    added: [],
    changed: [],
    fixed: [
      "Recovered pane layouts from legacy local storage fallback data when extension storage is empty",
      "Accepted legacy layout payload objects during layout import and startup normalization",
    ],
  },
  "0.2.3": {
    title: "v0.2.3",
    added: [],
    changed: [
      "Reduced settings storage churn and reused cached channel lookups",
      "Shared refresh and polling behavior across deck panes",
      "Localized post date labels using the selected UI language",
    ],
    fixed: [
      "Ignored malformed WebSocket frames without disrupting realtime sync",
      "Made non-persistent PAT storage available to content scripts",
      "Removed a MAIN-world storage call from the PWA install helper",
      "Validated imported layout files before applying them",
    ],
  },
  "0.2.1": {
    title: "v0.2.1",
    added: [
      "Docker-backed Playwright coverage for @here and @channel special mentions",
      "Unit coverage for WebSocket mention payload parsing",
    ],
    changed: [
      "Separated WebSocket reconnect refresh from mention-driven state refresh",
      "Unified effective realtime mode handling after WebSocket auth failure",
    ],
    fixed: [
      "Reduced the reload-like behavior on @here and @channel live updates",
      "Prevented username substring false positives in WebSocket mention detection",
    ],
  },
};

function useOptionsText() {
  const { t } = useTranslation();
  return useMemo(() => ({
    title: t("options.title"),
    version: t("options.version"),
    guideTitle: t("options.guideTitle"),
    connTitle: t("options.connTitle"),
    connDesc: t("options.connDesc"),
    profilesTitle: t("options.profilesTitle", { defaultValue: "Profiles" }),
    profilesDesc: t("options.profilesDesc", { defaultValue: "Profiles let you save multiple setting sets for the same Mattermost server after the basic connection is working." }),
    profilesRecommendedTitle: t("options.profilesRecommendedTitle", { defaultValue: "Recommended order" }),
    profilesRecommendedBody: t("options.profilesRecommendedBody", { defaultValue: "Set and save your Mattermost Server URL in Connection first. After the extension can connect to the server, use profiles only if you need separate settings for roles such as Ops, Support, or Night Shift." }),
    profilesHowItWorksLabel: t("options.profilesHowItWorksLabel", { defaultValue: "How profiles work" }),
    profilesHowItWorksBody1: t("options.profilesHowItWorksBody1", { defaultValue: "Profiles are grouped by server origin. Each profile stores a different settings set for the same Mattermost server." }),
    profilesHowItWorksBody2: t("options.profilesHowItWorksBody2", { defaultValue: "They are optional. If you only use one server setup, you can ignore this page and keep using the default profile." }),
    profilesSectionLabel: t("options.profilesSectionLabel", { defaultValue: "Profiles" }),
    profilesDefaultName: t("options.profilesDefaultName", { defaultValue: "Default" }),
    currentProfileLabel: t("options.currentProfileLabel", { defaultValue: "Current Profile" }),
    currentProfilePlaceholder: t("options.currentProfilePlaceholder", { defaultValue: "Select a profile" }),
    profilesForOrigin: t("options.profilesForOrigin", { defaultValue: "Profiles for {{origin}}" }),
    profilesNeedsConnection: t("options.profilesNeedsConnection", { defaultValue: "Save a Mattermost Server URL in Connection before managing profiles." }),
    createProfileLabel: t("options.createProfileLabel", { defaultValue: "Create Profile" }),
    createProfilePlaceholder: t("options.createProfilePlaceholder", { defaultValue: "Ops, Support, Night Shift" }),
    createProfileButton: t("options.createProfileButton", { defaultValue: "Create" }),
    createProfileHint: t("options.createProfileHint", { defaultValue: "A new profile starts as a copy of the current settings for this server." }),
    manageCurrentProfileLabel: t("options.manageCurrentProfileLabel", { defaultValue: "Manage Current Profile" }),
    renameCurrentProfilePlaceholder: t("options.renameCurrentProfilePlaceholder", { defaultValue: "Rename current profile" }),
    renameProfileButton: t("options.renameProfileButton", { defaultValue: "Rename" }),
    duplicateProfileButton: t("options.duplicateProfileButton", { defaultValue: "Duplicate" }),
    deleteProfileButton: t("options.deleteProfileButton", { defaultValue: "Delete" }),
    deleteProfileHint: t("options.deleteProfileHint", { defaultValue: "Delete always asks for confirmation. One profile must remain for each server." }),
    profilesCreateNeedsServerUrl: t("options.profilesCreateNeedsServerUrl", { defaultValue: "Save a valid Mattermost Server URL before creating profiles." }),
    profilesCopySuffix: t("options.profilesCopySuffix", { defaultValue: "Copy" }),
    profilesDeleteConfirm: t("options.profilesDeleteConfirm", { defaultValue: "Delete profile \"{{name}}\"? This cannot be undone." }),
    profilesDeleteLastError: t("options.profilesDeleteLastError", { defaultValue: "At least one profile must remain for this server." }),
    serverUrlLabel: t("options.serverUrlLabel"),
    serverUrlPlaceholder: t("options.serverUrlPlaceholder"),
    teamSlugLabel: t("options.teamSlugLabel"),
    teamSlugPlaceholder: t("options.teamSlugPlaceholder"),
    teamSlugHint: t("options.teamSlugHint"),
    targetHint: t("options.targetHint"),
    advanced: t("options.advanced"),
    routeKindsLabel: t("options.routeKindsLabel"),
    routeKindsHint: t("options.routeKindsHint"),
    healthCheckLabel: t("options.healthCheckLabel"),
    healthCheckHint: t("options.healthCheckHint"),
    realtimeTitle: t("options.realtimeTitle"),
    realtimeDesc: t("options.realtimeDesc"),
    patLabel: t("options.patLabel"),
    patPlaceholder: t("options.patPlaceholder"),
    patHelp: t("options.patHelp"),
    patEnableLink: t("options.patEnableLink"),
    patGuideLink: t("options.patGuideLink"),
    pollingLabel: t("options.pollingLabel"),
    pollingHint: t("options.pollingHint", { min: MIN_POLLING_INTERVAL_SECONDS }),
    show: t("options.show"),
    hide: t("options.hide"),
    appearanceTitle: t("options.appearanceTitle"),
    appearanceDesc: t("options.appearanceDesc"),
    themeLabel: t("options.themeLabel"),
    languageLabel: t("options.languageLabel"),
    fontScaleLabel: t("options.fontScaleLabel"),
    fontScaleHint: t("options.fontScaleHint", { min: MIN_FONT_SCALE_PERCENT, max: MAX_FONT_SCALE_PERCENT }),
    paneWidthLabel: t("options.paneWidthLabel"),
    paneWidthHint: t("options.paneWidthHint", { min: MIN_PREFERRED_RAIL_WIDTH, max: MAX_PREFERRED_RAIL_WIDTH }),
    autoAdjustThreadLayoutLabel: t("options.autoAdjustThreadLayoutLabel"),
    autoAdjustThreadLayoutHint: t("options.autoAdjustThreadLayoutHint"),
    columnWidthLabel: t("options.columnWidthLabel"),
    columnWidthHint: t("options.columnWidthHint", { min: MIN_PREFERRED_COLUMN_WIDTH, max: MAX_PREFERRED_COLUMN_WIDTH }),
    showImagePreviewsLabel: t("options.showImagePreviewsLabel"),
    showImagePreviewsHint: t("options.showImagePreviewsHint"),
    themeSystem: t("options.themeSystem"),
    themeMattermost: t("options.themeMattermost"),
    themeDark: t("options.themeDark"),
    themeLight: t("options.themeLight"),
    behaviorTitle: t("options.behaviorTitle"),
    behaviorDesc: t("options.behaviorDesc"),
    performanceTitle: t("options.performanceTitle", { defaultValue: "Performance" }),
    performanceDesc: t("options.performanceDesc", { defaultValue: "Review request trends, latency, and trace logs captured from large Mattermost workspaces." }),
    performanceCaptureLabel: t("options.performanceCaptureLabel", { defaultValue: "Trace capture" }),
    performanceCaptureHint: t("options.performanceCaptureHint", { defaultValue: "Enable this only while reproducing a problem. Logs are stored inside the extension and can be exported as JSONL." }),
    performanceRetentionHint: t("options.performanceRetentionHint", { defaultValue: "Turning trace capture off clears stored entries. Logs older than 24 hours are removed automatically." }),
    performanceExpandWide: t("options.performanceExpandWide", { defaultValue: "Expand performance view" }),
    performanceCollapseWide: t("options.performanceCollapseWide", { defaultValue: "Collapse performance view" }),
    performanceExport: t("options.performanceExport", { defaultValue: "Export JSONL" }),
    performanceClear: t("options.performanceClear", { defaultValue: "Clear logs" }),
    performanceEmpty: t("options.performanceEmpty", { defaultValue: "No trace logs captured yet." }),
    performanceEntries: t("options.performanceEntries", { defaultValue: "Entries" }),
    performanceApiRequests: t("options.performanceApiRequests", { defaultValue: "API requests" }),
    performanceErrorRate: t("options.performanceErrorRate", { defaultValue: "Error rate" }),
    performanceAvgLatency: t("options.performanceAvgLatency", { defaultValue: "Avg latency" }),
    performanceP95Latency: t("options.performanceP95Latency", { defaultValue: "P95 latency" }),
    performanceQueueWait: t("options.performanceQueueWait", { defaultValue: "Avg queue wait" }),
    performanceApiRate: t("options.performanceApiRate", { defaultValue: "API request trend" }),
    performanceLatencyTrend: t("options.performanceLatencyTrend", { defaultValue: "Latency trend" }),
    performanceTopEndpoints: t("options.performanceTopEndpoints", { defaultValue: "Top endpoints" }),
    performanceSlowEndpoints: t("options.performanceSlowEndpoints", { defaultValue: "Slow endpoints" }),
    performanceEndpointSummary: t("options.performanceEndpointSummary", { defaultValue: "API endpoint summary" }),
    performanceMethodMix: t("options.performanceMethodMix", { defaultValue: "Method mix" }),
    performanceRateLimitWaits: t("options.performanceRateLimitWaits", { defaultValue: "Rate-limit waits" }),
    performanceEndpointUrl: t("options.performanceEndpointUrl", { defaultValue: "Endpoint URL" }),
    performanceRecentTrace: t("options.performanceRecentTrace", { defaultValue: "Recent trace" }),
    performancePurpose: t("options.performancePurpose", { defaultValue: "Purpose" }),
    performanceEndpoint: t("options.performanceEndpoint", { defaultValue: "Endpoint" }),
    performanceRequests: t("options.performanceRequests", { defaultValue: "Requests" }),
    performanceAvg: t("options.performanceAvg", { defaultValue: "Avg" }),
    performanceP95: t("options.performanceP95", { defaultValue: "P95" }),
    performanceErrors: t("options.performanceErrors", { defaultValue: "Errors" }),
    performanceErrorRateShort: t("options.performanceErrorRateShort", { defaultValue: "Error %" }),
    performanceTime: t("options.performanceTime", { defaultValue: "Time" }),
    performanceSource: t("options.performanceSource", { defaultValue: "Source" }),
    performanceEvent: t("options.performanceEvent", { defaultValue: "Event" }),
    performanceStatus: t("options.performanceStatus", { defaultValue: "Status" }),
    performanceDuration: t("options.performanceDuration", { defaultValue: "Duration" }),
    performanceQueue: t("options.performanceQueue", { defaultValue: "Queue" }),
    performanceMethod: t("options.performanceMethod", { defaultValue: "Method" }),
    performanceSortBy: t("options.performanceSortBy", { defaultValue: "Sort by" }),
    postClickActionLabel: t("options.postClickActionLabel"),
    postClickActionHint: t("options.postClickActionHint"),
    patStorageLabel: t("options.patStorageLabel", { defaultValue: "PAT storage" }),
    guideDiagramTitle: t("options.guideDiagramTitle", { defaultValue: "Mattermost Deck" }),
    guideDiagramMentions: t("options.guideDiagramMentions", { defaultValue: "@ mentions" }),
    guideDiagramDm: t("options.guideDiagramDm", { defaultValue: "DM Watch" }),
    guideDiagramMattermost: t("options.guideDiagramMattermost", { defaultValue: "Mattermost" }),
    guideDiagramDeck: t("options.guideDiagramDeck", { defaultValue: "Deck overlay" }),
    highZIndexLabel: t("options.highZIndexLabel"),
    highZIndexHint: t("options.highZIndexHint"),
    reversedPostOrderLabel: t("options.reversedPostOrderLabel"),
    reversedPostOrderHint: t("options.reversedPostOrderHint"),
    persistMentionCacheLabel: t("options.persistMentionCacheLabel"),
    persistMentionCacheHint: t("options.persistMentionCacheHint"),
    securityStoredDataLabel: t("options.securityStoredDataLabel"),
    securityStoredDataHint: t("options.securityStoredDataHint"),
    securityTokenStorageLink: t("options.securityTokenStorageLink"),
    securityMentionCacheLink: t("options.securityMentionCacheLink"),
    paneIdentityLabel: t("options.paneIdentityLabel"),
    paneIdentityHint: t("options.paneIdentityHint"),
    colorAccentsLabel: t("options.colorAccentsLabel"),
    securityTitle: t("options.securityTitle"),
    securityBody: t("options.securityBody"),
    securityBody2: t("options.securityBody2"),
    securityBody3: t("options.securityBody3"),
    openMattermost: t("options.openMattermost"),
    save: t("options.save"),
    saving: t("options.saving"),
    saved: t("options.saved"),
    saveFailed: t("options.saveFailed", { defaultValue: "Unable to save settings. Check the browser permissions, then try again." }),
    invalidServerUrl: t("options.invalidServerUrl"),
    permissionDenied: t("options.permissionDenied"),
    privacyPolicy: t("options.privacyPolicy"),
    termsOfUse: t("options.termsOfUse"),
    officialWebsite: t("options.officialWebsite"),
    websiteCta: t("options.websiteCta"),
    github: t("options.github"),
    storeLink: t("options.storeLink"),
    storeReviewTitle: t("options.storeReviewTitle"),
    storeReviewDescription: t("options.storeReviewDescription"),
    storeReviewLink: t("options.storeReviewLink"),
    releaseNotesOpen: t("options.releaseNotesOpen", { defaultValue: "Open changelog" }),
    releaseNotesView: t("options.releaseNotesView", { defaultValue: "What's new" }),
    releaseNotesDismiss: t("options.releaseNotesDismiss", { defaultValue: "Dismiss" }),
    releaseNotesClose: t("options.releaseNotesClose", { defaultValue: "Close" }),
    releaseNotesAdded: t("options.releaseNotesAdded", { defaultValue: "Added" }),
    releaseNotesChanged: t("options.releaseNotesChanged", { defaultValue: "Changed" }),
    releaseNotesFixed: t("options.releaseNotesFixed", { defaultValue: "Fixed" }),
  }), [t]);
}

function NavIconGuide(): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="16" x2="12" y2="12" />
      <line x1="12" y1="8" x2="12.01" y2="8" />
    </svg>
  );
}

function NavIconConn(): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </svg>
  );
}

function NavIconProfiles(): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 19a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4" />
      <circle cx="12" cy="8" r="3" />
      <path d="M4 5h4" />
      <path d="M4 9h3" />
    </svg>
  );
}

function NavIconRealtime(): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
    </svg>
  );
}

function NavIconAppearance(): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <line x1="4" y1="21" x2="4" y2="14" /><line x1="4" y1="10" x2="4" y2="3" />
      <line x1="12" y1="21" x2="12" y2="12" /><line x1="12" y1="8" x2="12" y2="3" />
      <line x1="20" y1="21" x2="20" y2="16" /><line x1="20" y1="12" x2="20" y2="3" />
      <line x1="1" y1="14" x2="7" y2="14" /><line x1="9" y1="8" x2="15" y2="8" /><line x1="17" y1="16" x2="23" y2="16" />
    </svg>
  );
}

function NavIconBehavior(): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 3l14 9-7 1-4 7-3-17z" />
    </svg>
  );
}

function NavIconPerformance(): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 19h16" />
      <path d="M7 16l3-4 3 2 4-6" />
      <circle cx="7" cy="16" r="1" fill="currentColor" stroke="none" />
      <circle cx="10" cy="12" r="1" fill="currentColor" stroke="none" />
      <circle cx="13" cy="14" r="1" fill="currentColor" stroke="none" />
      <circle cx="17" cy="8" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

function NavIconSecurity(): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  );
}

type TraceApiEntry = TraceLogEntry & {
  payload?: {
    method?: string;
    path?: string;
    fullPath?: string;
    purpose?: string;
    status?: number;
    durationMs?: number;
    queueWaitMs?: number;
    failed?: boolean;
  };
};

type PerformanceEndpointRow = {
  path: string;
  purpose: string;
  count: number;
  avgLatencyMs: number;
  p95LatencyMs: number;
  errorCount: number;
};

type EndpointSummarySortKey = "purpose" | "count" | "avgLatencyMs" | "p95LatencyMs" | "errorRate";
type ApiTraceSortKey = "timestamp" | "purpose" | "status" | "durationMs";

function useTraceLogSnapshot(): [TraceLogEntry[], boolean] {
  const [entries, setEntries] = useState<TraceLogEntry[]>(() => getTraceEntries());
  const [enabled, setEnabled] = useState(() => isTraceCaptureEnabled());

  useEffect(() => {
    void refreshTraceEntries();
    return subscribeTraceEntries(() => {
      setEntries(getTraceEntries());
      setEnabled(isTraceCaptureEnabled());
      void refreshTraceEntries();
    });
  }, []);

  return [entries, enabled];
}

function computeAverage(values: number[]): number {
  if (values.length === 0) {
    return 0;
  }
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function computeP95(values: number[]): number {
  if (values.length === 0) {
    return 0;
  }
  const sorted = values.slice().sort((left, right) => left - right);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * 0.95) - 1));
  return sorted[index] ?? 0;
}

function formatMs(value: number): string {
  return `${Math.round(value)} ms`;
}

function formatPercent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function SortableHeader({
  active,
  direction,
  label,
  onClick,
}: {
  active: boolean;
  direction: "asc" | "desc";
  label: string;
  onClick: () => void;
}): React.JSX.Element {
  return (
    <button type="button" className={`options-table-sort${active ? " is-active" : ""}`} onClick={onClick}>
      <span>{label}</span>
      <span className="options-table-sort-indicator" aria-hidden="true">
        {active ? (direction === "asc" ? "↑" : "↓") : "↕"}
      </span>
    </button>
  );
}

// CSS

const pageCss = `
  *, *::before, *::after {
    box-sizing: border-box;
    margin: 0;
    padding: 0;
  }

  :root {
    color-scheme: dark;
    font-family: "Segoe UI", sans-serif;
    font-size: 14px;
  }

  html, body {
    height: 100%;
  }

  body {
    overflow: hidden;
    background: linear-gradient(160deg, #0f1824 0%, #0b121d 100%);
    color: #e5eefb;
  }

  body[data-theme="light"] {
    background: #dde8f5;
    color: #16263b;
  }

  /* App shell */
  .options-app {
    height: 100vh;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }

  /* Topbar */
  .options-topbar {
    flex: none;
    height: 54px;
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 0 20px;
    border-bottom: 1px solid rgba(123, 178, 255, 0.12);
    background: rgba(8, 15, 26, 0.5);
    backdrop-filter: blur(10px);
  }

  body[data-theme="light"] .options-topbar {
    background: rgba(224, 236, 250, 0.92);
    border-bottom-color: rgba(84, 120, 168, 0.2);
  }

  .options-topbar-brand {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .options-topbar-brand img {
    width: 28px;
    height: 28px;
    border-radius: 6px;
    flex: none;
  }

  .options-topbar-brand h1 {
    font-size: 15px;
    font-weight: 600;
    white-space: nowrap;
  }

  .options-version {
    padding: 3px 9px;
    border-radius: 999px;
    background: rgba(123, 178, 255, 0.1);
    color: #8facd5;
    font-size: 11px;
    white-space: nowrap;
    flex: none;
  }

  body[data-theme="light"] .options-version {
    color: #496583;
  }

  .options-topbar-actions {
    display: flex;
    align-items: center;
    gap: 10px;
    flex: none;
  }

  .options-status {
    font-size: 12px;
    color: #8facd5;
    line-height: 1.45;
  }

  .options-status--error {
    color: #ffb0b0;
  }

  body[data-theme="light"] .options-status {
    color: #496583;
  }

  body[data-theme="light"] .options-status--error {
    color: #a52828;
  }

  /* Body */
  .options-body {
    flex: 1;
    overflow: hidden;
    display: flex;
    min-height: 0;
  }

  /* Sidebar */
  .options-sidebar {
    width: 196px;
    flex: none;
    display: flex;
    flex-direction: column;
    border-right: 1px solid rgba(123, 178, 255, 0.1);
    background: rgba(8, 15, 26, 0.25);
    overflow-y: auto;
  }

  body[data-theme="light"] .options-sidebar {
    background: rgba(210, 226, 244, 0.45);
    border-right-color: rgba(84, 120, 168, 0.16);
  }

  .options-sidebar-nav {
    flex: 1;
    padding: 10px 8px;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .options-nav-item {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 9px 12px;
    border-radius: 8px;
    border: none;
    background: transparent;
    color: #8facd5;
    font: inherit;
    font-size: 13px;
    cursor: pointer;
    text-align: left;
    transition: background 0.1s, color 0.1s;
    line-height: 1;
  }

  .options-nav-item:hover {
    background: rgba(255, 255, 255, 0.06);
    color: #e5eefb;
  }

  .options-nav-item.active {
    background: rgba(31, 157, 255, 0.15);
    color: #7bc8ff;
    font-weight: 500;
  }

  .options-nav-icon {
    flex: none;
    display: flex;
    align-items: center;
    line-height: 0;
  }

  body[data-theme="light"] .options-nav-item {
    color: #496583;
  }

  body[data-theme="light"] .options-nav-item:hover {
    background: rgba(0, 0, 0, 0.05);
    color: #16263b;
  }

  body[data-theme="light"] .options-nav-item.active {
    background: rgba(31, 157, 255, 0.12);
    color: #0f71d7;
  }

  .options-sidebar-open-btn {
    display: flex;
    align-items: center;
    gap: 7px;
    width: 100%;
    padding: 8px 10px;
    margin-bottom: 8px;
    border-radius: 8px;
    border: 1px solid rgba(123, 178, 255, 0.18);
    background: rgba(123, 178, 255, 0.07);
    color: #a7c0e4;
    font: inherit;
    font-size: 12px;
    cursor: pointer;
    text-align: left;
    transition: background 0.1s, color 0.1s;
  }

  .options-sidebar-open-btn:hover:not(:disabled) {
    background: rgba(123, 178, 255, 0.14);
    color: #e5eefb;
  }

  .options-sidebar-open-btn:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  body[data-theme="light"] .options-sidebar-open-btn {
    background: rgba(15, 113, 215, 0.07);
    border-color: rgba(84, 120, 168, 0.2);
    color: #496583;
  }

  body[data-theme="light"] .options-sidebar-open-btn:hover:not(:disabled) {
    background: rgba(15, 113, 215, 0.12);
    color: #16263b;
  }

  .options-sidebar-footer {
    flex: none;
    padding: 12px 14px 16px;
    border-top: 1px solid rgba(123, 178, 255, 0.1);
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  body[data-theme="light"] .options-sidebar-footer {
    border-top-color: rgba(84, 120, 168, 0.16);
  }

  .options-sidebar-footer a {
    font-size: 12px;
    color: #7bb2ff;
    text-decoration: none;
    line-height: 1.6;
  }

  .options-sidebar-footer a:hover {
    color: #7bb2ff;
    text-decoration: underline;
  }

  .options-sidebar-copyright {
    font-size: 11px;
    color: rgba(143, 172, 213, 0.4);
    margin-top: 4px;
  }

  body[data-theme="light"] .options-sidebar-footer a {
    color: #075fae;
  }

  body[data-theme="light"] .options-sidebar-copyright {
    color: rgba(73, 101, 131, 0.5);
  }

  .options-mobile-links {
    display: none;
  }

  /* Content */
  .options-content {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  .options-panel-scroll {
    flex: 1;
    overflow-y: auto;
  }

  .options-panel {
    display: flex;
    flex-direction: column;
    gap: 20px;
    max-width: 740px;
    margin: 0 auto;
    width: 100%;
    padding: 28px 32px;
  }

  .options-panel--wide {
    max-width: none;
  }

  /* Save footer */
  .options-save-footer {
    flex: none;
    padding: 13px 32px;
    border-top: 1px solid rgba(123, 178, 255, 0.12);
    background: rgba(9, 16, 27, 0.75);
    backdrop-filter: blur(12px);
  }

  .options-save-footer-inner {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 12px;
    max-width: 740px;
    margin: 0 auto;
    width: 100%;
  }

  body[data-theme="light"] .options-save-footer {
    background: #dde8f5;
    backdrop-filter: none;
    border-top-color: rgba(84, 120, 168, 0.18);
  }

  .options-panel-header {
    padding-bottom: 16px;
    border-bottom: 1px solid rgba(123, 178, 255, 0.1);
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 16px;
  }

  .options-panel-header-copy {
    min-width: 0;
    flex: 1;
  }

  .options-panel-header > h2,
  .options-panel-header > p {
    flex: 0 0 100%;
  }

  .options-panel-header h2 {
    margin: 0;
    font-size: 17px;
    font-weight: 600;
  }

  .options-panel-header p {
    margin: 5px 0 0;
    margin-top: 5px;
    font-size: 13px;
    color: #8facd5;
    line-height: 1.55;
  }

  .options-panel-expand {
    flex: none;
    width: 34px;
    height: 34px;
    border-radius: 9px;
    border: 1px solid rgba(123, 178, 255, 0.18);
    background: rgba(123, 178, 255, 0.08);
    color: inherit;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
  }

  .options-panel-expand:hover {
    background: rgba(123, 178, 255, 0.14);
  }

  body[data-theme="light"] .options-panel-header p {
    color: #496583;
  }

  .options-website-link {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    align-self: flex-start;
    gap: 7px;
    min-height: 36px;
    height: auto;
    padding: 8px 13px;
    line-height: 1.35;
    text-align: center;
    text-decoration: none;
  }

  .options-website-link:hover {
    background: rgba(123, 178, 255, 0.16);
  }

  .options-website-link:focus-visible {
    outline: 2px solid #7bc8ff;
    outline-offset: 2px;
  }

  /* Grid */
  .options-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 14px;
  }

  .options-grid--target {
    grid-template-columns: 1fr;
    gap: 24px;
  }

  .options-team-input {
    max-width: 360px;
  }

  .options-connection-advanced {
    border: 1px solid rgba(123, 178, 255, 0.2);
    border-radius: 10px;
    padding: 0 16px;
  }

  .options-connection-advanced > summary {
    padding: 16px 0;
    cursor: pointer;
    font-size: 13px;
    font-weight: 600;
  }

  .options-connection-advanced > summary:focus-visible {
    outline: 2px solid #1f9dff;
    outline-offset: 4px;
    border-radius: 4px;
  }

  .options-connection-advanced > .options-subsection {
    padding-bottom: 16px;
  }

  .options-connection-advanced .options-copy {
    margin-top: 0;
  }

  /* Field */
  .options-field {
    display: flex;
    flex-direction: column;
    gap: 7px;
  }

  .options-label {
    font-size: 12px;
    color: #8facd5;
  }

  body[data-theme="light"] .options-label {
    color: #496583;
  }

  .options-label--required {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  .options-required-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 18px;
    padding: 0 7px;
    border-radius: 999px;
    background: rgba(255, 122, 122, 0.14);
    color: #ff9a9a;
    font-size: 11px;
    font-weight: 700;
  }

  .options-required-hint {
    font-size: 12px;
    color: #ffb0b0;
    line-height: 1.5;
  }

  /* Inputs */
  .options-input {
    height: 38px;
    padding: 0 12px;
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid rgba(123, 178, 255, 0.18);
    border-radius: 9px;
    color: inherit;
    font: inherit;
    font-size: 13px;
  }

  .options-input:focus {
    outline: none;
    border-color: rgba(123, 178, 255, 0.5);
    box-shadow: 0 0 0 2px rgba(123, 178, 255, 0.1);
  }

  body[data-theme="light"] .options-input {
    background: rgba(255, 255, 255, 0.88);
  }

  .options-input--required-missing {
    border-color: rgba(255, 122, 122, 0.72);
    box-shadow: 0 0 0 1px rgba(255, 122, 122, 0.16);
  }

  .options-hint {
    font-size: 11px;
    color: rgba(143, 172, 213, 0.7);
    line-height: 1.5;
  }

  body[data-theme="light"] .options-hint {
    color: rgba(73, 101, 131, 0.8);
  }

  /* Buttons */
  .options-button {
    height: 36px;
    padding: 0 16px;
    border-radius: 9px;
    border: none;
    background: linear-gradient(180deg, #1f9dff, #0f71d7);
    color: #fff;
    font: inherit;
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
  }

  .options-button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .options-button--ghost {
    background: rgba(123, 178, 255, 0.1);
    border: 1px solid rgba(123, 178, 255, 0.18);
    color: inherit;
  }

  /* Inline row */
  .options-inline {
    display: flex;
    gap: 8px;
  }

  .options-inline .options-input {
    flex: 1;
  }

  .options-modal-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(6, 10, 18, 0.62);
    backdrop-filter: blur(6px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
    z-index: 20;
  }

  .options-modal {
    width: min(760px, 100%);
    max-height: min(80vh, 920px);
    overflow: auto;
    border-radius: 14px;
    border: 1px solid rgba(123, 178, 255, 0.18);
    background: linear-gradient(180deg, rgba(13, 20, 34, 0.98), rgba(10, 16, 28, 0.98));
    box-shadow: 0 18px 64px rgba(0, 0, 0, 0.34);
    padding: 20px 22px;
  }

  body[data-theme="light"] .options-modal {
    background: rgba(238, 245, 253, 0.98);
    border-color: rgba(84, 120, 168, 0.2);
  }

  .options-modal-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
    margin-bottom: 16px;
  }

  .options-modal-header h3 {
    font-size: 18px;
    font-weight: 600;
  }

  .options-modal-header p {
    margin-top: 4px;
    color: #8facd5;
    font-size: 13px;
    line-height: 1.5;
  }

  body[data-theme="light"] .options-modal-header p {
    color: #496583;
  }

  .options-modal-sections {
    display: grid;
    gap: 14px;
  }

  .options-modal-section {
    padding: 14px;
    border-radius: 10px;
    border: 1px solid rgba(123, 178, 255, 0.14);
    background: rgba(123, 178, 255, 0.05);
  }

  body[data-theme="light"] .options-modal-section {
    border-color: rgba(84, 120, 168, 0.16);
    background: rgba(15, 113, 215, 0.05);
  }

  .options-modal-section strong {
    display: block;
    margin-bottom: 8px;
  }

  .options-modal-list {
    display: grid;
    gap: 8px;
    padding-left: 18px;
  }

  .options-modal-list li {
    line-height: 1.5;
    color: #d9e7fb;
  }

  body[data-theme="light"] .options-modal-list li {
    color: #243b58;
  }

  /* Radio / Checkbox */
  .options-choice-row {
    display: flex;
    gap: 16px;
    flex-wrap: wrap;
  }

  .options-choice {
    display: inline-flex;
    /* Align the control with the first line of its description. Centring it
       pushes the box further from the label the longer the hint runs. */
    align-items: flex-start;
    gap: 8px;
    font-size: 13px;
    cursor: pointer;
  }

  .options-choice input {
    accent-color: #1f9dff;
    flex: none;
    margin-top: 3px;
  }

  /* Callout */
  .options-callout {
    padding: 12px 14px;
    border-radius: 10px;
    border: 1px solid rgba(123, 178, 255, 0.18);
    background: rgba(123, 178, 255, 0.07);
    font-size: 13px;
    color: #8facd5;
    line-height: 1.55;
  }

  /* Marks the option that is actually in effect. Must follow the base rule. */
  .options-callout--current {
    border-color: rgba(31, 157, 255, 0.45);
    background: rgba(31, 157, 255, 0.1);
  }

  .options-callout strong {
    display: block;
    margin-bottom: 4px;
    font-size: 13px;
    color: #e5eefb;
  }

  .options-callout p {
    margin: 0;
  }

  body[data-theme="light"] .options-callout {
    color: #496583;
  }

  body[data-theme="light"] .options-callout strong {
    color: #16263b;
  }

  /* Header banners */
  .options-banner-stack {
    display: grid;
    gap: 12px;
    width: 100%;
    max-width: 740px;
    margin: 0 auto;
    padding: 20px 32px 0;
    container-name: options-banner-stack;
    container-type: inline-size;
  }

  .options-release-banner {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 320px);
    align-items: center;
    gap: 16px;
  }

  .options-release-banner-body {
    min-width: 0;
  }

  .options-release-banner-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 8px;
    width: min(100%, 320px);
  }

  .options-release-banner-actions .options-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    text-decoration: none;
  }

  @container options-banner-stack (max-width: 620px) {
    .options-release-banner {
      grid-template-columns: minmax(0, 1fr);
    }

    .options-release-banner-actions {
      justify-content: flex-start;
      width: 100%;
    }
  }

  /* Inline links */
  .options-inline-links {
    display: flex;
    gap: 14px;
    flex-wrap: wrap;
  }

  .options-inline-links a {
    font-size: 13px;
    color: #7bb2ff;
    text-decoration: none;
  }

  .options-inline-links a:hover {
    text-decoration: underline;
  }

  /* Subsection */
  .options-subsection {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .options-stack {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .options-copy {
    font-size: 13px;
    line-height: 1.6;
    color: #8facd5;
  }

  body[data-theme="light"] .options-copy {
    color: #496583;
  }

  .options-subsection-label {
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: rgba(143, 172, 213, 0.6);
  }

  .options-divider {
    height: 1px;
    background: rgba(123, 178, 255, 0.1);
  }

  /* Color grid */
  .options-color-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(76px, 1fr));
    gap: 10px;
  }

  .options-color-item {
    display: flex;
    flex-direction: column;
    gap: 5px;
    align-items: center;
    padding: 10px 8px;
    border-radius: 9px;
    border: 1px solid rgba(123, 178, 255, 0.12);
    background: rgba(255, 255, 255, 0.02);
  }

  body[data-theme="light"] .options-color-item {
    background: rgba(255, 255, 255, 0.7);
  }

  .options-color-item span {
    font-size: 11px;
    color: #8facd5;
  }

  .options-color-item input[type="color"] {
    width: 44px;
    height: 28px;
    border-radius: 6px;
    border: 1px solid rgba(123, 178, 255, 0.18);
    background: none;
    cursor: pointer;
    padding: 2px;
  }

  /* Install banner */
  .options-install-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 14px 16px;
    margin-bottom: 4px;
    background: rgba(28, 88, 217, 0.16);
    border: 1px solid rgba(28, 88, 217, 0.38);
    border-radius: 10px;
  }

  .options-install-banner-body strong {
    display: block;
    font-size: 13px;
    margin-bottom: 3px;
  }

  .options-install-banner-body {
    min-width: 0;
  }

  .options-install-banner-body p {
    font-size: 12px;
    color: #8facd5;
    margin: 0;
  }

  .options-install-banner-body .options-install-banner-error {
    color: #ffb4b4;
    font-weight: 600;
    margin-top: 6px;
  }

  body[data-theme="light"] .options-install-banner-body .options-install-banner-error {
    color: #a61b1b;
  }

  .options-install-banner-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 8px;
    flex: none;
  }

  /* Setup banner */
  .options-setup-banner {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 11px 14px;
    border-radius: 9px;
    background: rgba(217, 119, 6, 0.13);
    border: 1px solid rgba(217, 119, 6, 0.4);
    font-size: 13px;
    line-height: 1.5;
  }

  .options-setup-banner p {
    margin: 0;
  }

  /* Guide */
  .options-guide-diagram {
    border-radius: 10px;
    overflow: hidden;
    border: 1px solid rgba(123, 178, 255, 0.12);
    line-height: 0;
  }

  .options-steps {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .options-step {
    display: flex;
    align-items: flex-start;
    gap: 14px;
  }

  .options-step-num {
    width: 26px;
    height: 26px;
    border-radius: 50%;
    background: rgba(31, 157, 255, 0.18);
    color: #1f9dff;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 12px;
    font-weight: 700;
    flex: none;
    margin-top: 1px;
  }

  .options-step-content {
    flex: 1;
  }

  .options-step-title {
    font-size: 13px;
    font-weight: 600;
    margin-bottom: 3px;
  }

  .options-step-desc {
    font-size: 12px;
    color: #8facd5;
    line-height: 1.55;
  }

  body[data-theme="light"] .options-step-desc {
    color: #496583;
  }

  .options-col-types {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 10px;
  }

  .options-col-type {
    padding: 12px;
    border-radius: 9px;
    border: 1px solid rgba(123, 178, 255, 0.12);
    background: rgba(255, 255, 255, 0.025);
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  body[data-theme="light"] .options-col-type {
    background: rgba(255, 255, 255, 0.5);
    border-color: rgba(84, 120, 168, 0.14);
  }

  .options-col-type-header {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .options-col-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    flex: none;
  }

  .options-col-type-name {
    font-size: 13px;
    font-weight: 500;
  }

  .options-col-type-desc {
    font-size: 11px;
    color: #8facd5;
    line-height: 1.5;
  }

  body[data-theme="light"] .options-col-type-desc {
    color: #496583;
  }

  .options-metric-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
    gap: 12px;
  }

  .options-metric-card,
  .options-analysis-card {
    padding: 14px;
    border-radius: 10px;
    border: 1px solid rgba(123, 178, 255, 0.12);
    background: rgba(255, 255, 255, 0.03);
  }

  body[data-theme="light"] .options-metric-card,
  body[data-theme="light"] .options-analysis-card {
    background: rgba(255, 255, 255, 0.72);
    border-color: rgba(84, 120, 168, 0.14);
  }

  .options-analysis-card--full {
    grid-column: 1 / -1;
  }

  .options-metric-card strong,
  .options-analysis-card strong {
    display: block;
    font-size: 12px;
    color: #8facd5;
  }

  .options-metric-card p {
    margin-top: 8px;
    font-size: 24px;
    font-weight: 700;
    color: #e5eefb;
  }

  body[data-theme="light"] .options-metric-card p {
    color: #16263b;
  }

  .options-analysis-header {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 12px;
    margin-bottom: 10px;
  }

  .options-analysis-header span {
    font-size: 12px;
    color: #8facd5;
  }

  .options-chart {
    width: 100%;
    height: 88px;
    display: block;
  }

  .options-chart rect {
    fill: rgba(123, 178, 255, 0.75);
  }

  .options-table-wrap {
    overflow-x: auto;
  }

  .options-table {
    width: 100%;
    min-width: 720px;
    border-collapse: collapse;
    font-size: 12px;
  }

  .options-table th,
  .options-table td {
    padding: 8px 0;
    text-align: left;
    vertical-align: top;
    border-top: 1px solid rgba(123, 178, 255, 0.08);
  }

  .options-table thead th {
    padding-top: 0;
    border-top: none;
  }

  .options-table-sort {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 0;
    border: none;
    background: transparent;
    color: #8facd5;
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }

  .options-table-heading {
    color: #8facd5;
    font-weight: 600;
  }

  .options-table-sort.is-active,
  .options-table-sort:hover {
    color: #e5eefb;
  }

  .options-table-sort-indicator {
    font-size: 11px;
  }

  .options-table-main {
    min-width: 0;
    color: #e5eefb;
  }

  .options-table-url {
    font-family: Consolas, "Courier New", monospace;
    font-size: 11px;
    color: #8facd5;
    word-break: break-all;
  }

  .options-log-list {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .options-log-row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 12px;
    font-size: 12px;
  }

  .options-log-row--stack {
    display: block;
  }

  .options-log-main {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: #e5eefb;
  }

  .options-log-meta {
    flex: none;
    color: #8facd5;
  }

  body[data-theme="light"] .options-log-main {
    color: #16263b;
  }

  body[data-theme="light"] .options-table-sort {
    color: #496583;
  }

  body[data-theme="light"] .options-table-heading {
    color: #496583;
  }

  body[data-theme="light"] .options-table-sort.is-active,
  body[data-theme="light"] .options-table-sort:hover,
  body[data-theme="light"] .options-table-main {
    color: #16263b;
  }

  body[data-theme="light"] .options-table-url {
    color: #496583;
  }

  .options-endpoint-details {
    margin-top: 6px;
    color: #8facd5;
  }

  .options-endpoint-details summary {
    cursor: pointer;
    user-select: none;
  }

  .options-endpoint-url {
    margin-top: 6px;
    padding: 8px 10px;
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.04);
    word-break: break-all;
    font-family: Consolas, "Courier New", monospace;
    font-size: 11px;
    color: #e5eefb;
  }

  body[data-theme="light"] .options-endpoint-url {
    background: rgba(255, 255, 255, 0.88);
    color: #16263b;
  }

  @media (max-width: 520px) {
    .options-col-types { grid-template-columns: repeat(2, 1fr); }
    .options-website-link {
      width: 100%;
      white-space: normal;
    }
  }

  /* CustomSelect (scoped) */
  .options-content .mm-custom-select {
    position: relative;
  }

  .options-content .mm-custom-select-button {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    width: 100%;
    height: 38px;
    padding: 0 12px;
    border: 1px solid rgba(123, 178, 255, 0.18);
    border-radius: 9px;
    background: rgba(255, 255, 255, 0.04);
    color: inherit;
    text-align: left;
    cursor: pointer;
    font: inherit;
    font-size: 13px;
  }

  body[data-theme="light"] .options-content .mm-custom-select-button {
    background: rgba(255, 255, 255, 0.88);
  }

  .options-content .mm-custom-select-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .options-content .mm-custom-select-label--placeholder {
    color: #8facd5;
  }

  .options-content .mm-custom-select-chevron {
    width: 11px; height: 11px;
    stroke: currentColor; stroke-width: 1.8; fill: none;
    stroke-linecap: round; stroke-linejoin: round;
    transform: rotate(90deg);
    transition: transform 140ms ease;
    flex: none;
  }

  .options-content .mm-custom-select-chevron--expanded {
    transform: rotate(-90deg);
  }

  .options-content .mm-custom-select-menu {
    position: absolute;
    top: calc(100% + 6px);
    left: 0; right: 0;
    max-height: 220px;
    overflow-y: auto;
    padding: 5px;
    border: 1px solid rgba(123, 178, 255, 0.18);
    border-radius: 10px;
    background: #152235;
    box-shadow: 0 16px 28px rgba(4, 10, 20, 0.3);
    z-index: 10;
  }

  body[data-theme="light"] .options-content .mm-custom-select-menu {
    background: #ffffff;
  }

  .options-content .mm-custom-select-current {
    padding: 4px 4px 6px;
  }

  .options-content .mm-custom-select-current-label {
    display: block;
    padding: 8px 10px;
    border-radius: 7px;
    background: rgba(255, 255, 255, 0.04);
    font-size: 13px;
  }

  body[data-theme="light"] .options-content .mm-custom-select-current-label {
    background: rgba(0, 0, 0, 0.04);
  }

  .options-content .mm-custom-select-divider {
    height: 1px;
    margin: 0 4px 6px;
    background: rgba(123, 178, 255, 0.14);
  }

  .options-content .mm-custom-select-option {
    display: block;
    width: 100%;
    padding: 9px 10px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: inherit;
    text-align: left;
    cursor: pointer;
    font: inherit;
    font-size: 13px;
  }

  .options-content .mm-custom-select-option:hover,
  .options-content .mm-custom-select-option--focused,
  .options-content .mm-custom-select-option--selected {
    background: rgba(123, 178, 255, 0.12);
  }

  .options-content .mm-custom-select-search {
    padding: 4px 4px 5px;
  }

  .options-content .mm-custom-select-search-input {
    width: 100%;
    padding: 6px 9px;
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-radius: 6px;
    background: rgba(255, 255, 255, 0.06);
    color: inherit;
    font: inherit;
    font-size: 13px;
    outline: none;
  }

  .options-content .mm-custom-select-search-input:focus {
    border-color: rgba(123, 178, 255, 0.55);
  }

  .options-content .mm-custom-select-empty {
    padding: 9px 10px;
    color: rgba(255, 255, 255, 0.38);
    font-size: 13px;
    text-align: center;
  }

  @media (max-width: 720px) {
    .options-sidebar { width: 52px; }
    .options-nav-item span:last-child { display: none; }
    /* Icon-only navigation still has to be comfortable to tap. */
    .options-nav-item { min-height: 44px; justify-content: center; }
    .options-nav-icon { margin: 0 auto; }
    .options-sidebar-footer { display: none; }
    .options-mobile-links {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 14px;
      margin: 0 16px 16px;
      padding: 14px;
      border: 1px solid rgba(123, 178, 255, 0.12);
      border-radius: 10px;
      background: rgba(123, 178, 255, 0.05);
      font-size: 12px;
    }
    .options-mobile-links a {
      color: #7bb2ff;
    }
    .options-mobile-links .options-sidebar-open-btn {
      flex: 1 0 100%;
      margin-bottom: 2px;
    }
    body[data-theme="light"] .options-mobile-links {
      border-color: rgba(84, 120, 168, 0.18);
      background: rgba(255, 255, 255, 0.5);
    }
    body[data-theme="light"] .options-mobile-links a {
      color: #075fae;
    }
    .options-grid, .options-grid--target { grid-template-columns: 1fr; }
    .options-banner-stack { padding: 16px 16px 0; }
    .options-release-banner { grid-template-columns: minmax(0, 1fr); }
    .options-release-banner-actions { justify-content: flex-start; }
    .options-install-banner { align-items: flex-start; flex-direction: column; }
    .options-install-banner-actions { justify-content: flex-start; }
    .options-panel { padding: 16px; }
    .options-save-footer { padding: 12px 16px; }
    .options-save-footer-inner { max-width: 100%; }
  }

  @media (prefers-reduced-motion: reduce) {
    .options-app *,
    .options-app *::before,
    .options-app *::after {
      animation-duration: 0.01ms !important;
      animation-iteration-count: 1 !important;
      scroll-behavior: auto !important;
      transition-duration: 0.01ms !important;
    }
  }
`;

// Helpers

function getManifestVersion(): string {
  try {
    return chrome.runtime.getManifest().version;
  } catch {
    return "0.0.0";
  }
}

async function loadReleaseNotice(): Promise<ReleaseNotice | null> {
  try {
    const payload = await chrome.storage.local.get(RELEASE_NOTICE_STORAGE_KEY);
    const candidate = payload[RELEASE_NOTICE_STORAGE_KEY] as Partial<ReleaseNotice> | undefined;
    if (!candidate || typeof candidate.version !== "string" || candidate.seen !== false) {
      return null;
    }
    return {
      version: candidate.version,
      previousVersion: typeof candidate.previousVersion === "string" ? candidate.previousVersion : null,
      seen: false,
    };
  } catch {
    return null;
  }
}

async function markReleaseNoticeSeen(currentVersion: string): Promise<void> {
  try {
    await chrome.storage.local.set({
      [RELEASE_NOTICE_STORAGE_KEY]: {
        version: currentVersion,
        previousVersion: null,
        seen: true,
      } satisfies ReleaseNotice,
    });
  } catch {
    return;
  }
}

// Component

function SettingState({ enabled, dirty, language }: { enabled: boolean; dirty: boolean; language: string }) {
  const ja = language === "ja";
  return <span className="options-toggle-state" data-state={enabled ? "on" : "off"} aria-live="polite">
    {enabled ? (ja ? "オン" : "On") : (ja ? "オフ" : "Off")}
    <span> · {dirty ? (ja ? "未保存" : "Unsaved") : (ja ? "保存済み" : "Saved")}</span>
  </span>;
}

function OptionsApp(): React.JSX.Element {
  const [bodyCacheClearing, setBodyCacheClearing] = useState(false);
  const [bodyCacheClearStatus, setBodyCacheClearStatus] = useState<string | null>(null);
  const [settings, setSettings] = useState<DeckSettings>(DEFAULT_SETTINGS);
  const activeLanguage = useResolvedLanguage(settings.language);
  const [savedSettings, setSavedSettings] = useState<DeckSettings>(DEFAULT_SETTINGS);
  const [pendingProfile, setPendingProfile] = useState<DeckProfileSummary | null>(null);
  const [tokenSettingsOpen, setTokenSettingsOpen] = useState(false);
  const [previewColumnType, setPreviewColumnType] = useState<ColumnColorKey>("mentions");
  const [previewFoldSample, setPreviewFoldSample] = useState(false);
  const operationRef = useRef(false);
  const previewAppearance = (patch: AppearancePatch) => setSettings(s => ({ ...s, ...patch }));
  const appearance = useAppearanceAutosave(previewAppearance, patch => setSavedSettings(s => ({ ...s, ...patch })));
  const switchDialogRef = useRef<HTMLDialogElement>(null);
  const switchTriggerRef = useRef<HTMLElement | null>(null);
  const acceptSettings = (next: LoadedDeckSettings) => {
    const { activeProfileId, ...values } = next;
    appearance.reset(activeProfileId, values);
    setSettings(values);
    setSavedSettings(values);
    setShowPat(false);
    setTokenSettingsOpen(Boolean(next.wsPat.trim()));
  };
  const [initialServerUrl, setInitialServerUrl] = useState("");
  const [profileOrigin, setProfileOrigin] = useState("");
  const [profiles, setProfiles] = useState<DeckProfileSummary[]>([]);
  const [activeProfileId, setActiveProfileId] = useState("");
  const [newProfileName, setNewProfileName] = useState("");
  const [renameProfileName, setRenameProfileName] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [showPat, setShowPat] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showInstallBanner, setShowInstallBanner] = useState(false);
  const [installingPwa, setInstallingPwa] = useState(false);
  const [installPwaError, setInstallPwaError] = useState<string | null>(null);
  const [releaseNotice, setReleaseNotice] = useState<ReleaseNotice | null>(null);
  const [showReleaseNotesModal, setShowReleaseNotesModal] = useState(false);
  const [jumpToLanguage, setJumpToLanguage] = useState(false);
  const [activePanel, setActivePanel] = useState<ActivePanel>(() => {
    const section = new URLSearchParams(window.location.search).get("section");
    return section === "appearance" || section === "post-style" ? "appearance" : "conn";
  });
  useEffect(() => {
    if (!jumpToLanguage || activePanel !== "appearance") return;
    const frame = requestAnimationFrame(() => {
      const field = document.getElementById("language-label")?.closest(".options-field");
      field?.scrollIntoView({ block: "center" });
      field?.querySelector("button")?.focus({ preventScroll: true });
      setJumpToLanguage(false);
    });
    return () => cancelAnimationFrame(frame);
  }, [activePanel, jumpToLanguage]);
  const hasJumpedToPostStyle = useRef(false);
  useEffect(() => {
    if (activePanel !== "appearance" || hasJumpedToPostStyle.current ||
      new URLSearchParams(window.location.search).get("section") !== "post-style") return;
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById("post-display-style-label");
      if (!target) return;
      hasJumpedToPostStyle.current = true;
      target.scrollIntoView({ block: "center" });
      target.closest(".options-field")?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  });
  const [performanceWide, setPerformanceWide] = useState(true);
  const [performancePresetPreview, setPerformancePresetPreview] = useState<Exclude<PerformancePresetId, "custom"> | null>(null);
  const [performanceCustomMode, setPerformanceCustomMode] = useState(false);
  const performanceSettingsSignature = PERFORMANCE_FIELDS.map(field => settings[field]).join("|");
  const savedPerformancePreset = matchPerformancePreset(savedSettings);
  const currentPerformancePreset = matchPerformancePreset(settings);
  const performancePresetName = (id: PerformancePresetId) => ({
    low: activeLanguage === "ja" ? "低" : "Low",
    standard: activeLanguage === "ja" ? "標準" : "Standard",
    high: activeLanguage === "ja" ? "高" : "High",
    custom: activeLanguage === "ja" ? "カスタム" : "Custom",
  })[id];
  useEffect(() => {
    const matched = matchPerformancePreset(settings);
    setPerformanceCustomMode(matched === "custom");
    setPerformancePresetPreview(null);
  }, [performanceSettingsSignature]);
  const installBannerRef = useRef<HTMLDivElement>(null);
  const releaseNotesTriggerRef = useRef<HTMLButtonElement>(null);
  const releaseNotesModalRef = useRef<HTMLDivElement>(null);

  const closeReleaseNotesModal = () => {
    setShowReleaseNotesModal(false);
    window.requestAnimationFrame(() => releaseNotesTriggerRef.current?.focus());
  };

  useEffect(() => {
    if (showInstallBanner) {
      const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
      installBannerRef.current?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "nearest" });
    }
  }, [showInstallBanner]);

  useEffect(() => {
    if (!showReleaseNotesModal) return;
    const modal = releaseNotesModalRef.current;
    if (!modal) return;

    const getFocusable = () => Array.from(
      modal.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea, [tabindex]:not([tabindex='-1'])"),
    ).filter((element) => !element.hasAttribute("disabled"));
    (getFocusable()[0] ?? modal).focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeReleaseNotesModal();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = getFocusable();
      if (focusable.length === 0) {
        event.preventDefault();
        modal.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown, true);
    return () => document.removeEventListener("keydown", handleKeyDown, true);
  }, [showReleaseNotesModal]);

  useEffect(() => {
    const style = document.createElement("style");
    style.textContent = pageCss + settingsExperienceCss + settingsShellCss + performanceDrilldownCss;
    document.head.append(style);
    return () => { style.remove(); };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoadError(false);
    const run = async () => {
      try {
        const initial = await loadDeckSettings();
        const pendingReleaseNotice = await loadReleaseNotice();
        const profileSnapshot = await loadDeckProfiles(initial.serverUrl || undefined);
        // A legacy global Site URL can still be read by the built-in default
        // profile. Load the configured site's profile before editing or writing.
        const next = initial.activeProfileId === profileSnapshot.activeProfileId
          ? initial : await loadDeckSettings(initial.serverUrl);
        if (!cancelled) {
          acceptSettings(next);
          setInitialServerUrl(next.serverUrl);
          setProfileOrigin(next.serverUrl);
          setReleaseNotice(pendingReleaseNotice);
          setProfiles(profileSnapshot.profiles);
          setActiveProfileId(profileSnapshot.activeProfileId);
          setLoaded(true);
        }
      } catch {
        if (!cancelled) setLoadError(true);
      }
    };
    void run();
    return () => { cancelled = true; };
  }, [loadAttempt]);

  const refreshProfiles = async (origin: string) => {
    const snapshot = await loadDeckProfiles(origin || undefined);
    setProfiles(snapshot.profiles);
    setActiveProfileId(snapshot.activeProfileId);
    setProfileOrigin(origin);
  };

  useEffect(() => {
    document.documentElement.lang = activeLanguage;
  }, [activeLanguage]);

  const { t } = useTranslation();
  useEffect(() => { void i18n.changeLanguage(activeLanguage); }, [activeLanguage]);
  const text = useOptionsText();
  const hasUnsavedChanges = loaded && hasSettingsChanges(settings, savedSettings);
  const appearanceDirty = loaded && Object.keys(appearanceChanges(settings, savedSettings)).length > 0;
  const appearanceSaving = appearance.state === "saving";
  const appearanceFailed = appearance.state === "error";
  const resetDraft = () => {
    setSettings(savedSettings);
    setShowPat(false);
    setTokenSettingsOpen(Boolean(savedSettings.wsPat.trim()));
    setSaveError(null);
    setSavedNotice(false);
  };
  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const preventLoss = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", preventLoss);
    return () => window.removeEventListener("beforeunload", preventLoss);
  }, [hasUnsavedChanges]);
  useEffect(() => {
    const dialog = switchDialogRef.current;
    if (pendingProfile && dialog && !dialog.open) dialog.showModal();
  }, [pendingProfile]);
  const closeSwitchDialog = () => {
    if (operationRef.current) return;
    switchDialogRef.current?.close();
    setPendingProfile(null);
    window.requestAnimationFrame(() => switchTriggerRef.current?.focus());
  };
  const runOperation = async (action: () => Promise<boolean | void>): Promise<boolean> => {
    if (operationRef.current || appearance.isBlocked()) return false;
    operationRef.current = true;
    setSaving(true);
    setSaveError(null);
    setSavedNotice(false);
    try {
      return (await action()) !== false;
    } catch {
      setSaveError(text.saveFailed);
      return false;
    } finally {
      operationRef.current = false;
      setSaving(false);
    }
  };
  const formatProfileName = useCallback(
    (profile: DeckProfileSummary) => (
      profile.isBuiltInDefault && profile.name === "Default"
        ? text.profilesDefaultName
        : profile.name
    ),
    [text.profilesDefaultName],
  );
  useEffect(() => {
    const activeProfile = profiles.find((profile) => profile.id === activeProfileId);
    setRenameProfileName(activeProfile ? formatProfileName(activeProfile) : "");
  }, [activeProfileId, formatProfileName, profiles]);
  useEffect(() => {
    document.title = t("options.documentTitle", {
      defaultValue: text.title,
    });
  }, [activeLanguage, t, text.title]);
  const version = useMemo(() => getManifestVersion(), []);
  const patStorageSessionLabel = t("options.patStorageSessionLabel");
  const patStoragePersistentLabel = t("options.patStoragePersistentLabel");
  const patStorageHint = t("options.patStorageHint");
  const formatPerformancePurpose = useCallback(
    (purpose: unknown) => localizePerformancePurpose(purpose, (key) => t(key)),
    [t],
  );

  const themeOptions = useMemo<CustomSelectOption[]>(
    () => [
      { value: "mattermost", label: text.themeMattermost },
      { value: "light", label: text.themeLight },
      { value: "dark", label: text.themeDark },
      { value: "system", label: text.themeSystem },
      ...DECK_THEME_PRESET_IDS.map(value => {
        const { label, group, palette } = DECK_THEME_PRESETS[value];
        return { value, label, group: t(group === "official" ? "options.themeGroupOfficial" : "options.themeGroupCommunity"),
          swatches: [palette.header, palette.panel, palette.accent] };
      }),
    ],
    [text, t],
  );
  const bilingualLanguageLabel = (label: string, english: string) => label === english ? english :
    activeLanguage === "ja" ? `${label}（${english}）` : `${label} (${english})`;
  const languageOptions: CustomSelectOption[] = [
    { value: "system", label: bilingualLanguageLabel(t("options.languageSystem"), "Follow system") },
    ...SUPPORTED_LANGUAGES.map((definition) => ({
      value: definition.code,
      label: bilingualLanguageLabel(t(definition.labelKey), t(definition.labelKey, { lng: "en" })),
    })),
  ];
  const postClickActionOptions = useMemo<CustomSelectOption[]>(
    () => [
      { value: "navigate", label: t("options.postClickNavigate") },
      { value: "none", label: t("options.postClickNone") },
      { value: "ask", label: t("options.postClickAsk") },
    ],
    [t],
  );
  const paneColorLabels = useMemo<Record<ColumnColorKey, string>>(
    () => ({
      mentions: t("options.paneTypeMentions"),
      channelWatch: t("options.paneTypeChannelWatch"),
      dmWatch: t("options.paneTypeDmWatch"),
      keywordWatch: t("options.paneTypeKeywordWatch"),
      search: t("options.paneTypeSearch"),
      saved: t("options.paneTypeSaved"),
      diagnostics: t("options.paneTypeDiagnostics", { defaultValue: "Diagnostics" }),
    }),
    [t],
  );
  const [traceEntries, traceCaptureEnabled] = useTraceLogSnapshot();
  const [traceExportError, setTraceExportError] = useState(false);
  const [traceClearError, setTraceClearError] = useState(false);
  const [traceClearPending, setTraceClearPending] = useState(false);
  const [endpointSummarySort, setEndpointSummarySort] = useState<{ key: EndpointSummarySortKey; direction: "asc" | "desc" }>({
    key: "count",
    direction: "desc",
  });
  const [recentTraceSort, setRecentTraceSort] = useState<{ key: ApiTraceSortKey; direction: "asc" | "desc" }>({
    key: "timestamp",
    direction: "desc",
  });
  const apiTraceEntries = useMemo(
    () => traceEntries.filter((entry): entry is TraceApiEntry => entry.source === "api" && (entry.event === "request.complete" || entry.event === "request.error")),
    [traceEntries],
  );
  const apiTraceLogEntries = useMemo(
    () => traceEntries.filter((entry): entry is TraceApiEntry => entry.source === "api" && (entry.event === "request.complete" || entry.event === "request.error")),
    [traceEntries],
  );
  const performanceSummary = useMemo(() => {
    const endpointCounts = new Map<string, number>();
    const endpointPurpose = new Map<string, string>();
    const endpointDurations = new Map<string, number[]>();
    const endpointErrors = new Map<string, number>();
    const endpointWaits = new Map<string, number[]>();
    const endpointNetworks = new Map<string, number[]>();

    for (const entry of apiTraceEntries) {
      const path = entry.payload?.path ?? "(unknown)";
      endpointCounts.set(path, (endpointCounts.get(path) ?? 0) + 1);
      if (entry.payload?.purpose) {
        endpointPurpose.set(path, entry.payload.purpose);
      }
      const duration = Number(entry.payload?.durationMs ?? 0);
      if (Number.isFinite(duration) && duration > 0) {
        endpointDurations.set(path, [...(endpointDurations.get(path) ?? []), duration]);
      }
      const wait = entry.payload?.queueWaitMs;
      if (entry.event === "request.complete" && typeof wait === "number" && Number.isFinite(wait) && wait >= 0 && Number.isFinite(duration) && duration >= wait) {
        endpointWaits.set(path, [...(endpointWaits.get(path) ?? []), wait]);
        endpointNetworks.set(path, [...(endpointNetworks.get(path) ?? []), duration - wait]);
      }
      if (entry.event === "request.error" || Boolean(entry.payload?.failed) || Number(entry.payload?.status) >= 400) {
        endpointErrors.set(path, (endpointErrors.get(path) ?? 0) + 1);
      }
    }

    const endpointRows = [...endpointCounts.entries()]
      .map(([path, count]) => ({
        path,
        count,
        purpose: formatPerformancePurpose(endpointPurpose.get(path)),
        avgLatencyMs: computeAverage(endpointDurations.get(path) ?? []),
        p95LatencyMs: computeP95(endpointDurations.get(path) ?? []),
        errorCount: endpointErrors.get(path) ?? 0,
        avgWaitMs: endpointWaits.has(path) ? computeAverage(endpointWaits.get(path)!) : null,
        avgNetworkMs: endpointNetworks.has(path) ? computeAverage(endpointNetworks.get(path)!) : null,
      }))
      .filter((row) => row.count > 0);

    return {
      endpointRows,
    };
  }, [apiTraceEntries, formatPerformancePurpose]);
  const endpointSummaryRows = useMemo(() => {
    const multiplier = endpointSummarySort.direction === "asc" ? 1 : -1;
    return performanceSummary.endpointRows
      .slice()
      .sort((left, right) => {
        if (endpointSummarySort.key === "purpose") {
          return left.purpose.localeCompare(right.purpose, activeLanguage) * multiplier;
        }
        if (endpointSummarySort.key === "avgLatencyMs") {
          return (left.avgLatencyMs - right.avgLatencyMs) * multiplier;
        }
        if (endpointSummarySort.key === "p95LatencyMs") {
          return (left.p95LatencyMs - right.p95LatencyMs) * multiplier;
        }
        if (endpointSummarySort.key === "errorRate") {
          return (((left.errorCount / left.count) || 0) - ((right.errorCount / right.count) || 0)) * multiplier;
        }
        return (left.count - right.count) * multiplier;
      })
      .slice(0, 10);
  }, [endpointSummarySort, performanceSummary.endpointRows, activeLanguage]);
  const recentTraceRows = useMemo(() => {
    const multiplier = recentTraceSort.direction === "asc" ? 1 : -1;
    return apiTraceLogEntries
      .slice()
      .sort((left, right) => {
        if (recentTraceSort.key === "purpose") {
          return formatPerformancePurpose(left.payload?.purpose)
            .localeCompare(
              formatPerformancePurpose(right.payload?.purpose),
              activeLanguage,
            ) * multiplier;
        }
        if (recentTraceSort.key === "status") {
          return ((Number(left.payload?.status ?? 0)) - Number(right.payload?.status ?? 0)) * multiplier;
        }
        if (recentTraceSort.key === "durationMs") {
          return ((Number(left.payload?.durationMs ?? 0)) - Number(right.payload?.durationMs ?? 0)) * multiplier;
        }
        return (left.timestamp - right.timestamp) * multiplier;
      })
      .slice(0, 40);
  }, [apiTraceLogEntries, formatPerformancePurpose, recentTraceSort, activeLanguage]);
  const serverUrlMissing = loaded && settings.serverUrl.trim().length === 0;
  const serverUrlFieldError = saveError === text.invalidServerUrl
    ? text.invalidServerUrl
    : (serverUrlMissing ? t("options.serverUrlRequiredHint") : null);

  const persistDraft = async (): Promise<boolean> => {
    if (!loaded) return false;
    const normalizedServerUrl = normaliseServerUrl(settings.serverUrl);
    if (!normalizedServerUrl) {
      setSaveError(text.invalidServerUrl);
      return false;
    }

    const isFirstSave = !initialServerUrl;
    setSavedNotice(false);
    setSaveError(null);
    try {
      const requestedOrigin = originToPermissionPattern(normalizedServerUrl);
      if (!requestedOrigin) {
        setSaveError(text.invalidServerUrl);
        return false;
      }

      const granted = await chrome.permissions.request({ origins: [requestedOrigin] });
      if (!granted) {
        setSaveError(text.permissionDenied);
        return false;
      }

      const previousOrigin = originToPermissionPattern(initialServerUrl);
      await saveDeckSettings({
        ...settings,
        serverUrl: normalizedServerUrl,
        healthCheckPath: normaliseHealthCheckPath(settings.healthCheckPath),
      }, normalizedServerUrl, activeProfileId);
      if (savedSettings.persistMentionCache && !settings.persistMentionCache) {
        // Privacy opt-out must work even when no authenticated Deck is open.
        const cleared = await chrome.runtime.sendMessage({ type: MENTION_CACHE_STORAGE_MESSAGE, operation: "clear", persist: true });
        if (!cleared?.success) throw new Error("Could not remove the persistent mention cache");
      }
      if (previousOrigin && previousOrigin !== requestedOrigin) {
        await chrome.permissions.remove({ origins: [previousOrigin] }).catch(() => undefined);
      }
      await chrome.runtime.sendMessage({ type: "mattermost-deck:sync-content-script" }).catch(() => undefined);
      acceptSettings(await loadDeckSettings(normalizedServerUrl));
      setInitialServerUrl(normalizedServerUrl);
      await refreshProfiles(normalizedServerUrl);
      setSavedNotice(true);
      if (isFirstSave) setShowInstallBanner(true);
      window.setTimeout(() => setSavedNotice(false), 2500);
      return true;
    } catch (error) {
      setSaveError(text.saveFailed);
      return false;
    }
  };

  const handleSave = () => hasUnsavedChanges ? runOperation(persistDraft) : Promise.resolve(false);
  const showSaveFooter = !READ_ONLY_PANELS.has(activePanel) || hasUnsavedChanges;

  const navItems: { id: ActivePanel; icon: React.JSX.Element; label: string; group: "general" | "management" }[] = [
    { id: "appearance", icon: <NavIconAppearance />, label: text.appearanceTitle, group: "general" },
    { id: "behavior", icon: <NavIconBehavior />, label: text.behaviorTitle, group: "general" },
    { id: "conn", icon: <NavIconConn />, label: text.connTitle, group: "general" },
    { id: "realtime", icon: <NavIconRealtime />, label: text.realtimeTitle, group: "general" },
    { id: "guide", icon: <NavIconGuide />, label: text.guideTitle, group: "general" },
    { id: "profiles", icon: <NavIconProfiles />, label: text.profilesTitle, group: "management" },
    { id: "performance", icon: <NavIconPerformance />, label: text.performanceTitle, group: "management" },
    { id: "security", icon: <NavIconSecurity />, label: text.securityTitle, group: "management" },
  ];
  const activeProfile = profiles.find((profile) => profile.id === activeProfileId) ?? null;
  // Profile actions belong to the last saved connection. An edited Server URL
  // has not passed host-permission approval yet and must not silently become a
  // profile origin before the user saves the connection.
  const targetProfileOrigin = normaliseServerUrl(
    activeProfile?.origin || profileOrigin || initialServerUrl,
  );
  const canDeleteProfile = activeProfile !== null && profiles.length > 1;
  const profileOptions = useMemo<CustomSelectOption[]>(
    () => profiles.map((profile) => ({
      value: profile.id,
      label: formatProfileName(profile),
    })),
    [formatProfileName, profiles],
  );

  const switchToProfile = async (profile: DeckProfileSummary) => {
    const previousId = activeProfileId;
    await switchDeckProfile(profile.id);
    try {
      const next = await loadDeckSettings(profile.origin);
      await refreshProfiles(profile.origin);
      acceptSettings(next);
      setInitialServerUrl(next.serverUrl);
      setSavedNotice(false);
    } catch (error) {
      if (previousId) await switchDeckProfile(previousId);
      throw error;
    }
  };
  const handleSwitchProfile = async (profileId: string) => {
    if (operationRef.current || appearance.isBlocked() || profileId === activeProfileId) return;
    const profile = profiles.find((candidate) => candidate.id === profileId);
    if (!profile || !targetProfileOrigin) return;
    if (hasUnsavedChanges) {
      switchTriggerRef.current = document.querySelector<HTMLElement>('[aria-labelledby="current-profile-label"]');
      setSaveError(null);
      setPendingProfile(profile);
      return;
    }
    await runOperation(() => switchToProfile(profile));
  };
  const resolveProfileSwitch = async (save: boolean) => {
    const target = pendingProfile;
    if (!target) return;
    const completed = await runOperation(async () => {
      if (save && !(await persistDraft())) return false;
      await switchToProfile(target);
      return true;
    });
    if (completed) closeSwitchDialog();
  };

  const handleCreateProfile = async () => {
    if (!targetProfileOrigin) {
      setSaveError(text.profilesCreateNeedsServerUrl);
      return;
    }

    const name = newProfileName.trim();
    if (!name) {
      return;
    }

    const profile = await createDeckProfile(name, targetProfileOrigin);
    await switchDeckProfile(profile.id);
    await saveDeckSettings({
      ...settings,
      serverUrl: initialServerUrl,
      healthCheckPath: normaliseHealthCheckPath(settings.healthCheckPath),
    }, targetProfileOrigin);
    const next = await loadDeckSettings(targetProfileOrigin);
    acceptSettings(next);
    setInitialServerUrl(next.serverUrl);
    setNewProfileName("");
    await refreshProfiles(targetProfileOrigin);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleRenameProfile = async () => {
    if (!activeProfile) {
      return;
    }

    const name = renameProfileName.trim();
    if (!name) {
      return;
    }

    await renameDeckProfile(activeProfile.id, name);
    await refreshProfiles(targetProfileOrigin);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleDuplicateProfile = async () => {
    if (!activeProfile || !targetProfileOrigin) {
      return;
    }

    const duplicate = await duplicateDeckProfile(
      activeProfile.id,
      `${formatProfileName(activeProfile)} ${text.profilesCopySuffix}`,
    );
    if (!duplicate) {
      return;
    }

    await switchDeckProfile(duplicate.id);
    await saveDeckSettings({
      ...settings,
      serverUrl: initialServerUrl,
      healthCheckPath: normaliseHealthCheckPath(settings.healthCheckPath),
    }, targetProfileOrigin);
    const next = await loadDeckSettings(targetProfileOrigin);
    acceptSettings(next);
    setInitialServerUrl(next.serverUrl);
    await refreshProfiles(targetProfileOrigin);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleDeleteProfile = async () => {
    if (!activeProfile || !canDeleteProfile) {
      return;
    }

    const confirmed = window.confirm(t("options.profilesDeleteConfirm", {
      name: formatProfileName(activeProfile),
    }));
    if (!confirmed) {
      return;
    }

    const result = await deleteDeckProfile(activeProfile.id);
    if (!result.deleted) {
      setSaveError(text.profilesDeleteLastError);
      return;
    }

    if (result.nextActiveProfileId) {
      await switchDeckProfile(result.nextActiveProfileId);
    }
    const next = await loadDeckSettings(targetProfileOrigin);
    acceptSettings(next);
    setInitialServerUrl(next.serverUrl);
    await refreshProfiles(targetProfileOrigin);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleExportTraceJsonl = async () => {
    setTraceExportError(false);
    const all: TraceLogEntry[] = [];
    try {
      const from = Date.now() - 24 * 60 * 60_000;
      const to = Date.now() + 1;
      const initial = await chrome.runtime.sendMessage({ type: TRACE_STORAGE_MESSAGE, operation: "get" }) as { success?: boolean; generation?: string } | undefined;
      if (!initial?.success || typeof initial.generation !== "string") throw new Error("Trace export snapshot unavailable");
      const generation = initial.generation;
      let offset = 0;
      const seen = new Set<string>();
      let pages = 0;
      let hasMore = true;
      while (pages < 100 && hasMore) {
        const response = await chrome.runtime.sendMessage({ type: TRACE_STORAGE_MESSAGE, operation: "query", from, to, offset, limit: 100 }) as { success?: boolean; generation?: string; entries?: TraceLogEntry[]; hasMore?: boolean } | undefined;
        if (!response?.success || !Array.isArray(response.entries)) throw new Error("Trace export query failed");
        if (response.generation !== generation) throw new Error("Trace generation changed during export");
        for (const entry of response.entries) {
          const key = entry.id ?? `${entry.timestamp}:${entry.source}:${entry.event}`;
          if (!seen.has(key)) { seen.add(key); all.push(entry); }
        }
        pages++;
        hasMore = Boolean(response.hasMore) && response.entries.length > 0;
        offset += response.entries.length;
      }
      if (hasMore) throw new Error("Trace export exceeded the retained-log page bound");
    } catch {
      setTraceExportError(true);
      return;
    }
    const lines = all
      .slice()
      .reverse()
      .map((entry) =>
        JSON.stringify({
          ts: new Date(entry.timestamp).toISOString(),
          source: entry.source,
          level: entry.level,
          event: entry.event,
          ...(entry.payload ? { payload: entry.payload } : {}),
        }),
      );
    const blob = new Blob([lines.join("\n")], { type: "application/x-ndjson" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `mattermost-deck-trace-${Date.now()}.jsonl`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleClearTraceLog = async () => {
    setTraceClearPending(true);
    setTraceClearError(false);
    try {
      const response = await chrome.runtime.sendMessage({ type: TRACE_STORAGE_MESSAGE, operation: "clear" }) as { success?: boolean } | undefined;
      if (!response?.success) throw new Error("Trace clear failed");
    } catch {
      setTraceClearError(true);
    } finally {
      setTraceClearPending(false);
    }
  };

  const handleDismissReleaseNotice = () => {
    setReleaseNotice(null);
    void markReleaseNoticeSeen(version);
  };

  const handleInstallPwa = async () => {
    setInstallingPwa(true);
    setInstallPwaError(null);
    try {
      const response = await chrome.runtime.sendMessage({
        type: "mattermost-deck:install-pwa",
        url: settings.serverUrl,
      }) as { success?: boolean } | undefined;
      if (!response?.success) {
        setInstallPwaError(t("options.installPwaFailed"));
        return;
      }
      setShowInstallBanner(false);
    } catch {
      setInstallPwaError(t("options.installPwaFailed"));
    } finally {
      setInstallingPwa(false);
    }
  };
  const currentReleaseNotes = useMemo(() => {
    if (!releaseNotice) return null;
    if (releaseNotice.version === "1.6.1") {
      return {
        title: "v1.6.1",
        added: [t("options.releaseNote161Saved"), t("options.releaseNote161Markdown"), t("options.releaseNote161Tall")],
        changed: [t("options.releaseNote161Replies"), t("options.releaseNote161Narrow")],
        fixed: [t("options.releaseNote161Movement")],
      } satisfies ReleaseNotes;
    }
    if (releaseNotice.version === "1.6.0") {
      return {
        title: "v1.6.0",
        added: [t("options.releaseNote160Reactions"), t("options.releaseNote160Arrivals"),
          t("options.releaseNote160MergedWatch"), t("options.releaseNote160PostActions")],
        changed: [t("options.releaseNote160Reading"), t("options.releaseNote160Panes"), t("options.releaseNote160Diagnostics")],
        fixed: [],
      } satisfies ReleaseNotes;
    }
    if (releaseNotice.version === "1.5.0") {
      return {
        title: "v1.5.0",
        added: [t("options.releaseNote150Themes"), t("options.releaseNote150Start")],
        changed: [t("options.releaseNote150Mentions"), t("options.releaseNote150Controls")],
        fixed: [],
      } satisfies ReleaseNotes;
    }
    if (releaseNotice.version === "1.4.0") {
      return { title: "v1.4.0", added: [t("options.releaseNote140Settings")], changed: [t("options.releaseNote140Performance")], fixed: [t("options.releaseNote140Cache"), t("options.releaseNote140Mentions")] } satisfies ReleaseNotes;
    }
    if (releaseNotice.version === "1.2.1") {
      return { title: "v1.2.1", added: [], changed: [t("options.releaseNote121Settings"), t("options.releaseNote121Appearance"), t("options.releaseNote121Idle")], fixed: [t("options.releaseNote121Links")] };
    }
    if (releaseNotice.version === "1.2.0") {
      return {
        title: "v1.2.0",
        added: [t("options.releaseNote120Layout"), t("options.releaseNote120Titles"), t("options.releaseNote120Discover")],
        changed: [t("options.releaseNote120Tools")],
        fixed: [t("options.releaseNote120State")],
      } satisfies ReleaseNotes;
    }
    if (releaseNotice.version === "1.1.0") {
      return {
        title: "v1.1.0",
        added: [t("options.releaseNote110Favorites"), t("options.releaseNote110Search")],
        changed: [],
        fixed: [t("options.releaseNote110Typing")],
      } satisfies ReleaseNotes;
    }
    if (releaseNotice.version === "1.0.9") {
      return {
        title: "v1.0.9",
        added: [],
        changed: [t("options.releaseNote109Stability")],
        fixed: [
          t("options.releaseNote109Timeout"),
          t("options.releaseNote108FeedConsistency"),
          t("options.releaseNote108Safety"),
        ],
      } satisfies ReleaseNotes;
    }
    if (releaseNotice.version === "1.0.8") {
      return {
        title: "v1.0.8",
        added: [],
        changed: [],
        fixed: [
          t("options.releaseNote108FeedConsistency"),
          t("options.releaseNote108Safety"),
        ],
      } satisfies ReleaseNotes;
    }
    if (releaseNotice.version === "1.0.7") {
      return {
        title: "v1.0.7",
        added: [],
        changed: [],
        fixed: [
          t("options.releaseNote107StartupInjection"),
          t("options.releaseNote107MentionRefresh"),
        ],
      } satisfies ReleaseNotes;
    }
    if (releaseNotice.version === "1.0.6") {
      return {
        title: "v1.0.6",
        added: [
          t("options.releaseNote106Languages"),
        ],
        changed: [
          t("options.releaseNote106PluralForms"),
        ],
        fixed: [
          t("options.releaseNote106HeaderOverflow"),
        ],
      } satisfies ReleaseNotes;
    }
    if (releaseNotice.version === "1.0.5") {
      return {
        title: "v1.0.5",
        added: [],
        changed: [],
        fixed: [
          t("options.releaseNote105PostActivation"),
        ],
      } satisfies ReleaseNotes;
    }
    if (releaseNotice.version === "1.0.4") {
      return {
        title: "v1.0.4",
        added: [
          t("options.releaseNote104Compatibility"),
          t("options.releaseNote104StoreGate"),
        ],
        changed: [
          t("options.releaseNote104BoundedMentions"),
          t("options.releaseNote104Realtime"),
        ],
        fixed: [
          t("options.releaseNote104Runtime"),
          t("options.releaseNote104Accessibility"),
        ],
      } satisfies ReleaseNotes;
    }
    if (releaseNotice.version === "1.0.3") {
      return {
        title: "v1.0.3",
        added: [
          t("options.releaseNote103Soak"),
        ],
        changed: [
          t("options.releaseNote103RhsSizing"),
          t("options.releaseNote103ManualResize"),
        ],
        fixed: [
          t("options.releaseNote103Observation"),
          t("options.releaseNote103Runtime"),
        ],
      } satisfies ReleaseNotes;
    }
    if (releaseNotice.version === "1.0.2") {
      return {
        title: "v1.0.2",
        added: [
          t("options.releaseNote102ThreadLayout"),
        ],
        changed: [
          t("options.releaseNote102Navigation"),
          t("options.releaseNote102Compatibility"),
          t("options.releaseNote102TeamScope"),
        ],
        fixed: [
          t("options.releaseNote102ReadMarkers"),
          t("options.releaseNote102Permissions"),
        ],
      } satisfies ReleaseNotes;
    }
    if (releaseNotice.version === "1.0.0") {
      return {
        title: "v1.0.0",
        added: [
          t("options.releaseNote100Website"),
          t("options.releaseNote100E2E"),
        ],
        changed: [
          t("options.releaseNote100MentionCoverage"),
          t("options.releaseNote100ThreadSemantics"),
          t("options.releaseNote100Responsive"),
          t("options.releaseNote100Reliability"),
        ],
        fixed: [
          t("options.releaseNote100EditDelete"),
        ],
      } satisfies ReleaseNotes;
    }
    if (releaseNotice.version === "0.2.6") {
      return {
        title: "v0.2.6",
        added: [],
        changed: [
          t("options.releaseNote026Https"),
          t("options.releaseNote026VariableHeight"),
          t("options.releaseNote026Responsive"),
        ],
        fixed: [
          t("options.releaseNote026Subpaths"),
          t("options.releaseNote026Profiles"),
          t("options.releaseNote026WebSocket"),
          t("options.releaseNote026StaleState"),
          t("options.releaseNote026Pwa"),
        ],
      } satisfies ReleaseNotes;
    }
    if (releaseNotice.version === "0.2.5") {
      return {
        title: "v0.2.5",
        added: [],
        changed: [],
        fixed: [t("options.releaseNote025OpenTabs")],
      } satisfies ReleaseNotes;
    }
    return RELEASE_NOTES_BY_VERSION[releaseNotice.version] ?? null;
  }, [releaseNotice, t]);

  return (
    <div className="options-app" data-loaded={loaded}>

      {/* Topbar */}
      <header className="options-topbar">
        <div className="options-topbar-brand">
          <img src="assets/icons/icon-48.png" alt="" width="28" height="28" />
          <h1>{text.title}</h1>
          <span className="options-version">{text.version} {version}</span>
        </div>
        <div className="options-editing-target" aria-label={t("options.editingTarget")}>
          <span>{t("options.editingTarget")}</span>
          <strong data-deck-tooltip={initialServerUrl}>{initialServerUrl || t("options.noServerConfigured")}</strong>
          <span>{activeProfile ? formatProfileName(activeProfile) : text.profilesDefaultName}</span>
        </div>
        <div className="options-topbar-actions">
          <button type="button" className="options-language-shortcut" data-testid="language-shortcut"
            aria-label="Language" onClick={() => { setJumpToLanguage(true); setActivePanel("appearance"); }}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
              <circle cx="12" cy="12" r="9" /><ellipse cx="12" cy="12" rx="4" ry="9" /><path d="M3 12h18" />
            </svg>
            <span>{bilingualLanguageLabel(text.languageLabel, "Language")}</span>
          </button>
          <SettingsThemeControl language={activeLanguage} />
        </div>
      </header>

      {loadError && (
        <div role="alert" className="options-status options-status--error" data-testid="options-load-error">
          <p>{activeLanguage === "ja"
            ? "設定を読み込めませんでした。再試行してください。"
            : "Settings could not be loaded. Please try again."}</p>
          <button type="button" className="options-button" onClick={() => setLoadAttempt(attempt => attempt + 1)}>
            {activeLanguage === "ja" ? "再試行" : "Retry"}
          </button>
        </div>
      )}

      {/* Body */}
      <div className="options-body">

        {/* Sidebar */}
        <nav className="options-sidebar" inert={saving}>
          <div className="options-sidebar-nav">
            {(["general", "management"] as const).map((group) => (
              <section key={group} className="options-nav-group" aria-label={t(group === "general" ? "options.generalGroup" : "options.managementGroup")}>
                <h2>{t(group === "general" ? "options.generalGroup" : "options.managementGroup")}</h2>
            {navItems.filter((item) => item.group === group).map(({ id, icon, label }) => (
              <button
                key={id}
                type="button"
                data-testid={`options-nav-${id}`}
                className={`options-nav-item${activePanel === id ? " active" : ""}`}
                onClick={() => setActivePanel(id)}
                aria-label={label}
                // A narrow window hides the label, leaving only the icon. The
                // tooltip is the sighted equivalent of the accessible name.
                data-deck-tooltip={label}
                aria-current={activePanel === id ? "page" : undefined}
              >
                <span className="options-nav-icon">{icon}</span>
                <span>{label}</span>
              </button>
            ))}
              </section>
            ))}
          </div>
          <div className="options-sidebar-footer">
            <button
              type="button"
              className="options-sidebar-open-btn"
              disabled={!settings.serverUrl}
              onClick={() => {
                if (settings.serverUrl) {
                  void chrome.tabs.create({ url: settings.serverUrl });
                }
              }}
            >
              {text.openMattermost}
            </button>
            <StoreReviewCard title={text.storeReviewTitle} description={text.storeReviewDescription} label={text.storeReviewLink} />
            {STORE_URL && (
              <a href={STORE_URL} target="_blank" rel="noreferrer">{text.storeLink}</a>
            )}
            <a href={PRODUCT_SITE_URL} target="_blank" rel="noopener noreferrer">{text.officialWebsite}</a>
            <a href={PRIVACY_URL} target="_blank" rel="noreferrer">{text.privacyPolicy}</a>
            <a href={TERMS_URL} target="_blank" rel="noreferrer">{text.termsOfUse}</a>
            <a href={REPO_URL} target="_blank" rel="noreferrer">{text.github}</a>
            <span className="options-sidebar-copyright">(c) {COPYRIGHT_YEAR} {AUTHOR_NAME}</span>
          </div>
        </nav>

        {/* Content */}
        <main className="options-content" aria-busy={saving || (!loaded && !loadError)}>
          <div className="options-panel-scroll" inert={saving || !loaded}>

          {(releaseNotice || showInstallBanner) && (
            <div className="options-banner-stack">
              {releaseNotice && (
                <div className="options-callout options-release-banner" role="note">
                  <div className="options-release-banner-body">
                    <strong>
                      {t("options.releaseNotesTitle", {
                        defaultValue: "Updated to v{{version}}",
                        version: releaseNotice.version,
                      })}
                    </strong>
                    <p>
                      {releaseNotice.previousVersion
                        ? t("options.releaseNotesFromBody", {
                          defaultValue: "Updated from v{{previousVersion}} to v{{version}}. Review the latest changes before adjusting your settings.",
                          previousVersion: releaseNotice.previousVersion,
                          version: releaseNotice.version,
                        })
                        : t("options.releaseNotesBody", {
                          defaultValue: "Review the latest changes before adjusting your settings.",
                          version: releaseNotice.version,
                        })}
                    </p>
                  </div>
                  <div className="options-release-banner-actions">
                    <a className="options-button options-button--ghost" href={CHANGELOG_URL} target="_blank" rel="noreferrer">
                      {text.releaseNotesOpen}
                    </a>
                    {currentReleaseNotes ? (
                      <button
                        ref={releaseNotesTriggerRef}
                        type="button"
                        className="options-button options-button--ghost"
                        onClick={() => setShowReleaseNotesModal(true)}
                      >
                        {text.releaseNotesView}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="options-button options-button--ghost"
                      onClick={handleDismissReleaseNotice}
                    >
                      {text.releaseNotesDismiss}
                    </button>
                  </div>
                </div>
              )}

              {/* Install PWA banner */}
              {showInstallBanner && (
                <div ref={installBannerRef} className="options-install-banner" aria-busy={installingPwa}>
                  <div className="options-install-banner-body">
                    <strong>
                      {t("options.installPwaTitle")}
                    </strong>
                    <p>
                      {t("options.installPwaDesc")}
                    </p>
                    {installPwaError ? (
                      <p className="options-install-banner-error" role="alert">
                        {installPwaError}
                      </p>
                    ) : null}
                  </div>
                  <div className="options-install-banner-actions">
                    <button
                      type="button"
                      className="options-button"
                      disabled={installingPwa}
                      onClick={() => { void handleInstallPwa(); }}
                    >
                      {installingPwa ? t("options.installPwaInstalling") : t("options.installPwaInstall")}
                    </button>
                    <button
                      type="button"
                      className="options-button options-button--ghost"
                      disabled={installingPwa}
                      onClick={() => {
                        setInstallPwaError(null);
                        setShowInstallBanner(false);
                      }}
                    >
                      {t("options.installPwaLater")}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Panel: Guide */}
          {activePanel === "guide" && (
            <div className="options-panel">
              <div className="options-panel-header">
                <div className="options-panel-header-copy">
                  <h2>{text.guideTitle}</h2>
                  <p>
                    {t("options.guideDesc")}
                  </p>
                </div>
                <a
                  className="options-button options-button--ghost options-website-link"
                  href={PRODUCT_SITE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <span>{text.websiteCta}</span>
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M7 17 17 7" />
                    <path d="M7 7h10v10" />
                  </svg>
                </a>
              </div>

              {/* Browser layout diagram */}
              <div className="options-guide-diagram">
                <svg viewBox="0 0 680 260" width="100%" xmlns="http://www.w3.org/2000/svg" role="img" aria-label={t("options.guideLayoutAlt")}>
                  {/* browser chrome */}
                  <rect width="680" height="260" fill="#0b1322" />
                  <rect width="680" height="32" fill="#111d2e" />
                  {/* tab bar dots */}
                  <circle cx="18" cy="16" r="5" fill="#ff5f57" />
                  <circle cx="36" cy="16" r="5" fill="#febc2e" />
                  <circle cx="54" cy="16" r="5" fill="#28c840" />
                  {/* address bar */}
                  <rect x="80" y="8" width="280" height="16" rx="4" fill="#1a2842" />
                  <text x="220" y="20" textAnchor="middle" fill="#8facd5" fontSize="10" fontFamily="monospace">https://mattermost.example.com</text>
                  {/* Mattermost main area */}
                  <rect x="0" y="32" width="400" height="228" fill="#16202c" />
                  {/* MM sidebar */}
                  <rect x="0" y="32" width="60" height="228" fill="#0e1924" />
                  {/* MM channel list */}
                  <rect x="60" y="32" width="120" height="228" fill="#131e2b" />
                  <rect x="72" y="48" width="88" height="8" rx="3" fill="#1f2e3f" />
                  <rect x="72" y="62" width="68" height="8" rx="3" fill="#1f3a5c" />
                  <rect x="72" y="76" width="72" height="8" rx="3" fill="#1f2e3f" />
                  <rect x="72" y="90" width="60" height="8" rx="3" fill="#1f2e3f" />
                  {/* MM main content */}
                  <rect x="180" y="32" width="220" height="228" fill="#16202c" />
                  {/* posts */}
                  <rect x="196" y="56" width="180" height="10" rx="3" fill="#1f2e3f" />
                  <rect x="196" y="72" width="140" height="8" rx="3" fill="#1c2a3a" />
                  <rect x="196" y="100" width="180" height="10" rx="3" fill="#1f2e3f" />
                  <rect x="196" y="116" width="100" height="8" rx="3" fill="#1c2a3a" />
                  <rect x="196" y="144" width="180" height="10" rx="3" fill="#1f2e3f" />
                  <rect x="196" y="160" width="160" height="8" rx="3" fill="#1c2a3a" />
                  {/* Deck rail */}
                  <rect x="400" y="32" width="280" height="228" fill="#0f1a2b" />
                  {/* deck header */}
                  <rect x="400" y="32" width="280" height="36" fill="#0b1322" />
                  <text x="416" y="55" fill="#7bb2ff" fontSize="12" fontWeight="600" fontFamily="sans-serif">{text.guideDiagramTitle}</text>
                  {/* column dividers */}
                  <line x1="540" y1="68" x2="540" y2="260" stroke="#1a2a3f" strokeWidth="1" />
                  {/* column 1 header */}
                  <rect x="404" y="72" width="128" height="22" rx="4" fill="#1a2842" />
                  <text x="468" y="87" textAnchor="middle" fill="#2f6fed" fontSize="10" fontFamily="sans-serif">{text.guideDiagramMentions}</text>
                  {/* column 1 cards */}
                  <rect x="404" y="100" width="128" height="36" rx="4" fill="#162030" />
                  <rect x="410" y="106" width="80" height="7" rx="2" fill="#1f2e42" />
                  <rect x="410" y="118" width="60" height="6" rx="2" fill="#1a2838" />
                  <rect x="404" y="142" width="128" height="36" rx="4" fill="#162030" />
                  <rect x="410" y="148" width="90" height="7" rx="2" fill="#1f2e42" />
                  <rect x="410" y="160" width="50" height="6" rx="2" fill="#1a2838" />
                  <rect x="404" y="184" width="128" height="36" rx="4" fill="#162030" />
                  <rect x="410" y="190" width="70" height="7" rx="2" fill="#1f2e42" />
                  <rect x="410" y="202" width="80" height="6" rx="2" fill="#1a2838" />
                  {/* column 2 header */}
                  <rect x="544" y="72" width="128" height="22" rx="4" fill="#1a2842" />
                  <text x="608" y="87" textAnchor="middle" fill="#8b5cf6" fontSize="10" fontFamily="sans-serif">{text.guideDiagramDm}</text>
                  {/* column 2 cards */}
                  <rect x="544" y="100" width="128" height="36" rx="4" fill="#162030" />
                  <rect x="550" y="106" width="70" height="7" rx="2" fill="#1f2e42" />
                  <rect x="550" y="118" width="90" height="6" rx="2" fill="#1a2838" />
                  <rect x="544" y="142" width="128" height="36" rx="4" fill="#162030" />
                  <rect x="550" y="148" width="100" height="7" rx="2" fill="#1f2e42" />
                  <rect x="550" y="160" width="60" height="6" rx="2" fill="#1a2838" />
                  {/* label arrow */}
                  <text x="414" y="250" fill="#496583" fontSize="9" fontFamily="sans-serif">{text.guideDiagramMattermost}</text>
                  <text x="544" y="250" fill="#7bb2ff" fontSize="9" fontFamily="sans-serif">{text.guideDiagramDeck}</text>
                  <line x1="400" y1="244" x2="400" y2="236" stroke="#496583" strokeWidth="1" />
                </svg>
              </div>

              {/* Setup steps */}
              <div className="options-subsection">
                <span className="options-subsection-label">
                  {t("options.guideSetupLabel")}
                </span>
                <div className="options-steps">
                  <div className="options-step">
                    <div className="options-step-num">1</div>
                    <div className="options-step-content">
                      <div className="options-step-title">
                        {t("options.guideStep1Title")}
                      </div>
                      <div className="options-step-desc">
                        {t("options.guideStep1Desc")}
                      </div>
                    </div>
                  </div>
                  <div className="options-step">
                    <div className="options-step-num">2</div>
                    <div className="options-step-content">
                      <div className="options-step-title">
                        {t("options.guideStep2Title")}
                      </div>
                      <div className="options-step-desc">
                        {t("options.guideStep2Desc")}
                      </div>
                    </div>
                  </div>
                  <div className="options-step">
                    <div className="options-step-num">3</div>
                    <div className="options-step-content">
                      <div className="options-step-title">
                        {t("options.guideStep3Title")}
                      </div>
                      <div className="options-step-desc">
                        {t("options.guideStep3Desc")}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="options-divider" />

              {/* Column types */}
              <div className="options-subsection">
                <span className="options-subsection-label">
                  {t("options.guidePaneTypesLabel")}
                </span>
                <div className="options-col-types">
                  {[
                    { key: "mentions",     color: "#2f6fed", name: t("options.paneTypeMentions"),     desc: t("options.paneTypeMentionsDesc") },
                    { key: "channelWatch", color: "#1f9d7a", name: t("options.paneTypeChannelWatch"), desc: t("options.paneTypeChannelWatchDesc") },
                    { key: "dmWatch",      color: "#8b5cf6", name: t("options.paneTypeDmWatch"),      desc: t("options.paneTypeDmWatchDesc") },
                    { key: "keywordWatch", color: "#d97706", name: t("options.paneTypeKeywordWatch"), desc: t("options.paneTypeKeywordWatchDesc") },
                    { key: "search",       color: "#0891b2", name: t("options.paneTypeSearch"),       desc: t("options.paneTypeSearchDesc") },
                    { key: "saved",        color: "#c2410c", name: t("options.paneTypeSaved"),        desc: t("options.paneTypeSavedDesc") },
                  ].map(({ key, color, name, desc }) => (
                    <div key={key} className="options-col-type">
                      <div className="options-col-type-header">
                        <div className="options-col-dot" style={{ background: color }} />
                        <span className="options-col-type-name">{name}</span>
                      </div>
                      <div className="options-col-type-desc">{desc}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Panel: Connection */}
          {activePanel === "conn" && (
            <div className="options-panel">
              <div className="options-panel-header">
                <h2>{text.connTitle}</h2>
                <p>{text.connDesc}</p>
              </div>

              {loaded && !initialServerUrl && (
                <div className="options-setup-banner">
                  <span>⚠️</span>
                  <p>
                    {t("options.setupWarning")}
                  </p>
                </div>
              )}

              <p className="options-required-note" data-testid="options-required-note">
                <span className="options-required-marker" aria-hidden="true">*</span> {t("options.requiredFieldsNote")}
              </p>
              <div className="options-grid options-grid--target">
                <label className="options-field">
                  <span className="options-label options-label--required">
                    <span>{text.serverUrlLabel}</span>
                    <span className="options-required-marker" data-testid="server-url-required-marker" aria-hidden="true">*</span>
                  </span>
                  <input
                    id="mattermost-server-url"
                    required
                    aria-required="true"
                    className={`options-input${serverUrlFieldError ? " options-input--required-missing" : ""}`}
                    type="url"
                    placeholder={text.serverUrlPlaceholder}
                    value={settings.serverUrl}
                    aria-invalid={Boolean(serverUrlFieldError)}
                    aria-describedby={serverUrlFieldError ? "mattermost-server-url-error" : undefined}
                    onChange={(e) => {
                      setSettings((s) => changeDeckServerUrl(s, savedSettings, e.target.value));
                      setShowPat(false);
                      if (saveError) {
                        setSaveError(null);
                      }
                    }}
                    autoComplete="off"
                    spellCheck={false}
                  />
                  {serverUrlFieldError && (
                    <span id="mattermost-server-url-error" className="options-required-hint">
                      {serverUrlFieldError}
                    </span>
                  )}
                </label>
                <div className="options-field">
                  <span id="mattermost-team-label" className="options-label">{text.teamSlugLabel}</span>
                  <input
                    className="options-input options-team-input"
                    type="text"
                    aria-labelledby="mattermost-team-label"
                    aria-describedby="mattermost-team-hint"
                    placeholder={text.teamSlugPlaceholder}
                    value={settings.teamSlug}
                    onChange={(e) => setSettings((s) => ({ ...s, teamSlug: e.target.value }))}
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <span id="mattermost-team-hint" className="options-hint">{text.teamSlugHint}</span>
                  <details className="options-connection-advanced options-team-help">
                    <summary>{activeLanguage === "ja" ? "チームを指定する方法" : "How to choose one team"}</summary>
                    <p className="options-copy">{t("options.teamSlugAdvancedHint")}</p>
                  </details>
                </div>
              </div>

              <div className="options-callout" role="note">
                <strong>
                  {t("options.firstSavePermTitle")}
                </strong>
                <p>
                  {t("options.firstSavePermDesc")}
                </p>
              </div>

              <details className="options-connection-advanced">
                <summary>{text.advanced}</summary>
                <div className="options-subsection">
                  <p className="options-copy">{t("options.connectionAdvancedHint")}</p>
                  <div className="options-grid">
                    <label className="options-field">
                      <span className="options-label">{text.routeKindsLabel}</span>
                      <input
                        className="options-input"
                        type="text"
                        value={settings.allowedRouteKinds}
                        onChange={(e) => setSettings((s) => ({ ...s, allowedRouteKinds: e.target.value }))}
                        autoComplete="off"
                        spellCheck={false}
                      />
                      <span className="options-hint">{text.routeKindsHint}</span>
                    </label>
                    <label className="options-field">
                      <span className="options-label">{text.healthCheckLabel}</span>
                      <input
                        className="options-input"
                        type="text"
                        value={settings.healthCheckPath}
                        onChange={(e) => setSettings((s) => ({ ...s, healthCheckPath: e.target.value }))}
                        autoComplete="off"
                        spellCheck={false}
                      />
                      <span className="options-hint">{text.healthCheckHint}</span>
                    </label>
                  </div>
                </div>
              </details>
            </div>
          )}

          {/* Panel: Profiles */}
          {activePanel === "profiles" && (
            <div className="options-panel">
              <div className="options-panel-header">
                <h2>{text.profilesTitle}</h2>
                <p>{text.profilesDesc}</p>
              </div>

              <div className="options-callout" role="note">
                <strong>{text.profilesRecommendedTitle}</strong>
                <p>
                  {text.profilesRecommendedBody}
                </p>
              </div>

              <div className="options-subsection">
                <span className="options-subsection-label">{text.profilesHowItWorksLabel}</span>
                <div className="options-stack">
                  <p className="options-copy">{text.profilesHowItWorksBody1}</p>
                  <p className="options-copy">{text.profilesHowItWorksBody2}</p>
                </div>
              </div>

              <div className="options-subsection">
                <span className="options-subsection-label">{text.profilesSectionLabel}</span>
                <div className="options-grid">
                  <div className="options-field">
                    <span id="current-profile-label" className="options-label">{text.currentProfileLabel}</span>
                    <CustomSelect
                      options={profileOptions}
                      value={activeProfileId}
                      placeholder={text.currentProfilePlaceholder}
                      allowClear={false}
                      ariaLabelledBy="current-profile-label"
                      ariaDescribedBy="current-profile-hint"
                      onChange={(value) => void handleSwitchProfile(value)}
                      disabled={profiles.length === 0}
                    />
                    <span id="current-profile-hint" className="options-hint">
                      {targetProfileOrigin
                        ? t("options.profilesForOrigin", { origin: targetProfileOrigin })
                        : text.profilesNeedsConnection}
                    </span>
                  </div>
                  <div className="options-field">
                    <span id="create-profile-label" className="options-label">{text.createProfileLabel}</span>
                    <div className="options-inline">
                      <input
                        className="options-input"
                        type="text"
                        value={newProfileName}
                        aria-labelledby="create-profile-label"
                        aria-describedby="create-profile-hint"
                        onChange={(e) => setNewProfileName(e.target.value)}
                        placeholder={text.createProfilePlaceholder}
                        autoComplete="off"
                        spellCheck={false}
                      />
                      <button
                        type="button"
                        className="options-button"
                        onClick={() => void runOperation(handleCreateProfile)}
                        disabled={!newProfileName.trim()}
                      >
                        {text.createProfileButton}
                      </button>
                    </div>
                    <span id="create-profile-hint" className="options-hint">{text.createProfileHint}</span>
                  </div>
                  <div className="options-field">
                    <span id="manage-profile-label" className="options-label">{text.manageCurrentProfileLabel}</span>
                    <div className="options-inline">
                      <input
                        className="options-input"
                        type="text"
                        value={renameProfileName}
                        aria-labelledby="manage-profile-label"
                        aria-describedby="manage-profile-hint"
                        onChange={(e) => setRenameProfileName(e.target.value)}
                        placeholder={text.renameCurrentProfilePlaceholder}
                        autoComplete="off"
                        spellCheck={false}
                        disabled={!activeProfile}
                      />
                      <button
                        type="button"
                        className="options-button options-button--ghost"
                        onClick={() => void runOperation(handleRenameProfile)}
                        disabled={
                          !activeProfile ||
                          !renameProfileName.trim() ||
                          renameProfileName.trim() === formatProfileName(activeProfile)
                        }
                      >
                        {text.renameProfileButton}
                      </button>
                    </div>
                    <div className="options-inline">
                      <button
                        type="button"
                        className="options-button options-button--ghost"
                        onClick={() => void runOperation(handleDuplicateProfile)}
                        disabled={!activeProfile}
                      >
                        {text.duplicateProfileButton}
                      </button>
                      <button
                        type="button"
                        className="options-button options-button--ghost"
                        onClick={() => void runOperation(handleDeleteProfile)}
                        disabled={!canDeleteProfile}
                      >
                        {text.deleteProfileButton}
                      </button>
                    </div>
                    <span id="manage-profile-hint" className="options-hint">{text.deleteProfileHint}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Panel: Realtime */}
          {activePanel === "realtime" && (() => {
            const savedRealtimeMode = savedSettings.wsPat.trim().length > 0;
            return (
            <div className="options-panel">
              <div className="options-panel-header">
                <h2>{text.realtimeTitle}</h2>
                <p>{text.realtimeDesc}</p>
              </div>

              <div className="options-callout options-method-status" role="status">
                <span>{t("options.currentUpdateMethod")}</span>
                <strong>{savedSettings.wsPat.trim() ? t("options.realtimeModeTitle") : t("options.pollingModeTitle")}</strong>
                {!savedSettings.wsPat.trim() && <span>{savedSettings.pollingIntervalSeconds}s</span>}
              </div>
              <p className="options-hint">{t("options.updateDraftHint")}</p>
                <label className="options-field">
                  <span className="options-label">{text.pollingLabel}</span>
                  <input
                    className="options-input"
                    type="number"
                    min={MIN_POLLING_INTERVAL_SECONDS}
                    max={300}
                    step={1}
                    value={settings.pollingIntervalSeconds}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        pollingIntervalSeconds: normalisePollingIntervalSeconds(e.target.value),
                      }))
                    }
                  />
                  <span className="options-hint">{text.pollingHint}</span>
                </label>
              {/* Polling vs Realtime comparison. Neither card is a control, so
                  the emphasis has to follow the saved method rather than sit on
                  whichever option reads as the more advanced one. */}
              <div className="options-grid">
                <div className={`options-callout${savedRealtimeMode ? "" : " options-callout--current"}`} role="note">
                  <strong>
                    {t("options.pollingModeTitle")}
                  </strong>
                  <p>
                    {t("options.pollingModeDesc", { sec: settings.pollingIntervalSeconds })}
                  </p>
                </div>
                <div className={`options-callout${savedRealtimeMode ? " options-callout--current" : ""}`} role="note">
                  <strong>
                    {t("options.realtimeModeTitle")}
                  </strong>
                  <p>
                    {t("options.realtimeModeDesc")}
                  </p>
                </div>
              </div>

              <details className="options-connection-advanced options-realtime-details" open={tokenSettingsOpen}
                onToggle={(event) => setTokenSettingsOpen(event.currentTarget.open)}>
                <summary>{t("options.configureRealtime")}</summary>
                <div className="options-subsection">
              <div className="options-inline-links">
                <a href={PAT_ENABLE_URL} target="_blank" rel="noreferrer">{text.patEnableLink}</a>
                <a href={PAT_GUIDE_URL} target="_blank" rel="noreferrer">{text.patGuideLink}</a>
              </div>

              <div className="options-grid">
                <div className="options-field">
                  <span id="pat-label" className="options-label">{text.patLabel}</span>
                  <div className="options-inline">
                    <input
                      className="options-input"
                      type={showPat ? "text" : "password"}
                      placeholder={text.patPlaceholder}
                      value={settings.wsPat}
                      aria-labelledby="pat-label"
                      aria-describedby="pat-server-scope-hint pat-storage-hint"
                      disabled={!normaliseServerUrl(settings.serverUrl)}
                      onChange={(e) => setSettings((s) => ({ ...s, wsPat: e.target.value, wsPatServerUrl: normaliseServerUrl(s.serverUrl) }))}
                      autoComplete="off"
                      spellCheck={false}
                    />
                    <button
                      type="button"
                      className="options-button options-button--ghost"
                      onClick={() => setShowPat((v) => !v)}
                    >
                      {showPat ? text.hide : text.show}
                    </button>
                  </div>
                  <div className="options-choice-row" role="radiogroup" aria-label={text.patStorageLabel} aria-describedby="pat-storage-hint">
                    <label className="options-choice">
                      <input
                        type="radio"
                        name="pat-storage"
                        checked={!settings.persistPat}
                        onChange={() => setSettings((s) => ({ ...s, persistPat: false }))}
                      />
                      <span>{patStorageSessionLabel}</span>
                    </label>
                    <label className="options-choice">
                      <input
                        type="radio"
                        name="pat-storage"
                        checked={settings.persistPat}
                        onChange={() => setSettings((s) => ({ ...s, persistPat: true }))}
                      />
                      <span>{patStoragePersistentLabel}</span>
                    </label>
                  </div>
                  <span id="pat-server-scope-hint" className="options-hint">{t("options.patServerScopeHint")}</span>
                  <span id="pat-storage-hint" className="options-hint">{patStorageHint}</span>
                </div>

              </div>

              <div className="options-callout" role="note">
                <strong>{t("options.getPatTitle")}</strong>
                <p>{text.patHelp}</p>
              </div>
                </div>
              </details>
            </div>
            );
          })()}

          {/* Panel: Appearance */}
          {activePanel === "appearance" && (
            <div className="options-panel options-panel--appearance">
              <div className="options-panel-header">
                <h2>{text.appearanceTitle}</h2>
                <p>{text.appearanceDesc}</p>
              </div>

              <div className="options-appearance-body">
              <AppearancePreview settings={settings} columnType={previewColumnType}
                activeProfileId={activeProfileId} savedServerUrl={savedSettings.serverUrl} language={activeLanguage}
                draft={appearanceDirty} foldSample={previewFoldSample} onFoldSampleChange={setPreviewFoldSample} />
              <div className="options-appearance-controls">
              <section className="options-appearance-group" aria-labelledby="appearance-theme-group">
                <h3 id="appearance-theme-group">{t("options.appearanceThemeGroup")}</h3>
              <div className="options-grid options-appearance-theme-grid">
                <div className="options-field options-deck-theme">
                  <div className="options-appearance-field-heading">
                    <span id="theme-label" className="options-label">{text.themeLabel}</span>
                    <DefaultValue id="theme-default" value={text.themeMattermost} />
                  </div>
                  <CustomSelect
                    options={themeOptions}
                    value={settings.theme}
                    placeholder={text.themeMattermost}
                    allowClear={false}
                    ariaLabelledBy="theme-label"
                    ariaDescribedBy="theme-default deck-theme-hint"
                    onChange={(v) => appearance.commit({ theme: v as DeckTheme })}
                  />
                  <p className="options-hint" id="deck-theme-hint">{t("options.deckThemeHint")}</p>
                </div>
                <div className="options-field">
                  <div className="options-appearance-field-heading">
                    <span id="language-label" className="options-label">{bilingualLanguageLabel(text.languageLabel, "Language")}</span>
                    <DefaultValue id="language-default" value={t("options.languageSystem")} />
                  </div>
                  <CustomSelect
                    options={languageOptions}
                    value={settings.language}
                    placeholder={text.languageLabel}
                    allowClear={false}
                    ariaLabelledBy="language-label"
                    ariaDescribedBy="language-default"
                    onChange={(v) => appearance.commit({ language: normaliseDeckLanguagePreference(v) })}
                  />
                </div>
                <AppearanceRange id="appearance-font-size" label={text.fontScaleLabel}
                  min={MIN_FONT_SCALE_PERCENT} max={MAX_FONT_SCALE_PERCENT} unit="%"
                  value={settings.fontScalePercent} defaultValue={DEFAULT_SETTINGS.fontScalePercent}
                  onChange={value => previewAppearance({ fontScalePercent: normaliseFontScalePercent(value) })}
                  onCommit={value => appearance.commit({ fontScalePercent: normaliseFontScalePercent(value) })} />
              </div>
              </section>
              <section className="options-appearance-group" aria-labelledby="appearance-posts-group">
                <h3 id="appearance-posts-group">{t("options.appearancePostsGroup")}</h3>
              <div className="options-grid">
                <div className="options-field">
                  <div className="options-appearance-field-heading">
                    <span id="post-display-style-label" className="options-label">{t("options.postDisplayStyleLabel")}</span>
                    <DefaultValue id="post-display-style-default" value={t("options.postDisplayStyleMattermost")} />
                  </div>
                  <CustomSelect
                    options={[
                      { value: "mattermost", label: t("options.postDisplayStyleMattermost") },
                      { value: "standard", label: t("options.postDisplayStyleDeck") },
                      { value: "compact", label: t("options.postDisplayStyleCompact") },
                    ]}
                    value={settings.postDisplayStyle}
                    ariaLabelledBy="post-display-style-label"
                    ariaDescribedBy="post-display-style-default post-display-style-hint"
                    allowClear={false}
                    placeholder={t("options.postDisplayStyleMattermost")}
                    onChange={value => appearance.commit({ postDisplayStyle: resolvePostDisplayStyle(value, null, null, null) })}
                  />
                  <span id="post-display-style-hint" className="options-hint">{t("options.postDisplayStyleHint")}</span>
                </div>
                <AppearanceRange id="appearance-post-fold-lines" label={t("options.postFoldLineCountLabel")}
                  hint={t("options.postFoldLineCountHint")} min={MIN_POST_FOLD_LINES} max={MAX_POST_FOLD_LINES}
                  value={settings.postFoldLines} defaultValue={DEFAULT_SETTINGS.postFoldLines} unit="" numeric={false}
                  formatValue={(count) => t("options.postFoldLineCountValue", { count })}
                  onChange={(value) => {
                    setPreviewFoldSample(true);
                    previewAppearance({ postFoldLines: normalisePostFoldLines(value) });
                  }}
                  onCommit={value => {
                    setPreviewFoldSample(true);
                    appearance.commit({ postFoldLines: normalisePostFoldLines(value) });
                  }} />
                <AppearanceToggle id="post-reactions" label={t("options.showPostReactionsLabel")} hint={t("options.showPostReactionsHint")}
                  enabled={settings.showPostReactions} defaultEnabled={DEFAULT_SETTINGS.showPostReactions}
                  onChange={value => appearance.commit({ showPostReactions: value })} />
                <AppearanceToggle id="image-previews" label={text.showImagePreviewsLabel} hint={text.showImagePreviewsHint}
                  enabled={settings.showImagePreviews} defaultEnabled={DEFAULT_SETTINGS.showImagePreviews}
                  onChange={value => appearance.commit({ showImagePreviews: value })} />
              </div>
              <details className="options-appearance-details" data-testid="appearance-post-details">
                <summary>{t("options.appearancePostDetails")}</summary>
                <div className="options-grid">
                <div className="options-field">
                  <div className="options-appearance-field-heading">
                    <span id="reversed-post-order-label" className="options-label">{text.reversedPostOrderLabel}</span>
                    <DefaultValue id="reversed-post-order-default" value={t(settings.postDisplayStyle === "mattermost" || DEFAULT_SETTINGS.reversedPostOrder ? "options.postOrderNewestBottom" : "options.postOrderNewestTop")} />
                  </div>
                  <CustomSelect
                    options={[
                      { value: "top", label: t("options.postOrderNewestTop") },
                      { value: "bottom", label: t("options.postOrderNewestBottom") },
                    ]}
                    value={settings.postDisplayStyle === "mattermost" || settings.reversedPostOrder ? "bottom" : "top"}
                    disabled={settings.postDisplayStyle === "mattermost"}
                    ariaLabelledBy="reversed-post-order-label"
                    ariaDescribedBy="reversed-post-order-default reversed-post-order-hint"
                    allowClear={false}
                    placeholder={t("options.postOrderNewestTop")}
                    onChange={value => appearance.commit({ reversedPostOrder: value === "bottom" })}
                  />
                  <span id="reversed-post-order-hint" className="options-hint">{settings.postDisplayStyle === "mattermost" ? t("options.postDisplayStyleOrderHint") : text.reversedPostOrderHint}</span>
                </div>

                <DisplayPreferenceControls settings={settings} onChange={appearance.commit} />
                </div>
              </details>
              </section>
              <section className="options-appearance-group" aria-labelledby="appearance-layout-group">
                <h3 id="appearance-layout-group">{t("options.appearanceLayoutGroup")}</h3>
                <AppearanceRange id="pane-gap" label={t("options.paneGapLabel")} unit="px" numeric={false}
                  min={DECK_PANE_GAPS[0]} max={DECK_PANE_GAPS[DECK_PANE_GAPS.length - 1]}
                  value={settings.paneGap} defaultValue={DEFAULT_SETTINGS.paneGap} hint={t("options.appearanceGapHint")}
                  onChange={value => previewAppearance({ paneGap: normaliseDeckPaneGap(value) })}
                  onCommit={value => appearance.commit({ paneGap: normaliseDeckPaneGap(value) })} />
                <AppearanceToggle id="pane-resize-guide" label={t("options.paneResizeGuideLabel")}
                  hint={t("options.paneResizeGuideHint")} enabled={settings.showPaneResizeGuide}
                  defaultEnabled={DEFAULT_SETTINGS.showPaneResizeGuide}
                  onChange={value => appearance.commit({ showPaneResizeGuide: value })} />
                <p className="options-hint options-appearance-width-intro">{t("options.appearanceWidthGuidance")}</p>
                <details className="options-appearance-details" data-testid="appearance-width-details">
                  <summary>{t("options.appearanceWidthDetails")}</summary>
                  <div className="options-grid">
                    <AppearanceRange id="appearance-rail-width" label={text.paneWidthLabel} unit="px"
                      min={MIN_PREFERRED_RAIL_WIDTH} max={MAX_PREFERRED_RAIL_WIDTH}
                      value={settings.preferredRailWidth} defaultValue={DEFAULT_SETTINGS.preferredRailWidth}
                      hint={t("options.appearanceRailFallback")}
                      onChange={value => previewAppearance({ preferredRailWidth: normalisePreferredRailWidth(value) })}
                      onCommit={value => appearance.commit({ preferredRailWidth: normalisePreferredRailWidth(value) })} />
                    <AppearanceRange id="appearance-column-width" label={text.columnWidthLabel} unit="px"
                      min={MIN_PREFERRED_COLUMN_WIDTH} max={MAX_PREFERRED_COLUMN_WIDTH}
                      value={settings.preferredColumnWidth} defaultValue={DEFAULT_SETTINGS.preferredColumnWidth}
                      hint={t("options.appearanceColumnFallback")}
                      onChange={value => previewAppearance({ preferredColumnWidth: normalisePreferredColumnWidth(value) })}
                      onCommit={value => appearance.commit({ preferredColumnWidth: normalisePreferredColumnWidth(value) })} />
                    <WidthDiagram settings={settings} />
                    <AppearanceToggle id="auto-adjust-thread-layout" label={text.autoAdjustThreadLayoutLabel}
                      hint={t("options.appearanceNativeRightPaneHint")}
                      enabled={settings.autoAdjustThreadLayout} defaultEnabled={DEFAULT_SETTINGS.autoAdjustThreadLayout}
                      onChange={value => appearance.commit({ autoAdjustThreadLayout: value })} />
                  </div>
                </details>
              </section>
              <section className="options-appearance-group" aria-labelledby="appearance-pane-identity-group">
                <h3 id="appearance-pane-identity-group">{text.paneIdentityLabel}</h3>
              <div className="options-subsection">
                <AppearanceToggle id="appearance-pane-color" label={text.colorAccentsLabel} hint={text.paneIdentityHint}
                  enabled={settings.columnColorEnabled} defaultEnabled={DEFAULT_SETTINGS.columnColorEnabled}
                  onChange={value => appearance.commit({ columnColorEnabled: value })} />
                <div className="options-color-grid">
                  {(Object.keys(DEFAULT_COLUMN_COLORS) as ColumnColorKey[]).map((key) => (
                    <label key={key} className="options-color-item">
                      <AppearanceColor value={settings.columnColors[key]}
                        onFocus={() => setPreviewColumnType(key)}
                        onPreview={value => {
                          setPreviewColumnType(key);
                          previewAppearance({ columnColors: { ...settings.columnColors, [key]: value } });
                        }}
                        onCommit={value => appearance.commit({ columnColors: { ...settings.columnColors, [key]: value } })} />
                      <span>{paneColorLabels[key]}</span>
                    </label>
                  ))}
                </div>
              </div>
              </section>
              </div>
              </div>
            </div>
          )}

          {/* Panel: Behavior */}
          {activePanel === "behavior" && (
            <div className="options-panel">
              <div className="options-panel-header">
                <h2>{text.behaviorTitle}</h2>
                <p>{text.behaviorDesc}</p>
              </div>

              <div className="options-grid options-setting-list">
                <div className="options-field">
                  <span id="post-click-action-label" className="options-label">{text.postClickActionLabel}</span>
                  <CustomSelect
                    options={postClickActionOptions}
                    value={settings.postClickAction}
                    placeholder={t("options.postClickNavigate")}
                    allowClear={false}
                    ariaLabelledBy="post-click-action-label"
                    ariaDescribedBy="post-click-action-hint"
                    onChange={(v) => setSettings((s) => ({ ...s, postClickAction: v as PostClickAction }))}
                  />
                  <span id="post-click-action-hint" className="options-hint">{text.postClickActionHint}</span>
                </div>
                <div className="options-field">
                  <span id="new-post-scroll-label" className="options-label">{t("options.newPostScrollLabel")}</span>
                  <CustomSelect
                    options={[
                      { value: "preserve", label: t("options.newPostScrollPreserve") },
                      { value: "follow", label: t("options.newPostScrollFollow") },
                    ]}
                    value={settings.alwaysFollowNewPosts ? "follow" : "preserve"}
                    ariaLabelledBy="new-post-scroll-label"
                    ariaDescribedBy="new-post-scroll-hint"
                    allowClear={false}
                    placeholder={t("options.newPostScrollPreserve")}
                    onChange={value => setSettings(s => ({ ...s, alwaysFollowNewPosts: value === "follow" }))}
                  />
                  <span id="new-post-scroll-hint" className="options-hint">{t("options.newPostScrollHint")}</span>
                </div>
                <div className="options-field options-field--toggle">
                  <span id="pane-arrivals-label" className="options-label">{t("options.paneArrivalsLabel")}</span>
                  <SettingState enabled={settings.showPaneArrivals} dirty={settings.showPaneArrivals !== savedSettings.showPaneArrivals} language={activeLanguage} />
                  <label className="options-choice">
                    <input type="checkbox" checked={settings.showPaneArrivals} aria-labelledby="pane-arrivals-label"
                      aria-describedby="pane-arrivals-hint"
                      onChange={e => setSettings(current => ({ ...current, showPaneArrivals: e.target.checked }))} />
                    <span id="pane-arrivals-hint">{t("options.paneArrivalsHint")}</span>
                  </label>
                </div>
                <PostHighlightSettings key={activeProfileId} settings={settings}
                  onChange={patch => setSettings(current => ({ ...current, ...patch }))} />
                <div className="options-field options-field--toggle">
                  <span id="high-z-index-label" className="options-label">{text.highZIndexLabel}</span>
                  <SettingState enabled={settings.highZIndex} dirty={settings.highZIndex !== savedSettings.highZIndex} language={activeLanguage} />
                  <label className="options-choice">
                    <input
                      type="checkbox"
                      checked={settings.highZIndex}
                      aria-labelledby="high-z-index-label"
                      aria-describedby="high-z-index-hint"
                      onChange={(e) => setSettings((s) => ({ ...s, highZIndex: e.target.checked }))}
                    />
                    <span id="high-z-index-hint">{text.highZIndexHint}</span>
                  </label>
                </div>

              </div>

            </div>
          )}

          {/* Panel: Performance */}
          {activePanel === "performance" && (
            <div className={`options-panel${performanceWide ? " options-panel--wide" : ""}`}>
              <div className="options-panel-header">
                <div className="options-panel-header-copy">
                  <h2>{text.performanceTitle}</h2>
                  <p>{text.performanceDesc}</p>
                </div>
                <button
                  type="button"
                  className="options-panel-expand"
                  onClick={() => setPerformanceWide((current) => !current)}
                  data-deck-tooltip={performanceWide ? text.performanceCollapseWide : text.performanceExpandWide}
                  aria-label={performanceWide ? text.performanceCollapseWide : text.performanceExpandWide}
                >
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    {performanceWide ? (
                      <>
                        <path d="M9 4H4v5" />
                        <path d="M15 4h5v5" />
                        <path d="M20 15v5h-5" />
                        <path d="M4 15v5h5" />
                        <path d="M4 9l5-5" />
                        <path d="M20 9l-5-5" />
                        <path d="M20 15l-5 5" />
                        <path d="M4 15l5 5" />
                      </>
                    ) : (
                      <>
                        <path d="M9 4H4v5" />
                        <path d="M15 4h5v5" />
                        <path d="M20 15v5h-5" />
                        <path d="M4 15v5h5" />
                        <path d="M9 9L4 4" />
                        <path d="M15 9l5-5" />
                        <path d="M15 15l5 5" />
                        <path d="M9 15l-5 5" />
                      </>
                    )}
                  </svg>
                </button>
              </div>

              <div className="performance-controls-grid">
              <section className="options-callout options-cache-purpose" aria-labelledby="performance-cache-title" data-testid="performance-cache-purpose">
                <strong id="performance-cache-title">{activeLanguage === "ja" ? "キャッシュ保持設定" : "Cache retention settings"}</strong>
                <p id="performance-cache-description" className="options-hint">{activeLanguage === "ja" ? "オンにすると、メンションの投稿を次回すぐに表示できます。" : "On keeps mention posts ready to show on your next visit."}</p>
                <details className="performance-help-details">
                  <summary>{activeLanguage === "ja" ? "キャッシュ管理" : "Cache management"}</summary>
                  <p>{text.persistMentionCacheHint}</p>
                  <p className="options-hint">{activeLanguage === "ja" ? "変更後は、下の「保存」で適用します。オフにすると、次回は取得した投稿から表示します。" : "Apply changes with Save below. When off, posts appear as they are fetched on each visit."}</p>
                  <div className="options-field options-cache-clear">
                    <span className="options-label">{i18n.language.startsWith("ja") ? "本文キャッシュの削除" : "Clear body caches"}</span>
                    <p className="options-hint">{i18n.language.startsWith("ja")
                      ? "このブラウザーに保存した、全アカウントのメンション表示用キャッシュとお気に入り本文を削除します。次に表示するときに再取得します。要確認投稿の本文・未確認／確認済みの判断、お気に入り登録、設定は残ります。"
                      : "Remove mention display caches and favorite bodies saved in this browser for all accounts. They are fetched again when needed. Review posts and decisions, favorite registrations and settings are retained."}</p>
                    <button type="button" className="options-button" data-testid="options-clear-body-cache"
                      disabled={bodyCacheClearing} onClick={async () => {
                        setBodyCacheClearing(true); setBodyCacheClearStatus(null);
                        try {
                          await clearBodyCaches();
                          setBodyCacheClearStatus(i18n.language.startsWith("ja") ? "本文キャッシュを削除しました。要確認データとお気に入り登録は保持しています。" : "Body caches cleared. Review data and favorite registrations were retained.");
                        } catch {
                          setBodyCacheClearStatus(i18n.language.startsWith("ja") ? "本文キャッシュを削除できませんでした。もう一度お試しください。" : "Could not clear all body caches. Please retry.");
                        } finally { setBodyCacheClearing(false); }
                      }}>{i18n.language.startsWith("ja") ? "本文キャッシュを削除" : "Clear body caches"}</button>
                    {bodyCacheClearStatus && <p className="options-hint" role="status" data-testid="options-body-cache-status">{bodyCacheClearStatus}</p>}
                  </div>
                </details>
                <fieldset className="options-cache-retention" aria-describedby="performance-cache-description">
                  <legend>{activeLanguage === "ja" ? "メンションのキャッシュ" : "Mention cache"}</legend>
                  <div className="options-cache-retention-choices">
                    <label className={settings.persistMentionCache ? "is-selected" : ""}>
                      <input type="radio" name="performance-cache" data-testid="performance-cache-on" checked={settings.persistMentionCache}
                        onChange={() => setSettings(current => ({ ...current, persistMentionCache: true }))} />
                      <span>{activeLanguage === "ja" ? "保持する（オン）" : "Keep (On)"}</span>
                    </label>
                    <label className={!settings.persistMentionCache ? "is-selected" : ""}>
                      <input type="radio" name="performance-cache" data-testid="performance-cache-off" checked={!settings.persistMentionCache}
                        onChange={() => setSettings(current => ({ ...current, persistMentionCache: false }))} />
                      <span>{activeLanguage === "ja" ? "保持しない（オフ）" : "Do not keep (Off)"}</span>
                    </label>
                  </div>
                  <SettingState enabled={settings.persistMentionCache} dirty={settings.persistMentionCache !== savedSettings.persistMentionCache} language={activeLanguage} />
                </fieldset>
              </section>
              <div className="options-callout performance-trace-capture" role="note" data-testid="performance-trace-capture">
                <strong>{text.performanceCaptureLabel}</strong>
                <div className="options-inline options-trace-controls">
                  <fieldset className="options-cache-retention">
                    <legend>{activeLanguage === "ja" ? "トレースの記録" : "Trace recording"}</legend>
                    <div className="options-cache-retention-choices">
                      <label className={traceCaptureEnabled ? "is-selected" : ""}>
                        <input type="radio" name="trace-capture" data-testid="trace-capture-on" checked={traceCaptureEnabled}
                          onChange={() => setTraceCaptureEnabled(true)} />
                        <span>{activeLanguage === "ja" ? "記録する（オン）" : "Record (On)"}</span>
                      </label>
                      <label className={!traceCaptureEnabled ? "is-selected" : ""}>
                        <input type="radio" name="trace-capture" data-testid="trace-capture-off" checked={!traceCaptureEnabled}
                          onChange={() => setTraceCaptureEnabled(false)} />
                        <span>{activeLanguage === "ja" ? "記録しない（オフ）" : "Do not record (Off)"}</span>
                      </label>
                    </div>
                    <strong role="status" data-testid="trace-capture-state">{traceCaptureEnabled
                      ? (activeLanguage === "ja" ? "オン · 記録中" : "On · Recording")
                      : (activeLanguage === "ja" ? "オフ · 停止中" : "Off · Stopped")}</strong>
                  </fieldset>
                </div>
                <details className="performance-help-details">
                  <summary>{activeLanguage === "ja" ? "記録の詳細とツール" : "Recording details and tools"}</summary>
                  <p>{text.performanceCaptureHint}</p>
                  <p>{activeLanguage === "ja"
                    ? "詳細ログは24時間・最大10,000件または10 MBまで保持します。1分集計は7日間保持し、記録をOFFにすると両方を削除します。変更はすぐに適用されます。"
                    : "Detailed logs are retained for 24 hours, up to 10,000 entries or 10 MB. One-minute aggregates are retained for 7 days. Turning capture off clears both. Changes apply immediately; Save is not required."}</p>
                  <div className="options-inline options-trace-tools">
                    <button type="button" className="options-button options-button--ghost" onClick={handleExportTraceJsonl} data-testid="trace-export" disabled={traceEntries.length === 0}>{text.performanceExport}</button>
                    <button type="button" className="options-button options-button--ghost" onClick={handleClearTraceLog} data-testid="trace-clear" disabled={traceClearPending}>{text.performanceClear}</button>
                  </div>
                </details>
                {traceExportError && <p className="options-hint" role="alert" data-testid="trace-export-error">
                  {activeLanguage === "ja" ? "診断ログをエクスポートできませんでした。" : "Could not export diagnostic logs."}
                  {" "}<button type="button" className="options-button" data-testid="trace-export-retry" onClick={() => void handleExportTraceJsonl()}>{activeLanguage === "ja" ? "再試行" : "Retry"}</button>
                </p>}
                {traceClearError && <p className="options-hint" role="alert" data-testid="trace-clear-error">
                  {activeLanguage === "ja" ? "診断ログを削除できませんでした。" : "Could not clear diagnostic logs."}
                  {" "}<button type="button" className="options-button" data-testid="trace-clear-retry" onClick={() => void handleClearTraceLog()}>{activeLanguage === "ja" ? "再試行" : "Retry"}</button>
                </p>}
              </div>

              <section className="options-callout performance-preset" aria-labelledby="performance-preset-title" data-testid="performance-preset">
                <strong id="performance-preset-title">{activeLanguage === "ja" ? "パフォーマンス設定" : "Performance preset"}</strong>
                <p>{activeLanguage === "ja" ? "取得負荷と更新頻度を選択します。プレビュー後に下書きへ適用し、保存すると反映されます。" : "Choose request load and refresh frequency. Preview, apply to your draft, then Save."}</p>
                <div className="performance-preset-status" data-testid="performance-preset-state" aria-live="polite">
                  <span><strong>{activeLanguage === "ja" ? "保存済み" : "Saved"}:</strong> {performancePresetName(savedPerformancePreset)}</span>
                  <span><strong>{activeLanguage === "ja" ? "編集中" : "Editing"}:</strong> {performancePresetName(currentPerformancePreset)}{PERFORMANCE_FIELDS.some(field => settings[field] !== savedSettings[field]) ? ` · ${activeLanguage === "ja" ? "未保存の変更" : "Unsaved changes"}` : ` · ${activeLanguage === "ja" ? "プリセット変更なし" : "No preset changes"}`}</span>
                  {performancePresetPreview && <span data-testid="performance-preset-preview-status"><strong>{activeLanguage === "ja" ? "プレビュー" : "Preview"}:</strong> {performancePresetName(performancePresetPreview)} · {activeLanguage === "ja" ? "未適用" : "Not applied"}</span>}
                </div>
                <fieldset className="performance-preset-choices" data-testid="performance-preset-guidance">
                  <legend>{activeLanguage === "ja" ? "プリセットを選択" : "Choose a preset"}</legend>
                  <div className="performance-preset-grid">
                    {([
                      ["low", activeLanguage === "ja" ? "API取得量を抑え、メンションの更新頻度も下げます。" : "Fewer API requests; mentions refresh less often."],
                      ["standard", activeLanguage === "ja" ? "従来の既定値です。" : "The existing default values."],
                      ["high", activeLanguage === "ja" ? "取得枠を増やします。サーバー負荷が増える場合があります。" : "Larger request budgets may increase server load."],
                      ["custom", activeLanguage === "ja" ? "詳細設定で項目ごとに調整します。" : "Tune individual values in Advanced settings."],
                    ] as const).map(([id, description]) => {
                      const value = id as PerformancePresetId;
                      const checked = performancePresetPreview
                        ? performancePresetPreview === value
                        : performanceCustomMode ? value === "custom" : currentPerformancePreset === value;
                      return <label className="performance-preset-card" key={id} data-testid={`performance-preset-card-${id}`}>
                        <input type="radio" name="performance-preset" value={id} data-testid={`performance-preset-radio-${id}`} checked={checked}
                          onChange={() => {
                            setPerformancePresetPreview(value === "custom" ? null : value);
                            setPerformanceCustomMode(value === "custom");
                            if (value === "custom") {
                              const advanced = document.querySelector<HTMLDetailsElement>('[data-testid="performance-settings"]');
                              if (advanced) { advanced.open = true; advanced.scrollIntoView({ behavior: "smooth", block: "start" }); }
                            }
                          }} />
                        <strong>{performancePresetName(value)}</strong><span>{description}</span>
                      </label>;
                    })}
                  </div>
                </fieldset>
                <details className="performance-help-details">
                  <summary>{activeLanguage === "ja" ? "各プリセットについて" : "About presets"}</summary>
                  <ul className="performance-preset-explanations">
                    <li>{activeLanguage === "ja" ? "低：API取得量を抑え、メンションの更新頻度も下げます。" : "Low: Fewer API requests; mentions refresh less often."}</li>
                    <li>{activeLanguage === "ja" ? "標準：従来の既定値です。" : "Standard: The existing default values."}</li>
                    <li>{activeLanguage === "ja" ? "高：取得枠を増やします。サーバー負荷が増える場合があります。" : "High: Larger request budgets may increase server load."}</li>
                    <li>{activeLanguage === "ja" ? "カスタム：詳細設定で項目ごとに調整します。" : "Custom: Tune individual values in Advanced settings."}</li>
                  </ul>
                </details>
                {performanceCustomMode && currentPerformancePreset !== "custom" && <p className="performance-preset-custom-hint" data-testid="performance-custom-mode-hint">{activeLanguage === "ja" ? "詳細設定の値を変更すると、編集中の設定はカスタムとして判定されます。変更せずに閉じると現在の設定が維持されます。" : "Editing values below marks the current draft Custom. Close without edits to keep the current settings."}</p>}
                {performancePresetPreview && <div className="performance-preset-preview" data-testid="performance-preset-preview">
                  <h3>{activeLanguage === "ja" ? `${performancePresetName(performancePresetPreview)}の変更内容` : `${performancePresetName(performancePresetPreview)} preset changes`}</h3>
                  <p>{activeLanguage === "ja" ? "下書きに適用する前に、現在の値と変更後の値を確認してください。" : "Review current and proposed values before applying them to your draft."}</p>
                  {PERFORMANCE_FIELDS.some(field => settings[field] !== PERFORMANCE_PRESETS[performancePresetPreview][field]) ? <div className="performance-preset-table-wrap">
                    <table className="performance-preset-table">
                      <thead><tr><th scope="col">{activeLanguage === "ja" ? "設定項目" : "Setting"}</th><th scope="col">{activeLanguage === "ja" ? "現在" : "Current"}</th><th scope="col">{activeLanguage === "ja" ? "変更後" : "Proposed"}</th></tr></thead>
                      <tbody>{PERFORMANCE_FIELDS.filter(field => settings[field] !== PERFORMANCE_PRESETS[performancePresetPreview][field]).map(field => <tr key={field}>
                        <td>{t(`options.performanceSettings.fields.${field}`)}</td>
                        <td data-label={activeLanguage === "ja" ? "現在" : "Current"}>{settings[field]}</td>
                        <td data-label={activeLanguage === "ja" ? "変更後" : "Proposed"}>{PERFORMANCE_PRESETS[performancePresetPreview][field]}</td>
                      </tr>)}</tbody>
                    </table>
                  </div> : <p>{activeLanguage === "ja" ? "現在編集中の値と同じです。" : "These values already match the current draft."}</p>}
                  <button type="button" className="options-button" data-testid="performance-preset-apply" onClick={() => { setSettings(current => ({ ...current, ...PERFORMANCE_PRESETS[performancePresetPreview] })); setPerformancePresetPreview(null); }}>{activeLanguage === "ja" ? "下書きに適用" : "Apply to draft"}</button>
                </div>}
              </section>

              <details className="options-connection-advanced" data-testid="performance-settings">
                <summary>{t("options.performanceSettings.title")}</summary>
                <p className="options-hint">{activeLanguage === "ja" ? "取得頻度や並列数を細かく調整したい方のための設定です。通常は変更する必要はありません。" : "For users who want to tune request rates and concurrency. Most users can keep the defaults."}</p>
                <div className="options-subsection">
                  <p className="options-copy">{t("options.performanceSettings.description")}</p>
                  <p className="options-hint">{t("options.performanceSettings.apiHint")}</p>
                  <p className="options-hint">{t("options.performanceSettings.mentionHint")}</p>
                  <div className="options-grid">
                    {PERFORMANCE_FIELDS.map((field) => (
                      <PerformanceNumberInput key={field} field={field} value={settings[field]}
                        onChange={(value) => setSettings((current) => ({ ...current, [field]: value }))} />
                    ))}
                  </div>
                  <button type="button" className="options-button options-button--ghost"
                    onClick={() => setSettings((current) => ({ ...current, ...PERFORMANCE_DEFAULTS }))}>
                    {t("options.performanceSettings.restoreDefaults")}
                  </button>
                </div>
              </details>
              </div>
              <h3 className="options-diagnostics-title">{activeLanguage === "ja" ? "診断ログ" : "Diagnostic logs"}</h3>

              <PerformanceOverview entries={traceEntries} language={activeLanguage} capturing={traceCaptureEnabled} onReviewAdvice={preset => {
                setPerformancePresetPreview(preset);
                const advanced = document.querySelector<HTMLDetailsElement>('[data-testid="performance-settings"]');
                document.querySelector('[data-testid="performance-preset"]')?.scrollIntoView({ behavior: "smooth", block: "start" });
                if (advanced) advanced.open = true;
              }} />
              <p className="options-hint">{activeLanguage === "ja"
                ? "以下のエンドポイント・最近のトレース一覧は直近100件の詳細ログを使います。期間全体の集計と詳細検索は上の分析パネルを使用してください。"
                : "The endpoint and recent trace tables below use the latest 100 detailed records. Use the analysis above for range-wide aggregates and filtered detail search."}</p>
              <div className="options-grid">
                <article className="options-analysis-card options-analysis-card--full">
                  <div className="options-analysis-header">
                    <strong>{text.performanceEndpointSummary}</strong>
                    <span>{endpointSummaryRows.length}</span>
                  </div>
                  {endpointSummaryRows.length > 0 ? (
                    <div className="options-table-wrap">
                      <table className="options-table">
                        <thead>
                          <tr>
                            <th aria-sort={endpointSummarySort.key === "purpose" ? (endpointSummarySort.direction === "asc" ? "ascending" : "descending") : "none"}>
                              <SortableHeader
                                active={endpointSummarySort.key === "purpose"}
                                direction={endpointSummarySort.direction}
                                label={text.performancePurpose}
                                onClick={() => setEndpointSummarySort((current) => ({
                                  key: "purpose",
                                  direction: current.key === "purpose" && current.direction === "desc" ? "asc" : "desc",
                                }))}
                              />
                            </th>
                            <th>
                              <span className="options-table-heading">{text.performanceEndpoint}</span>
                            </th>
                            <th aria-sort={endpointSummarySort.key === "count" ? (endpointSummarySort.direction === "asc" ? "ascending" : "descending") : "none"}>
                              <SortableHeader
                                active={endpointSummarySort.key === "count"}
                                direction={endpointSummarySort.direction}
                                label={text.performanceRequests}
                                onClick={() => setEndpointSummarySort((current) => ({
                                  key: "count",
                                  direction: current.key === "count" && current.direction === "desc" ? "asc" : "desc",
                                }))}
                              />
                            </th>
                            <th aria-sort={endpointSummarySort.key === "avgLatencyMs" ? (endpointSummarySort.direction === "asc" ? "ascending" : "descending") : "none"}>
                              <SortableHeader
                                active={endpointSummarySort.key === "avgLatencyMs"}
                                direction={endpointSummarySort.direction}
                                label={activeLanguage === "ja" ? "所要時間 平均" : "Mean total time"}
                                onClick={() => setEndpointSummarySort((current) => ({
                                  key: "avgLatencyMs",
                                  direction: current.key === "avgLatencyMs" && current.direction === "desc" ? "asc" : "desc",
                                }))}
                              />
                            </th>
                            <th aria-sort={endpointSummarySort.key === "p95LatencyMs" ? (endpointSummarySort.direction === "asc" ? "ascending" : "descending") : "none"}>
                              <SortableHeader
                                active={endpointSummarySort.key === "p95LatencyMs"}
                                direction={endpointSummarySort.direction}
                                label={activeLanguage === "ja" ? "所要時間 p95" : "Total time p95"}
                                onClick={() => setEndpointSummarySort((current) => ({
                                  key: "p95LatencyMs",
                                  direction: current.key === "p95LatencyMs" && current.direction === "desc" ? "asc" : "desc",
                                }))}
                              />
                            </th>
                            <th>{activeLanguage === "ja" ? "拡張内の待ち 平均" : "Mean queue wait"}</th>
                            <th>{activeLanguage === "ja" ? "通信・応答 平均" : "Mean network / response"}</th>
                            <th aria-sort={endpointSummarySort.key === "errorRate" ? (endpointSummarySort.direction === "asc" ? "ascending" : "descending") : "none"}>
                              <SortableHeader
                                active={endpointSummarySort.key === "errorRate"}
                                direction={endpointSummarySort.direction}
                                label={text.performanceErrorRateShort}
                                onClick={() => setEndpointSummarySort((current) => ({
                                  key: "errorRate",
                                  direction: current.key === "errorRate" && current.direction === "desc" ? "asc" : "desc",
                                }))}
                              />
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {endpointSummaryRows.map(({ path, count, purpose, avgLatencyMs, p95LatencyMs, avgWaitMs, avgNetworkMs, errorCount }) => (
                            <tr key={path}>
                              <td>
                                <div className="options-table-main" data-deck-tooltip={`${purpose}\n${path}`}>{purpose}</div>
                              </td>
                              <td>
                                <div className="options-table-url">{path}</div>
                              </td>
                              <td>{count}</td>
                              <td>{formatMs(avgLatencyMs)}</td>
                              <td>{formatMs(p95LatencyMs)}</td>
                              <td>{avgWaitMs === null ? "—" : formatMs(avgWaitMs)}</td>
                              <td>{avgNetworkMs === null ? "—" : formatMs(avgNetworkMs)}</td>
                              <td>{formatPercent(count > 0 ? errorCount / count : 0)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="options-hint">{text.performanceEmpty}</p>
                  )}
                </article>
                <article className="options-analysis-card options-analysis-card--full">
                  <div className="options-analysis-header">
                    <strong>{text.performanceRecentTrace}</strong>
                    <span>{apiTraceLogEntries.length}</span>
                  </div>
                  {apiTraceLogEntries.length > 0 ? (
                    <div className="options-table-wrap">
                      <table className="options-table">
                        <thead>
                          <tr>
                            <th aria-sort={recentTraceSort.key === "timestamp" ? (recentTraceSort.direction === "asc" ? "ascending" : "descending") : "none"}>
                              <SortableHeader
                                active={recentTraceSort.key === "timestamp"}
                                direction={recentTraceSort.direction}
                                label={text.performanceTime}
                                onClick={() => setRecentTraceSort((current) => ({
                                  key: "timestamp",
                                  direction: current.key === "timestamp" && current.direction === "desc" ? "asc" : "desc",
                                }))}
                              />
                            </th>
                            <th aria-sort={recentTraceSort.key === "purpose" ? (recentTraceSort.direction === "asc" ? "ascending" : "descending") : "none"}>
                              <SortableHeader
                                active={recentTraceSort.key === "purpose"}
                                direction={recentTraceSort.direction}
                                label={text.performancePurpose}
                                onClick={() => setRecentTraceSort((current) => ({
                                  key: "purpose",
                                  direction: current.key === "purpose" && current.direction === "desc" ? "asc" : "desc",
                                }))}
                              />
                            </th>
                            <th>
                              <span className="options-table-heading">{text.performanceEndpointUrl}</span>
                            </th>
                            <th aria-sort={recentTraceSort.key === "status" ? (recentTraceSort.direction === "asc" ? "ascending" : "descending") : "none"}>
                              <SortableHeader
                                active={recentTraceSort.key === "status"}
                                direction={recentTraceSort.direction}
                                label={text.performanceStatus}
                                onClick={() => setRecentTraceSort((current) => ({
                                  key: "status",
                                  direction: current.key === "status" && current.direction === "desc" ? "asc" : "desc",
                                }))}
                              />
                            </th>
                            <th aria-sort={recentTraceSort.key === "durationMs" ? (recentTraceSort.direction === "asc" ? "ascending" : "descending") : "none"}>
                              <SortableHeader
                                active={recentTraceSort.key === "durationMs"}
                                direction={recentTraceSort.direction}
                                label={text.performanceDuration}
                                onClick={() => setRecentTraceSort((current) => ({
                                  key: "durationMs",
                                  direction: current.key === "durationMs" && current.direction === "desc" ? "asc" : "desc",
                                }))}
                              />
                            </th>
                            <th>
                              <span className="options-table-heading">{text.performanceMethod}</span>
                            </th>
                            <th>
                              <span className="options-table-heading">{text.performanceQueue}</span>
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {recentTraceRows.map((entry) => (
                            <tr key={`${entry.timestamp}-${entry.source}-${entry.event}`}>
                              <td>{new Date(entry.timestamp).toLocaleTimeString(activeLanguage)}</td>
                              <td>{formatPerformancePurpose(entry.payload?.purpose)}</td>
                              <td>
                                <div className="options-table-url">{String(entry.payload?.fullPath ?? entry.payload?.path ?? "-")}</div>
                              </td>
                              <td>{entry.payload?.status ?? "-"}</td>
                              <td>{formatMs(Number(entry.payload?.durationMs ?? 0))}</td>
                              <td>{entry.payload?.method ?? "-"}</td>
                              <td>{formatMs(Number(entry.payload?.queueWaitMs ?? 0))}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="options-hint">{text.performanceEmpty}</p>
                  )}
                </article>
              </div>
            </div>
          )}

          {/* Panel: Security */}
          {activePanel === "security" && (
            <div className="options-panel">
              <div className="options-panel-header">
                <h2>{text.securityTitle}</h2>
              </div>
              <div className="options-callout" role="note">
                <p>{text.securityBody}</p>
                <p style={{ marginTop: "8px" }}>{text.securityBody2}</p>
                <p style={{ marginTop: "8px" }}>{text.securityBody3}</p>
              </div>

              {/* The controls that decide what is written to this browser live
                  in other panels. Name them here rather than leave the reader
                  to find them. */}
              <div className="options-subsection">
                <span className="options-subsection-label">{text.securityStoredDataLabel}</span>
                <p className="options-hint">{text.securityStoredDataHint}</p>
                <div className="options-inline">
                  <button
                    type="button"
                    className="options-button options-button--ghost"
                    onClick={() => { setTokenSettingsOpen(true); setActivePanel("realtime"); }}
                  >
                    {text.securityTokenStorageLink}
                  </button>
                  <button
                    type="button"
                    className="options-button options-button--ghost"
                    onClick={() => setActivePanel("performance")}
                  >
                    {text.securityMentionCacheLink}
                  </button>
                </div>
              </div>
            </div>
          )}

          <nav className="options-mobile-links" aria-label={text.officialWebsite}>
            <button
              type="button"
              className="options-sidebar-open-btn"
              disabled={!settings.serverUrl}
              onClick={() => {
                if (settings.serverUrl) {
                  void chrome.tabs.create({ url: settings.serverUrl });
                }
              }}
            >
              {text.openMattermost}
            </button>
            <StoreReviewCard title={text.storeReviewTitle} description={text.storeReviewDescription} label={text.storeReviewLink} />
            {STORE_URL && (
              <a href={STORE_URL} target="_blank" rel="noreferrer">{text.storeLink}</a>
            )}
            <a href={PRODUCT_SITE_URL} target="_blank" rel="noopener noreferrer">{text.officialWebsite}</a>
            <a href={PRIVACY_URL} target="_blank" rel="noreferrer">{text.privacyPolicy}</a>
            <a href={TERMS_URL} target="_blank" rel="noreferrer">{text.termsOfUse}</a>
            <a href={REPO_URL} target="_blank" rel="noreferrer">{text.github}</a>
          </nav>

          </div>{/* options-panel-scroll */}

          {/* Appearance writes are separate from the explicit connection/settings save. */}
          {activePanel === "appearance" || appearanceFailed ? (
          <footer className="options-save-footer" data-testid="options-save-footer"
            data-state={appearanceFailed ? "error" : appearanceSaving ? "saving" : appearanceDirty ? "preview" : appearance.state === "saved" ? "saved" : "clean"}>
            <div className="options-save-footer-inner">
              <div className="options-save-actions">
                {appearanceFailed ? <>
                  <button type="button" className="options-button" onClick={appearance.retry}>{t("deck.retry")}</button>
                  <button type="button" className="options-button options-button--ghost" onClick={() => appearance.discard(settings)}>
                    {t("options.discardChanges")}
                  </button>
                </> : appearance.canUndo && <button type="button" className="options-button options-button--ghost"
                  data-testid="appearance-undo" disabled={appearanceSaving || appearanceDirty || saving} onClick={appearance.undo}>
                  {t("options.appearanceUndo")}
                </button>}
              </div>
              <div className="options-save-message">
                <span id="options-save-status" className={`options-status${appearanceFailed ? " options-status--error" : ""}`}
                  role={appearanceFailed ? "alert" : "status"} aria-atomic="true">
                  {appearanceFailed ? t("options.appearanceSaveFailed") : appearanceSaving ? text.saving
                    : appearanceDirty ? t("options.appearanceCommitHint") : appearance.state === "saved" ? text.saved
                    : t("options.appearanceAutoSaveHint")}
                </span>
                {hasUnsavedChanges && !appearanceDirty &&
                  <span className="options-save-guidance">{t("options.appearanceOtherDraft")}</span>}
              </div>
            </div>
          </footer>
          ) : showSaveFooter && (
          <footer className="options-save-footer" data-testid="options-save-footer"
            data-state={saveError ? "error" : saving ? "saving" : hasUnsavedChanges ? "dirty" : savedNotice ? "saved" : "clean"}>
            <div className="options-save-footer-inner">
              <div className="options-save-actions">
                <button
                  type="button"
                  data-testid="options-save"
                  className="options-button"
                  onClick={() => void handleSave()}
                  disabled={!loaded || saving || appearanceSaving || !hasUnsavedChanges}
                  aria-describedby="options-save-status"
                >
                  {saving ? text.saving : text.save}
                </button>
                <button type="button" className="options-button options-button--ghost"
                  disabled={!hasUnsavedChanges || saving || appearanceSaving} onClick={resetDraft}>
                  {t("options.discardChanges")}
                </button>
              </div>
              <div className="options-save-message">
              <span
                id="options-save-status"
                className={`options-status${saveError ? " options-status--error" : ""}`}
                role={saveError ? "alert" : "status"}
                aria-live={saveError ? "assertive" : "polite"}
                aria-atomic="true"
                data-status-code={
                  saveError === text.permissionDenied
                    ? "permission-denied"
                    : saveError === text.invalidServerUrl
                      ? "invalid-server-url"
                      : saveError
                        ? "save-failed"
                        : savedNotice && !hasUnsavedChanges
                          ? "saved"
                          : undefined
                }
              >
                {loaded ? saveError ?? (saving ? text.saving : hasUnsavedChanges ? t("options.unsavedChanges") : savedNotice ? text.saved : t("options.noUnsavedChanges")) : loadError ? "" : text.saving}
              </span>
              </div>
            </div>
          </footer>
          )}

        </main>
      </div>

      {pendingProfile && <dialog ref={switchDialogRef} className="options-switch-dialog"
        aria-labelledby="switch-dialog-title" aria-describedby="switch-dialog-description"
        onCancel={(event) => { event.preventDefault(); closeSwitchDialog(); }}>
        <h2 id="switch-dialog-title">{t("options.switchUnsavedTitle")}</h2>
        <p id="switch-dialog-description">{t("options.switchUnsavedDescription", { name: formatProfileName(pendingProfile) })}</p>
        {saveError && <p role="alert" className="options-status options-status--error">{saveError}</p>}
        <div className="options-switch-actions">
          <button type="button" className="options-button options-button--ghost" disabled={saving} autoFocus onClick={closeSwitchDialog}>{t("options.cancelSwitch")}</button>
          <button type="button" className="options-button options-button--ghost" disabled={saving} onClick={() => void resolveProfileSwitch(false)}>{t("options.discardAndSwitch")}</button>
          <button type="button" className="options-button" disabled={saving} onClick={() => void resolveProfileSwitch(true)}>{saving ? text.saving : t("options.saveAndSwitch")}</button>
        </div>
      </dialog>}

      {showReleaseNotesModal && currentReleaseNotes ? (
        <div className="options-modal-backdrop" role="presentation" onClick={closeReleaseNotesModal}>
          <div ref={releaseNotesModalRef} className="options-modal" role="dialog" aria-modal="true" aria-labelledby="release-notes-title" tabIndex={-1} onClick={(event) => event.stopPropagation()}>
            <div className="options-modal-header">
              <div>
                <h3 id="release-notes-title">{currentReleaseNotes.title}</h3>
                <p>
                  {releaseNotice?.previousVersion
                    ? t("options.releaseNotesFromBody", {
                      defaultValue: "Updated from v{{previousVersion}} to v{{version}}. Review the latest changes before adjusting your settings.",
                      previousVersion: releaseNotice.previousVersion,
                      version: releaseNotice.version,
                    })
                    : t("options.releaseNotesBody", {
                      defaultValue: "Review the latest changes before adjusting your settings.",
                      version: releaseNotice?.version ?? currentReleaseNotes.title,
                    })}
                </p>
              </div>
              <button type="button" className="options-button options-button--ghost" onClick={closeReleaseNotesModal}>
                {text.releaseNotesClose}
              </button>
            </div>
            <div className="options-modal-sections">
              {currentReleaseNotes.added.length > 0 ? (
                <section className="options-modal-section">
                  <strong>{text.releaseNotesAdded}</strong>
                  <ul className="options-modal-list">
                    {currentReleaseNotes.added.map((item) => <li key={`added-${item}`}>{item}</li>)}
                  </ul>
                </section>
              ) : null}
              {currentReleaseNotes.changed.length > 0 ? (
                <section className="options-modal-section">
                  <strong>{text.releaseNotesChanged}</strong>
                  <ul className="options-modal-list">
                    {currentReleaseNotes.changed.map((item) => <li key={`changed-${item}`}>{item}</li>)}
                  </ul>
                </section>
              ) : null}
              {currentReleaseNotes.fixed.length > 0 ? (
                <section className="options-modal-section">
                  <strong>{text.releaseNotesFixed}</strong>
                  <ul className="options-modal-list">
                    {currentReleaseNotes.fixed.map((item) => <li key={`fixed-${item}`}>{item}</li>)}
                  </ul>
                </section>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

// Mount

const root = document.getElementById("options-root");
if (!(root instanceof HTMLDivElement)) {
  throw new Error("Missing options root.");
}

createRoot(root).render(<><OptionsApp /><DeckTooltipLayer root={root} /></>);
