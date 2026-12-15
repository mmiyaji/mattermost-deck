import { POST_DISPLAY_DEFAULT_STORAGE_KEY } from "../featureUpdateNotices";
import { isDeckThemePreset, type DeckThemePresetId } from "./deckThemePresets";
import { DEFAULT_DECK_PANE_GAP, DEFAULT_PREFERRED_COLUMN_WIDTH, normaliseDeckPaneGap, normalisePreferredColumnWidth, type DeckPaneGap } from "./columnWidth";
export { MIN_PREFERRED_COLUMN_WIDTH, MAX_PREFERRED_COLUMN_WIDTH, normalisePreferredColumnWidth } from "./columnWidth";
import {
  encodeStoredEncryptedString,
  loadStoredEncryptedString,
  loadStoredString,
  saveStoredStrings,
  hasStoredValue,
} from "./storage";
import {
  getProfileStorageKey,
  loadCurrentDeckProfile,
  legacyPatScope,
  PROFILE_SETTINGS_INITIALIZED_KEY,
  PROFILES_STORAGE_KEY,
  switchDeckProfile,
  type DeckProfileSummary,
} from "./profiles";
import { normaliseDeckLanguagePreference, SYSTEM_DECK_LANGUAGE, type DeckLanguagePreference } from "./language";
import { normaliseTeammateNamePreference, type TeammateNamePreference } from "../mattermost/displayNamePreferences";
import { normaliseTimeZone } from "../mattermost/clockPreferences";
import { PERFORMANCE_DEFAULTS, normalizePerformanceSettings, type PerformanceSettings } from "../performanceSettings";

import { DEFAULT_POST_AVATARS, normalisePostAvatarMode, type PostAvatarMode, type PostAvatarSettings } from "./postAvatars";

export type DeckTheme = "system" | "dark" | "light" | "mattermost" | DeckThemePresetId;
export type { DeckLanguage, DeckLanguagePreference } from "./language";
export type PostDisplayStyle = "standard" | "compact" | "mattermost";
export const MIN_POST_FOLD_LINES = 3;
export const MAX_POST_FOLD_LINES = 20;
export const POST_FOLD_DISABLED = MAX_POST_FOLD_LINES + 1;
export const DEFAULT_POST_FOLD_LINES = 6;

export function normalisePostFoldLines(value: unknown): number {
  const parsed = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  if (parsed === POST_FOLD_DISABLED) return POST_FOLD_DISABLED;
  return Number.isFinite(parsed)
    ? Math.min(MAX_POST_FOLD_LINES, Math.max(MIN_POST_FOLD_LINES, Math.round(parsed)))
    : DEFAULT_POST_FOLD_LINES;
}
export { POST_DISPLAY_DEFAULT_STORAGE_KEY } from "../featureUpdateNotices";
export function resolvePostDisplayStyle(value: unknown, legacyCompact: unknown, legacyMattermost: unknown, freshDefault: unknown): PostDisplayStyle {
  if (value === "standard" || value === "compact" || value === "mattermost") return value;
  // The old Mattermost setting suppressed compact rendering when both were enabled.
  if (normaliseBoolean(legacyMattermost)) return "mattermost";
  if (normaliseBoolean(legacyCompact)) return "compact";
  const explicitLegacy = [legacyCompact, legacyMattermost].some(v => v === "false" || v === false || v === "0" || v === 0);
  return !explicitLegacy && freshDefault === "mattermost" ? "mattermost" : "standard";
}
export type PostClockPreference = "mattermost" | "12h" | "24h";
export function normalisePostClockPreference(value: unknown): PostClockPreference {
  return value === "12h" || value === "24h" ? value : "mattermost";
}
export function normalisePostTimeZonePreference(value: unknown): string {
  return normaliseTimeZone(value) ?? "mattermost";
}
export type PostClickAction = "navigate" | "none" | "ask";
export type ColumnColorKey =
  | "mentions"
  | "channelWatch"
  | "dmWatch"
  | "keywordWatch"
  | "search"
  | "saved"
  | "diagnostics";

export type ColumnColorSettings = Record<ColumnColorKey, string>;

export interface DeckSettings extends PerformanceSettings, PostAvatarSettings {
  serverUrl: string;
  teamSlug: string;
  wsPat: string;
  wsPatServerUrl: string;
  persistPat: boolean;
  pollingIntervalSeconds: number;
  allowedRouteKinds: string;
  healthCheckPath: string;
  theme: DeckTheme;
  language: DeckLanguagePreference;
  fontScalePercent: number;
  preferredRailWidth: number;
  autoAdjustThreadLayout: boolean;
  preferredColumnWidth: number;
  paneGap: DeckPaneGap;
  showPaneResizeGuide: boolean;
  postDisplayStyle: PostDisplayStyle;
  postFoldLines: number;
  teammateNamePreference: TeammateNamePreference;
  postClockPreference: PostClockPreference;
  postTimeZonePreference: string;
  columnColorEnabled: boolean;
  postClickAction: PostClickAction;
  highlightKeywords: string;
  highlightOwnMentions: boolean;
  highlightBroadcastMentions: boolean;
  columnColors: ColumnColorSettings;
  showImagePreviews: boolean;
  showPostReactions: boolean;
  showPaneArrivals: boolean;
  highZIndex: boolean;
  reversedPostOrder: boolean;
  alwaysFollowNewPosts: boolean;
  persistMentionCache: boolean;
}

export const SETTINGS_KEYS = {
  ...Object.fromEntries(
    (Object.keys(PERFORMANCE_DEFAULTS) as (keyof PerformanceSettings)[])
      .map((key) => [key, `mattermostDeck.${key}.v1`]),
  ) as Record<keyof PerformanceSettings, string>,
  serverUrl: "mattermostDeck.serverUrl.v1",
  teamSlug: "mattermostDeck.teamSlug.v1",
  wsPat: "mattermostDeck.wsPat.v1",
  persistPat: "mattermostDeck.persistPat.v1",
  pollingIntervalSeconds: "mattermostDeck.pollingIntervalSeconds.v1",
  allowedRouteKinds: "mattermostDeck.allowedRouteKinds.v1",
  allowedRouteKindsThreadsMigration: "mattermostDeck.allowedRouteKindsThreadsMigration.v1",
  healthCheckPath: "mattermostDeck.healthCheckPath.v1",
  theme: "mattermostDeck.theme.v1",
  language: "mattermostDeck.language.v1",
  fontScalePercent: "mattermostDeck.fontScalePercent.v1",
  preferredRailWidth: "mattermostDeck.preferredRailWidth.v1",
  autoAdjustThreadLayout: "mattermostDeck.autoAdjustThreadLayout.v1",
  preferredColumnWidth: "mattermostDeck.preferredColumnWidth.v1",
  paneGap: "mattermostDeck.paneGap.v1",
  showPaneResizeGuide: "mattermostDeck.showPaneResizeGuide.v1",
  postDisplayStyle: "mattermostDeck.postDisplayStyle.v1",
  postAvatarMattermost: "mattermostDeck.postAvatarMattermost.v1",
  postAvatarStandard: "mattermostDeck.postAvatarStandard.v1",
  postAvatarCompact: "mattermostDeck.postAvatarCompact.v1",
  postFoldLines: "mattermostDeck.postFoldLines.v1",
  teammateNamePreference: "mattermostDeck.teammateNamePreference.v1",
  postClockPreference: "mattermostDeck.postClockPreference.v1",
  postTimeZonePreference: "mattermostDeck.postTimeZonePreference.v1",
  // Read-only legacy keys for existing profiles.
  compactMode: "mattermostDeck.compactMode.v1",
  columnColorEnabled: "mattermostDeck.columnColorEnabled.v1",
  columnIdentityMode: "mattermostDeck.columnIdentityMode.v1",
  postClickAction: "mattermostDeck.postClickAction.v1",
  highlightKeywords: "mattermostDeck.highlightKeywords.v1",
  highlightOwnMentions: "mattermostDeck.highlightOwnMentions.v1",
  highlightBroadcastMentions: "mattermostDeck.highlightBroadcastMentions.v1",
  columnColors: "mattermostDeck.columnColors.v1",
  showImagePreviews: "mattermostDeck.showImagePreviews.v1",
  showPostReactions: "mattermostDeck.showPostReactions.v1",
  showPaneArrivals: "mattermostDeck.showPaneArrivals.v1",
  highZIndex: "mattermostDeck.highZIndex.v1",
  reversedPostOrder: "mattermostDeck.reversedPostOrder.v1",
  mattermostPostStyle: "mattermostDeck.mattermostPostStyle.v1",
  alwaysFollowNewPosts: "mattermostDeck.alwaysFollowNewPosts.v1",
  persistMentionCache: "mattermostDeck.persistMentionCache.v1",
} as const;

export const DEFAULT_COLUMN_COLORS: ColumnColorSettings = {
  mentions: "#2f6fed",
  channelWatch: "#1f9d7a",
  dmWatch: "#8b5cf6",
  keywordWatch: "#d97706",
  search: "#0891b2",
  saved: "#c2410c",
  diagnostics: "#64748b",
};

export const DEFAULT_SETTINGS: DeckSettings = {
  ...PERFORMANCE_DEFAULTS,
  serverUrl: "",
  teamSlug: "",
  wsPat: "",
  wsPatServerUrl: "",
  persistPat: false,
  pollingIntervalSeconds: 45,
  allowedRouteKinds: "channels,messages,pl,threads",
  healthCheckPath: "/api/v4/users/me",
  theme: "mattermost",
  language: SYSTEM_DECK_LANGUAGE,
  fontScalePercent: 95,
  preferredRailWidth: 720,
  autoAdjustThreadLayout: true,
  preferredColumnWidth: DEFAULT_PREFERRED_COLUMN_WIDTH,
  paneGap: DEFAULT_DECK_PANE_GAP,
  showPaneResizeGuide: true,
  postDisplayStyle: "mattermost",
  ...DEFAULT_POST_AVATARS,
  postFoldLines: DEFAULT_POST_FOLD_LINES,
  teammateNamePreference: "mattermost",
  postClockPreference: "mattermost",
  postTimeZonePreference: "mattermost",
  columnColorEnabled: false,
  postClickAction: "ask",
  highlightKeywords: "",
  highlightOwnMentions: true,
  highlightBroadcastMentions: true,
  columnColors: DEFAULT_COLUMN_COLORS,
  showImagePreviews: true,
  showPostReactions: true,
  showPaneArrivals: true,
  highZIndex: false,
  reversedPostOrder: false,
  alwaysFollowNewPosts: false,
  // Reuse the bounded extension-owned display cache after browser restarts.
  // Loading settings still preserves an existing explicit opt-out.
  persistMentionCache: true,
};
export const MIN_POLLING_INTERVAL_SECONDS = 15;
export const MAX_POLLING_INTERVAL_SECONDS = 300;
export const MIN_FONT_SCALE_PERCENT = 80;
export const MAX_FONT_SCALE_PERCENT = 140;
export const MIN_PREFERRED_RAIL_WIDTH = 360;
export const MAX_PREFERRED_RAIL_WIDTH = 1400;
const LEGACY_DEFAULT_ALLOWED_ROUTE_KINDS = "channels,messages,pl";

function isMattermostUiRoute(pathname: string): boolean {
  const segments = pathname.split("/").filter(Boolean);
  return segments.some((segment, index) => {
    if (index === 0) {
      return false;
    }

    // These route segments identify a team-scoped Mattermost screen. The team
    // slug and the deployment base path cannot be distinguished reliably from
    // the URL alone, so reject the screen URL instead of silently treating it
    // as the Site URL and generating invalid /api/v4 paths beneath it.
    if (index >= segments.length - 1) {
      return false;
    }
    return (
      segment === "channels" ||
      segment === "messages" ||
      segment === "pl" ||
      segment === "threads"
    );
  });
}

export function normaliseServerUrl(value: string | null): string {
  if (!value) {
    return "";
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return "";
  }

  try {
    const url = new URL(trimmed);
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      return "";
    }

    const hostname = url.hostname.toLowerCase();
    const isLoopback =
      hostname === "localhost" ||
      hostname.endsWith(".localhost") ||
      hostname === "127.0.0.1" ||
      hostname === "[::1]";
    if (url.protocol === "http:" && !isLoopback) {
      return "";
    }

    const hashPath = url.hash.startsWith("#/") ? url.hash.slice(1) : "";
    if (isMattermostUiRoute(url.pathname) || (hashPath && isMattermostUiRoute(hashPath))) {
      return "";
    }

    const pathname = url.pathname.replace(/\/+$/, "");
    return `${url.origin}${pathname === "/" ? "" : pathname}`;
  } catch {
    return "";
  }
}

export function normaliseTeamSlug(value: string | null): string {
  return value?.trim().replace(/^\/+|\/+$/g, "") ?? "";
}

export function normalisePollingIntervalSeconds(value: number | string | null): number {
  const parsed = typeof value === "number" ? value : Number(value ?? DEFAULT_SETTINGS.pollingIntervalSeconds);
  if (!Number.isFinite(parsed)) {
    return DEFAULT_SETTINGS.pollingIntervalSeconds;
  }

  return Math.min(MAX_POLLING_INTERVAL_SECONDS, Math.max(MIN_POLLING_INTERVAL_SECONDS, Math.round(parsed)));
}

export function normaliseFontScalePercent(value: number | string | null): number {
  const parsed = typeof value === "number" ? value : Number(value ?? DEFAULT_SETTINGS.fontScalePercent);
  if (!Number.isFinite(parsed)) {
    return DEFAULT_SETTINGS.fontScalePercent;
  }

  return Math.min(MAX_FONT_SCALE_PERCENT, Math.max(MIN_FONT_SCALE_PERCENT, Math.round(parsed)));
}

export function normalisePreferredRailWidth(value: number | string | null): number {
  const parsed = typeof value === "number" ? value : Number(value ?? DEFAULT_SETTINGS.preferredRailWidth);
  if (!Number.isFinite(parsed)) {
    return DEFAULT_SETTINGS.preferredRailWidth;
  }

  return Math.min(MAX_PREFERRED_RAIL_WIDTH, Math.max(MIN_PREFERRED_RAIL_WIDTH, Math.round(parsed)));
}


export function normaliseAllowedRouteKinds(value: string | null): string {
  const raw = value?.trim() ?? "";
  if (!raw) {
    return DEFAULT_SETTINGS.allowedRouteKinds;
  }

  const allowed = raw
    .split(",")
    .map((part) => part.trim().toLowerCase())
    .filter(
      (part) =>
        part === "channels" ||
        part === "messages" ||
        part === "pl" ||
        part === "threads",
    );

  if (allowed.length === 0) {
    return DEFAULT_SETTINGS.allowedRouteKinds;
  }

  return [...new Set(allowed)].join(",");
}

export function normaliseHealthCheckPath(value: string | null): string {
  const raw = value?.trim() ?? "";
  if (!raw) {
    return DEFAULT_SETTINGS.healthCheckPath;
  }

  try {
    const parsed = raw.startsWith("http://") || raw.startsWith("https://") ? new URL(raw) : null;
    const candidate = parsed ? parsed.pathname : raw;
    const path = candidate.startsWith("/") ? candidate : `/${candidate}`;
    return /^\/api\/v4(?:\/|$)/.test(path) ? path : DEFAULT_SETTINGS.healthCheckPath;
  } catch {
    return DEFAULT_SETTINGS.healthCheckPath;
  }
}

function normalisePersistPat(value: unknown): boolean {
  return value === true || value === "true" || value === 1 || value === "1";
}

function normaliseBoolean(value: unknown, fallback = false): boolean {
  if (value === undefined || value === null) {
    return fallback;
  }

  return value === true || value === "true" || value === 1 || value === "1";
}

function isHexColor(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value.trim());
}

function normaliseColumnColors(value: unknown): ColumnColorSettings {
  const next = { ...DEFAULT_COLUMN_COLORS };
  if (!value || typeof value !== "object") {
    return next;
  }

  for (const key of Object.keys(DEFAULT_COLUMN_COLORS) as ColumnColorKey[]) {
    const candidate = (value as Record<string, unknown>)[key];
    if (isHexColor(candidate)) {
      next[key] = candidate.trim();
    }
  }

  return next;
}

function parseJsonObject(value: string | null): unknown {
  if (!value) {
    return null;
  }

  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

export function originToPermissionPattern(origin: string): string | null {
  const normalized = normaliseServerUrl(origin);
  if (!normalized) {
    return null;
  }

  const url = new URL(normalized);
  // Chrome match patterns grant host access across ports and do not accept a
  // concrete port in the host component. Keep the port in serverUrl itself,
  // but omit it from permission checks and dynamic content-script matches.
  return `${url.protocol}//${url.hostname}/*`;
}

function normaliseTheme(value: string | null): DeckTheme {
  return value === "dark" || value === "light" || value === "system" || value === "mattermost" || isDeckThemePreset(value)
    ? value
    : DEFAULT_SETTINGS.theme;
}

function normaliseColumnColorEnabled(value: unknown, legacyIdentityMode?: string | null): boolean {
  if (value !== undefined && value !== null && value !== "") {
    return normaliseBoolean(value, DEFAULT_SETTINGS.columnColorEnabled);
  }

  return legacyIdentityMode === "color";
}

function normalisePostClickAction(value: string | null): PostClickAction {
  return value === "none" || value === "ask" || value === "navigate" ? value : DEFAULT_SETTINGS.postClickAction;
}

function normaliseHighlightKeywords(value: string | null): string {
  return value?.trim() ?? "";
}

async function loadScopedStoredString(baseKey: string, area: "local" | "session", profile: DeckProfileSummary): Promise<string | null> {
  const profileKey = getProfileStorageKey(profile.id, baseKey);
  if (await hasStoredValue(profileKey, area)) {
    return await loadStoredString(profileKey, area);
  }

  // An initialized profile may intentionally have cleared a value. Storage
  // removes empty strings, so the profile marker prevents that from reviving
  // a legacy global value on the next load.
  if (await hasStoredValue(getProfileStorageKey(profile.id, PROFILE_SETTINGS_INITIALIZED_KEY), "local")) {
    return null;
  }

  return await loadStoredString(baseKey, area);
}

const BOUND_PAT_PREFIX = "deck-pat:v1:";

function scopedPatValue(serverUrl: string, token: string): string {
  return serverUrl && token ? BOUND_PAT_PREFIX + JSON.stringify({ serverUrl, token }) : "";
}

function readPatValue(payload: string | null, serverUrl: string, legacyServerUrl: string): string {
  if (!payload) return "";
  if (!payload.startsWith(BOUND_PAT_PREFIX)) return legacyServerUrl === serverUrl ? payload : "";
  try {
    const value = JSON.parse(payload.slice(BOUND_PAT_PREFIX.length)) as { serverUrl?: string; token?: string } | null;
    return value?.serverUrl === serverUrl && typeof value.token === "string" ? value.token : "";
  } catch {
    return "";
  }
}

async function loadPat(area: "local" | "session", profile: DeckProfileSummary, serverUrl: string,
  scopedServerUrl: string, legacyServerUrl: string): Promise<string> {
  if (!serverUrl || (profile.origin !== "default" && new URL(serverUrl).origin !== profile.origin)) return "";
  const profileKey = getProfileStorageKey(profile.id, SETTINGS_KEYS.wsPat);
  if (await hasStoredValue(profileKey, area)) {
    return readPatValue(await loadStoredEncryptedString(profileKey, area), serverUrl, scopedServerUrl);
  }
  if (await hasStoredValue(getProfileStorageKey(profile.id, PROFILE_SETTINGS_INITIALIZED_KEY), "local")) return "";
  // The mutable global URL is only a mirror of the active profile, not the
  // owner of an old unscoped credential after the first connection change.
  if (legacyServerUrl !== serverUrl) return "";
  return readPatValue(await loadStoredEncryptedString(SETTINGS_KEYS.wsPat, area), serverUrl, legacyServerUrl);
}

/** Changing the connection cannot carry the current draft's credential with it. */
export function changeDeckServerUrl(draft: DeckSettings, saved: DeckSettings, rawUrl: string): DeckSettings {
  const next = normaliseServerUrl(rawUrl);
  if (next && next === draft.wsPatServerUrl) return { ...draft, serverUrl: rawUrl };
  if (next && next === saved.wsPatServerUrl) {
    return { ...draft, serverUrl: rawUrl, wsPat: saved.wsPat, wsPatServerUrl: next, persistPat: saved.persistPat };
  }
  return { ...draft, serverUrl: rawUrl, wsPat: "", wsPatServerUrl: "", persistPat: false };
}

async function loadAllowedRouteKinds(profile: DeckProfileSummary): Promise<string> {
  const allowedRouteKindsKey = getProfileStorageKey(profile.id, SETTINGS_KEYS.allowedRouteKinds);
  const migrationMarkerKey = getProfileStorageKey(
    profile.id,
    SETTINGS_KEYS.allowedRouteKindsThreadsMigration,
  );
  const hasScopedValue = await hasStoredValue(allowedRouteKindsKey, "local");
  const storedAllowedRouteKinds = await loadStoredString(
    hasScopedValue ? allowedRouteKindsKey : SETTINGS_KEYS.allowedRouteKinds,
    "local",
  );
  const normalized = normaliseAllowedRouteKinds(storedAllowedRouteKinds);
  const migrationCompleted = await loadStoredString(migrationMarkerKey, "local");

  if (
    migrationCompleted !== "true" &&
    storedAllowedRouteKinds !== null &&
    normalized === LEGACY_DEFAULT_ALLOWED_ROUTE_KINDS
  ) {
    const migrated = `${LEGACY_DEFAULT_ALLOWED_ROUTE_KINDS},threads`;
    await saveStoredStrings({
      [allowedRouteKindsKey]: migrated,
      [migrationMarkerKey]: "true",
    });
    return migrated;
  }

  return normalized;
}

export type LoadedDeckSettings = DeckSettings & { activeProfileId: string };

export async function loadDeckSettings(origin?: string): Promise<LoadedDeckSettings> {
  // Resolve the active profile once so every setting comes from the same profile.
  const profile = await loadCurrentDeckProfile(origin);
  const legacyServerUrl = normaliseServerUrl(await legacyPatScope());
  const scopedServerUrl = normaliseServerUrl(await loadStoredString(getProfileStorageKey(profile.id, SETTINGS_KEYS.serverUrl)));
  const serverUrl = scopedServerUrl || (legacyServerUrl && new URL(legacyServerUrl).origin === profile.origin
    ? legacyServerUrl : normaliseServerUrl(await loadScopedStoredString(SETTINGS_KEYS.serverUrl, "local", profile)));
  const wsPatServerUrl = serverUrl && (profile.origin === "default" || new URL(serverUrl).origin === profile.origin) ? serverUrl : "";
  const [
    teamSlug,
    wsPatPersistent,
    wsPatSession,
    persistPat,
    pollingIntervalSeconds,
    allowedRouteKinds,
    healthCheckPath,
    theme,
    language,
    fontScalePercent,
    preferredRailWidth,
    autoAdjustThreadLayout,
    preferredColumnWidth,
    paneGap,
    showPaneResizeGuide,
    compactMode,
    postDisplayStyle,
    postAvatarMattermost,
    postAvatarStandard,
    postAvatarCompact,
    postFoldLines,
    teammateNamePreference,
    postClockPreference,
    postTimeZonePreference,
    freshPostDisplayDefault,
    columnColorEnabled,
    columnIdentityMode,
    postClickAction,
    highlightKeywords,
    highlightOwnMentions,
    highlightBroadcastMentions,
    columnColors,
    showImagePreviews,
    showPostReactions,
    showPaneArrivals,
    highZIndex,
    reversedPostOrder,
    mattermostPostStyle,
    alwaysFollowNewPosts,
    persistMentionCache,
    performanceSettings,
  ] = await Promise.all([
    loadScopedStoredString(SETTINGS_KEYS.teamSlug, "local", profile),
    loadPat("local", profile, wsPatServerUrl, scopedServerUrl, legacyServerUrl),
    loadPat("session", profile, wsPatServerUrl, scopedServerUrl, legacyServerUrl),
    loadScopedStoredString(SETTINGS_KEYS.persistPat, "local", profile),
    loadScopedStoredString(SETTINGS_KEYS.pollingIntervalSeconds, "local", profile),
    loadAllowedRouteKinds(profile),
    loadScopedStoredString(SETTINGS_KEYS.healthCheckPath, "local", profile),
    loadScopedStoredString(SETTINGS_KEYS.theme, "local", profile),
    loadScopedStoredString(SETTINGS_KEYS.language, "local", profile),
    loadScopedStoredString(SETTINGS_KEYS.fontScalePercent, "local", profile),
    loadScopedStoredString(SETTINGS_KEYS.preferredRailWidth, "local", profile),
    loadScopedStoredString(SETTINGS_KEYS.autoAdjustThreadLayout, "local", profile),
    loadScopedStoredString(SETTINGS_KEYS.preferredColumnWidth, "local", profile),
    loadScopedStoredString(SETTINGS_KEYS.paneGap, "local", profile),
    loadScopedStoredString(SETTINGS_KEYS.showPaneResizeGuide, "local", profile),
    loadScopedStoredString(SETTINGS_KEYS.compactMode, "local", profile),
    loadScopedStoredString(SETTINGS_KEYS.postDisplayStyle, "local", profile),
    loadScopedStoredString(SETTINGS_KEYS.postAvatarMattermost, "local", profile),
    loadScopedStoredString(SETTINGS_KEYS.postAvatarStandard, "local", profile),
    loadScopedStoredString(SETTINGS_KEYS.postAvatarCompact, "local", profile),
    loadScopedStoredString(SETTINGS_KEYS.postFoldLines, "local", profile),
    loadScopedStoredString(SETTINGS_KEYS.teammateNamePreference, "local", profile),
    loadScopedStoredString(SETTINGS_KEYS.postClockPreference, "local", profile),
    loadScopedStoredString(SETTINGS_KEYS.postTimeZonePreference, "local", profile),
    loadStoredString(POST_DISPLAY_DEFAULT_STORAGE_KEY, "local"),
    loadScopedStoredString(SETTINGS_KEYS.columnColorEnabled, "local", profile),
    loadScopedStoredString(SETTINGS_KEYS.columnIdentityMode, "local", profile),
    loadScopedStoredString(SETTINGS_KEYS.postClickAction, "local", profile),
    loadScopedStoredString(SETTINGS_KEYS.highlightKeywords, "local", profile),
    loadScopedStoredString(SETTINGS_KEYS.highlightOwnMentions, "local", profile),
    loadScopedStoredString(SETTINGS_KEYS.highlightBroadcastMentions, "local", profile),
    loadScopedStoredString(SETTINGS_KEYS.columnColors, "local", profile),
    loadScopedStoredString(SETTINGS_KEYS.showImagePreviews, "local", profile),
    loadScopedStoredString(SETTINGS_KEYS.showPostReactions, "local", profile),
    loadScopedStoredString(SETTINGS_KEYS.showPaneArrivals, "local", profile),
    loadScopedStoredString(SETTINGS_KEYS.highZIndex, "local", profile),
    loadScopedStoredString(SETTINGS_KEYS.reversedPostOrder, "local", profile),
    loadScopedStoredString(SETTINGS_KEYS.mattermostPostStyle, "local", profile),
    loadScopedStoredString(SETTINGS_KEYS.alwaysFollowNewPosts, "local", profile),
    loadScopedStoredString(SETTINGS_KEYS.persistMentionCache, "local", profile),
    loadPerformanceSettings(profile),
  ]);

  return {
    ...performanceSettings,
    serverUrl,
    wsPatServerUrl,
    teamSlug: normaliseTeamSlug(teamSlug),
    wsPat: (normalisePersistPat(persistPat) ? wsPatPersistent : wsPatSession) ?? DEFAULT_SETTINGS.wsPat,
    persistPat: normalisePersistPat(persistPat),
    pollingIntervalSeconds: normalisePollingIntervalSeconds(pollingIntervalSeconds),
    allowedRouteKinds,
    healthCheckPath: normaliseHealthCheckPath(healthCheckPath),
    theme: normaliseTheme(theme),
    language: normaliseDeckLanguagePreference(language),
    fontScalePercent: normaliseFontScalePercent(fontScalePercent),
    preferredRailWidth: normalisePreferredRailWidth(preferredRailWidth),
    autoAdjustThreadLayout: normaliseBoolean(
      autoAdjustThreadLayout,
      DEFAULT_SETTINGS.autoAdjustThreadLayout,
    ),
    preferredColumnWidth: normalisePreferredColumnWidth(preferredColumnWidth),
    paneGap: normaliseDeckPaneGap(paneGap),
    showPaneResizeGuide: normaliseBoolean(showPaneResizeGuide, DEFAULT_SETTINGS.showPaneResizeGuide),
    postDisplayStyle: resolvePostDisplayStyle(postDisplayStyle, compactMode, mattermostPostStyle, freshPostDisplayDefault),
    postAvatarMattermost: normalisePostAvatarMode("mattermost", postAvatarMattermost),
    postAvatarStandard: normalisePostAvatarMode("standard", postAvatarStandard),
    postAvatarCompact: normalisePostAvatarMode("compact", postAvatarCompact),
    postFoldLines: normalisePostFoldLines(postFoldLines),
    teammateNamePreference: normaliseTeammateNamePreference(teammateNamePreference),
    postClockPreference: normalisePostClockPreference(postClockPreference),
    postTimeZonePreference: normalisePostTimeZonePreference(postTimeZonePreference),
    columnColorEnabled: normaliseColumnColorEnabled(columnColorEnabled, columnIdentityMode),
    postClickAction: normalisePostClickAction(postClickAction),
    highlightKeywords: normaliseHighlightKeywords(highlightKeywords),
    highlightOwnMentions: normaliseBoolean(highlightOwnMentions, DEFAULT_SETTINGS.highlightOwnMentions),
    highlightBroadcastMentions: normaliseBoolean(highlightBroadcastMentions, DEFAULT_SETTINGS.highlightBroadcastMentions),
    columnColors: normaliseColumnColors(parseJsonObject(columnColors)),
    showImagePreviews: normaliseBoolean(showImagePreviews, DEFAULT_SETTINGS.showImagePreviews),
    showPostReactions: normaliseBoolean(showPostReactions, DEFAULT_SETTINGS.showPostReactions),
    showPaneArrivals: normaliseBoolean(showPaneArrivals, DEFAULT_SETTINGS.showPaneArrivals),
    activeProfileId: profile.id,
    highZIndex: normaliseBoolean(highZIndex, DEFAULT_SETTINGS.highZIndex),
    reversedPostOrder: normaliseBoolean(reversedPostOrder, DEFAULT_SETTINGS.reversedPostOrder),
    alwaysFollowNewPosts: normaliseBoolean(alwaysFollowNewPosts, DEFAULT_SETTINGS.alwaysFollowNewPosts),
    persistMentionCache: normaliseBoolean(persistMentionCache, DEFAULT_SETTINGS.persistMentionCache),
  };
}

async function loadPerformanceSettings(profile: DeckProfileSummary): Promise<PerformanceSettings> {
  const entries = await Promise.all(
    (Object.keys(PERFORMANCE_DEFAULTS) as (keyof PerformanceSettings)[]).map(async (key) => {
      const stored = await loadScopedStoredString(SETTINGS_KEYS[key], "local", profile);
      return [key, stored ?? PERFORMANCE_DEFAULTS[key]] as const;
    }),
  );
  return normalizePerformanceSettings(Object.fromEntries(entries));
}

const APPEARANCE_STORAGE_ENCODERS = {
  theme: normaliseTheme,
  language: normaliseDeckLanguagePreference,
  fontScalePercent: (value: number) => String(normaliseFontScalePercent(value)),
  preferredRailWidth: (value: number) => String(normalisePreferredRailWidth(value)),
  autoAdjustThreadLayout: String,
  preferredColumnWidth: (value: number) => String(normalisePreferredColumnWidth(value)),
  paneGap: (value: DeckPaneGap) => String(normaliseDeckPaneGap(value)),
  showPaneResizeGuide: String,
  postDisplayStyle: (value: PostDisplayStyle) => value,
  postAvatarMattermost: (value: PostAvatarMode) => normalisePostAvatarMode("mattermost", value),
  postAvatarStandard: (value: PostAvatarMode) => normalisePostAvatarMode("standard", value),
  postAvatarCompact: (value: PostAvatarMode) => normalisePostAvatarMode("compact", value),
  postFoldLines: (value: number) => String(normalisePostFoldLines(value)),
  teammateNamePreference: normaliseTeammateNamePreference,
  postClockPreference: normalisePostClockPreference,
  postTimeZonePreference: normalisePostTimeZonePreference,
  columnColorEnabled: String,
  columnColors: (value: ColumnColorSettings) => JSON.stringify(normaliseColumnColors(value)),
  showImagePreviews: String,
  showPostReactions: String,
  reversedPostOrder: String,
};

export type AppearanceKey = keyof typeof APPEARANCE_STORAGE_ENCODERS;
export type AppearancePatch = Partial<Pick<DeckSettings, AppearanceKey>>;
export const APPEARANCE_KEYS = Object.keys(APPEARANCE_STORAGE_ENCODERS) as AppearanceKey[];

function appearanceStorageValues(profileId: string, patch: AppearancePatch): Record<string, string> {
  const values: Record<string, string> = {};
  const set = <K extends AppearanceKey>(key: K, value: DeckSettings[K]) => {
    const encode = APPEARANCE_STORAGE_ENCODERS[key] as (value: DeckSettings[K]) => string;
    values[getProfileStorageKey(profileId, SETTINGS_KEYS[key])] = encode(value);
  };
  for (const key of APPEARANCE_KEYS) {
    const value = patch[key];
    if (value !== undefined) set(key, value);
  }
  if (patch.columnColorEnabled !== undefined) {
    values[getProfileStorageKey(profileId, SETTINGS_KEYS.columnIdentityMode)] = patch.columnColorEnabled ? "color" : "icon";
  }
  return values;
}

function withAppearanceWriteLock(profileId: string, write: () => Promise<void>): Promise<void> {
  // All Options tabs share the extension origin. Serialize the first full
  // save's read-and-seed operation with appearance patches for this profile.
  const locks = globalThis.navigator?.locks;
  return locks ? locks.request(`mattermostDeck.appearance:${profileId}`, write) : write();
}

/** Patch the profile shown in Options, not the active connection or its credentials. */
export async function saveDeckAppearance(profileId: string, patch: AppearancePatch): Promise<void> {
  await withAppearanceWriteLock(profileId, () => saveStoredStrings(appearanceStorageValues(profileId, patch)));
}

async function appearanceForFullSave(profileId: string, settings: DeckSettings, keepSavedAppearanceOf?: string) {
  if (keepSavedAppearanceOf !== profileId) return appearanceStorageValues(profileId, settings);
  if (await hasStoredValue(getProfileStorageKey(profileId, PROFILE_SETTINGS_INITIALIZED_KEY))) return {};

  // The first full save ends legacy fallback. Seed missing fields, but another
  // tab may already have autosaved scoped appearance without initializing it.
  const seed = appearanceStorageValues(profileId, settings);
  await Promise.all(Object.keys(seed).map(async key => {
    if (await hasStoredValue(key)) delete seed[key];
  }));
  return seed;
}

export async function saveDeckSettings(settings: DeckSettings, origin?: string, keepSavedAppearanceOf?: string): Promise<void> {
  const normalizedServerUrl = normaliseServerUrl(settings.serverUrl);
  // The profile registry normalizes its argument to an origin. The credential
  // remains bound to normalizedServerUrl, including a deployment subpath.
  const profile = await loadCurrentDeckProfile(normalizedServerUrl || origin);
  const profileKey = (baseKey: string) => getProfileStorageKey(profile.id, baseKey);
  const legacyServerUrl = normaliseServerUrl(await legacyPatScope(true));
  const scopedServerUrl = normaliseServerUrl(await loadStoredString(profileKey(SETTINGS_KEYS.serverUrl)));
  const draftOwnsConnection = Boolean(normalizedServerUrl && normaliseServerUrl(settings.wsPatServerUrl) === normalizedServerUrl);
  const savedPreferenceMatches = Boolean(normalizedServerUrl && (scopedServerUrl || legacyServerUrl) === normalizedServerUrl);
  const persistPat = normalisePersistPat(draftOwnsConnection
    ? settings.persistPat
    : savedPreferenceMatches && await loadScopedStoredString(SETTINGS_KEYS.persistPat, "local", profile));
  const normalizedPat = draftOwnsConnection ? settings.wsPat.trim()
    : await loadPat(persistPat ? "local" : "session", profile, normalizedServerUrl, scopedServerUrl, legacyServerUrl);
  const credential = scopedPatValue(normalizedServerUrl, normalizedPat);
  const performanceSettings = normalizePerformanceSettings(settings);
  const localPat = await encodeStoredEncryptedString(persistPat ? credential : "");
  const sessionPat = await encodeStoredEncryptedString(persistPat ? "" : credential);

  // Commit the session-only credential first. If session storage is
  // unavailable, fail before any persistent setting can claim the save
  // succeeded or leave a partially updated profile behind.
  await saveStoredStrings({ [profileKey(SETTINGS_KEYS.wsPat)]: sessionPat }, "session");

  if (scopedServerUrl !== normalizedServerUrl && !localPat) {
    // Chrome stores nonempty values before removing empty keys. Bind any old
    // scoped token to its original URL before the new URL becomes observable,
    // or remove it if that old URL cannot be established.
    const localKey = profileKey(SETTINGS_KEYS.wsPat);
    if (await hasStoredValue(localKey, "local")) {
      const previousValue = await loadStoredEncryptedString(localKey, "local");
      if (!previousValue?.startsWith(BOUND_PAT_PREFIX)) {
        await saveStoredStrings({
          [localKey]: await encodeStoredEncryptedString(scopedPatValue(scopedServerUrl, previousValue ?? "")),
        });
      }
    }
  }

  await Promise.all([
    // Keep the active server URL available to extension-only contexts such as
    // the service worker and popup. All remaining settings stay profile-scoped.
    saveStoredStrings({ [SETTINGS_KEYS.serverUrl]: normalizedServerUrl }),
    withAppearanceWriteLock(profile.id, async () => saveStoredStrings({
      ...Object.fromEntries(
        (Object.keys(PERFORMANCE_DEFAULTS) as (keyof PerformanceSettings)[])
          .map((key) => [profileKey(SETTINGS_KEYS[key]), String(performanceSettings[key])]),
      ),
      [profileKey(SETTINGS_KEYS.serverUrl)]: normalizedServerUrl,
      [profileKey(SETTINGS_KEYS.teamSlug)]: normaliseTeamSlug(settings.teamSlug),
      [profileKey(SETTINGS_KEYS.persistPat)]: persistPat ? "true" : "false",
      [profileKey(SETTINGS_KEYS.wsPat)]: localPat,
      [profileKey(SETTINGS_KEYS.pollingIntervalSeconds)]: String(normalisePollingIntervalSeconds(settings.pollingIntervalSeconds)),
      [profileKey(SETTINGS_KEYS.allowedRouteKinds)]: normaliseAllowedRouteKinds(settings.allowedRouteKinds),
      [profileKey(SETTINGS_KEYS.allowedRouteKindsThreadsMigration)]: "true",
      [profileKey(SETTINGS_KEYS.healthCheckPath)]: normaliseHealthCheckPath(settings.healthCheckPath),
      ...await appearanceForFullSave(profile.id, settings, keepSavedAppearanceOf),
      [profileKey(SETTINGS_KEYS.postClickAction)]: normalisePostClickAction(settings.postClickAction),
      [profileKey(SETTINGS_KEYS.highlightKeywords)]: normaliseHighlightKeywords(settings.highlightKeywords),
      [profileKey(SETTINGS_KEYS.highlightOwnMentions)]: String(settings.highlightOwnMentions),
      [profileKey(SETTINGS_KEYS.highlightBroadcastMentions)]: String(settings.highlightBroadcastMentions),
      [profileKey(SETTINGS_KEYS.showPaneArrivals)]: settings.showPaneArrivals ? "true" : "false",
      [profileKey(SETTINGS_KEYS.highZIndex)]: settings.highZIndex ? "true" : "false",
      [profileKey(SETTINGS_KEYS.alwaysFollowNewPosts)]: settings.alwaysFollowNewPosts ? "true" : "false",
      [profileKey(SETTINGS_KEYS.persistMentionCache)]: settings.persistMentionCache ? "true" : "false",
      [profileKey(PROFILE_SETTINGS_INITIALIZED_KEY)]: "true",
    })),
  ]);

  // Saving a connection is also selecting it. Keep the registry's last-active
  // profile aligned with the settings just written for background readers.
  await switchDeckProfile(profile.id);
}

function isSettingsChangeKey(key: string): boolean {
  return Object.values(SETTINGS_KEYS).some((baseKey) => key === baseKey || key === `${baseKey}.profile.` || key.startsWith(`${baseKey}.profile.`));
}

export function subscribeDeckSettings(listener: (settings: LoadedDeckSettings) => void): () => void {
  if (!chrome.storage?.onChanged) {
    return () => undefined;
  }

  let latestRevision = 0;
  let disposed = false;
  const handleChange = (changes: Record<string, chrome.storage.StorageChange>, areaName: string) => {
    if (areaName !== "local" && areaName !== "session") {
      return;
    }

    const changedKeys = Object.keys(changes);
    if (!changedKeys.some((key) => key === PROFILES_STORAGE_KEY || key === POST_DISPLAY_DEFAULT_STORAGE_KEY || isSettingsChangeKey(key))) {
      return;
    }

    const revision = ++latestRevision;
    void loadDeckSettings()
      .then((settings) => {
        if (!disposed && revision === latestRevision) listener(settings);
      })
      .catch(() => undefined);
  };

  chrome.storage.onChanged.addListener(handleChange);
  return () => {
    disposed = true;
    latestRevision += 1;
    chrome.storage.onChanged.removeListener(handleChange);
  };
}

export function resolveTheme(theme: DeckTheme): Exclude<DeckTheme, "system"> {
  if (theme !== "system") {
    return theme;
  }

  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}
