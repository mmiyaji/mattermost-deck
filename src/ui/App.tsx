import { AttachmentDownload, ImageLightbox, PdfLightbox, type AttachmentPreviewAuthor } from "./AttachmentPreview";
import { NO_POST_HIGHLIGHTS, withSearchHighlights, type PostHighlights } from "./postHighlights";
import { indexReplySources, replySourcePreview, resolveReplySource } from "./replySource";
import { indexReplyParticipation, isReplyLineEmphasized, ReplyNotificationContext } from "./replyLine";
import { ConnectionBadge, type ApiHealth } from "./ConnectionBadge";
import { ConnectionNotice, canRetryDeckConnectionNotice, syncConnectionFailed, type DeckConnectionNotice } from "./ConnectionNotice";
import { lastPostSyncSuccess, recordPostSyncSuccess, subscribePostSyncSuccess } from "../postSyncClock";
import { getDeckThemePresetStyle, isDeckThemePreset } from "./deckThemePresets";
import { useDeckLayout, useRecentTargets, isSavedView, useSavedViews, clampRailWidth, useStoredBoolean } from "./deckStateHooks";
import { useInitialLayout } from "./firstUse";
import { extractMattermostThemeStyle, type MattermostThemeStyle, toDeckDebugStyleRecord, getMattermostThemeCacheStorageKey, loadCachedMattermostThemeStyle, useMattermostThemeStyle } from "./mattermostTheme";
import { IconFileGeneric, IconFileText, IconFilePdf, IconFileArchive, IconFileSpreadsheet, IconFileVideo, IconFileAudio, IconFileCode, FileTypeIcon } from "./fileIcons";
import { MentionPaneEmpty, MentionPaneLoading } from "./MentionPaneEmpty";
import { ChevronIcon, CloseIcon, ArrowIcon, FocusIcon, DrawerToggleIcon, DeckBrandIcon, SettingsIcon, PlusIcon, AddDeckRowIcon, ViewMenuIcon, ViewsIcon, HamburgerIcon, RefreshIcon, JumpToLatestIcon, SearchIcon, PaneReorderGripIcon } from "./icons";
import { isInitialPostWindow } from "./postListWindow";
import { isReviewContextInvalidated } from "./reviewStorageClient";
import { persistUiSetting, STORAGE_ERROR_EVENT } from "./storageFailure";
import { useChannelDirectory } from "./useChannelDirectory";
import { useUserDirectory } from "./useUserDirectory";
import { MEMORY_METADATA_TTL_MS } from "./memoryDirectory";
import { VirtualPostList, setCompactWidthChange } from "./VirtualPostList";
import { initialWatchHistoryHeights } from "./initialPostHeights";
import { createPaneArrivals, EMPTY_PANE_ARRIVALS, PaneArrivalsContext, revealArrivalPane, usePaneArrivals } from "./paneArrivals";
import { createPaneArrivalMuteStore, getPaneArrivalMuteTargets, PaneArrivalMuteContext, usePaneArrivalMute } from "./paneArrivalMute";
import { useSharedMentionState } from "./sharedMentionState";
import { mentionFeedOwnerKey, reconcileMentionFeedOwners } from "./mentionFeedOwners";
import { useMentionExclusions, isMentionExcluded } from "./mentionExclusions";
import { MentionExclusionControls, MentionPostMenu, type ExclusionFeedback } from "./MentionExclusionControls";
import { PostLinkMenu, type PostLinkMenuLabels } from "./PostLinkMenu";
import { canOfferNativeSave, createNativeSavedPosts, emptySavedListRevision, emptySavedListSubscription, NativeSavedPostsContext } from "./nativeSavedPosts";
import { getConfirmedPostThread, PostThreadActionContext, PostThreadIcon } from "./PostThreadAction";
import { PostThreadPreview } from "./PostThreadPreview";
import { jumpToNativePost } from "./NativePostJump";
import { PostSurroundingPanel, PostSurroundingUsersContext, usePostDetail, type OpenPostSurrounding } from "./PostSurrounding";
import { SearchFilterControls, type SearchFilterOption } from "./SearchFilterControls";
import { ingestReview, recordKnownReviewDeletions, reviewPrefix, reviewScope, useMentionReview } from "./mentionReview";
import { shouldReuseMentionTeamScan, mentionTeamUnreadSignature, canSkipEmptyMentionTeamSearch } from "./mentionScanPlan";
import { mentionScanSignature, rememberMentionScan } from "./mentionScanCache";
import { startVisiblePolling } from "./visiblePolling";
import { ColumnTypeIcon } from "./ColumnTypeIcon";
import { preservePaneScroll } from "./paneScroll";
import { usePaneReorder } from "./usePaneReorder";
import { channelPanesNeedingTeam } from "./paneHeaderContext";
import { describePaneMerge, mergeChannelPanes, splitChannelPanes } from "./paneMerge";
import { useAddedPaneCue } from "./useAddedPaneCue";
import { getFullHeightAutoColumnWidth, MIN_PREFERRED_COLUMN_WIDTH, shouldScrollFullHeightWorkspace } from "./columnWidth";
import { movePaneRelative, movePaneByKey, paneRow, initialisePaneRows, balancePaneRows, occupiedPaneRows, compactExtraPaneRows, dropFullHeightPane, orderWithoutFullHeightPane, toggleFullHeightPane, swapPaneIntoFullHeight, swapPaneSlots } from "./paneOrder";
import { RowSplitter } from "./RowSplitter";
import { normaliseRowSplit } from "./rowSplit";
import { RowHeightHandle } from "./RowHeightHandle";
import { MIN_DECK_ROW_HEIGHT, normaliseDeckRowHeights } from "./rowHeights";
import { PaneTitle } from "./PaneTitle";
import { ChannelMembersPopover, ChannelPaneDetails, ChannelPaneGlyph, ChannelPinnedPostsView } from "./ChannelPaneDetails";
import { PaneFrame } from "./PaneFrame";
import React, { useCallback, useContext, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { useDeckAreaDialog } from "./useDeckAreaDialog";
import { ShadowRootContext } from "./ShadowRootContext";
import i18n from "./i18n";
import { useTranslation } from "react-i18next";
import { FavoriteButton, FavoritesProvider, useFavorites } from "./FavoritesContext";
import { FAVORITES_REFRESH_MS } from "./favorites";
import { PaneSearchField, PaneSearchToggle, usePaneSearch, type PaneSearchState } from "./PaneSearch";
import {
  checkApiHealth,
  fetchPostFileInfos,
  getChannelByName,
  getChannelMembers,
  getWatchedChannelMemberCount,
  invalidateWatchedChannelMemberCount,
  observeWatchedChannelMemberCount,
  readWatchedChannelMemberCount,
  getChannelsByIds,
  getChannelMembersForCurrentUser,
  getChannelsForCurrentUser,
  getCurrentUser,
  getDirectChannelsForCurrentUser,
  getApiPerformanceSnapshot,
  getFlaggedPosts,
  getMattermostConnectionGeneration,
  getOwnSavedPostIds,
  setOwnSavedPost,
  isExactMentionUsernameAbsent,
  getMattermostClientConfig,
  getMentionGroupsForUser,
  getUsersByUsernames,
  getPostsByIds,
  getPostThreadSince,
  getMentionThreadPosts,
  getCachedPostThreadContext,
  invalidatePostThreadContext,
  getPerformanceSettings,
  getPostThreadSinceWithMetadata,
  getRecentPosts,
  getTeamUnread,
  getTeamsForCurrentUser,
  getUserPreferences,
  getUserThreads,
  invalidateMentionMetadataCaches,
  invalidateBodyResponseCaches,
  invalidatePostByIdCache,
  getMyChannelMember,
  getMattermostUrl,
  viewChannel,
  readCurrentRoute,
  scanPostsSincePages,
  searchPostsInTeam,
  type CurrentRoute,
  type MattermostChannel,
  type MattermostChannelMember,
  type MattermostFileInfo,
  type MattermostPost,
  type MattermostTeam,
  type MattermostUser,
  type MattermostUserThread,
  type TeamUnread,
} from "../mattermost/api";
import { readMattermostHour12, readMattermostTimeZone } from "../mattermost/clockPreferences";
import { readMattermostNameSettings, resolveTeammateNameFormat, type TeammateNameFormat } from "../mattermost/displayNamePreferences";
import { getUserLabel, PostNameContext } from "./postName";
import { buildPostMentionNames, PostMentionNamesContext, ResolvePostMentionsContext } from "./postMentionNames";
import { createPostMentionLookup } from "./postMentionLookup";
import { PostClockContext, usePostClock, usePostClockValue } from "./postClock";
import { CompactPostLine } from "./CompactPostLine";
import { DEFAULT_POST_AVATARS, type PostAvatarSettings } from "./postAvatars";
import { listenForAppearancePreview } from "./appearancePreviewBridge";
import {
  appendPostedEvent,
  connectMattermostWebSocket,
  isChannelReadStateEvent,
  type PostedEvent,
  type WebSocketStatus,
} from "../mattermost/websocket";
import {
  createColumn,
  createDefaultLayout,
  effectiveAutoWidthLock,
  restorePaneWidths,
  snapshotPaneWidths,
  STORAGE_KEY,
  MAX_DECK_ROWS,
  isDeckRow,
  type DeckColumn,
  type DeckColumnType,
  type DeckRow,
} from "./layout";
import {
  loadStoredJson,
  loadStoredNumber,
  normaliseColumns,
  saveDeckLayoutMode,
  saveStoredJson,
  saveStoredNumber,
} from "./storage";
import { deckLayoutModeKey } from "../layoutStorageWriter";
import { getProfileStorageKey, loadCurrentDeckProfile, PROFILES_STORAGE_KEY } from "./profiles";
import { APP_VERSION } from "../version";
import { usePostStyleNotice } from "./postStyleNotice";
import { useFeatureUpdateNotice } from "./useFeatureUpdateNotice";
import { AUTO_WIDTH_FEATURE_NOTICE, POST_STYLE_FEATURE_NOTICE } from "../featureUpdateNotices";
import { AutoWidthUpdateBar } from "./AutoWidthUpdateBar";
import { useAutoWidthTrial } from "./autoWidthNotice";
import { usePaneWidthPreferences } from "./paneWidthPreferences";
import { useResolvedLanguage } from "./useResolvedLanguage";
import { usePointerTooltip } from "./usePointerTooltip";
import { DeckTooltipLayer } from "./DeckTooltipLayer";
import { PostStyleUpdateBar } from "./PostStyleUpdateBar";
import { getDeckDiagnosticsSnapshot, recordRenderCommit, recordSpecialMentionScan } from "../diagnostics";
import { addTraceEntry } from "../traceLog";
import { CustomSelect, SelectOptionCheck, type CustomSelectOption } from "./CustomSelect";
import { useAppText } from "./appText";
import { mergedWatchSourceKey, mergedWatchSources, type MergedWatchFeedResult } from "./mergedWatchFeed";
import { normaliseMergedWatchChannels, MERGED_WATCH_MAX_CHANNELS } from "./mergedWatchSelection";
import { isMergedWatchSourceUnavailable, useMergedWatchDocumentVisible, useMergedWatchFeed } from "./useMergedWatchFeed";
import { DiagnosticsPaneBody } from "./DiagnosticsPaneBody";
import { needsPaneSetup, PaneSettingsContext, paneSettingsDomId, PaneSettingsGroup, PaneSettingsPopover, usePaneSettingsState } from "./PaneSettingsPopover";
import {
  DEFAULT_COLUMN_COLORS,
  DEFAULT_SETTINGS,
  POST_FOLD_DISABLED,
  loadDeckSettings,
  MAX_PREFERRED_RAIL_WIDTH,
  MIN_PREFERRED_RAIL_WIDTH,
  normalisePreferredColumnWidth,
  normalisePreferredRailWidth,
  normaliseServerUrl,
  resolveTheme,
  subscribeDeckSettings,
  type ColumnColorKey,
  type ColumnColorSettings,
  type DeckLanguage,
  type DeckLanguagePreference,
  type DeckTheme,
  type PostClickAction,
  type PostDisplayStyle,
  type DeckSettings,
} from "./settings";
import {
  buildPostListEntries,
  buildSearchSnippet,
  expandSearchQueryForApi,
  extractSearchTerms,
  getCompactAuthorColor,
  getUserAvatarUrl,
  insertArrivalSeparator,
  mergePosts,
  renderCompactPostPreview,
  renderPostSnippet,
  resolvePostHighlights,
  summarisePost,
  type PostListEntry,
} from "./postHelpers";
import { shouldGroupAdjacentPosts } from "./postGrouping";
import { getPostPriority } from "./postPriority";
import { PostPriorityBadge } from "./PostPriorityBadge";
import { isPostPinned, PostPinnedBadge } from "./PostPinnedBadge";
import { isJoinLeaveNotice } from "./postSystemStyle";
import { shouldSuppressPostActivation } from "./postActivation";
import { createPostDisclosureMemory, pausePostDisclosureForWidthGesture, PostDisclosure, PostFoldingDisabledContext } from "./PostDisclosure";
import { PostReactions } from "./PostReactions";
import {
  focusMattermostPost,
  getDeckRoutePath,
  resolvePostChannelName,
  resolveDeckCurrentRoute,
} from "./mattermostNavigation";
import { resolveSavedPostTeam } from "./savedPostNavigation";
import { dedupeRecentTargets, type RecentChannelTarget } from "./recentTargets";
import { mapInBatches } from "./asyncBatch";
import { collectUnreadMentionThreads } from "./mentionThreadCollector";
import { useElementVisibility } from "./useElementVisibility";
import { useSyncLogStore, useSyncLogs, type SyncLogEntry, type SyncLogStore } from "./syncLogs";
import { reuseUnchangedPostState, type PostState } from "./postState";
import {
  calculateHostConstrainedRailLayout,
  calculateThreadAwareRailLayout,
  clampUserRailWidth,
  measureMattermostHostInsets,
  MIN_MANUAL_MATTERMOST_WIDTH,
  MIN_MATTERMOST_WIDTH,
  MIN_USABLE_COMPACT_RAIL_WIDTH,
  type MattermostHostLayout,
  type ResponsiveRailMode,
} from "./railLayout";
import { getLocalizedApiErrorMessage, isMattermostSessionExpiredError } from "./apiErrorMessage";
import { isTransientMattermostFailure } from "../mattermost/errors";
import { bindBodyCacheIdentity, bodyCachePrivacyEpoch, bodyCacheScopeMatches, subscribeBodyCacheClears } from "../bodyCachePrivacyClient";
import { getMattermostApiErrorStatus } from "../mattermost/errors";
import {
  applyMentionReadMarkers,
  buildMentionReadState,
  buildMentionSearchTerms,
  compactMentionReadState,
  filterActiveMentionPosts,
  filterUnreadMentionPosts,
  getEffectiveTeamMentionCount,
  getSearchCoveredUnreadThreadPosts,
  getMattermostMentionKeys,
  getUnreadPostsFromThread,
  hasMentionRelevantPostChanged,
  invalidateMentionReadMarkers,
  isCollapsedThreadsEnabled,
  mergeMentionReadMarkers,
  mergeMentionReadStates,
  postMatchesMentionCandidate,
  postMatchesRealtimeMentionCandidate,
  trailingPeriodMentionAlternates,
  postMatchesImplicitMention,
  type MattermostMentionKey,
  type MentionReadMarkers,
  type MentionReadState,
} from "./mentionFeed";
import {
  buildMentionCacheEntryId,
  clearPersistedMentionCache,
  loadMentionCache,
  removeMentionCache,
  saveMentionCache,
  getMentionCacheMetadataIds,
  type MentionCacheContext,
} from "./mentionCache";
import {
  shouldCaptureMentionDisplaySnapshot,
  isAtLatestMentionEdge,
  summariseMentionPresentationChanges,
  reconcileMentionPresentation,
} from "./mentionPresentation";
import {
  appendPostPage,
  getLoadedPostRefreshLimit,
  PendingPostMeta,
  postedEventNeedsChannelMetadata,
  postMatchesBoundedImplicitMention,
  replacePolledPostWindow,
  shouldSafeStopDeckState,
  takeScopedMentionPostedEvents,
  withPostedEventChannelMetadata,
} from "./appBehavior";


interface AppProps {
  routeKey: string;
  shadowRoot: ShadowRoot | null;
}

interface AppState {
  status: "loading" | "ready" | "error";
  userId: string | null;
  username: string | null;
  currentUser: MattermostUser | null;
  postClockHour12: boolean;
  mattermostNameSettings?: ReturnType<typeof readMattermostNameSettings>;
  postClockTimeZone?: string;
  teams: MattermostTeam[];
  unreads: TeamUnread[];
  currentTeamId: string | undefined;
  currentChannelId: string | undefined;
  currentTeamLabel: string | null;
  currentChannelLabel: string | null;
  resolvedRouteChannel: MattermostChannel | null;
  resolvedRouteIdentity: string | null;
  error: string | null;
  sessionExpired: boolean;
}

type CurrentRouteContext = Pick<
  AppState,
  | "currentTeamId"
  | "currentChannelId"
  | "currentTeamLabel"
  | "currentChannelLabel"
  | "resolvedRouteChannel"
  | "resolvedRouteIdentity"
>;

interface ChannelState {
  status: "idle" | "loading" | "ready" | "error";
  channels: MattermostChannel[];
  error: string | null;
}

interface MentionLoadProgressState {
  runId: number;
  active: boolean;
  posts: MattermostPost[];
  readState: MentionReadState;
  completedTeams: number;
  totalTeams: number;
}

interface MentionCacheDisplayState {
  entryId: string | null;
  ownerUserId: string | null;
  scopeTeamId: string | null;
  active: boolean;
  posts: MattermostPost[];
  readState: MentionReadState;
  savedAt: number | null;
}

interface MentionDisplaySnapshot {
  runId: number;
  posts: MattermostPost[];
  deferredPostIds: string[];
}

type ChannelMentionLoadProgress =
  | {
      type: "context";
      members: MattermostChannelMember[];
      activeChannelIds: Record<string, true> | null;
    }
  | {
      type: "posts";
      posts: MattermostPost[];
    };

type ThreadMentionLoadProgress =
  | {
      type: "context";
      threads: MattermostUserThread[];
    }
  | {
      type: "posts";
      posts: MattermostPost[];
    };

type MentionLoadPipeline = "search" | "channel" | "thread";

interface MentionTeamLoadAccumulator {
  posts: MattermostPost[];
  channelContext: {
    members: MattermostChannelMember[];
    activeChannelIds: Record<string, true> | null;
  } | null;
  threadContext: MattermostUserThread[] | null;
  readState: MentionReadState | null;
  completedPipelines: Set<MentionLoadPipeline>;
}

interface CachedMentionTeamScan {
  signature: string;
  completedAt: number;
  posts: MattermostPost[];
  channelContext: NonNullable<MentionTeamLoadAccumulator["channelContext"]>;
  threads: MattermostUserThread[];
  searchHasMore: boolean;
}

interface MentionActiveChannelSnapshot {
  channels: MattermostChannel[] | null;
  activeChannelIds: Record<string, true> | null;
  channelDirectory: ReadonlyMap<string, MattermostChannel>;
}

interface DiagnosticsLogEntry extends SyncLogEntry {
  summary: string;
  count: number;
}

interface RuntimePerformanceSnapshot {
  domNodeCount: number;
  memoryUsedMb: number | null;
  memoryLimitMb: number | null;
  memoryUsageRatio: number | null;
  api: ReturnType<typeof getApiPerformanceSnapshot>;
  diagnostics: ReturnType<typeof getDeckDiagnosticsSnapshot>;
}


function createEmptyMentionReadState(): MentionReadState {
  return {
    channelLastViewedAt: {},
    threadLastViewedAt: {},
    activeChannelIds: null,
  };
}

function createMentionLoadProgressState(
  runId: number,
  totalTeams = 0,
  active = false,
): MentionLoadProgressState {
  return {
    runId,
    active,
    posts: [],
    readState: createEmptyMentionReadState(),
    completedTeams: 0,
    totalTeams,
  };
}

function createMentionCacheDisplayState(
  entryId: string | null = null,
): MentionCacheDisplayState {
  return {
    entryId,
    ownerUserId: null,
    scopeTeamId: null,
    active: false,
    posts: [],
    readState: createEmptyMentionReadState(),
    savedAt: null,
  };
}

async function loadMentionActiveChannelSnapshot(): Promise<MentionActiveChannelSnapshot> {
  try {
    const channels = (await getDirectChannelsForCurrentUser()).filter(
      (channel) => (channel.delete_at ?? 0) === 0,
    );
    return {
      channels,
      activeChannelIds: Object.fromEntries(
        channels.map((channel) => [channel.id, true]),
      ),
      channelDirectory: new Map(
        channels.map((channel) => [channel.id, channel]),
      ),
    };
  } catch {
    return {
      channels: null,
      activeChannelIds: null,
      channelDirectory: new Map(),
    };
  }
}

const FALLBACK_SYNC_INTERVAL_WS_MS = 300_000;
const FALLBACK_SYNC_INTERVAL_HIDDEN_MS = 180_000;
const DRAWER_UNMOUNT_DELAY_MS = 5 * 60 * 1_000;
const DECK_ROOT_ID = "mattermost-deck-root";
const AVAILABLE_COLUMN_TYPES: DeckColumnType[] = ["mentions", "channelWatch", "mergedWatch", "dmWatch"];
const RAIL_WIDTH_STORAGE_KEY = "mattermostDeck.railWidth.v1";
const DRAWER_OPEN_STORAGE_KEY = "mattermostDeck.drawerOpen.v1";
const VIEWPORT_RESIZING_CLASS = "mattermost-deck-viewport-resizing";
const RIGHT_PANE_LAYOUT_SYNC_CLASS = "mattermost-deck-right-pane-layout-sync";
const RIGHT_PANE_VIEWPORT_SYNC_CLASS =
  "mattermost-deck-right-pane-viewport-sync";
const VIEWPORT_RESIZE_SETTLE_MS = 120;
const DEFAULT_RAIL_WIDTH = 720;
const RAIL_RESIZE_DRAG_THRESHOLD_PX = 4;
const COLLAPSED_DRAWER_WIDTH = 52;
const POSTS_PAGE_SIZE = 20;
const POSTS_MAX_BUFFER = 100;
const MENTIONS_PAGE_SIZE = 100;
const MENTIONS_MAX_BUFFER = 500;
const MENTION_THREAD_POST_SCAN_LIMIT = 500;
const MENTION_UNREAD_THREAD_SCAN_LIMIT = 500;
const MENTION_FULL_THREAD_LOOKUP_LIMIT = 50;
const MENTION_METADATA_DIRECTORY_MAX_ENTRIES = 2_000;
const MENTION_UNREAD_RECONCILE_CACHE_MAX_MS = 5_000;
const MENTION_HISTORY_RECONCILE_CACHE_MS = 5 * 60_000;
const THREADS_PAGE_SIZE = 200;
const POSTED_EVENT_BUFFER_SIZE = 100;
const MIN_MANUAL_REFRESH_MS = 350;
const MIN_LOAD_MORE_MS = 350;
const IDLE_AUTOSCROLL_MS = 8_000;
const SEARCH_SYNC_INTERVAL_FLOOR_MS = 120_000;
const DEBUG_FLAG_KEY = "mattermostDeck.debugLogs";
const MENTIONS_LAST_READ_AT_STORAGE_KEY = "mattermostDeck.mentionsLastReadAt.v1";
const COMPACT_HEADER_BREAKPOINT_PX = 580;
const HOST_LAYOUT_SETTLE_MS = 360;
const HOST_LAYOUT_JITTER_TOLERANCE_PX = 2;
const MAX_MATTERMOST_RHS_TARGETS = 4;
const DECK_CONTENT_ID = "mattermost-deck-content";
const VIEWS_MENU_ID = "mattermost-deck-views-menu";
const ADD_MENU_ID = "mattermost-deck-add-menu";
const ACTIONS_MENU_ID = "mattermost-deck-actions-menu";
const RAIL_ADD_MENU_ID = "mattermost-deck-rail-add-menu";
const MENTION_RECONCILE_DEBOUNCE_MS = 800;
const MENTION_RECONCILE_MAX_WAIT_MS = 2_500;
const MAX_IMPLICIT_MENTION_RECONCILES_IN_FLIGHT = 8;
const SPECIAL_MENTION_MEMBER_TTL_MS = 45_000;
const SPECIAL_MENTION_MEMBER_TTL_WS_MS = 180_000;
const SPECIAL_MENTION_MEMBER_CACHE_MAX_TEAMS = 12;
const SPECIAL_MENTION_SCAN_CACHE_MAX_CHANNELS = 200;
const TEAM_FANOUT_GAP_MS = 250;
const CHANNEL_FANOUT_BATCH_SIZE = 3;
const CHANNEL_FANOUT_GAP_MS = 150;
const MENTION_PROGRESS_FLUSH_MS = 150;
const ROUTE_EVENT = "mattermost-deck-route-change";

function getPreferredScrollBehavior(): ScrollBehavior {
  return typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ? "auto"
    : "smooth";
}

function readDeckCurrentRoute(): CurrentRoute {
  return resolveDeckCurrentRoute(
    getDeckRoutePath(
      window.location.pathname,
      window.location.hash,
    ),
    readCurrentRoute(),
  );
}

declare global {
  interface Window {
    __mattermostDeckDebug?: {
      getState: () => {
        contentMounted: boolean;
        stateStatus: string;
        initialLanguage: DeckLanguage;
        username: string | null;
        routeKey: string;
        currentTeamId?: string;
        currentChannelId?: string;
        currentTeamLabel: string | null;
        currentChannelLabel: string | null;
        wsStatus: WebSocketStatus;
        drawerOpen: boolean;
        effectiveDrawerOpen: boolean;
        railWidth: number;
        requestedRailWidth: number;
        autoAdjustThreadLayout: boolean;
        canResizeRail: boolean;
        threadLayoutMode: ResponsiveRailMode | "override";
        hostLayout: MattermostHostLayout;
        hostLayoutMeasurementCount: number;
        userTimingMeasureCount: number;
        horizontalScrollLeft: number;
        columns: Array<{
          id: string;
          type: DeckColumnType;
          teamId?: string;
          channelId?: string;
          query?: string;
          unreadOnly?: boolean;
        }>;
      };
      getThemeState: () => {
        initialSource: "cache" | "extract" | "none";
        activeTheme: DeckTheme;
        style: Record<string, string>;
        cacheKey: string | null;
        cachedStyle: Record<string, string> | null;
      };
      addColumn: (
        type: DeckColumnType,
  defaults?: Partial<Pick<DeckColumn, "teamId" | "channelId" | "channelIds" | "teamLabel" | "channelLabel" | "query" | "unreadOnly" | "mentionReview" | "width" | "row" | "customTitle">>,
      ) => string;
      updateColumn: (id: string, patch: Partial<Pick<DeckColumn, "teamId" | "channelId" | "teamLabel" | "channelLabel" | "query" | "unreadOnly" | "mentionReview" | "width" | "row" | "customTitle">>) => void;
      moveColumn: (id: string, direction: "left" | "right") => void;
      removeColumn: (id: string) => void;
    };
    __mattermostDeckDebugColumnState?: Record<string, unknown>;
  }
}

function isDebugEnabled(): boolean {
  if (!__MATTERMOST_DECK_E2E_DEBUG__) {
    return false;
  }

  try {
    return window.localStorage.getItem(DEBUG_FLAG_KEY) === "1";
  } catch {
    return false;
  }
}

function debugLog(event: string, payload?: Record<string, unknown>): void {
  if (!isDebugEnabled()) {
    return;
  }

  if (payload) {
    console.info(`[deck-debug] ${event}`, payload);
    addTraceEntry({ source: "app", level: "info", event, payload });
    return;
  }
  console.info(`[deck-debug] ${event}`);
  addTraceEntry({ source: "app", level: "info", event });
}

function useRefreshIndicator(): {
  isRefreshing: boolean;
  startRefresh: () => void;
  finishRefresh: () => void;
} {
  const [isRefreshing, setIsRefreshing] = useState(false);
  const refreshStartedAtRef = useRef<number | null>(null);
  const refreshStopTimerRef = useRef<number | null>(null);

  const startRefresh = useCallback(() => {
    // The indicator minimum is an elapsed duration, not a wall-clock deadline.
    refreshStartedAtRef.current = performance.now();
    setIsRefreshing(true);
  }, []);

  const finishRefresh = useCallback(() => {
    if (refreshStartedAtRef.current === null) {
      setIsRefreshing(false);
      return;
    }
    const elapsed = performance.now() - refreshStartedAtRef.current;
    const remaining = Math.max(0, MIN_MANUAL_REFRESH_MS - elapsed);
    if (refreshStopTimerRef.current !== null) {
      window.clearTimeout(refreshStopTimerRef.current);
    }
    refreshStopTimerRef.current = window.setTimeout(() => {
      setIsRefreshing(false);
      refreshStartedAtRef.current = null;
      refreshStopTimerRef.current = null;
    }, remaining);
  }, []);

  useEffect(() => {
    return () => {
      if (refreshStopTimerRef.current !== null) {
        window.clearTimeout(refreshStopTimerRef.current);
      }
    };
  }, []);

  return { isRefreshing, startRefresh, finishRefresh };
}

function useColumnPolling(
  run: (isCancelled: () => boolean) => Promise<void> | void,
  intervalMs: number,
  {
    dependencies,
    enabled = true,
    paused = false,
    onDisabled,
  }: {
    dependencies: React.DependencyList;
    enabled?: boolean;
    paused?: boolean;
    onDisabled?: () => void;
  },
): void {
  const runQueueRef = useRef<Promise<void>>(Promise.resolve());
  const intervalRef = useRef(intervalMs);
  intervalRef.current = intervalMs;
  const rescheduleRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    let cancelled = false;
    const isCancelled = () => cancelled;

    if (paused) {
      return () => {
        cancelled = true;
      };
    }

    if (!enabled) {
      onDisabled?.();
      return () => {
        cancelled = true;
      };
    }

    let timer: number | null = null;
    let running = false;
    const schedule = () => {
      if (cancelled) {
        return;
      }
      timer = window.setTimeout(() => {
        void execute();
      }, Math.max(1, intervalRef.current));
    };
    const execute = async () => {
      if (cancelled || running) {
        return;
      }
      running = true;
      try {
        const queuedRun = runQueueRef.current.then(async () => {
          if (cancelled) {
            return;
          }
          await run(isCancelled);
        });
        const settledRun = queuedRun.catch(() => undefined);
        runQueueRef.current = settledRun;
        await settledRun;
      } finally {
        running = false;
        schedule();
      }
    };

    void execute();
    const handleVisibility = () => {
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
      if (!running) {
        schedule();
      }
    };
    rescheduleRef.current = handleVisibility;
    const handleOnline = () => {
      if (running || cancelled) return;
      if (timer !== null) window.clearTimeout(timer);
      timer = null;
      void execute();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("online", handleOnline);

    return () => {
      if (rescheduleRef.current === handleVisibility) rescheduleRef.current = null;
      cancelled = true;
      if (timer !== null) {
        window.clearTimeout(timer);
      }
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("online", handleOnline);
    };
  }, dependencies);
  useEffect(() => { rescheduleRef.current?.(); }, [intervalMs]);
}

interface OpenPostTarget {
  teamName?: string;
  channelName?: string;
  resolveOwningTeam?: boolean;
  readThreadInDeck?: () => void;
}

type OpenPostFromPane = (post: MattermostPost, readThreadInDeck?: () => void) => void;

interface OpenThreadTarget {
  postId: string;
  rootId?: string;
}

function isSelectableChannel(channel: MattermostChannel): boolean {
  const candidates = [channel.name, channel.display_name]
    .filter(Boolean)
    .map((value) => value.trim().toLowerCase());

  if (candidates.some((value) => value === "threads" || value === "__threads")) {
    return false;
  }

  return true;
}

/** Keep the settings trigger, rename and dialog focus contract the same in every pane. */
function usePaneHeaderSettings(id: string) {
  const [showControls, setShowControls] = usePaneSettingsState(id);
  const controlsToggleRef = useRef<HTMLButtonElement>(null);
  const renameAction = useRef<(() => void) | null>(null);
  const close = () => setShowControls(false);
  return {
    showControls, setShowControls, controlsToggleRef,
    titleProps: {
      disclosure: {
        ref: controlsToggleRef, expanded: showControls, controlsId: paneSettingsDomId(id),
        onToggle: () => setShowControls(current => !current), chevron: <ChevronIcon expanded={showControls} />,
      },
      renameAction, beforeRename: close,
    },
    popoverProps: { id, label: i18n.t("deck.paneSettings"), onClose: close, onRename: () => renameAction.current?.() },
  };
}

function isStandardChannel(channel: MattermostChannel): boolean {
  return isSelectableChannel(channel) && (channel.type === "O" || channel.type === "P");
}

function isDirectMessageChannel(channel: MattermostChannel): boolean {
  return isSelectableChannel(channel) && (channel.type === "D" || channel.type === "G");
}

function getChannelLabel(
  channel: MattermostChannel,
  userDirectory: Record<string, MattermostUser>,
  memberDirectory: Record<string, string[]>,
  currentUserId: string | null | undefined,
  nameFormat: TeammateNameFormat,
): string {
  if (channel.type !== "D" && channel.type !== "G") {
    return channel.display_name?.trim() || channel.name;
  }

  const allMemberIds = (memberDirectory[channel.id] ?? channel.name.split("__"))
    .map((part) => part.trim())
    .filter(Boolean);
  const memberIds =
    allMemberIds.filter((part) => part !== currentUserId).length > 0
      ? allMemberIds.filter((part) => part !== currentUserId)
      : allMemberIds;

  const labels = memberIds.map((userId) => {
    const label = getUserLabel(userDirectory[userId], userId, nameFormat);
    return userId === currentUserId ? `${label} (${i18n.t("deck.currentUser")})` : label;
  });
  const resolvedLabels = labels.filter(Boolean);
  if (resolvedLabels.length > 0) {
    return resolvedLabels.join(", ");
  }

  return channel.display_name?.trim() || channel.name;
}

function getChannelKindLabel(channel: MattermostChannel | undefined): string | null {
  if (!channel) {
    return null;
  }

  if (channel.type === "D") {
    return i18n.t("deck.directMessage");
  }

  if (channel.type === "G") {
    return i18n.t("deck.groupDirectMessage");
  }

  return null;
}

function getRecentTargetLabel(
  label: string,
  userDirectory: Record<string, MattermostUser>,
  currentUserId: string | null | undefined,
  nameFormat: TeammateNameFormat,
): string {
  const parts = label
    .split("__")
    .map((part) => part.trim())
    .filter(Boolean);

  const looksLikeRawIds =
    parts.length > 0 &&
    parts.every((part) => /^[a-z0-9]{20,}$/i.test(part) || Boolean(userDirectory[part]));

  if (!looksLikeRawIds) {
    return label;
  }

  const visibleParts = parts.filter((part) => part !== currentUserId);
  const source = visibleParts.length > 0 ? visibleParts : parts;
  return source
    .map((userId) => {
      const resolved = getUserLabel(userDirectory[userId], userId, nameFormat);
      return source.length === 1 && userId === currentUserId ? `${resolved} (${i18n.t("deck.currentUser")})` : resolved;
    })
    .join(", ");
}

function getColumnColorKey(type: DeckColumnType): ColumnColorKey {
  switch (type) {
    case "mentions":
      return "mentions";
    case "mergedWatch":
    case "channelWatch":
      return "channelWatch";
    case "dmWatch":
      return "dmWatch";
    case "keywordWatch":
      return "keywordWatch";
    case "search":
      return "search";
    case "favorites":
    case "saved":
      return "saved";
    case "diagnostics":
      return "diagnostics";
  }
}

function getColumnAccentStyle(type: DeckColumnType, columnColors: ColumnColorSettings): React.CSSProperties {
  const accent = columnColors[getColumnColorKey(type)] ?? DEFAULT_COLUMN_COLORS[getColumnColorKey(type)];
  return {
    "--deck-column-accent": accent,
  } as React.CSSProperties;
}

function SettingsMenuLabel({ label }: { label: string }): React.JSX.Element {
  return (
    <span className="deck-menu-label">
      <span className="deck-menu-inline-icon" aria-hidden="true">
        <SettingsIcon />
      </span>
      <span>{label}</span>
    </span>
  );
}

function stopDeckInputPropagation(event: React.SyntheticEvent): void {
  event.stopPropagation();
}

function openMattermostThread(teamName: string, target: OpenThreadTarget, channelName?: string | null): void {
  const isReply = Boolean(target.rootId?.trim());
  const nextRoute = !isReply && channelName
    ? `/${teamName}/channels/${channelName}/${target.postId}`
    : `/${teamName}/pl/${target.postId}`;
  const nextPath = new URL(getMattermostUrl(nextRoute)).pathname;
  debugLog("app.open-thread", {
    currentPath: window.location.pathname,
    nextPath,
    postId: target.postId,
    rootId: target.rootId ?? null,
  });
  if (window.location.pathname === nextPath) {
    window.dispatchEvent(new PopStateEvent("popstate"));
    void focusMattermostPost(target.postId, 5000, target.rootId);
    return;
  }

  debugLog("app.open-thread.push-state", { nextPath });
  window.history.pushState({}, "", nextPath);
  window.dispatchEvent(new PopStateEvent("popstate"));
  void focusMattermostPost(target.postId, 5000, target.rootId);
}

function getColumnGlyph(type: DeckColumnType): string {
  switch (type) {
    case "mentions":
      return "mentions";
    case "mergedWatch":
    case "channelWatch":
      return "channel";
    case "dmWatch":
      return "dm";
    case "keywordWatch":
    case "search":
      return "search";
    case "favorites":
    case "saved":
      return "saved";
    case "diagnostics":
      return "diagnostics";
  }
}

function formatMetricNumber(value: number): string {
  if (value >= 1000) {
    return value.toLocaleString();
  }
  if (value % 1 === 0) {
    return String(value);
  }
  return value.toFixed(1);
}

function formatMemoryValue(value: number | null): string {
  if (value == null) {
    return "n/a";
  }
  return `${value.toFixed(1)} MB`;
}

function formatMemoryUsage(value: number | null): string {
  if (value == null) {
    return "n/a";
  }
  return `${Math.round(value * 100)}%`;
}

function Sparkline({
  values,
  ariaLabel,
  formatValue = (v) => v.toFixed(1),
}: {
  values: number[];
  ariaLabel: string;
  formatValue?: (v: number) => string;
}): React.JSX.Element {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const width = 160;
  const height = 36;
  const safeValues = values.length > 0 ? values : [0];
  const maxValue = Math.max(...safeValues, 1);

  const coords = safeValues.map((value, index) => {
    const x = safeValues.length === 1 ? width / 2 : (index / (safeValues.length - 1)) * width;
    const y = height - (value / maxValue) * (height - 4) - 2;
    return { x, y, value };
  });

  const points = coords.map(({ x, y }) => `${x},${y}`).join(" ");

  const handleMouseMove = (event: React.MouseEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const mouseX = ((event.clientX - rect.left) / rect.width) * width;
    let nearest = 0;
    let nearestDist = Infinity;
    coords.forEach(({ x }, i) => {
      const dist = Math.abs(x - mouseX);
      if (dist < nearestDist) {
        nearestDist = dist;
        nearest = i;
      }
    });
    setHoverIndex(nearest);
  };

  const hovered = hoverIndex !== null ? coords[hoverIndex] : null;

  return (
    <svg
      className="deck-sparkline"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={ariaLabel}
      onMouseMove={handleMouseMove}
      onMouseLeave={() => setHoverIndex(null)}
    >
      <polyline className="deck-sparkline-line" points={points} />
      {hovered ? (
        <>
          <line className="deck-sparkline-hover-line" x1={hovered.x} y1={0} x2={hovered.x} y2={height} />
          <circle className="deck-sparkline-hover-dot" cx={hovered.x} cy={hovered.y} r={3} />
          <text
            className="deck-sparkline-hover-label"
            x={Math.min(Math.max(hovered.x, 18), width - 18)}
            y={Math.max(hovered.y - 6, 9)}
            textAnchor="middle"
          >
            {formatValue(hovered.value)}
          </text>
        </>
      ) : null}
    </svg>
  );
}


function ColumnTypeBadge({ type }: { type: DeckColumnType }): React.JSX.Element {
  return (
    <span className={`deck-title-type-glyph deck-title-type-glyph--${getColumnGlyph(type)}`}>
      <ColumnTypeIcon type={type} />
    </span>
  );
}

function ColumnMenuLabel({ type, label }: { type: DeckColumnType | "currentChannel"; label: string }): React.JSX.Element {
  return (
    <span className="deck-menu-label">
      {type === "currentChannel" ?
        <span className="deck-title-type-glyph">
          <svg className="deck-type-icon deck-current-channel-icon" viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="8" cy="8" r="4.8" />
            <path d="M8 1.4v2.2m0 8.8v2.2M1.4 8h2.2m8.8 0h2.2" />
            <circle cx="8" cy="8" r="1" fill="currentColor" stroke="none" />
          </svg>
        </span> : <ColumnTypeBadge type={type} />}
      <span>{label}</span>
    </span>
  );
}

const ADD_PANE_ACTIONS = {
  mentions: ["deck.addMentions", "options.paneTypeMentionsDesc"],
  channelWatch: ["deck.addChannelWatch", "options.paneTypeChannelWatchDesc"],
  mergedWatch: ["deck.addMergedWatch", "deck.addMergedWatchHint"],
  currentChannel: ["deck.watchCurrentChannel", "deck.watchCurrentChannelHint"],
  dmWatch: ["deck.addDmWatch", "deck.addPaneDmHint"],
  search: ["deck.addSearch", "options.paneTypeSearchDesc"],
  favorites: ["deck.addPaneDeckFavorites", "deck.addPaneFavoritesHint"],
  saved: ["deck.addPaneMattermostSaved", "options.paneTypeSavedDesc"],
  diagnostics: ["deck.addDiagnostics", "deck.recommendedDiagnosticsDesc"],
} as const;

const ADD_PANE_GROUPS = [
  ["quick", "deck.addQuickGroup", ["currentChannel"]],
  ["receive", "deck.addReceiveGroup", ["mentions", "channelWatch", "mergedWatch", "dmWatch"]],
  ["browse", "deck.addBrowseGroup", ["search", "favorites", "saved"]],
  ["tools", "deck.addToolsGroup", ["diagnostics"]],
] as const;

function DeckMenuSection({ section, title, children }: {
  section: string;
  title: string;
  children: React.ReactNode;
}) {
  return <div className="deck-view-section" role="group" aria-label={title} data-deck-menu-section={section}>
    <div className="deck-view-section-title">{title}</div>
    {children}
  </div>;
}

function AddPaneMenuActions({ canWatchCurrent, currentTarget, onAdd, onWatchCurrent }: {
  canWatchCurrent: boolean;
  currentTarget?: string;
  onAdd: (type: DeckColumnType) => void;
  onWatchCurrent: () => void;
}) {
  const { t } = useTranslation();
  const renderAction = (type: keyof typeof ADD_PANE_ACTIONS) => {
    const current = type === "currentChannel";
    if (current && !canWatchCurrent) return null;
    const [label, hint] = ADD_PANE_ACTIONS[type];
    const description = t(hint);
    const target = current ? currentTarget : undefined;
    const name = target ? t("deck.watchConversationNamed", { target }) : undefined;
    // Isolate a user-provided name so mixed-direction text cannot reorder the action.
    const caption = target ? t("deck.watchConversationNamed", { target: `\u2068${target}\u2069` }) : t(label);
    return <button key={type} type="button" data-pane-add-kind={type}
      className={current ? "deck-add-item deck-add-pane-item deck-add-pane-current" : "deck-add-item deck-add-pane-item"}
      aria-label={name} aria-description={description} data-deck-tooltip={name ? caption + "\n" + description : description}
      onClick={current ? onWatchCurrent : () => onAdd(type)}>
      <ColumnMenuLabel type={type} label={caption} />
    </button>;
  };
  return <>{ADD_PANE_GROUPS.map(([section, title, actions]) =>
    section === "quick" && !canWatchCurrent ? null : (
      <DeckMenuSection key={section} section={section} title={t(title)}>{actions.map(renderAction)}</DeckMenuSection>
    )
  )}</>;
}

function getSyncInterval(
  realtimeEnabled: boolean,
  pollingIntervalSeconds: number,
  paneVisible = true,
): number {
  if (document.hidden) {
    return Math.max(FALLBACK_SYNC_INTERVAL_HIDDEN_MS, pollingIntervalSeconds * 4_000);
  }

  if (!paneVisible) {
    return Math.max(FALLBACK_SYNC_INTERVAL_HIDDEN_MS, pollingIntervalSeconds * 2_000);
  }

  return realtimeEnabled ? FALLBACK_SYNC_INTERVAL_WS_MS : pollingIntervalSeconds * 1_000;
}

function isLikelyDirectChannelRouteName(channelName: string | null): boolean {
  if (!channelName) {
    return false;
  }

  return channelName.startsWith("@") || channelName.includes("__");
}

function currentWatchTargetLabel(
  channel: MattermostChannel,
  users: Record<string, MattermostUser>,
  viewerId: string | null,
  nameFormat: TeammateNameFormat,
): string | undefined {
  const trustedName = (value: string | undefined) => {
    const name = value?.replace(/[\u202a-\u202e\u2066-\u2069]/g, "").replace(/\s+/g, " ").trim();
    return name && !/^[a-z0-9]{26}$/i.test(name) && !isLikelyDirectChannelRouteName(name) ? name : undefined;
  };
  const label = trustedName(channel.display_name);
  if (isStandardChannel(channel)) return label && (label.startsWith("#") ? label : "#" + label);
  if (!isDirectMessageChannel(channel)) return undefined;
  if (label) return label;
  // A direct channel sometimes omits display_name. Only use a member already
  // identified in this account's directory, never an opaque ID or route alias.
  const members = parseDmChannelUserIds(channel);
  if (viewerId && members.length === 2 && members.includes(viewerId)) {
    const peerId = members.find(id => id !== viewerId) ?? viewerId;
    const person = users[peerId];
    if (person?.id === peerId) return trustedName(getUserLabel(person, peerId, nameFormat));
  }
  return undefined;
}

function parseDmChannelUserIds(channel: MattermostChannel): string[] {
  if (channel.type !== "D") {
    return [];
  }
  const parts = channel.name.split("__");
  return parts.length === 2 ? parts.filter(Boolean) : [];
}

interface LoadedAppState {
  data: Omit<AppState, "status" | "error">;
  routeIdentity: string;
}

async function loadAppState(freshPreferences: boolean): Promise<LoadedAppState> {
  const baseUser = await getCurrentUser();

  const [teams, unreads, mentionGroups, preferences, clientConfig] = await Promise.all([
    getTeamsForCurrentUser(),
    getTeamUnread(baseUser.id),
    getMentionGroupsForUser(baseUser.id).catch(() => []),
    getUserPreferences(baseUser.id, { fresh: freshPreferences }).catch(() => []),
    getMattermostClientConfig().catch(() => null),
  ]);
  const collapsedThreadsPreference = (Array.isArray(preferences) ? preferences : []).find(
    (preference) =>
      preference?.category === "display_settings" &&
      preference.name === "collapsed_reply_threads",
  )?.value;
  const user: MattermostUser = {
    ...baseUser,
    mention_group_names: mentionGroups
      .map((group) => group.name?.trim())
      .filter((name): name is string => Boolean(name)),
    collapsed_reply_threads: isCollapsedThreadsEnabled(
      clientConfig?.CollapsedThreads,
      collapsedThreadsPreference,
    ),
  };

  const route = readDeckCurrentRoute();
  const routeContext = await loadCurrentRouteContext(teams, route);

  return {
    data: {
      userId: user.id,
      username: user.username,
      currentUser: user,
      postClockHour12: readMattermostHour12(preferences, user.id),
      mattermostNameSettings: readMattermostNameSettings(clientConfig, preferences, user.id),
      postClockTimeZone: readMattermostTimeZone(user.timezone),
      teams,
      unreads,
      ...routeContext,
      sessionExpired: false,
    },
    routeIdentity: getRouteIdentity(route),
  };
}

function getRouteIdentity(route: CurrentRoute): string {
  return `${route.teamName ?? ""}\n${route.channelName ?? ""}`;
}

function getCurrentRouteIdentity(): string {
  return getRouteIdentity(readDeckCurrentRoute());
}

async function loadCurrentRouteContext(
  teams: MattermostTeam[],
  route = readDeckCurrentRoute(),
): Promise<CurrentRouteContext> {
  const routeTeam = route.teamName
    ? teams.find((team) => team.name === route.teamName) ?? null
    : null;
  const routeChannel =
    routeTeam && route.channelName && !isLikelyDirectChannelRouteName(route.channelName)
      ? await getChannelByName(routeTeam.id, route.channelName).catch((error: unknown) => {
          if (getMattermostApiErrorStatus(error) === 404) {
            return null;
          }
          throw error;
        })
      : null;

  return {
    currentTeamId: routeTeam?.id,
    currentChannelId: routeChannel?.id,
    currentTeamLabel: routeTeam?.display_name ?? routeTeam?.name ?? route.teamName,
    currentChannelLabel: routeChannel?.display_name ?? routeChannel?.name ?? route.channelName,
    resolvedRouteChannel: routeChannel,
    resolvedRouteIdentity: getRouteIdentity(route),
  };
}

function useDeckState(
  routeKey: string,
  refreshNonce: number,
  realtimeEnabled: boolean,
  pollingIntervalSeconds: number,
): { state: AppState; connectionNotice: DeckConnectionNotice | null; retryConnection: (onRecovered: () => void) => void } {
  const [connectionNotice, setConnectionNotice] = useState<DeckConnectionNotice | null>(null);
  const retryConnectionRef = useRef<((onRecovered: () => void) => void) | null>(null);
  const [state, setState] = useState<AppState>({
    status: "loading",
    userId: null,
    username: null,
    currentUser: null,
    postClockHour12: false,
    postClockTimeZone: undefined,
    teams: [],
    unreads: [],
    currentTeamId: undefined,
    currentChannelId: undefined,
    currentTeamLabel: null,
    currentChannelLabel: null,
    resolvedRouteChannel: null,
    resolvedRouteIdentity: null,
    error: null,
    sessionExpired: false,
  });
  const routeIdentityRef = useRef<string | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    if (state.sessionExpired) {
      return;
    }

    let cancelled = false;
    let networkEpoch = 0;
    let refreshAfterOnline = false;

    const isCurrentNetwork = (epoch: number) => !cancelled && epoch === networkEpoch && navigator.onLine;

    const run = async (showLoading: boolean) => {
      const epoch = networkEpoch;
      debugLog("app.deck-state.run", {
        showLoading,
        refreshNonce,
        realtimeEnabled,
        pollingIntervalSeconds,
        path: window.location.pathname,
      });
      if (showLoading) {
        setState((current) => ({
          ...current,
          status: current.status === "ready" ? "ready" : "loading",
          error: null,
        }));
      }

      try {
        const loaded = await loadAppState(showLoading);
        if (isCurrentNetwork(epoch)) setConnectionNotice(null);
        if (!cancelled) {
          const routeChangedWhileLoading =
            loaded.routeIdentity !== getCurrentRouteIdentity();
          debugLog("app.deck-state.ready", {
            currentTeamId: loaded.data.currentTeamId ?? null,
            currentChannelId: loaded.data.currentChannelId ?? null,
            routeContextPreserved: routeChangedWhileLoading,
            path: window.location.pathname,
          });
          setState((current) => ({
            status: "ready",
            error: null,
            ...loaded.data,
            ...(routeChangedWhileLoading
              ? {
                  currentTeamId: current.currentTeamId,
                  currentChannelId: current.currentChannelId,
                  currentTeamLabel: current.currentTeamLabel,
                  currentChannelLabel: current.currentChannelLabel,
                  resolvedRouteChannel: current.resolvedRouteChannel,
                  resolvedRouteIdentity: current.resolvedRouteIdentity,
                }
              : {}),
          }));
          if (!routeChangedWhileLoading) {
            routeIdentityRef.current = loaded.routeIdentity;
          }
        }
        return isCurrentNetwork(epoch);
      } catch (error) {
        if (!cancelled) {
          const message = getLocalizedApiErrorMessage(error, i18n.t("deck.failedToLoad"));
          const sessionExpired = isMattermostSessionExpiredError(error);
          const httpStatus = getMattermostApiErrorStatus(error);
          if (isCurrentNetwork(epoch)) {
            if (syncConnectionFailed(error)) setConnectionNotice("unreachable");
            else if (httpStatus !== null) setConnectionNotice(null);
          }
          debugLog("app.deck-state.error", {
            message,
            path: window.location.pathname,
          });
          setState((current) => sessionExpired
            ? {
                ...current,
                status: "error",
                userId: null,
                username: null,
                currentUser: null,
                mattermostNameSettings: undefined,
                postClockHour12: false,
                postClockTimeZone: undefined,
                teams: [],
                unreads: [],
                currentTeamId: undefined,
                currentChannelId: undefined,
                currentTeamLabel: null,
                currentChannelLabel: null,
                resolvedRouteChannel: null,
                resolvedRouteIdentity: null,
                error: message,
                sessionExpired: true,
              }
            : {
                ...current,
                status: current.status === "ready" && current.userId && isTransientMattermostFailure(error)
                  ? "ready" : "error",
                error: message,
                sessionExpired: false,
              });
        }
        return false;
      }
    };

    let timer: number | null = null;
    let running = false;
    const schedule = () => {
      if (cancelled) {
        return;
      }
      timer = window.setTimeout(() => {
        void execute(false);
      }, getSyncInterval(realtimeEnabled, pollingIntervalSeconds));
    };
    const execute = async (showLoading: boolean) => {
      if (cancelled || running) {
        return false;
      }
      running = true;
      try {
        return await run(showLoading);
      } finally {
        running = false;
        if (refreshAfterOnline && !cancelled && navigator.onLine) {
          refreshAfterOnline = false;
          void execute(false);
        } else {
          schedule();
        }
      }
    };

    void execute(true);
    const handleVisibility = () => {
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
      if (!running) {
        schedule();
      }
    };
    const handleOnline = () => {
      if (cancelled) return;
      networkEpoch++;
      setConnectionNotice("reconnecting");
      if (timer !== null) window.clearTimeout(timer);
      timer = null;
      // A response begun before the outage cannot confirm the new connection.
      if (running) refreshAfterOnline = true;
      else void execute(false);
    };
    const handleOffline = () => {
      networkEpoch++;
      refreshAfterOnline = false;
      setConnectionNotice("offline");
    };
    retryConnectionRef.current = onRecovered => {
      if (cancelled || running || !navigator.onLine) return;
      const epoch = networkEpoch;
      if (timer !== null) window.clearTimeout(timer);
      timer = null;
      setConnectionNotice("reconnecting");
      void execute(false).then(recovered => {
        if (!isCurrentNetwork(epoch)) return;
        if (recovered) onRecovered();
        else setConnectionNotice(current => current === "reconnecting" ? "unreachable" : current);
      });
    };
    if (!navigator.onLine) handleOffline();
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      cancelled = true;
      retryConnectionRef.current = null;
      if (timer !== null) {
        window.clearTimeout(timer);
      }
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [pollingIntervalSeconds, realtimeEnabled, refreshNonce, state.sessionExpired]);

  const teamsSignature = state.teams
    .map((team) => `${team.id}:${team.name}`)
    .sort()
    .join(",");

  useEffect(() => {
    if (state.sessionExpired) {
      return;
    }

    if (state.teams.length === 0 && state.status === "loading") {
      return;
    }

    const nextRouteIdentity = getCurrentRouteIdentity();
    if (nextRouteIdentity === routeIdentityRef.current) {
      debugLog("app.deck-state.route-context-skip", {
        routeKey,
        reason: "same-team-and-channel",
        path: window.location.pathname,
      });
      return;
    }

    let cancelled = false;
    let retryTimer: number | null = null;
    const run = async (attempt = 0) => {
      debugLog("app.deck-state.route-context", {
        routeKey,
        path: window.location.pathname,
      });

      try {
        const data = await loadCurrentRouteContext(stateRef.current.teams);
        if (cancelled) {
          return;
        }
        if (nextRouteIdentity !== getCurrentRouteIdentity()) {
          return;
        }
        setState((current) => ({
          ...current,
          ...data,
        }));
        routeIdentityRef.current = nextRouteIdentity;
      } catch (error) {
        if (cancelled) {
          return;
        }
        if (isMattermostSessionExpiredError(error)) {
          const message = getLocalizedApiErrorMessage(error, i18n.t("deck.failedToLoad"));
          setState((current) => ({
            ...current,
            status: "error",
            error: message,
            sessionExpired: true,
          }));
        } else if (
          attempt < 2 &&
          nextRouteIdentity === getCurrentRouteIdentity()
        ) {
          const retryDelayMs = 1_000 * (2 ** attempt);
          debugLog("app.deck-state.route-context-retry", {
            routeKey,
            attempt: attempt + 1,
            retryDelayMs,
            path: window.location.pathname,
          });
          retryTimer = window.setTimeout(() => {
            retryTimer = null;
            void run(attempt + 1);
          }, retryDelayMs);
        }
        debugLog("app.deck-state.route-context-error", {
          routeKey,
          message: error instanceof Error ? error.message : String(error),
          path: window.location.pathname,
        });
      }
    };

    void run();
    return () => {
      cancelled = true;
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
      }
    };
  }, [routeKey, state.sessionExpired, state.status, teamsSignature]);

  return { state, connectionNotice, retryConnection: (onRecovered) => retryConnectionRef.current?.(onRecovered) };
}

function useCurrentRouteKey(initialRouteKey: string): string {
  const [routeKey, setRouteKey] = useState(initialRouteKey);

  useEffect(() => {
    const handleRouteChange = (event: Event) => {
      const detail = (event as CustomEvent<{ routeKey?: string }>).detail;
      if (detail?.routeKey) {
        setRouteKey(detail.routeKey);
      }
    };

    window.addEventListener(ROUTE_EVENT, handleRouteChange as EventListener);
    return () => {
      window.removeEventListener(ROUTE_EVENT, handleRouteChange as EventListener);
    };
  }, []);

  return routeKey;
}

async function loadMentionsLastReadAt(): Promise<number | null> {
  const profile = await loadCurrentDeckProfile();
  return await loadStoredNumber(getProfileStorageKey(profile.id, MENTIONS_LAST_READ_AT_STORAGE_KEY));
}

async function saveMentionsLastReadAt(value: number | null): Promise<void> {
  const profile = await loadCurrentDeckProfile();
  const storageKey = getProfileStorageKey(profile.id, MENTIONS_LAST_READ_AT_STORAGE_KEY);
  await saveStoredNumber(storageKey, value ?? 0);
}

function useMentionsLastReadAt(): [number | null, (value: number | null) => void] {
  const [lastReadAt, setLastReadAt] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    let loadVersion = 0;
    const load = () => {
      const version = ++loadVersion;
      void loadMentionsLastReadAt().then((value) => {
        if (!cancelled && version === loadVersion) {
          setLastReadAt(value && value > 0 ? value : null);
        }
      }).catch(() => undefined);
    };

    load();
    const handleStorageChange = (changes: Record<string, chrome.storage.StorageChange>, areaName: string) => {
      if (areaName !== "local") return;
      if (
        PROFILES_STORAGE_KEY in changes ||
        Object.keys(changes).some((key) => key.startsWith(`${MENTIONS_LAST_READ_AT_STORAGE_KEY}.profile.`))
      ) {
        load();
      }
    };
    chrome.storage?.onChanged?.addListener(handleStorageChange);
    return () => {
      cancelled = true;
      chrome.storage?.onChanged?.removeListener(handleStorageChange);
    };
  }, []);

  const updateLastReadAt = useCallback((value: number | null) => {
    setLastReadAt(value && value > 0 ? value : null);
    void persistUiSetting(saveMentionsLastReadAt(value && value > 0 ? value : null));
  }, []);

  return [lastReadAt, updateLastReadAt];
}

function useWebSocketStatus(): { status: WebSocketStatus; wasConnected: boolean } {
  const [state, setState] = useState<{ status: WebSocketStatus; wasConnected: boolean }>({ status: "idle", wasConnected: false });

  useEffect(() => {
    const handleStatus = (event: Event) => {
      const customEvent = event as CustomEvent<WebSocketStatus>;
      const status = customEvent.detail;
      setState(current => {
        const wasConnected = status === "connected" || (status !== "idle" && status !== "auth_failed" && current.wasConnected);
        return current.status === status && current.wasConnected === wasConnected ? current : { status, wasConnected };
      });
    };

    window.addEventListener("mattermost-deck-ws-status", handleStatus as EventListener);
    return () => {
      window.removeEventListener("mattermost-deck-ws-status", handleStatus as EventListener);
    };
  }, []);

  return state;
}

function summariseSyncLogMessage(message: string): string {
  if (/^WS reconnect scheduled in \d+ms$/.test(message)) {
    return "WS reconnect scheduled";
  }
  if (/^WS closed code=/.test(message)) {
    return message.replace(/ reason=.*/, "");
  }
  if (/^[A-Za-z ].+ \| (GET|POST) \d+ \d+ms /.test(message)) {
    const match = message.match(/^(.+?) \| (GET|POST) (\d+) (\d+)ms /);
    if (match) {
      const [, purpose, method, status, duration] = match;
      return `${purpose} ${method} ${status} ${duration}ms`;
    }
  }
  if (/^[A-Za-z ].+ \| (GET|POST) failed \d+ms /.test(message)) {
    const match = message.match(/^(.+?) \| (GET|POST) failed (\d+)ms /);
    if (match) {
      const [, purpose, method, duration] = match;
      return `${purpose} ${method} failed ${duration}ms`;
    }
  }
  if (/^(GET|POST) rate-limit \d+ms$/.test(message)) {
    return message.replace(/ \d+ms$/, " wait");
  }
  return message;
}

function buildDiagnosticsLogEntries(logs: SyncLogEntry[], limit = 5): DiagnosticsLogEntry[] {
  const entries: DiagnosticsLogEntry[] = [];

  for (const entry of logs) {
    const summary = summariseSyncLogMessage(entry.message);
    const previous = entries[entries.length - 1];
    if (previous && previous.level === entry.level && previous.summary === summary) {
      previous.count += 1;
      previous.timestamp = Math.max(previous.timestamp, entry.timestamp);
      continue;
    }
    entries.push({ ...entry, summary, count: 1 });
    if (entries.length >= limit) {
      break;
    }
  }

  return entries;
}

function useDeckSettingsState(): PostAvatarSettings & {
  loaded: boolean;
  wsPat: string;
  wsPatServerUrl: string;
  theme: DeckTheme;
  language: DeckLanguagePreference;
  pollingIntervalSeconds: number;
  fontScalePercent: number;
  postFoldLines: number;
  preferredRailWidth: number;
  autoAdjustThreadLayout: boolean;
  preferredColumnWidth: number;
  paneGap: DeckSettings["paneGap"];
  showPaneResizeGuide: boolean;
  healthCheckPath: string;
  postDisplayStyle: PostDisplayStyle;
  teammateNamePreference: DeckSettings["teammateNamePreference"];
  postClockPreference: DeckSettings["postClockPreference"];
  postTimeZonePreference: DeckSettings["postTimeZonePreference"];
  columnColorEnabled: boolean;
  postClickAction: PostClickAction;
  highlightKeywords: string;
  highlightOwnMentions: boolean;
  highlightBroadcastMentions: boolean;
  columnColors: ColumnColorSettings;
  showImagePreviews: boolean;
  showPostReactions: boolean;
  showPaneArrivals: boolean;
  activeProfileId: string;
  reversedPostOrder: boolean;
  alwaysFollowNewPosts: boolean;
  persistMentionCache: boolean;
} {
  const [settings, setSettings] = useState<PostAvatarSettings & {
    loaded: boolean;
    wsPat: string;
    wsPatServerUrl: string;
    theme: DeckTheme;
    language: DeckLanguagePreference;
    pollingIntervalSeconds: number;
    fontScalePercent: number;
    postFoldLines: number;
    preferredRailWidth: number;
    autoAdjustThreadLayout: boolean;
    preferredColumnWidth: number;
    paneGap: DeckSettings["paneGap"];
    showPaneResizeGuide: boolean;
    healthCheckPath: string;
    postDisplayStyle: PostDisplayStyle;
    teammateNamePreference: DeckSettings["teammateNamePreference"];
    postClockPreference: DeckSettings["postClockPreference"];
    postTimeZonePreference: DeckSettings["postTimeZonePreference"];
    columnColorEnabled: boolean;
    postClickAction: PostClickAction;
    highlightKeywords: string;
    highlightOwnMentions: boolean;
    highlightBroadcastMentions: boolean;
    columnColors: ColumnColorSettings;
    showImagePreviews: boolean;
    showPostReactions: boolean;
  showPaneArrivals: boolean;
  activeProfileId: string;
    reversedPostOrder: boolean;
    alwaysFollowNewPosts: boolean;
    persistMentionCache: boolean;
  }>({
    loaded: false,
    wsPat: "",
    wsPatServerUrl: "",
    theme: "mattermost",
    language: DEFAULT_SETTINGS.language,
    pollingIntervalSeconds: 45,
    fontScalePercent: DEFAULT_SETTINGS.fontScalePercent,
    postFoldLines: DEFAULT_SETTINGS.postFoldLines,
    preferredRailWidth: DEFAULT_SETTINGS.preferredRailWidth,
    autoAdjustThreadLayout: DEFAULT_SETTINGS.autoAdjustThreadLayout,
    preferredColumnWidth: DEFAULT_SETTINGS.preferredColumnWidth,
    paneGap: DEFAULT_SETTINGS.paneGap,
    showPaneResizeGuide: DEFAULT_SETTINGS.showPaneResizeGuide,
    healthCheckPath: DEFAULT_SETTINGS.healthCheckPath,
    postDisplayStyle: DEFAULT_SETTINGS.postDisplayStyle,
    ...DEFAULT_POST_AVATARS,
    teammateNamePreference: DEFAULT_SETTINGS.teammateNamePreference,
    postClockPreference: DEFAULT_SETTINGS.postClockPreference,
    postTimeZonePreference: DEFAULT_SETTINGS.postTimeZonePreference,
    columnColorEnabled: DEFAULT_SETTINGS.columnColorEnabled,
    postClickAction: DEFAULT_SETTINGS.postClickAction,
    highlightKeywords: DEFAULT_SETTINGS.highlightKeywords,
    highlightOwnMentions: DEFAULT_SETTINGS.highlightOwnMentions,
    highlightBroadcastMentions: DEFAULT_SETTINGS.highlightBroadcastMentions,
    columnColors: DEFAULT_COLUMN_COLORS,
    showImagePreviews: DEFAULT_SETTINGS.showImagePreviews,
    showPostReactions: DEFAULT_SETTINGS.showPostReactions,
    showPaneArrivals: DEFAULT_SETTINGS.showPaneArrivals,
    activeProfileId: "",
    reversedPostOrder: DEFAULT_SETTINGS.reversedPostOrder,
    alwaysFollowNewPosts: DEFAULT_SETTINGS.alwaysFollowNewPosts,
    persistMentionCache: DEFAULT_SETTINGS.persistMentionCache,
  });

  useEffect(() => {
    let cancelled = false;

    const apply = async () => {
      const next = await loadDeckSettings();
      if (!cancelled) {
        setSettings({
          loaded: true,
          ...next,
        });
      }
    };

    void persistUiSetting(apply());
    const unsubscribe = subscribeDeckSettings((next) => {
      setSettings({
        loaded: true,
        ...next,
      });
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  return settings;
}

function useApiHealth(
  appStatus: AppState["status"],
  healthCheckPath: string,
  pollingIntervalSeconds: number,
): ApiHealth {
  const [health, setHealth] = useState<ApiHealth>({ status: "healthy", checkedAt: null });
  const lastSuccessAtRef = useRef<number>(Date.now());
  const consecutiveFailuresRef = useRef(0);

  useEffect(() => {
    if (appStatus === "ready") {
      lastSuccessAtRef.current = Date.now();
      consecutiveFailuresRef.current = 0;
      setHealth({ status: "healthy", checkedAt: lastSuccessAtRef.current });
      return;
    }

    if (appStatus === "error") {
      consecutiveFailuresRef.current += 1;
      setHealth({ status: consecutiveFailuresRef.current >= 2 ? "error" : "degraded", checkedAt: Date.now() });
    }
  }, [appStatus]);

  useEffect(() => {
    let cancelled = false;

    const intervalMs = Math.max(60_000, pollingIntervalSeconds * 2_000);
    const run = async () => {
      const idleForMs = Date.now() - lastSuccessAtRef.current;
      if (idleForMs < intervalMs) {
        return;
      }

      try {
        const ok = await checkApiHealth(healthCheckPath);
        if (cancelled) {
          return;
        }

        if (ok) {
          lastSuccessAtRef.current = Date.now();
          consecutiveFailuresRef.current = 0;
          setHealth({ status: "healthy", checkedAt: lastSuccessAtRef.current });
        } else {
          consecutiveFailuresRef.current += 1;
          setHealth({ status: consecutiveFailuresRef.current >= 2 ? "error" : "degraded", checkedAt: Date.now() });
        }
      } catch {
        if (cancelled) {
          return;
        }
        consecutiveFailuresRef.current += 1;
        setHealth({ status: consecutiveFailuresRef.current >= 2 ? "error" : "degraded", checkedAt: Date.now() });
      }
    };

    const stopPolling = startVisiblePolling(run, intervalMs);
    return () => {
      cancelled = true;
      stopPolling();
    };
  }, [healthCheckPath, pollingIntervalSeconds]);

  return health;
}

const MATTERMOST_RHS_SELECTOR = [
  "#sidebar-right",
  ".rhs-root[role='complementary']",
].join(", ");
const MATTERMOST_CENTER_TARGET_SELECTORS = [
  ".app__content",
  "#channel_view",
  ".product-wrapper",
] as const;

function getHorizontalIntersectionWidth(left: DOMRect, right: DOMRect): number {
  return Math.max(0, Math.min(left.right, right.right) - Math.max(left.left, right.left));
}

interface RenderedHostElement {
  element: HTMLElement;
  rect: DOMRect;
}

function readRenderedHostElement(element: HTMLElement): RenderedHostElement | null {
  const style = window.getComputedStyle(element);
  const rect = element.getBoundingClientRect();
  if (
    style.display !== "none" &&
    style.visibility !== "hidden" &&
    rect.width > 1 &&
    rect.height > 1
  ) {
    return { element, rect };
  }
  return null;
}

function findLargestRenderedHostElement(
  candidates: readonly HTMLElement[],
): RenderedHostElement | null {
  let largest: RenderedHostElement | null = null;
  for (const candidate of candidates) {
    const rendered = readRenderedHostElement(candidate);
    if (rendered && (!largest || rendered.rect.width > largest.rect.width)) {
      largest = rendered;
    }
  }
  return largest;
}

function findMattermostRightSidebars(root: HTMLElement): HTMLElement[] {
  const candidates: HTMLElement[] = [];
  for (const candidate of root.querySelectorAll<HTMLElement>(MATTERMOST_RHS_SELECTOR)) {
    if (!candidate.classList.contains("sidebar--right--width-holder")) {
      candidates.push(candidate);
      if (candidates.length >= MAX_MATTERMOST_RHS_TARGETS) {
        break;
      }
    }
  }
  return candidates;
}

function findMattermostCenterTargets(root: HTMLElement): HTMLElement[] {
  const candidates: HTMLElement[] = [];
  for (const selector of MATTERMOST_CENTER_TARGET_SELECTORS) {
    const candidate = root.querySelector<HTMLElement>(selector);
    if (candidate && !candidates.includes(candidate)) {
      candidates.push(candidate);
    }
  }
  return candidates;
}

let hostLayoutMeasurementCount = 0;

function readMattermostHostLayout(): MattermostHostLayout {
  if (__MATTERMOST_DECK_E2E_DEBUG__) {
    hostLayoutMeasurementCount = Math.min(
      Number.MAX_SAFE_INTEGER,
      hostLayoutMeasurementCount + 1,
    );
  }
  const mattermostRoot = document.querySelector<HTMLElement>("#root");
  if (!mattermostRoot) {
    return {
      mattermostWidth: 0,
      centerWidth: 0,
      rightSidebarWidth: 0,
      rightSidebarOpen: false,
      rootReportsRightSidebarOpen: false,
    };
  }

  const mattermostRect = mattermostRoot.getBoundingClientRect();
  const rootReportsRhsOpen = mattermostRoot.classList.contains("rhs-open");
  let rightSidebarWidth = 0;
  let rightSidebarRect: DOMRect | null = null;
  let rightSidebarOpen = rootReportsRhsOpen;

  for (const rightSidebar of findMattermostRightSidebars(mattermostRoot)) {
    const renderedRightSidebar = readRenderedHostElement(rightSidebar);
    if (!renderedRightSidebar) {
      continue;
    }
    const { element: candidate, rect } = renderedRightSidebar;
    const explicitlyOpen =
      rootReportsRhsOpen ||
      candidate.matches(".is-open, .move--left, [data-expanded='true']");
    rightSidebarOpen ||= explicitlyOpen;
    const intersectionWidth = getHorizontalIntersectionWidth(rect, mattermostRect);
    if (
      explicitlyOpen &&
      (
        rootReportsRhsOpen ||
        intersectionWidth >= 1
      )
    ) {
      rightSidebarWidth = Math.max(
        rightSidebarWidth,
        // The RHS enters with a horizontal transform in Mattermost. Its box
        // width is already final while only part of it intersects #root, so
        // retain its natural width instead of its current intersection.
        rect.width,
      );
      if (rect.width >= (rightSidebarRect?.width ?? 0)) {
        rightSidebarRect = rect;
      }
    }
  }

  const renderedCenter = findLargestRenderedHostElement(
    findMattermostCenterTargets(mattermostRoot),
  );
  const centerInsets = renderedCenter
    ? measureMattermostHostInsets(mattermostRect, renderedCenter.rect)
    : null;
  const baseChromeWidth = centerInsets === null
    ? undefined
    : Math.max(
        rightSidebarWidth > 0 ? 320 : 0,
        rightSidebarWidth > 0
          ? Math.round(
              Math.max(
                0,
                (renderedCenter?.rect.left ?? mattermostRect.left) -
                  mattermostRect.left,
              ) +
                (rightSidebarRect
                  ? Math.max(0, mattermostRect.right - rightSidebarRect.right)
                  : 320),
            )
          : centerInsets.baseChromeWidth,
      );

  return {
    mattermostWidth: Math.max(0, Math.round(mattermostRect.width)),
    centerWidth: Math.max(0, Math.round(renderedCenter?.rect.width ?? 0)),
    baseChromeWidth,
    minimumCenterWidth: !rightSidebarOpen
      ? centerInsets?.minimumCenterWidth
      : undefined,
    rightSidebarWidth: Math.max(0, Math.round(rightSidebarWidth)),
    rightSidebarOpen,
    rootReportsRightSidebarOpen: rootReportsRhsOpen,
  };
}

const EMPTY_MATTERMOST_HOST_LAYOUT: MattermostHostLayout = {
  mattermostWidth: 0,
  centerWidth: 0,
  rightSidebarWidth: 0,
  rightSidebarOpen: false,
  rootReportsRightSidebarOpen: false,
};

function hostLayoutsAreEquivalent(
  current: MattermostHostLayout,
  next: MattermostHostLayout,
): boolean {
  const currentRhsOpen = current.rightSidebarOpen ?? current.rightSidebarWidth > 0;
  const nextRhsOpen = next.rightSidebarOpen ?? next.rightSidebarWidth > 0;
  if (currentRhsOpen !== nextRhsOpen) {
    return false;
  }
  if (!currentRhsOpen) {
    // Mattermost navigation and channel changes may resize its internal
    // content. Its stable chrome width still sets the visible-center budget.
    return Math.abs(
      (current.baseChromeWidth ?? 0) - (next.baseChromeWidth ?? 0),
    ) <= HOST_LAYOUT_JITTER_TOLERANCE_PX &&
      Math.abs(
        (current.minimumCenterWidth ?? 0) - (next.minimumCenterWidth ?? 0),
      ) <= HOST_LAYOUT_JITTER_TOLERANCE_PX;
  }
  return (
    Math.abs(current.rightSidebarWidth - next.rightSidebarWidth) <=
      HOST_LAYOUT_JITTER_TOLERANCE_PX &&
    Math.abs(
      (current.baseChromeWidth ?? 0) - (next.baseChromeWidth ?? 0),
    ) <= HOST_LAYOUT_JITTER_TOLERANCE_PX &&
    Math.abs(
      (current.minimumCenterWidth ?? 0) - (next.minimumCenterWidth ?? 0),
    ) <= HOST_LAYOUT_JITTER_TOLERANCE_PX
  );
}

function useMattermostHostLayout(enabled: boolean): MattermostHostLayout {
  const stableBaseChromeWidthRef = useRef<number | null>(null);
  const stableRightSidebarWidthRef = useRef<number | null>(null);
  const stableMinimumCenterWidthRef = useRef<number | null>(null);
  const minimumCenterViewportWidthRef = useRef(window.innerWidth);
  const rootRhsStateSeenRef = useRef(false);
  const stabiliseMeasurement = (
    raw: MattermostHostLayout,
    settled: boolean,
    immediateRhsResize = false,
  ): MattermostHostLayout => {
    if (minimumCenterViewportWidthRef.current !== window.innerWidth) {
      // A responsive breakpoint can change Mattermost's intrinsic center
      // minimum. Relearn it at the new viewport instead of carrying a stale
      // lower bound across widths.
      minimumCenterViewportWidthRef.current = window.innerWidth;
      stableMinimumCenterWidthRef.current = null;
    }
    if (raw.rootReportsRightSidebarOpen === true) {
      rootRhsStateSeenRef.current = true;
    }
    const rightSidebarOpen = rootRhsStateSeenRef.current
      ? raw.rootReportsRightSidebarOpen === true
      : raw.rightSidebarOpen ?? raw.rightSidebarWidth > 0;
    const naturalRightSidebarWidth = rightSidebarOpen
      ? raw.rightSidebarWidth
      : 0;
    if (!rightSidebarOpen) {
      if (
        raw.minimumCenterWidth !== undefined &&
        Number.isFinite(raw.minimumCenterWidth) &&
        raw.minimumCenterWidth > 0
      ) {
        // The first correction can remove the overflow before the settled
        // follow-up measurement. Latch this direct overflow evidence now so
        // that correction does not immediately release its own constraint.
        stableMinimumCenterWidthRef.current = Math.max(
          stableMinimumCenterWidthRef.current ?? 0,
          raw.minimumCenterWidth,
        );
      }
      if (
        settled &&
        raw.mattermostWidth > 0 &&
        raw.centerWidth > 0
      ) {
        const measuredChromeWidth = raw.baseChromeWidth;
        if (measuredChromeWidth !== undefined) {
          stableBaseChromeWidthRef.current = measuredChromeWidth;
        }
      }
      if (settled) {
        stableRightSidebarWidthRef.current = null;
      }
    } else {
      if (
        naturalRightSidebarWidth > 0 &&
        (
          stableRightSidebarWidthRef.current === null ||
          immediateRhsResize ||
          settled
        )
      ) {
        stableRightSidebarWidthRef.current = naturalRightSidebarWidth;
      }
      if (
        settled &&
        naturalRightSidebarWidth > 0 &&
        raw.mattermostWidth > 0 &&
        raw.centerWidth > 0
      ) {
        // A viewport breakpoint can change both Mattermost chrome and its RHS
        // width while the pane remains open. Promote those values only after
        // the existing settled window; normal opening still uses the closed
        // baseline immediately and therefore never chases transitional boxes.
        stableRightSidebarWidthRef.current = naturalRightSidebarWidth;
        if (raw.baseChromeWidth !== undefined) {
          stableBaseChromeWidthRef.current = raw.baseChromeWidth;
        }
      }
    }

    return {
      ...raw,
      rightSidebarWidth: rightSidebarOpen
        ? stableRightSidebarWidthRef.current ?? naturalRightSidebarWidth
        : 0,
      baseChromeWidth:
        stableBaseChromeWidthRef.current ?? raw.baseChromeWidth,
      minimumCenterWidth:
        stableMinimumCenterWidthRef.current ?? raw.minimumCenterWidth,
      rightSidebarOpen,
    };
  };
  const [layout, setLayout] = useState<MattermostHostLayout>(() => {
    if (!enabled) {
      return EMPTY_MATTERMOST_HOST_LAYOUT;
    }
    const initial = readMattermostHostLayout();
    const initiallyOpen = initial.rightSidebarOpen ?? initial.rightSidebarWidth > 0;
    return stabiliseMeasurement(initial, !initiallyOpen);
  });

  useEffect(() => {
    if (!enabled) {
      stableBaseChromeWidthRef.current = null;
      stableRightSidebarWidthRef.current = null;
      stableMinimumCenterWidthRef.current = null;
      minimumCenterViewportWidthRef.current = window.innerWidth;
      setLayout((current) => (
        current.mattermostWidth === 0 &&
        current.centerWidth === 0 &&
        current.rightSidebarWidth === 0 &&
        current.minimumCenterWidth === undefined
          ? current
          : EMPTY_MATTERMOST_HOST_LAYOUT
      ));
      return;
    }

    let frame: number | null = null;
    let settleTimer: number | null = null;
    let frameIncludesSettledMeasurement = false;
    let frameIncludesImmediateRhsResize = false;
    let observationTargetsDirty = true;
    let observedRootRhsOpen = (
      document.querySelector<HTMLElement>("#root")
        ?.classList.contains("rhs-open") ?? false
    );
    const observedResizeTargets = new Set<HTMLElement>();

    const commitMeasurement = () => {
      frame = null;
      if (observationTargetsDirty) {
        observationTargetsDirty = false;
        syncObservationTargets();
      }
      const settled = frameIncludesSettledMeasurement;
      const immediateRhsResize = frameIncludesImmediateRhsResize;
      frameIncludesSettledMeasurement = false;
      frameIncludesImmediateRhsResize = false;
      const next = stabiliseMeasurement(
        readMattermostHostLayout(),
        settled,
        immediateRhsResize,
      );
      setLayout((current) => (
        hostLayoutsAreEquivalent(current, next)
          ? current
          : next
      ));
    };

    const requestMeasurement = (settled = false, immediateRhsResize = false) => {
      frameIncludesSettledMeasurement ||= settled;
      frameIncludesImmediateRhsResize ||= immediateRhsResize;
      if (frame === null) {
        frame = window.requestAnimationFrame(commitMeasurement);
      }
    };

    const commitRootStateMeasurement = () => {
      if (frame !== null) {
        window.cancelAnimationFrame(frame);
        frame = null;
      }
      frameIncludesSettledMeasurement = false;
      frameIncludesImmediateRhsResize = false;
      if (observationTargetsDirty) {
        observationTargetsDirty = false;
        syncObservationTargets();
      }
      const next = stabiliseMeasurement(
        readMattermostHostLayout(),
        false,
      );
      // The RHS starts its transform as soon as #root.rhs-open changes.
      // Commit Deck's matching target before that mutation is painted so
      // Mattermost does not visibly cover the center first and resize later.
      flushSync(() => {
        setLayout((current) => (
          hostLayoutsAreEquivalent(current, next)
            ? current
            : next
        ));
      });
    };

    const scheduleSettledMeasurement = () => {
      if (settleTimer !== null) {
        window.clearTimeout(settleTimer);
      }
      settleTimer = window.setTimeout(() => {
        settleTimer = null;
        requestMeasurement(true);
      }, HOST_LAYOUT_SETTLE_MS);
    };

    const scheduleMeasurement = () => {
      requestMeasurement();
      scheduleSettledMeasurement();
    };

    const resizeObserver = new ResizeObserver((entries) => {
      const rhsResized = entries.some((entry) => (
        entry.target instanceof HTMLElement &&
        entry.target.matches(MATTERMOST_RHS_SELECTOR) &&
        !entry.target.classList.contains("sidebar--right--width-holder")
      ));
      if (rhsResized) {
        // Mattermost may animate or let the user resize the native pane. Read
        // its natural box once per frame so Deck tracks that motion directly;
        // stable chrome promotion still waits for the settled measurement.
        requestMeasurement(false, true);
      } else {
        // Catch center overflow in the next frame so Deck can constrain itself
        // before a delayed settled measurement leaves the composer covered.
        // Repeated observations are coalesced by requestMeasurement, while
        // only the settled pass promotes the stable chrome baseline.
        requestMeasurement();
        scheduleSettledMeasurement();
      }
    });
    const attributeObserver = new MutationObserver((records) => {
      const rootClassChanged = records.some((record) => (
        record.attributeName === "class" &&
        record.target instanceof HTMLElement &&
        record.target.id === "root"
      ));
      const nextRootRhsOpen = rootClassChanged
        ? (
            document.querySelector<HTMLElement>("#root")
              ?.classList.contains("rhs-open") ?? false
          )
        : observedRootRhsOpen;
      const rootRhsStateChanged = (
        rootClassChanged &&
        nextRootRhsOpen !== observedRootRhsOpen
      );
      observedRootRhsOpen = nextRootRhsOpen;
      if (rootRhsStateChanged) {
        // Mattermost may mount the RHS only after setting this class. Attach
        // its ResizeObserver before the first open-pane measurement so later
        // native width changes are tracked without waiting for pointerup.
        observationTargetsDirty = true;
        commitRootStateMeasurement();
        scheduleSettledMeasurement();
        return;
      }
      scheduleMeasurement();
    });
    const structureObserver = new MutationObserver(() => {
      observationTargetsDirty = true;
      scheduleMeasurement();
    });

    const syncObservationTargets = () => {
      const mattermostRoot = document.querySelector<HTMLElement>("#root");
      const rightSidebars = mattermostRoot
        ? findMattermostRightSidebars(mattermostRoot)
        : [];
      observedRootRhsOpen =
        mattermostRoot?.classList.contains("rhs-open") ?? false;
      const nextResizeTargets = new Set<HTMLElement>();
      if (mattermostRoot) {
        nextResizeTargets.add(mattermostRoot);
        for (const centerTarget of findMattermostCenterTargets(mattermostRoot)) {
          nextResizeTargets.add(centerTarget);
        }
      }
      for (const rightSidebar of rightSidebars) {
        nextResizeTargets.add(rightSidebar);
      }

      for (const target of observedResizeTargets) {
        if (!nextResizeTargets.has(target)) {
          resizeObserver.unobserve(target);
          observedResizeTargets.delete(target);
        }
      }
      for (const target of nextResizeTargets) {
        if (!observedResizeTargets.has(target)) {
          resizeObserver.observe(target);
          observedResizeTargets.add(target);
        }
      }

      attributeObserver.disconnect();
      const options: MutationObserverInit = {
        attributes: true,
        attributeFilter: ["class", "aria-hidden", "data-expanded"],
      };
      if (mattermostRoot) {
        attributeObserver.observe(mattermostRoot, options);
      }
      for (const rightSidebar of rightSidebars) {
        attributeObserver.observe(rightSidebar, options);
      }

      // Watch only direct child lists along the layout boundary paths.
      // The RHS itself is deliberately excluded, so loading search results or
      // thread posts cannot create observer work or retained target sets.
      const structureTargets = new Set<HTMLElement>();
      if (document.body) {
        structureTargets.add(document.body);
      }
      if (mattermostRoot) {
        structureTargets.add(mattermostRoot);
      }
      const addAncestorPath = (target: HTMLElement | null) => {
        let ancestor = target?.parentElement ?? null;
        while (ancestor) {
          structureTargets.add(ancestor);
          if (ancestor === document.body) {
            break;
          }
          ancestor = ancestor.parentElement;
        }
      };
      addAncestorPath(mattermostRoot);
      if (mattermostRoot) {
        for (const centerTarget of findMattermostCenterTargets(mattermostRoot)) {
          addAncestorPath(centerTarget);
        }
      }
      for (const rightSidebar of rightSidebars) {
        addAncestorPath(rightSidebar);
      }
      structureObserver.disconnect();
      for (const target of structureTargets) {
        structureObserver.observe(target, { childList: true });
      }
    };

    syncObservationTargets();
    observationTargetsDirty = false;
    scheduleMeasurement();
    window.addEventListener("resize", scheduleMeasurement);

    return () => {
      window.removeEventListener("resize", scheduleMeasurement);
      structureObserver.disconnect();
      attributeObserver.disconnect();
      resizeObserver.disconnect();
      if (frame !== null) {
        window.cancelAnimationFrame(frame);
      }
      if (settleTimer !== null) {
        window.clearTimeout(settleTimer);
      }
    };
  }, [enabled]);

  return layout;
}

function useRailWidth(
  drawerOpen: boolean,
  preferredRailWidth: number,
  hostLayout: MattermostHostLayout,
  suppressThreadAdjustment: boolean,
): [
  number,
  (nextWidth: number) => void,
  (nextWidth?: number) => void,
  ResponsiveRailMode,
  number,
  number,
] {
  const normalizedPreferredRailWidth = clampRailWidth(normalisePreferredRailWidth(preferredRailWidth));
  const [requestedRailWidth, setRequestedRailWidth] = useState<number>(normalizedPreferredRailWidth);
  const [hasManualOverride, setHasManualOverride] = useState(false);
  const [viewportWidth, setViewportWidth] = useState(() => window.innerWidth);
  const [viewportResizeOverride, setViewportResizeOverride] = useState<{
    width: number;
    mode: ResponsiveRailMode;
  } | null>(null);
  const previousLayoutModeRef = useRef<ResponsiveRailMode>("normal");
  const requestedRailWidthRef = useRef(normalizedPreferredRailWidth);
  const preferredRailWidthRef = useRef(normalizedPreferredRailWidth);
  const hasManualOverrideRef = useRef(false);
  const viewportResizeTimerRef = useRef<number | null>(null);
  const rightPaneLayoutSyncFrameRef = useRef<number | null>(null);
  const previousThreadLayoutTargetRef = useRef<{
    width: number;
    mode: ResponsiveRailMode;
  }>({
    width: Number.NaN,
    mode: "normal",
  });
  const minimumMattermostWidth = hasManualOverride
    ? MIN_MANUAL_MATTERMOST_WIDTH
    : MIN_MATTERMOST_WIDTH;
  const threadLayout = useMemo(
    () => calculateThreadAwareRailLayout(
      requestedRailWidth,
      viewportWidth,
      hostLayout,
      minimumMattermostWidth,
      previousLayoutModeRef.current,
    ),
    [
      hostLayout.rightSidebarWidth,
      hostLayout.baseChromeWidth,
      hostLayout.minimumCenterWidth,
      hostLayout.mattermostWidth,
      minimumMattermostWidth,
      requestedRailWidth,
      viewportWidth,
    ],
  );
  const calculatedRailWidth = suppressThreadAdjustment
    ? calculateHostConstrainedRailLayout(
        requestedRailWidth,
        viewportWidth,
        hostLayout,
        minimumMattermostWidth,
        previousLayoutModeRef.current,
      ).width
    : threadLayout.width;
  const calculatedThreadLayoutMode = suppressThreadAdjustment
    ? calculateHostConstrainedRailLayout(
        requestedRailWidth,
        viewportWidth,
        hostLayout,
        minimumMattermostWidth,
        previousLayoutModeRef.current,
      ).mode
    : threadLayout.mode;
  const railWidth = viewportResizeOverride?.width ?? calculatedRailWidth;
  const threadLayoutMode =
    viewportResizeOverride?.mode ?? calculatedThreadLayoutMode;
  previousLayoutModeRef.current = threadLayoutMode;
  const interactiveMaximumRailWidth = calculateHostConstrainedRailLayout(
    viewportWidth,
    viewportWidth,
    hostLayout,
    MIN_MANUAL_MATTERMOST_WIDTH,
  ).width;
  const resizeInputsRef = useRef({
    drawerOpen,
    hostLayout,
    minimumMattermostWidth,
    railWidth,
    requestedRailWidth,
    suppressThreadAdjustment,
    threadLayoutMode,
  });
  resizeInputsRef.current = {
    drawerOpen,
    hostLayout,
    minimumMattermostWidth,
    railWidth,
    requestedRailWidth,
    suppressThreadAdjustment,
    threadLayoutMode,
  };

  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      const stored = await loadStoredNumber(RAIL_WIDTH_STORAGE_KEY);
      if (cancelled || hasManualOverrideRef.current) {
        return;
      }

      if (stored !== null) {
        hasManualOverrideRef.current = true;
        setHasManualOverride(true);
        const normalizedStoredWidth = clampUserRailWidth(stored, Number.MAX_SAFE_INTEGER);
        requestedRailWidthRef.current = normalizedStoredWidth;
        setRequestedRailWidth(normalizedStoredWidth);
      } else {
        setHasManualOverride(false);
        requestedRailWidthRef.current = preferredRailWidthRef.current;
        setRequestedRailWidth(preferredRailWidthRef.current);
      }
    };

    void persistUiSetting(run());

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    preferredRailWidthRef.current = normalizedPreferredRailWidth;
    if (!hasManualOverrideRef.current) {
      requestedRailWidthRef.current = normalizedPreferredRailWidth;
      setRequestedRailWidth(normalizedPreferredRailWidth);
    }
  }, [normalizedPreferredRailWidth]);

  useLayoutEffect(() => {
    const previousTarget = previousThreadLayoutTargetRef.current;
    const targetChanged = (
      previousTarget.width !== railWidth ||
      previousTarget.mode !== threadLayoutMode
    );
    const isAutomaticRightPaneTransition = (
      targetChanged &&
      (
        previousTarget.mode !== "normal" ||
        threadLayoutMode !== "normal"
      )
    );
    if (isAutomaticRightPaneTransition) {
      // Mattermost starts moving the native RHS in this frame. Disable our
      // width animation for the matching geometry transfer so the main
      // content is never temporarily covered while Deck yields that space.
      document.body.classList.add(RIGHT_PANE_LAYOUT_SYNC_CLASS);
    }

    document.documentElement.style.setProperty("--mattermost-deck-rail-width", `${railWidth}px`);
    document.documentElement.style.setProperty(
      "--mattermost-deck-offset-width",
      drawerOpen ? `${railWidth}px` : `${COLLAPSED_DRAWER_WIDTH}px`,
    );
    previousThreadLayoutTargetRef.current = {
      width: railWidth,
      mode: threadLayoutMode,
    };

    if (isAutomaticRightPaneTransition) {
      if (rightPaneLayoutSyncFrameRef.current !== null) {
        window.cancelAnimationFrame(rightPaneLayoutSyncFrameRef.current);
      }
      rightPaneLayoutSyncFrameRef.current = window.requestAnimationFrame(() => {
        rightPaneLayoutSyncFrameRef.current = window.requestAnimationFrame(() => {
          rightPaneLayoutSyncFrameRef.current = null;
          document.body.classList.remove(RIGHT_PANE_LAYOUT_SYNC_CLASS);
        });
      });
    }
  }, [drawerOpen, railWidth, threadLayoutMode]);

  useEffect(() => () => {
    if (rightPaneLayoutSyncFrameRef.current !== null) {
      window.cancelAnimationFrame(rightPaneLayoutSyncFrameRef.current);
      rightPaneLayoutSyncFrameRef.current = null;
    }
    document.body.classList.remove(RIGHT_PANE_LAYOUT_SYNC_CLASS);
  }, []);

  useEffect(() => {
    let cleanupFrame: number | undefined;
    const handleResize = () => {
      // A new resize can arrive after the settle timer and before its frame.
      if (cleanupFrame !== undefined) window.cancelAnimationFrame(cleanupFrame);
      cleanupFrame = undefined;
      setCompactWidthChange("viewport", true);
      const nextViewportWidth = window.innerWidth;
      const resizeInputs = resizeInputsRef.current;
      const syncOpenRightPane = (
        resizeInputs.hostLayout.rightSidebarWidth > 0
      );
      document.body.classList.add(VIEWPORT_RESIZING_CLASS);
      document.getElementById(DECK_ROOT_ID)?.toggleAttribute("data-deck-viewport-resizing", true);
      document.body.classList.toggle(
        RIGHT_PANE_VIEWPORT_SYNC_CLASS,
        syncOpenRightPane,
      );

      // Mattermost animates its RHS width across responsive breakpoints.
      // RIGHT_PANE_VIEWPORT_SYNC_CLASS temporarily removes that transition;
      // this forced read therefore returns the final breakpoint width now,
      // allowing Deck and Mattermost to move to one shared final geometry.
      const liveHostLayout = syncOpenRightPane
        ? readMattermostHostLayout()
        : resizeInputs.hostLayout;
      const nextThreadLayout = calculateThreadAwareRailLayout(
        resizeInputs.requestedRailWidth,
        nextViewportWidth,
        liveHostLayout,
        resizeInputs.minimumMattermostWidth,
        resizeInputs.threadLayoutMode,
      );
      const constrainedLayout = resizeInputs.suppressThreadAdjustment
        ? calculateHostConstrainedRailLayout(
            resizeInputs.requestedRailWidth,
            nextViewportWidth,
            liveHostLayout,
            resizeInputs.minimumMattermostWidth,
            resizeInputs.threadLayoutMode,
          )
        : nextThreadLayout;
      const nextRailWidth = constrainedLayout.width;
      const nextThreadLayoutMode = constrainedLayout.mode;
      setViewportResizeOverride(
        syncOpenRightPane
          ? {
              width: nextRailWidth,
              mode: nextThreadLayoutMode,
            }
          : null,
      );
      document.documentElement.style.setProperty(
        "--mattermost-deck-rail-width",
        `${nextRailWidth}px`,
      );
      document.documentElement.style.setProperty(
        "--mattermost-deck-offset-width",
        resizeInputs.drawerOpen
          ? `${nextRailWidth}px`
          : `${COLLAPSED_DRAWER_WIDTH}px`,
      );
      setViewportWidth(nextViewportWidth);

      if (viewportResizeTimerRef.current !== null) {
        window.clearTimeout(viewportResizeTimerRef.current);
      }
      viewportResizeTimerRef.current = window.setTimeout(() => {
        viewportResizeTimerRef.current = null;
        flushSync(() => {
          setViewportResizeOverride(null);
        });
        cleanupFrame = window.requestAnimationFrame(() => {
          cleanupFrame = undefined;
          setCompactWidthChange("viewport", false);
          document.getElementById(DECK_ROOT_ID)?.removeAttribute("data-deck-viewport-resizing");
          document.body.classList.remove(
            VIEWPORT_RESIZING_CLASS,
            RIGHT_PANE_VIEWPORT_SYNC_CLASS,
          );
        });
      }, syncOpenRightPane
        ? HOST_LAYOUT_SETTLE_MS + VIEWPORT_RESIZE_SETTLE_MS
        : VIEWPORT_RESIZE_SETTLE_MS);
    };

    window.addEventListener("resize", handleResize);
    return () => {
      window.removeEventListener("resize", handleResize);
      if (cleanupFrame !== undefined) window.cancelAnimationFrame(cleanupFrame);
      setCompactWidthChange("viewport", false);
      document.getElementById(DECK_ROOT_ID)?.removeAttribute("data-deck-viewport-resizing");
      if (viewportResizeTimerRef.current !== null) {
        window.clearTimeout(viewportResizeTimerRef.current);
        viewportResizeTimerRef.current = null;
      }
      document.body.classList.remove(
        VIEWPORT_RESIZING_CLASS,
        RIGHT_PANE_VIEWPORT_SYNC_CLASS,
      );
    };
  }, []);

  const clampInteractiveRailWidth = useCallback((nextWidth: number) => {
    // Store the user's intended width even when today's host geometry forces
    // a narrower render; the requested size can return when the RHS closes or
    // the viewport grows.
    return clampUserRailWidth(nextWidth, Number.MAX_SAFE_INTEGER);
  }, []);

  const updateRailWidth = useCallback((nextWidth: number) => {
    const normalizedWidth = clampInteractiveRailWidth(nextWidth);
    hasManualOverrideRef.current = true;
    setHasManualOverride(true);
    // A pointer drag is more recent than a pending viewport-settle snapshot.
    // Release that temporary target immediately so the Deck follows the
    // pointer instead of appearing capped until the settle timer expires.
    setViewportResizeOverride(null);
    requestedRailWidthRef.current = normalizedWidth;
    setRequestedRailWidth(normalizedWidth);
  }, [clampInteractiveRailWidth]);

  const persistRailWidth = useCallback((nextWidth?: number) => {
    const normalizedWidth = nextWidth === undefined
      ? requestedRailWidthRef.current
      : clampInteractiveRailWidth(nextWidth);
    hasManualOverrideRef.current = true;
    setHasManualOverride(true);
    requestedRailWidthRef.current = normalizedWidth;
    setRequestedRailWidth(normalizedWidth);
    void persistUiSetting(saveStoredNumber(RAIL_WIDTH_STORAGE_KEY, normalizedWidth));
  }, [clampInteractiveRailWidth]);

  return [
    railWidth,
    updateRailWidth,
    persistRailWidth,
    threadLayoutMode,
    requestedRailWidth,
    interactiveMaximumRailWidth,
  ];
}

function TeamSelect({
  teams,
  teamId,
  onChange,
  language = "ja",
  paneTarget = false,
}: {
  teams: MattermostTeam[];
  teamId?: string;
  onChange: (teamId: string) => void;
  language?: DeckLanguage;
  paneTarget?: boolean;
}): React.JSX.Element {
  const labelId = React.useId();
  const Field = paneTarget ? "div" : "label";
  const t = useAppText();
  const options = teams.map((team) => ({
    value: team.id,
    label: team.display_name || team.name,
  })) satisfies CustomSelectOption[];

  return (
    <Field className="deck-field">
      <span id={paneTarget ? labelId : undefined}>{t.teamLabel}</span>
      <CustomSelect
        options={options}
        value={teamId ?? ""}
        placeholder={t.selectTeam}
        variant={paneTarget ? "pane-target" : "default"}
        ariaLabelledBy={paneTarget ? labelId : undefined}
        onChange={onChange}
      />
    </Field>
  );
}

const SAVED_SEARCHES_KEY = "mattermostDeck.savedSearches.v1";

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function ImageThumb({
  info,
  placeholder,
  previewSrc,
  fullSrc,
  onOpen,
  viewport,
}: {
  info: MattermostFileInfo;
  placeholder: string | null;
  previewSrc: string;
  fullSrc: string;
  onOpen: (opener: HTMLButtonElement) => void;
  viewport: HTMLDivElement | null;
}): React.JSX.Element {
  const [src, setSrc] = useState<string>(placeholder ?? previewSrc);
  const [node, setNode] = useState<HTMLButtonElement | null>(null);
  const isVisible = useElementVisibility(node, { root: viewport, rootMargin: "240px 0px", defaultVisible: true });

  useEffect(() => {
    setSrc(placeholder ?? previewSrc);
  }, [placeholder, previewSrc]);

  useEffect(() => {
    if (!placeholder || !isVisible) return;
    const img = new Image();
    img.onload = () => setSrc(previewSrc);
    img.onerror = () => setSrc(fullSrc);
    img.src = previewSrc;
  }, [placeholder, previewSrc, fullSrc, isVisible]);

  return (
    <span className="deck-file-attachment">
    <button
      ref={setNode}
      type="button"
      className="deck-file-thumb-wrap"
      data-deck-attachment-id={info.id}
      onClick={(e) => { e.stopPropagation(); onOpen(e.currentTarget); }}
      aria-label={i18n.t("deck.openImage", { name: info.name })}
    >
      <img
        className="deck-file-thumb"
        src={src}
        alt={info.name}
        loading="lazy"
        onError={(e) => { (e.currentTarget as HTMLImageElement).src = fullSrc; }}
      />
    </button>
    <AttachmentDownload src={fullSrc} name={info.name} />
    </span>
  );
}

function PostFileAttachments({
  fileIds,
  postId,
  author,
  showImagePreviews = true,
  viewport,
}: {
  fileIds: string[];
  postId: string;
  author: AttachmentPreviewAuthor;
  showImagePreviews?: boolean;
  viewport: HTMLDivElement | null;
}): React.JSX.Element | null {
  const [fileInfos, setFileInfos] = useState<MattermostFileInfo[]>([]);
  const [lightboxSrc, setLightboxSrc] = useState<{ kind: "image" | "pdf"; src: string; name: string; size: number; opener: HTMLElement } | null>(null);
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const isVisible = useElementVisibility(node, { root: viewport, rootMargin: "320px 0px", defaultVisible: false });

  useEffect(() => {
    if (!isVisible) {
      setFileInfos((current) => (current.length > 0 ? [] : current));
      return;
    }
    let cancelled = false;
    void fetchPostFileInfos(postId).then((next) => {
      if (!cancelled) {
        setFileInfos(next);
      }
    }).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [isVisible, postId]);

  // The settings tab can turn thumbnails off while an image is open.
  // Forget the old opener so turning them back on cannot reopen the lightbox.
  useEffect(() => {
    if (!showImagePreviews) setLightboxSrc(current => current?.kind === "image" ? null : current);
  }, [showImagePreviews]);

  if (fileIds.length === 0) return null;


  const getPlaceholderSrc = (info: MattermostFileInfo): string | null => {
    if (info.mini_preview) {
      return `data:${info.mime_type};base64,${info.mini_preview}`;
    }
    return null;
  };

  const getPreviewSrc = (info: MattermostFileInfo): string => {
    if (info.has_preview_image) {
      return getMattermostUrl(`/api/v4/files/${info.id}/preview`);
    }
    return getMattermostUrl(`/api/v4/files/${info.id}`);
  };

  const getFullSrc = (info: MattermostFileInfo): string => {
    return getMattermostUrl(`/api/v4/files/${info.id}`);
  };

  return (
    <>
      <div ref={setNode} className="deck-post-files">
        {fileInfos.map((info) => {
          const isImage = info.mime_type.startsWith("image/");
          const suffixAt = info.name.lastIndexOf(".");
          const extension = (info.extension?.trim().replace(/^\.+/, "") ||
            (suffixAt > 0 ? info.name.slice(suffixAt + 1) : "")).toUpperCase();
          const isPdf = !isImage && (info.mime_type.split(";", 1)[0].toLowerCase() === "application/pdf" || extension === "PDF");
          const url = getFullSrc(info);
          return isImage && showImagePreviews ? (
            <ImageThumb
              key={info.id}
              info={info}
              placeholder={getPlaceholderSrc(info)}
              previewSrc={getPreviewSrc(info)}
              fullSrc={getFullSrc(info)}
              onOpen={opener => setLightboxSrc({ kind: "image", src: url, name: info.name, size: info.size, opener })}
              viewport={viewport}
            />
          ) : (
            <span key={info.id} className="deck-file-attachment">
            <button
              type="button"
              className="deck-file-card"
              data-preview-file={isPdf ? "pdf" : undefined}
              data-deck-attachment-id={info.id}
              data-deck-tooltip={info.name}
              onClick={(e) => {
                e.stopPropagation();
                if (isPdf) setLightboxSrc({ kind: "pdf", src: url, name: info.name, size: info.size, opener: e.currentTarget });
                else void chrome.runtime.sendMessage({ type: "mattermost-deck:open-tab", url });
              }}
            >
              <FileTypeIcon mimeType={info.mime_type} extension={extension} />
              <span className="deck-file-details">
                <span className="deck-file-name">{info.name}</span>
                <span className="deck-file-meta">
                  {extension && <>
                    <span className="deck-file-extension">{extension}</span>
                    <span aria-hidden="true">·</span>
                  </>}
                  <span className="deck-file-size">{formatFileSize(info.size)}</span>
                </span>
              </span>
            </button>
            {isPdf && <AttachmentDownload src={url} name={info.name} />}
            </span>
          );
        })}
      </div>
      {lightboxSrc?.kind === "image" && showImagePreviews ? (
        <ImageLightbox
          src={lightboxSrc.src}
          name={lightboxSrc.name}
          author={author}
          opener={lightboxSrc.opener}
          onClose={() => setLightboxSrc(null)}
        />
      ) : lightboxSrc?.kind === "pdf" ? (
        <PdfLightbox key={lightboxSrc.src} src={lightboxSrc.src} name={lightboxSrc.name} size={lightboxSrc.size} author={author} opener={lightboxSrc.opener}
          onClose={() => setLightboxSrc(null)} />
      ) : null}
    </>
  );
}

const PostStyleContext = React.createContext(false);
const PostAvatarContext = React.createContext<Readonly<PostAvatarSettings>>(DEFAULT_POST_AVATARS);
const PostLinkLabelsContext = React.createContext<PostLinkMenuLabels>({
  menu: "Post actions", copy: "Copy post link", copied: "Link copied", manualCopy: "Copy this link manually",
});
const ShowPostReactionsContext = React.createContext(DEFAULT_SETTINGS.showPostReactions);
const emptyArrivalSubscription = () => () => {};
const emptyArrivalSnapshot = () => EMPTY_PANE_ARRIVALS;

function PostListItem({
  entry,
  entryIndex,
  displayEntries,
  userDirectory,
  compactMode,
  renderMeta,
  inlineMeta = false,
  groupAdjacentMeta = false,
  renderBody,
  renderActions,
  onViewSurrounding,
  onViewThread,
  isPostExcluded,
  onOpenPost,
  postClickAction,
  showImagePreviews,
  highlightTerms,
  currentUserId,
  deferRemoteContent,
  viewport,
  disclosureMemory,
  virtualized = false,
  initiallyVisible = false,
  detailSelectionId,
  threadPreview = false,
  replySource,
  replyEmphasized = false,
}: {
  entry: Extract<PostListEntry, { type: "post" }>;
  entryIndex: number;
  displayEntries: PostListEntry[];
  userDirectory: Record<string, MattermostUser>;
  compactMode: boolean;
  renderMeta?: (post: MattermostPost) => React.ReactNode;
  inlineMeta?: boolean;
  groupAdjacentMeta?: boolean;
  renderBody?: (post: MattermostPost, options: { isVisible: boolean }) => React.ReactNode;
  renderActions?: (post: MattermostPost, onViewSurrounding?: OpenPostSurrounding) => React.ReactNode;
  onViewSurrounding?: (post: MattermostPost, button: HTMLButtonElement | null) => void;
  onViewThread?: (post: MattermostPost, trigger: HTMLElement | null, rootId: string) => void;
  isPostExcluded?: (post: MattermostPost) => boolean;
  onOpenPost?: OpenPostFromPane;
  postClickAction: PostClickAction;
  showImagePreviews: boolean;
  highlightTerms: PostHighlights;
  currentUserId?: string | null;
  deferRemoteContent: boolean;
  viewport: HTMLDivElement | null;
  disclosureMemory: ReturnType<typeof createPostDisclosureMemory>;
  virtualized?: boolean;
  initiallyVisible?: boolean;
  detailSelectionId?: string;
  threadPreview?: boolean;
  replySource?: MattermostPost;
  replyEmphasized?: boolean;
}): React.JSX.Element {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const initialVisibilityRef = useRef(initiallyVisible);
  const isVisible = useElementVisibility(virtualized ? null : node, { root: viewport, rootMargin: "320px 0px", defaultVisible: virtualized || initialVisibilityRef.current });
  const [focusWithin, setFocusWithin] = useState(false);
  // Retain row heights for native scroll anchoring while releasing offscreen
  // content. Focused controls must stay mounted when their row leaves view.
  const measuredHeightRef = useRef<number | null>(null);
  const renderDetails = virtualized || isVisible || focusWithin;
  const Row = virtualized ? "div" : "li";
  useLayoutEffect(() => {
    if (virtualized || !node || !renderDetails) return;
    const measure = () => { measuredHeightRef.current = node.getBoundingClientRect().height; };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [node, renderDetails, virtualized]);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const dragDetectedRef = useRef(false);
  const { post } = entry;
  const membershipNotice = isJoinLeaveNotice(post);
  const nameFormat = useContext(PostNameContext);
  const mentionNames = useContext(PostMentionNamesContext);
  const resolvePostMentions = useContext(ResolvePostMentionsContext);
  useEffect(() => {
    if (isVisible && !membershipNotice) resolvePostMentions?.(post.message);
  }, [isVisible, membershipNotice, resolvePostMentions, post.message]);
  const { clock, today } = usePostClock();
  // update_at also changes for reactions and metadata; only edit_at means the post was edited.
  const editAt = post.edit_at ?? 0;
  const edited = renderDetails && editAt > 0 && editAt <= 8.64e15;
  const editedLabel = edited ? <time className="deck-post-edited" dateTime={new Date(editAt).toISOString()}
    title={i18n.t("deck.postEditedAt", { time: clock.relative(editAt, today) })}>{i18n.t("deck.postEdited")}</time> : null;
  const priority = renderDetails ? getPostPriority(post) : undefined;
  const pinned = renderDetails && isPostPinned(post);
  const postStatusBadges = priority || pinned ? <>
    {priority ? <PostPriorityBadge priority={priority} /> : null}{pinned ? <PostPinnedBadge /> : null}
  </> : null;
  const previousEntry = displayEntries[entryIndex - 1];
  const inSamePostRun = (!compactMode || groupAdjacentMeta) && previousEntry?.type === "post" &&
    shouldGroupAdjacentPosts(previousEntry.post, post);
  const groupedWithPrevious = !compactMode && inSamePostRun;
  const isReplyPost = Boolean(post.root_id?.trim());
  const feedReply = isReplyPost && !threadPreview && !membershipNotice;
  const knownThread = onViewThread ? getConfirmedPostThread(post) : null;
  const mattermostPostStyle = useContext(PostStyleContext);
  const showReplyMarker = renderDetails && feedReply && !groupedWithPrevious;
  const sourcePreview = showReplyMarker && replySource ? replySourcePreview(replySource, mentionNames) : undefined;
  const sourceText = sourcePreview?.inline ?? "";
  const briefSource = sourcePreview?.brief ?? "";
  const openInlineReply = showReplyMarker && knownThread?.isReply && onViewThread
    ? (button: HTMLButtonElement) => onViewThread(post, button, knownThread.rootId)
    : undefined;
  const replyContent = showReplyMarker ? <>
    <svg className="deck-post-reply-indicator" data-deck-post-reply-indicator="" viewBox="0 0 16 16" role="img"
      aria-hidden={openInlineReply ? true : undefined} aria-label={i18n.t("deck.inlineReplyBadge")}
      fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6.25 4 3 7.25l3.25 3.25M3.25 7.25H8c2.85 0 4.5 1.8 5 4.25" />
    </svg>
    {!compactMode && sourceText ? <span className="deck-post-reply-source" dir="auto" data-deck-post-reply-source="">{sourceText}</span> : null}
  </> : null;
  const replyMarkerClass = compactMode ? "deck-post-reply-context deck-post-reply-context--compact" : "deck-post-reply-context";
  const replyMarker = showReplyMarker ? openInlineReply ? (
    <button type="button" className={replyMarkerClass} data-deck-post-reply-open={post.id}
      data-deck-tooltip={compactMode ? (briefSource || i18n.t("deck.openPostThread")) : undefined}
      data-deck-tooltip-align={compactMode ? "end" : undefined}
      aria-label={briefSource ? i18n.t("deck.openPostThread") + ": " + briefSource : i18n.t("deck.openPostThread")}
      onClick={event => { event.stopPropagation(); openInlineReply(event.currentTarget); }}
      onPointerDown={event => event.stopPropagation()}
      onKeyDown={event => event.stopPropagation()}>
      {replyContent}
    </button>
  ) : <span className={replyMarkerClass} data-deck-tooltip={compactMode && briefSource ? briefSource : undefined}
    data-deck-tooltip-align={compactMode ? "end" : undefined}>{replyContent}</span> : null;
  const avatarSettings = useContext(PostAvatarContext);
  const avatarMode = mattermostPostStyle ? avatarSettings.postAvatarMattermost
    : compactMode ? avatarSettings.postAvatarCompact : avatarSettings.postAvatarStandard;
  const authorAvatar = !membershipNotice && avatarMode !== "none" && post.user_id
    ? deferRemoteContent
      ? <span className="deck-card-avatar deck-card-avatar--placeholder" aria-hidden="true" />
      : <img className="deck-card-avatar" src={getUserAvatarUrl(post.user_id)}
          alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" />
    : null;
  const headerReplyMarker = mattermostPostStyle ? replyMarker : null;
  const replyTimeClass = headerReplyMarker ? "deck-post-time-meta deck-post-time-meta--reply" : "deck-post-time-meta";
  const hasFiles = (post.file_ids?.length ?? 0) > 0;
  const readableBody = !compactMode && !renderBody && Boolean(post.message.trim());
  const showPostReactions = useContext(ShowPostReactionsContext);
  const hasReactionData = showPostReactions && ((post.metadata?.reactions?.length ?? 0) > 0 ||
    (post.has_reactions === true && post.metadata?.reactions == null));
  const separateKeyboardOpen = readableBody || hasReactionData || Boolean(openInlineReply);
  const defaultBody = useMemo(
    () => {
      if (!renderDetails || renderBody || readableBody) return null;
      return compactMode ? renderCompactPostPreview(post.message, highlightTerms, mentionNames) :
        renderPostSnippet(post.message, highlightTerms, undefined, mentionNames);
    },
    [renderBody, renderDetails, readableBody, compactMode, post.message, highlightTerms, mentionNames],
  );
  const body = renderDetails && renderBody ? renderBody(post, { isVisible }) : defaultBody;
  const isEmpty = !renderBody && !post.message.trim();
  const systemLabel = membershipNotice ? i18n.t("deck.postSystemAuthor") : null;
  const postLinkLabels = useContext(PostLinkLabelsContext);
  const threadAction = onViewThread && knownThread ? {
    open: (button: HTMLButtonElement | null) => onViewThread(post, button, knownThread.rootId),
    label: knownThread.replyCount === undefined ? i18n.t("deck.openPostThread") :
      i18n.t("deck.openPostThreadCount", { count: knownThread.replyCount }),
  } : null;
  const viewAround: OpenPostSurrounding | undefined = onViewSurrounding
    ? button => onViewSurrounding(post, button) : undefined;
  const canOpenPost = Boolean(onOpenPost && postClickAction !== "none");
  const canReadReplyInDeck = postClickAction === "ask" && !!onViewThread && knownThread?.isReply === true;
  const activatePost = (trigger: HTMLElement) => {
    if (!onOpenPost || postClickAction === "none") return;
    const readThreadInDeck = canReadReplyInDeck && knownThread && onViewThread
      ? () => {
        // A recycled row must not open the previous card's thread.
        if (trigger.isConnected && trigger.closest<HTMLElement>("[data-deck-post-id]")?.dataset.deckPostId === post.id) {
          const focusTarget = trigger.matches("button,[tabindex]") ? trigger :
            trigger.querySelector<HTMLElement>(".deck-post-keyboard-open,[data-deck-post-menu]");
          onViewThread(post, focusTarget, knownThread.rootId);
        }
      }
      : undefined;
    onOpenPost(post, readThreadInDeck);
  };

  const replyLine = replyEmphasized ? "emphasis" : "muted";
  const reactions = hasReactionData ? <PostReactions key={post.id + ":" + (currentUserId ?? "")}
    post={post} currentUserId={currentUserId} allowFetch={!deferRemoteContent} /> : null;
  const reactionsInReplyBody = feedReply && mattermostPostStyle;
  const postMeta = renderDetails && !(groupAdjacentMeta && inSamePostRun) ? renderMeta?.(post) : null;
  const compactWithContent = !isEmpty || !hasFiles || edited || postStatusBadges;
  const postBody = <>
      {(!isEmpty || !hasFiles || (compactMode && (edited || postStatusBadges))) ? (
        compactMode ? (
          <CompactPostLine time={clock.relative(post.create_at, today)} source={inlineMeta ? postMeta : undefined}
            status={editedLabel || postStatusBadges ? <>{postStatusBadges}{editedLabel}</> : undefined}
            author={systemLabel ?? getUserLabel(userDirectory[post.user_id], post.user_id, nameFormat)}
            authorColor={membershipNotice ? undefined : getCompactAuthorColor(post.user_id, currentUserId)}
            avatar={authorAvatar} body={body} clamp={!renderBody} replyTone={feedReply ? replyLine : undefined} />
        ) : readableBody ? (
          <PostDisclosure key={`${disclosureMemory.scope}:${post.edit_at ?? 0}:${post.message}`}
            postId={post.id} message={post.message} editedAt={post.edit_at ?? 0} terms={highlightTerms}
            viewport={viewport} memory={disclosureMemory} mentionNames={mentionNames} />
        ) : (
          <p>{body}</p>
        )
      ) : null}
      {!deferRemoteContent && post.file_ids && post.file_ids.length > 0 ? (
        <PostFileAttachments fileIds={post.file_ids} postId={post.id} showImagePreviews={showImagePreviews} viewport={viewport}
          author={{
            name: systemLabel ?? (userDirectory[post.user_id]
              ? getUserLabel(userDirectory[post.user_id], post.user_id, nameFormat)
              : i18n.t("deck.postSurroundingUnknownUser")),
            avatarSrc: !membershipNotice && post.user_id ? getUserAvatarUrl(post.user_id) : undefined,
          }} />
      ) : null}
      {reactionsInReplyBody && reactions}
  </>;

  return (
    <Row data-deck-entry-key={virtualized ? entry.key : undefined} role={virtualized ? "listitem" : undefined} className="deck-post-item" data-deck-post-id={post.id} data-deck-post-thread-selected={detailSelectionId === post.id || undefined} data-deck-join-leave-notice={membershipNotice || undefined} data-deck-post-rendered={renderDetails ? "true" : "false"} data-deck-post-initial-visible={initialVisibilityRef.current ? "true" : "false"}
      onFocusCapture={() => setFocusWithin(true)}
      onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocusWithin(false); }}>
    <div
      ref={setNode}
      key={entry.key}
      role={canOpenPost && !separateKeyboardOpen ? "button" : undefined}
      tabIndex={canOpenPost && !separateKeyboardOpen ? 0 : undefined}
      aria-label={!renderDetails ? `${systemLabel ?? getUserLabel(userDirectory[post.user_id], post.user_id, nameFormat)}: ${summarisePost(post.message)}` : undefined}
      style={!renderDetails ? { height: measuredHeightRef.current ?? (compactMode ? 34 : 120), boxSizing: "border-box" } : undefined}
      data-deck-post-excluded={isPostExcluded?.(post) ? "true" : undefined}
      data-deck-feed-reply={feedReply || undefined}
      data-deck-post-avatar={membershipNotice ? undefined : avatarMode}
      className={`deck-card deck-card--post deck-card--mention-actions${membershipNotice ? " deck-card--join-leave" : ""}${isPostExcluded?.(post) ? " deck-card--excluded" : ""}${compactMode ? " deck-card--post-compact" : ""}${groupedWithPrevious ? " deck-card--post-grouped" : ""}${isReplyPost ? " deck-card--reply" : ""}${onOpenPost && postClickAction !== "none" ? " deck-card--clickable" : ""}`}
      onPointerDown={
        onOpenPost && postClickAction !== "none"
          ? (event) => {
              pointerStartRef.current = { x: event.clientX, y: event.clientY };
              dragDetectedRef.current = false;
            }
          : undefined
      }
      onPointerMove={
        onOpenPost && postClickAction !== "none"
          ? (event) => {
              const start = pointerStartRef.current;
              if (!start || dragDetectedRef.current) {
                return;
              }
              if (Math.abs(event.clientX - start.x) > 6 || Math.abs(event.clientY - start.y) > 6) {
                dragDetectedRef.current = true;
              }
            }
          : undefined
      }
      onPointerUp={
        onOpenPost && postClickAction !== "none"
          ? () => {
              pointerStartRef.current = null;
            }
          : undefined
      }
      onPointerCancel={
        onOpenPost && postClickAction !== "none"
          ? () => {
              pointerStartRef.current = null;
              dragDetectedRef.current = false;
            }
          : undefined
      }
      onClick={
        onOpenPost && postClickAction !== "none"
          ? (event) => {
              const suppressActivation = shouldSuppressPostActivation(
                dragDetectedRef.current,
                window.getSelection?.(),
                event.currentTarget,
              );
              dragDetectedRef.current = false;
              if (suppressActivation) {
                return;
              }
              activatePost(event.currentTarget);
            }
          : undefined
      }
      onKeyDown={
        canOpenPost && !separateKeyboardOpen
          ? (event) => {
              if (event.target !== event.currentTarget) return;
              if (event.key !== "Enter" && event.key !== " ") return;
              event.preventDefault();
              activatePost(event.currentTarget);
            }
          : undefined
      }
    >
      {renderDetails ? <>
      {separateKeyboardOpen && canOpenPost ? (
        // Keep the keyboard opener separate from the post's links and disclosure.
        <button type="button" className="deck-post-keyboard-open" onClick={event => {
          event.stopPropagation();
          activatePost(event.currentTarget);
        }}>{i18n.t(canReadReplyInDeck ? "deck.openReplyChoice" : "deck.postOpenInMattermost")}</button>
      ) : null}
      {!compactMode && !groupedWithPrevious ? (
        <div className="deck-card-header">
          {editedLabel || headerReplyMarker || postStatusBadges ? <span className={replyTimeClass}>
            <strong>{clock.relative(post.create_at, today)}</strong>{postStatusBadges}{editedLabel}{headerReplyMarker}
          </span> : <strong>{clock.relative(post.create_at, today)}</strong>}
          <span className="deck-card-author">
            {membershipNotice ? (
              <span className="deck-post-system-icon" aria-hidden="true">
                <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                  <circle cx="10" cy="10" r="7.2" /><path d="M10 9.3v4.2m0-7v.2" />
                </svg>
              </span>
            ) : authorAvatar}
            <span className="deck-card-author-label">
              {systemLabel ?? (deferRemoteContent && !userDirectory[post.user_id]
                ? "…"
                : getUserLabel(userDirectory[post.user_id], post.user_id, nameFormat))}
            </span>
          </span>
          {inlineMeta && postMeta}
        </div>
      ) : null}
      {groupedWithPrevious && (postStatusBadges || editedLabel) ? (
        <div className="deck-post-time-meta deck-post-time-meta--grouped">
          <time dateTime={new Date(post.create_at).toISOString()}>{clock.time(post.create_at).replace(/[\u00a0\u202f]/g, " ")}</time>
          {postStatusBadges}{editedLabel}
        </div>
      ) : mattermostPostStyle && groupedWithPrevious ? (
        <time className="deck-grouped-post-time" dateTime={new Date(post.create_at).toISOString()}>
          {clock.time(post.create_at).replace(/[\u00a0\u202f]/g, " ")}
        </time>
      ) : null}
      {postMeta && (!inlineMeta || (compactMode && !compactWithContent)) ? <div className="deck-card-meta">{postMeta}</div> : null}
      {feedReply && (!compactMode || (isEmpty && hasFiles && !edited))
        ? <div className="deck-post-reply-body" data-deck-reply-body={replyLine}>{postBody}</div>
        : postBody}
      {!mattermostPostStyle && replyMarker ? (compactMode ? replyMarker : (
        <div className="deck-post-reply-footer">{replyMarker}</div>
      )) : null}
      {!reactionsInReplyBody && reactions}
      <div className={"deck-mention-actions deck-mention-actions--with-favorite" + (mattermostPostStyle ? "" : " deck-post-actions--bottom")}>
        {threadAction && !compactMode && <button type="button" className="deck-icon-button deck-icon-button--ghost deck-post-thread-overlay"
          data-deck-post-thread-overlay={post.id} aria-label={threadAction.label} data-deck-tooltip={threadAction.label}
          onClick={event => { event.stopPropagation(); threadAction.open(event.currentTarget); }} onPointerDown={event => event.stopPropagation()}
          onKeyDown={event => event.stopPropagation()}><PostThreadIcon /></button>}
        <FavoriteButton post={post} />
        <PostThreadActionContext.Provider value={threadAction}>
          {renderActions ? renderActions(post, viewAround) : <PostLinkMenu postId={post.id} labels={postLinkLabels}
            onViewSurrounding={viewAround} allowNativeSave={canOfferNativeSave(post)} />}
        </PostThreadActionContext.Provider>
      </div>
      </> : <span className="deck-post-placeholder" aria-hidden="true">{summarisePost(post.message) || "…"}</span>}
    </div>
    </Row>
  );
}

function PostList({
  posts: originalPosts,
  paneSearch,
  userDirectory,
  compactMode: preferCompact = false,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
  renderMeta,
  inlineMeta = false,
  groupAdjacentMeta = false,
  renderBody,
  renderActions,
  isPostExcluded,
  onOpenPost,
  postClickAction,
  showImagePreviews = true,
  language = "ja",
  reversedPostOrder = false,
  highlightTerms = NO_POST_HIGHLIGHTS,
  currentUserId,
  disclosureTarget,
  lastViewedAt,
  onMarkRead,
  unreadSeparatorLabel,
  markReadLabel,
  jumpToLatestLabel,
  newPostsLabel,
  suppressEndState = false,
  suppressNewPostNotifications = false,
  deferredPostIds,
  busy = false,
  listId,
  followLatestGeneration,
  floatingNewPosts = false,
  alwaysFollowNewPosts = false,
  liveNoticeScope,
  arrivalPane,
  emptyState,
  disablePostDetails = false,
  detailSelectionId,
  threadPreview = false,
  replyContextPosts,
  estimateWatchHistory = false,
}: {
  posts: MattermostPost[];
  paneSearch?: PaneSearchState;
  userDirectory: Record<string, MattermostUser>;
  compactMode?: boolean;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
  renderMeta?: (post: MattermostPost) => React.ReactNode;
  inlineMeta?: boolean;
  groupAdjacentMeta?: boolean;
  renderBody?: (post: MattermostPost, options: { isVisible: boolean }) => React.ReactNode;
  renderActions?: (post: MattermostPost, onViewSurrounding?: OpenPostSurrounding) => React.ReactNode;
  isPostExcluded?: (post: MattermostPost) => boolean;
  onOpenPost?: OpenPostFromPane;
  postClickAction: PostClickAction;
  showImagePreviews?: boolean;
  language?: DeckLanguage;
  reversedPostOrder?: boolean;
  highlightTerms?: PostHighlights;
  currentUserId?: string | null;
  disclosureTarget?: string;
  lastViewedAt?: number | null;
  onMarkRead?: () => void;
  unreadSeparatorLabel?: string;
  markReadLabel?: string;
  jumpToLatestLabel?: string;
  newPostsLabel?: (count: number) => string;
  suppressEndState?: boolean;
  suppressNewPostNotifications?: boolean;
  deferredPostIds?: ReadonlySet<string>;
  busy?: boolean;
  listId?: string;
  followLatestGeneration?: number;
  floatingNewPosts?: boolean;
  alwaysFollowNewPosts?: boolean;
  liveNoticeScope?: string;
  arrivalPane?: { id: string; title: string; subtitle: string; scope?: string };
  emptyState?: React.ReactNode;
  disablePostDetails?: boolean;
  detailSelectionId?: string;
  threadPreview?: boolean;
  replyContextPosts?: ReadonlyMap<string, MattermostPost>;
  estimateWatchHistory?: boolean;
}): React.JSX.Element {
  const text = useAppText();
  const disclosureScope = JSON.stringify([getMattermostUrl("/"), currentUserId, disclosureTarget]);
  const disclosureMemory = useMemo(() => createPostDisclosureMemory(disclosureScope), [disclosureScope]);
  const [virtualViewport, setVirtualViewport] = useState<HTMLDivElement | null>(null);
  const setViewport = useCallback((node: HTMLDivElement | null) => { viewportRef.current = node; setVirtualViewport(node); }, []);
  const posts = paneSearch?.posts ?? originalPosts;
  const replySources = useMemo(
    () => threadPreview ? undefined : indexReplySources(originalPosts, posts, replyContextPosts),
    [originalPosts, posts, replyContextPosts, threadPreview],
  );
  const commentsNotify = useContext(ReplyNotificationContext);
  const replyParticipation = useMemo(
    () => indexReplyParticipation(originalPosts, currentUserId, threadPreview ? undefined : commentsNotify, replyContextPosts),
    [originalPosts, currentUserId, commentsNotify, replyContextPosts, threadPreview],
  );
  const filterQuery = paneSearch?.query.trim() ?? "";
  const previousFilterQueryRef = useRef(filterQuery);
  const reversedFooterHeightRef = useRef(0);
  const measureReversedFooter = useCallback((node: HTMLDivElement | null) => {
    if (node) reversedFooterHeightRef.current = node.getBoundingClientRect().height;
  }, []);
  const mentionNames = useContext(PostMentionNamesContext);
  const filteredHighlightTerms = useMemo(() => withSearchHighlights(highlightTerms, filterQuery ? [filterQuery] : []), [highlightTerms, filterQuery]);
  const filteredRenderBody = useCallback((post: MattermostPost, { isVisible }: { isVisible: boolean }) => {
    const snippet = buildSearchSnippet(post.message, filterQuery);
    return isVisible ? renderPostSnippet(post.message, filteredHighlightTerms, filterQuery, mentionNames) : snippet;
  }, [filterQuery, filteredHighlightTerms, mentionNames]);
  const resolvedUnreadSeparatorLabel =
    unreadSeparatorLabel ?? text.unreadSeparatorLabel;
  const resolvedMarkReadLabel = markReadLabel ?? text.markRead;
  const mattermostPostStyle = useContext(PostStyleContext);
  const compactMode = preferCompact && !mattermostPostStyle;
  const resolvedJumpToLatestLabel =
    jumpToLatestLabel ?? text.jumpToLatest;
  const resolvedNewPostsLabel = newPostsLabel ?? text.newPosts;
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const detail = usePostDetail(getMattermostUrl("/"), disablePostDetails ? null : currentUserId, JSON.stringify([disclosureTarget, filterQuery]), viewportRef);
  const [viewportHeight, setViewportHeight] = useState(0);
  const [newPostCount, setNewPostCount] = useState(0);
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);
  const bottomAligned = mattermostPostStyle && reversedPostOrder;
  const lastInteractionAtRef = useRef(Date.now());
  const previousTopPostIdRef = useRef<string | null>(posts[0]?.id ?? null);
  const previousPostCountRef = useRef(posts.length);
  const previouslyLoadedPosts = useRef(posts);
  const previousLiveNoticeScopeRef = useRef(liveNoticeScope);
  const unseenNewPosts = useRef(new Set<string>());
  const [localFollowLatest, setLocalFollowLatest] = useState(0);
  const clearNewPosts = useCallback(() => {
    unseenNewPosts.current.clear();
    setNewPostCount(0);
  }, []);
  const { clock, today } = usePostClock();
  const todayLabel = i18n.t("deck.today", { defaultValue: "Today" });
  const reversedPostOrderRef = useRef(reversedPostOrder);
  reversedPostOrderRef.current = reversedPostOrder;
  const hasInitialScrolledRef = useRef(false);

  const markInteraction = useCallback(() => {
    lastInteractionAtRef.current = Date.now();
  }, []);

  const scrollToLatest = useCallback(() => {
    const viewport = viewportRef.current;
    if (!viewport) {
      return;
    }
    if (floatingNewPosts) {
      // A running smooth scroll can race virtualization and restore an obsolete
      // offset after the list has already settled at the newest item.
      viewport.scrollTo({ top: reversedPostOrderRef.current ? viewport.scrollHeight : 0, behavior: "instant" });
      setLocalFollowLatest(value => value + 1);
      viewport.focus({ preventScroll: true });
    } else if (reversedPostOrderRef.current) {
      const target = viewport.scrollHeight - viewport.clientHeight;
      viewport.scrollTo({
        top: target,
        behavior: getPreferredScrollBehavior(),
      });
    } else {
      viewport.scrollTo({
        top: 0,
        behavior: getPreferredScrollBehavior(),
      });
    }
    clearNewPosts();
    setShowJumpToLatest(false);
    markInteraction();
  }, [clearNewPosts, floatingNewPosts, markInteraction]);

  const { until: arrivalMuteUntil } = usePaneArrivalMute(arrivalPane?.id);
  const postNoticesMuted = arrivalMuteUntil !== null;
  const visibleNewPostCount = postNoticesMuted ? 0 : newPostCount;
  const arrivals = usePaneArrivals({
    pane: arrivalPane, posts, feedKey: disclosureScope + (arrivalPane?.scope ?? ""),
    blocked: Boolean(filterQuery) || suppressNewPostNotifications || postNoticesMuted,
    viewport: viewportRef, reversed: reversedPostOrder, scrollToLatest,
  });
  const entries = useMemo(() => {
    const list = buildPostListEntries(posts, lastViewedAt, clock, today, todayLabel);
    if (threadPreview && posts.length > 1) list.splice(1, 0, { type: "thread-replies-separator", key: "thread-replies-separator" });
    return insertArrivalSeparator(list, arrivals.boundary);
  }, [posts, lastViewedAt, clock, today, todayLabel, arrivals.boundary, threadPreview]);
  const displayEntries = useMemo(
    () => reversedPostOrder ? [...entries].reverse() : entries,
    [entries, reversedPostOrder],
  );

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) {
      return;
    }
    const column = viewport.closest(".deck-column");
    if (!(column instanceof HTMLElement)) {
      return;
    }

    const updateMetrics = () => {
      setViewportHeight(viewport.clientHeight);
    };

    updateMetrics();

    const observer = new ResizeObserver(() => {
      updateMetrics();
    });
    observer.observe(viewport);
    observer.observe(column);

    const frame = window.requestAnimationFrame(() => {
      updateMetrics();
    });

    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
    };
    // Native resize covers layout changes after the list is first displayed.
  }, [virtualViewport]);

  useEffect(() => {
    if (!reversedPostOrder || mattermostPostStyle || hasInitialScrolledRef.current) return;
    const viewport = viewportRef.current;
    if (!viewport || viewportHeight === 0) return;
    const target = viewport.scrollHeight - viewport.clientHeight;
    if (target <= 0) return;
    viewport.scrollTop = target;
    hasInitialScrolledRef.current = true;
  }, [reversedPostOrder, viewportHeight, mattermostPostStyle]);

  useEffect(() => {
    const nextTopPostId = posts[0]?.id ?? null;
    const previousTopPostId = previousTopPostIdRef.current;
    const previousCount = previousPostCountRef.current;
    previousTopPostIdRef.current = nextTopPostId;
    previousPostCountRef.current = posts.length;

    const filterChanged = previousFilterQueryRef.current !== filterQuery;
    previousFilterQueryRef.current = filterQuery;
    // Follow/scroll and update baselines as usual, but never build a backlog of notices while muted.
    if (postNoticesMuted) clearNewPosts();
    if (filterChanged) {
      const viewport = viewportRef.current;
      if (viewport) viewport.scrollTop = reversedPostOrderRef.current ? viewport.scrollHeight : 0;
    }
    if (floatingNewPosts) {
      const previous = previouslyLoadedPosts.current;
      previouslyLoadedPosts.current = posts;
      // Switching the combined feed or its channel chip is navigation,
      // not an insertion of newly received posts into the previous feed.
      const scopeChanged = previousLiveNoticeScopeRef.current !== liveNoticeScope;
      previousLiveNoticeScopeRef.current = liveNoticeScope;
      if (scopeChanged && posts.length > 0) setLocalFollowLatest(value => value + 1);
      if (scopeChanged || filterQuery || filterChanged || posts.length === 0) {
        clearNewPosts();
        setShowJumpToLatest(false);
        return;
      }
      if (suppressNewPostNotifications || previous.length === 0) return;
      const viewport = viewportRef.current;
      if (!viewport) return;
      const priorIds = new Set(previous.map(post => post.id));
      const currentIds = new Set(posts.map(post => post.id));
      const newestPreviously = previous[0].create_at;
      const unseen = unseenNewPosts.current;
      for (const id of unseen) if (!currentIds.has(id)) unseen.delete(id);
      const newAtLatest = posts.filter(post => post.create_at >= newestPreviously && !priorIds.has(post.id));
      if (alwaysFollowNewPosts && newAtLatest.length > 0) {
        setLocalFollowLatest(value => value + 1);
        clearNewPosts();
        setShowJumpToLatest(false);
      } else if (postNoticesMuted || alwaysFollowNewPosts || isAtLatestMentionEdge(viewport.scrollTop, viewport.scrollHeight, viewport.clientHeight, reversedPostOrder)) {
        clearNewPosts();
      } else {
        for (const post of newAtLatest) unseen.add(post.id);
        setNewPostCount(unseen.size);
      }
      return;
    }

    if (suppressNewPostNotifications || filterQuery || filterChanged) {
      setNewPostCount(0);
      // Clearing the count is what suppresses the notification. The jump button
      // is not one: it reports that the viewport sits away from the newest post,
      // which stays true across a revalidation the reader never asked for. Only
      // a filter change resets it, because that scrolls back to the edge above,
      // and an empty list has nothing left to jump to.
      if (filterChanged || posts.length === 0) {
        setShowJumpToLatest(false);
      }
      return;
    }

    if (!nextTopPostId || !previousTopPostId || nextTopPostId === previousTopPostId) {
      return;
    }

    const viewport = viewportRef.current;

    if (reversedPostOrderRef.current) {
      const isNearBottom = !viewport ||
        (viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight) < 24;

      if (Date.now() - lastInteractionAtRef.current < IDLE_AUTOSCROLL_MS && !isNearBottom) {
        if (!postNoticesMuted) setNewPostCount((current) => current + Math.max(1, posts.length - previousCount));
        setShowJumpToLatest(true);
        return;
      }
      if (!viewport) return;
      const target = viewport.scrollHeight - viewport.clientHeight;
      viewport.scrollTo({
        top: target,
        behavior: getPreferredScrollBehavior(),
      });
      setNewPostCount(0);
      setShowJumpToLatest(false);
    } else {
      const isNearTop = !viewport || viewport.scrollTop < 24;

      if (Date.now() - lastInteractionAtRef.current < IDLE_AUTOSCROLL_MS && !isNearTop) {
        if (!postNoticesMuted) setNewPostCount((current) => current + Math.max(1, posts.length - previousCount));
        setShowJumpToLatest(true);
        return;
      }
      if (!viewport) return;
      viewport.scrollTo({
        top: 0,
        behavior: getPreferredScrollBehavior(),
      });
      setNewPostCount(0);
      setShowJumpToLatest(false);
    }
  }, [posts, suppressNewPostNotifications, filterQuery, floatingNewPosts, alwaysFollowNewPosts, liveNoticeScope, clearNewPosts, reversedPostOrder, postNoticesMuted]);

  const Separator = "div";
  const renderEntry = (entry: PostListEntry, entryIndex: number): React.ReactNode => {
    if (entry.type === "separator") {
      return (
        <Separator key={entry.key} className="deck-list-separator" aria-hidden="true">
          <span>{entry.label}</span>
        </Separator>
      );
    }

    if (entry.type === "thread-replies-separator") {
      return <Separator key={entry.key} className="deck-list-separator deck-list-separator--thread-replies" data-deck-thread-replies-heading="">
        <span>{i18n.t("deck.postThreadRepliesHeading")}</span>
      </Separator>;
    }

    if (entry.type === "arrival-separator") {
      return <Separator key={entry.key} className="deck-list-separator deck-list-separator--arrival">
        <span>{i18n.t("deck.paneArrivalDivider")}</span>
      </Separator>;
    }

    if (entry.type === "unread-separator") {
      return (
        <Separator key={entry.key} className="deck-list-separator deck-list-separator--unread">
          {onMarkRead && !filterQuery ? (
            <button
              type="button"
              className="deck-unread-mark-read-toggle"
              onClick={(event) => {
                event.stopPropagation();
                onMarkRead();
              }}
              aria-label={resolvedMarkReadLabel}
              data-deck-tooltip={resolvedMarkReadLabel}
            >
              <span className="deck-unread-mark-read-toggle-label deck-unread-mark-read-toggle-label--idle">
                {resolvedUnreadSeparatorLabel}
              </span>
              <span className="deck-unread-mark-read-toggle-label deck-unread-mark-read-toggle-label--action">
                {resolvedMarkReadLabel}
              </span>
            </button>
          ) : (
            <span>{resolvedUnreadSeparatorLabel}</span>
          )}
        </Separator>
      );
    }

    const deferRemoteContent =
      deferredPostIds?.has(entry.post.id) ?? false;
    const source = replySources ? resolveReplySource(entry.post, replySources) : undefined;
    const visibleSource = source && !isPostExcluded?.(source) ? source : undefined;
    const root = entry.post.root_id ? replySources?.get(entry.post.root_id) : undefined;
    const replyEmphasized = !threadPreview && isReplyLineEmphasized(entry.post,
      root && !isPostExcluded?.(root) ? root : undefined, replyParticipation, currentUserId, commentsNotify);
    return (
      <PostListItem
        key={entry.key}
        entry={entry}
        entryIndex={entryIndex}
        displayEntries={displayEntries}
        userDirectory={userDirectory}
        compactMode={compactMode}
        renderMeta={renderMeta}
        inlineMeta={inlineMeta}
        groupAdjacentMeta={groupAdjacentMeta}
        renderBody={filterQuery ? filteredRenderBody : renderBody}
        renderActions={renderActions}
        onViewSurrounding={currentUserId && !disablePostDetails ? detail.open : undefined}
        onViewThread={currentUserId && !disablePostDetails ? detail.open : undefined}
        detailSelectionId={detailSelectionId}
        threadPreview={threadPreview}
        replySource={visibleSource}
        replyEmphasized={replyEmphasized}
        isPostExcluded={isPostExcluded}
        onOpenPost={onOpenPost}
        postClickAction={postClickAction}
        showImagePreviews={showImagePreviews}
        highlightTerms={filteredHighlightTerms}
        currentUserId={currentUserId}
        deferRemoteContent={deferRemoteContent}
        viewport={viewportRef.current}
        disclosureMemory={disclosureMemory}
        virtualized={true}
        initiallyVisible={isInitialPostWindow(entryIndex, displayEntries.length, compactMode, viewportHeight, reversedPostOrder)}
      />
    );
  };

  const footerNode = suppressEndState || Boolean(filterQuery) ? null : hasMore || loadingMore ? (
    <div className="deck-list-footer">
      <button
        type="button"
        className="deck-load-more"
        onClick={() => onLoadMore?.()}
        disabled={!hasMore || loadingMore}
      >
        <RefreshIcon spinning={loadingMore} />
        {loadingMore ? text.loadingMore : text.loadMore}
      </button>
    </div>
  ) : posts.length > 0 ? (
    <div className="deck-list-end">
      {text.allPostsLoaded}
    </div>
  ) : null;

  // Keep the top loading/read-all row inside Virtuoso for bottom alignment;
  // a flex offset on the custom viewport distorts its measured scroll range.
  const reversedLeadingContent = footerNode ? <div ref={measureReversedFooter}>{footerNode}</div>
    : suppressEndState && !filterQuery && reversedFooterHeightRef.current > 0
      ? <div aria-hidden="true" style={{ height: reversedFooterHeightRef.current }} />
      : null;
  if (!detail.isOpen && posts.length === 0 && emptyState && !filterQuery) return <>{emptyState}</>;
  return (
    <div
      className="deck-post-list"
      aria-busy={busy && !detail.isOpen || undefined}
    >
      <div className="deck-post-surrounding-base" inert={detail.isOpen || undefined} aria-hidden={detail.isOpen || undefined}>
      {visibleNewPostCount > 0 || showJumpToLatest ? (
        <div className={`deck-list-floating-action${floatingNewPosts && visibleNewPostCount > 0 ? ` deck-list-floating-action--notice${reversedPostOrder ? " deck-list-floating-action--bottom" : ""}` : ""}`}>
          <button
            type="button"
            className="deck-new-posts-button"
            data-new-post-count={visibleNewPostCount}
            onClick={() => { arrivals.acknowledge(); scrollToLatest(); }}
            data-deck-tooltip={visibleNewPostCount > 0 ? resolvedNewPostsLabel(visibleNewPostCount) : resolvedJumpToLatestLabel}
            aria-label={visibleNewPostCount > 0 ? resolvedNewPostsLabel(visibleNewPostCount) : resolvedJumpToLatestLabel}
          >
            <JumpToLatestIcon reversed={reversedPostOrder} />
            {floatingNewPosts && visibleNewPostCount > 0 ? <span>{resolvedNewPostsLabel(visibleNewPostCount)}</span> : null}
          </button>
          {floatingNewPosts && visibleNewPostCount > 0 ? (
            <button type="button" className="deck-new-posts-dismiss" aria-label={text.close} data-deck-tooltip={text.close} onClick={clearNewPosts}>×</button>
          ) : null}
        </div>
      ) : null}
      <div
        ref={setViewport}
        className="deck-list-viewport"
        tabIndex={-1}
        onScroll={(event) => {
          const el = event.currentTarget;
          const nearEdge = reversedPostOrder
            ? el.scrollHeight - el.scrollTop - el.clientHeight < 24
            : el.scrollTop < 24;
          if (nearEdge) {
            clearNewPosts();
            setShowJumpToLatest(false);
          } else {
            setShowJumpToLatest(true);
          }
          arrivals.seenIfAtLatest();
          markInteraction();
        }}
        onWheel={markInteraction}
        onPointerDown={markInteraction}
      >
        {reversedPostOrder && !mattermostPostStyle ? reversedLeadingContent : null}
        {virtualViewport ? <VirtualPostList key={`${reversedPostOrder}:${mattermostPostStyle}:${filterQuery}`} entries={displayEntries} viewport={virtualViewport}
          compact={compactMode} reversed={reversedPostOrder} id={listId} followLatestGeneration={(followLatestGeneration ?? 0) + localFollowLatest}
          followLatestWhenAtEdge={floatingNewPosts} alignShortHistoryToBottom={bottomAligned}
          leadingContent={bottomAligned ? reversedLeadingContent : undefined}
          estimateInitialHeights={estimateWatchHistory && bottomAligned && !filterQuery ? initialWatchHistoryHeights : undefined}
          renderEntry={renderEntry} /> : null}
        {!reversedPostOrder && footerNode}
      </div>
      </div>
      {detail.isOpen && (detail.threadPostId
        ? <PostThreadPreview thread={detail.thread} loading={detail.loading} close={detail.close}
            retry={detail.retry} loadMore={detail.loadMoreThread} users={userDirectory} selectedId={detail.threadPostId}>
            {threadPosts => <PostList posts={threadPosts} userDirectory={userDirectory}
              currentUserId={currentUserId} disclosureTarget={`thread:${detail.thread?.root.id}`}
              compactMode={preferCompact} postClickAction={postClickAction} onOpenPost={onOpenPost}
              showImagePreviews={showImagePreviews} language={language} suppressEndState
              disablePostDetails threadPreview suppressNewPostNotifications detailSelectionId={detail.threadPostId} />}
          </PostThreadPreview>
        : <PostSurroundingPanel window={detail.window} loading={detail.loading}
            reply={detail.reply} close={detail.close} retry={detail.retry} compact={compactMode} users={userDirectory} />)}
    </div>
  );
}

function MentionModeAction({ label, explanation, kind, onClick }: {
  label: string;
  explanation: string;
  kind: "duplicate" | "convert";
  onClick: () => void;
}): React.JSX.Element {
  const [expanded, setExpanded] = useState(false);
  const row = useRef<HTMLDivElement | null>(null);
  const infoButton = useRef<HTMLButtonElement | null>(null);
  const descriptionId = React.useId();
  useEffect(() => {
    if (!expanded) return;
    const root = row.current?.getRootNode();
    const dismissOutside = (event: Event) => {
      // A closed shadow root hides its descendants from document listeners.
      // Inspect internal events at that root, and document events only outside it.
      if (event.currentTarget === document && root instanceof ShadowRoot && event.composedPath().includes(root.host)) return;
      if (row.current && !event.composedPath().includes(row.current)) setExpanded(false);
    };
    const dismissEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setExpanded(false);
        infoButton.current?.focus();
      }
    };
    document.addEventListener("pointerdown", dismissOutside, true);
    if (root instanceof ShadowRoot) root.addEventListener("pointerdown", dismissOutside, true);
    document.addEventListener("keydown", dismissEscape, true);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside, true);
      if (root instanceof ShadowRoot) root.removeEventListener("pointerdown", dismissOutside, true);
      document.removeEventListener("keydown", dismissEscape, true);
    };
  }, [expanded]);
  return <div className="deck-review-mode-action" ref={row}>
    <button type="button" className="deck-button deck-button--secondary deck-review-create"
      data-deck-create-review={kind === "duplicate" ? "true" : undefined}
      data-deck-convert-review={kind === "convert" ? "true" : undefined}
      onClick={onClick}>{label}</button>
    <button type="button" ref={infoButton} className="deck-icon-button deck-icon-button--ghost deck-review-info"
      data-deck-review-info={kind} aria-label={`${label} — ${i18n.language === "ja" ? "説明" : "Information"}`}
      aria-expanded={expanded} aria-controls={descriptionId}
      onClick={() => setExpanded(value => !value)}><span aria-hidden="true">ⓘ</span></button>
    {expanded ? <div id={descriptionId} data-deck-review-help className="deck-review-explanation" role="note">{explanation}</div> : null}
  </div>;
}

function PaneFocusButton({ active, onClick }: { active: boolean; onClick: () => void }) {
  const label = i18n.t(active ? "deck.paneRestore" : "deck.paneExpand");
  return <button type="button" data-pane-control="focus"
    className={`deck-icon-button deck-icon-button--ghost${active ? " deck-icon-button--active" : ""}`}
    aria-label={label} aria-pressed={active}
    data-deck-tooltip={active ? `${label} · Esc` : label}
    onClick={onClick}><FocusIcon active={active} /></button>;
}

/** Mirrors header actions in the title panel only at the narrow pane breakpoint. */
function CompactPaneQuickActions({ active, onFocus, paneHeader, search }: {
  active: boolean; onFocus: () => void; paneHeader: ReturnType<typeof usePaneHeaderSettings>; search?: PaneSearchState;
}) {
  function invoke(action: () => void) {
    paneHeader.setShowControls(false);
    action();
  }
  function activateOnKey(event: React.KeyboardEvent<HTMLButtonElement>, action: () => void) {
    if ((event.key !== "Enter" && event.key !== " ") || event.nativeEvent.isComposing ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) invoke(action);
  }
  const find = () => {
    if (!search) return;
    if (search.open) requestAnimationFrame(() => search.inputRef.current?.focus({ preventScroll: true }));
    else search.setOpen(true);
  };
  const focus = () => {
    onFocus();
    requestAnimationFrame(() => paneHeader.controlsToggleRef.current?.focus({ preventScroll: true }));
  };
  return <div className="deck-pane-quick-actions">
    {search && <button type="button" className="deck-channel-details-action" data-pane-quick-action="search"
      onClick={() => invoke(find)} onKeyDown={event => activateOnKey(event, find)}>
      <SearchIcon /><span>{i18n.t("deck.paneSearchOpen")}</span>
    </button>}
    <button type="button" className="deck-channel-details-action" data-pane-quick-action="focus"
      onClick={() => invoke(focus)} onKeyDown={event => activateOnKey(event, focus)}>
      <FocusIcon active={active} /><span>{i18n.t(active ? "deck.paneRestore" : "deck.paneExpand")}</span>
    </button>
  </div>;
}

function PaneUpdateControls({ paused, onPause, onRefresh, refreshing, disabled }: {
  paused: boolean; onPause: () => void; onRefresh: () => void; refreshing: boolean; disabled?: boolean;
}) {
  const text = useAppText();
  return <div className="deck-pane-update-controls">
    <button type="button" role="switch" aria-checked={!paused}
      aria-label={i18n.t("deck.panePeriodicRefresh")}
      data-pane-control="pause" data-deck-tooltip={paused ? text.resumePolling : text.pausePolling}
      className="deck-pane-periodic-switch" onClick={onPause}>
      <span>{i18n.t("deck.panePeriodicRefresh")}</span><span className="deck-pane-switch-track" aria-hidden="true" />
    </button>
    <button type="button" className="deck-button deck-button--secondary deck-pane-refresh" data-pane-control="refresh"
      title={text.refresh} onClick={onRefresh} disabled={refreshing || disabled}>
      <RefreshIcon spinning={refreshing} />{i18n.t("deck.paneRefreshNow")}
    </button>
  </div>;
}

const PaneReorderEntryContext = React.createContext<{ enabled: boolean; start: (id: string) => void } | null>(null);

function PaneManagementActions({ paneId }: { paneId: string }) {
  const mode = useContext(PaneReorderEntryContext);
  if (!mode?.enabled) return null;
  return <div className="deck-pane-reorder-section">
    <button type="button" data-pane-control="reorder" className="deck-channel-details-action deck-pane-reorder-entry"
      onClick={() => mode.start(paneId)}>
      <PaneReorderGripIcon /><span>{i18n.t("deck.paneReorder")}</span>
    </button>
  </div>;
}

function MentionsColumn({
  column,
  feedOwner,
  feedHasReview,
  feedRequiresReadMentions,
  onCreateReview,
  username,
  currentUser,
  currentUserId,
  mentionsLastReadAt,
  onSetMentionsLastReadAt,
  currentTeamId,
  currentChannelId,
  realtimeEnabled,
  teams,
  unreads,
  userDirectory,
  ensureUsers,
  postedEvents,
  deletedPostIds,
  deletedPostIdsRef,
  reconnectNonce,
  mentionReconcileNonce,
  mentionMetadataNonce,
  realtimeReadMarkers,
  pollingIntervalSeconds,
  onUpdate,
  onRemove,
  onOpenPost,
  postClickAction,
  compactMode,
  columnColors,
  showImagePreviews,
  language,
  reversedPostOrder,
  alwaysFollowNewPosts,
  highlightTerms,
  persistMentionCache,
  isFocusedPane,
  onToggleFocus,
}: {
  column: DeckColumn;
  feedOwner: boolean;
  feedHasReview: boolean;
  feedRequiresReadMentions: boolean;
  onCreateReview: () => void;
  username: string | null;
  currentUser: MattermostUser | null;
  currentUserId?: string | null;
  mentionsLastReadAt: number | null;
  onSetMentionsLastReadAt: (value: number | null) => void;
  currentTeamId?: string;
  currentChannelId?: string;
  realtimeEnabled: boolean;
  teams: MattermostTeam[];
  unreads: TeamUnread[];
  userDirectory: Record<string, MattermostUser>;
  ensureUsers: (userIds: string[]) => Promise<void>;
  postedEvents: PostedEvent[];
  deletedPostIds: string[];
  deletedPostIdsRef: React.RefObject<Set<string>>;
  reconnectNonce: number;
  mentionReconcileNonce: number;
  mentionMetadataNonce: number;
  realtimeReadMarkers: MentionReadMarkers;
  pollingIntervalSeconds: number;
  onUpdate: (id: string, patch: Partial<Pick<DeckColumn, "teamId" | "channelId" | "teamLabel" | "channelLabel" | "query" | "unreadOnly" | "mentionReview" | "width" | "row" | "customTitle">>) => void;
  onRemove: (id: string) => void;
  onOpenPost: (post: MattermostPost, target?: OpenPostTarget) => void;
  postClickAction: PostClickAction;
  compactMode: boolean;
  columnColors: ColumnColorSettings;
  showImagePreviews: boolean;
  language: DeckLanguage;
  reversedPostOrder: boolean;
  alwaysFollowNewPosts: boolean;
  highlightTerms: PostHighlights;
  /** null until the saved settings load, so no fetch picks the wrong area. */
  persistMentionCache: boolean | null;
  isFocusedPane: boolean;
  onToggleFocus: (id: string) => void;
}): React.JSX.Element {
  const collapsedReplyThreads = currentUser?.collapsed_reply_threads === true;
  const feedContext = JSON.stringify([getMattermostUrl("/"), currentUserId, username, column.teamId, teams.map(team => team.id).sort(), currentUser?.notify_props, currentUser?.mention_group_names]);
  const accountReviewPrefix = currentUserId ? reviewPrefix(getMattermostUrl("/"), currentUserId) : null;
  const review = useMentionReview(feedHasReview ? accountReviewPrefix : null, column.teamId);
  const reviewMode = Boolean(column.mentionReview);
  const previousReviewMode = useRef({ reviewMode, feedHasReview });
  const [retiredReviewPanes, retireReviewPane] = useState(0);
  const [retiredReviewViews, retireReviewView] = useState(0);
  useLayoutEffect(() => {
    const previous = previousReviewMode.current;
    previousReviewMode.current = { reviewMode, feedHasReview };
    // Leaving the actual Review presentation can leave its long history in
    // old pane DOM handlers. Retire the whole presentation on that mode change.
    if (previous.reviewMode && !reviewMode) {
      retireReviewPane(current => current + 1);
    } else if (previous.feedHasReview && !feedHasReview) {
      retireReviewView(current => current + 1);
    }
  }, [reviewMode, feedHasReview]);
  const exclusionContext = JSON.stringify([getMattermostUrl("/"), currentUserId]);
  const exclusions = useMentionExclusions(getMattermostUrl("/"), currentUserId);
  const [showExcluded, setShowExcluded] = useState(false);
  const [exclusionFeedback, setExclusionFeedback] = useState<ExclusionFeedback | null>(null);
  const [exclusionUndoBusy, setExclusionUndoBusy] = useState(false);
  const excludedUserIds = useMemo(() => new Set(exclusions.users.map(user => user.id)), [exclusions.users]);
  const excludedRootIds = useMemo(() => new Set(exclusions.conversations.map(conversation => conversation.rootId)), [exclusions.conversations]);
  const isExcluded = useCallback((post: MattermostPost) => isMentionExcluded(post, excludedUserIds, excludedRootIds), [excludedUserIds, excludedRootIds]);
  useEffect(() => { setShowExcluded(false); setExclusionFeedback(null); }, [exclusionContext]);
  useEffect(() => {
    if (!exclusionFeedback) return;
    const timer = window.setTimeout(() => setExclusionFeedback(null), 5000);
    return () => window.clearTimeout(timer);
  }, [exclusionFeedback]);
  const [showConfirmed, setShowConfirmed] = useState(false);
  const [lastConfirmed, setLastConfirmed] = useState<string | null>(null);
  useEffect(() => { setLastConfirmed(null); setShowConfirmed(false); }, [exclusionContext]);
  useEffect(() => {
    if (!lastConfirmed) return;
    const timer = window.setTimeout(() => setLastConfirmed(null), 5_000);
    return () => window.clearTimeout(timer);
  }, [lastConfirmed]);
  const [reviewBusy, setReviewBusy] = useState(false);
  const reviewText = language === "ja" ? { title: "要確認メンション", create: "要確認タブを複製", confirm: "確認済みにする", restore: "未確認に戻す", history: "確認済み履歴", pending: "未確認", undo: "元に戻す", saving: "保存中…", error: "確認状態を保存できませんでした", empty: "未確認のメンションはありません" } : { title: "Mentions to review", create: "Duplicate as review pane", confirm: "Confirm", restore: "Reopen", history: "Confirmed history", pending: "Pending", undo: "Undo", saving: "Saving…", error: "Could not save review state", empty: "No pending mentions" };
  const changeConfirmation = async (id: string, confirmed: boolean) => {
    setReviewBusy(true);
    try { await review.confirm(id, confirmed); setLastConfirmed(confirmed ? id : null); } catch { /* The durable store exposes the failure. */ }
    finally { setReviewBusy(false); }
  };
  const mattermostPostStyle = useContext(PostStyleContext);
  const reviewEnabledRef = useRef(feedHasReview);
  reviewEnabledRef.current = feedHasReview;
  const reviewReadStateRef = useRef<MentionReadState | null>(null);
  // Capture sources include raw team-search hits, which a mention search can
  // match on a name alone. The feed drops those again because it re-applies
  // active-channel filtering on every poll, but a review record is permanent,
  // so apply the same filter here and never store channel noise. Being added
  // to a channel stays a mention; every other system message is not.
  const isReviewablePost = (post: MattermostPost) => {
    if (post.user_id === currentUserId || deletedPostIdsRef.current?.has(post.id)) return false;
    if (post.type?.startsWith("system_")) {
      return post.type === "system_add_to_channel" && post.props?.addedUserId === currentUserId;
    }
    const channelType = channelDirectory[post.channel_id]?.type;
    if (!postMatchesMentionCandidate(post, channelType, currentUserId ?? "", mentionKeys, {
      channelMetadataAvailable: Boolean(channelType),
      serverCountedChannel: false,
    })) return false;
    const activeChannelIds = reviewReadStateRef.current?.activeChannelIds ?? null;
    return activeChannelIds === null || activeChannelIds[post.channel_id] === true;
  };
  const captureReview = (posts: MattermostPost[]) => {
    if (!accountReviewPrefix || !reviewEnabledRef.current) return;
    const storable = posts.filter(isReviewablePost);
    if (storable.length) {
      void ingestReview(accountReviewPrefix, reviewScope(column.teamId), storable,
        id => !deletedPostIdsRef.current?.has(id)).catch(() => undefined);
    }
  };
  const availableTeamIdsSignature = teams.map((team) => team.id).join(",");
  const teamIds = useMemo(
    () =>
      column.teamId
        ? [column.teamId]
        : availableTeamIdsSignature.split(",").filter(Boolean),
    [availableTeamIdsSignature, column.teamId],
  );
  const text = useAppText();
  const teamDirectory = useMemo(() => Object.fromEntries(teams.map((team) => [team.id, team])), [teams]);
  const [postState, setPostState] = useSharedMentionState<PostState>(feedContext, "postState", {
    status: "idle",
    posts: [],
    error: null,
    nextPage: 1,
    hasMore: false,
    loadingMore: false,
  });
  const [channelDirectory, setChannelDirectory] = useSharedMentionState<Record<string, MattermostChannel>>(feedContext, "channelDirectory", {});
  const [memberDirectory, setMemberDirectory] = useSharedMentionState<Record<string, string[]>>(feedContext, "memberDirectory", {});
  const [refreshNonce, setRefreshNonce] = useSharedMentionState(feedContext, "refreshNonce", 0);
  const { isRefreshing, startRefresh, finishRefresh } = useRefreshIndicator();
  const [hasCompletedInitialLoad, setHasCompletedInitialLoad] = useSharedMentionState(feedContext, "hasCompletedInitialLoad", false);
  const paneHeader = usePaneHeaderSettings(column.id);
  const { showControls, setShowControls } = paneHeader;
  const [paused, setPaused] = useSharedMentionState(feedContext, "paused", false);
  useEffect(() => {
    setShowControls(false);
    setShowConfirmed(false);
    setLastConfirmed(null);
  }, [column.mentionReview]);
  const [sectionNode, setSectionNode] = useState<HTMLElement | null>(null);
  const specialMentionMembersCacheRef = useRef<Record<string, { expiresAt: number; members: MattermostChannelMember[] }>>({});
  const specialMentionScanCacheRef = useRef(new Map<string, string>());
  const mentionChannelTimesRef = useRef(new Map<string, number>());
  const teamScanCacheRef = useRef(new Map<string, CachedMentionTeamScan>());
  const teamScanForceRef = useRef("");
  const latestRealtimeReadMarkersRef = useRef(realtimeReadMarkers);
  latestRealtimeReadMarkersRef.current = realtimeReadMarkers;
  const threadReadContextCacheRef = useRef(new Map<string, { scope: string; threads: MattermostUserThread[]; savedAt: number }>());
  const mentionPostsRef = useRef<MattermostPost[]>([]);
  const mentionLoadRunIdRef = useRef(0);
  const mentionCacheRequestStartedAtRef = useRef(0);
  const [bodyCacheRevision, setBodyCacheRevision] = useState(0);
  const [bodyCacheSessionBlocked, setBodyCacheSessionBlocked] = useState(false);
  const mentionCacheHydratedEntryIdRef = useRef<string | null>(null);
  const mentionCacheSaveEntryIdRef = useRef<string | null>(null);
  const mentionCacheStoredPostIdsRef = useRef<Set<string>>(new Set());
  const processedMentionDeletionKeyRef = useRef("");
  const postedEventsRef = useRef(postedEvents);
  // The refresh flow hydrates the current feed. Only WebSocket events that
  // arrive after this column mounts should be applied as realtime additions.
  const processedMentionPostedEventsRef =
    useRef<WeakSet<PostedEvent> | undefined>(undefined);
  if (!processedMentionPostedEventsRef.current) {
    processedMentionPostedEventsRef.current =
      new WeakSet<PostedEvent>(postedEvents);
  }
  const currentRouteRef = useRef({
    teamId: currentTeamId,
    channelId: currentChannelId,
  });
  postedEventsRef.current = postedEvents;
  currentRouteRef.current = {
    teamId: currentTeamId,
    channelId: currentChannelId,
  };
  const [mentionReadState, setMentionReadState] = useSharedMentionState<MentionReadState>(feedContext, "mentionReadState", {
    channelLastViewedAt: {},
    threadLastViewedAt: {},
    activeChannelIds: null,
  });
  const [mentionLoadProgress, setMentionLoadProgress] =
    useSharedMentionState<MentionLoadProgressState>(feedContext, "mentionLoadProgress", () =>
      createMentionLoadProgressState(mentionLoadRunIdRef.current),
    );
  const [mentionCacheState, setMentionCacheState] =
    useSharedMentionState<MentionCacheDisplayState>(feedContext, "mentionCacheState", () =>
      createMentionCacheDisplayState(),
    );
  const [mentionDisplaySnapshot, setMentionDisplaySnapshot] =
    useState<MentionDisplaySnapshot | null>(null);
  const [mentionFollowLatestGeneration, setMentionFollowLatestGeneration] = useState(0);
  const [
    suppressAppliedMentionNotifications,
    setSuppressAppliedMentionNotifications,
  ] = useState(false);
  const [mentionCacheSaveVersion, setMentionCacheSaveVersion] =
    useSharedMentionState(feedContext, "mentionCacheSaveVersion", 0);
  const [mentionCacheLastSavedAt, setMentionCacheLastSavedAt] =
    useSharedMentionState<number | null>(feedContext, "mentionCacheLastSavedAt", null);
  const mentionCacheActiveForContext =
    mentionCacheState.active &&
    mentionCacheState.ownerUserId === currentUserId &&
    mentionCacheState.scopeTeamId === (column.teamId ?? null);
  const displayedMentionReadState = useMemo(
    () =>
      mentionLoadProgress.active
        ? mergeMentionReadStates([
            mentionReadState,
            mentionLoadProgress.readState,
          ])
        : mentionReadState,
    [mentionLoadProgress.active, mentionLoadProgress.readState, mentionReadState],
  );
  const effectiveMentionReadState = useMemo(
    () => applyMentionReadMarkers(displayedMentionReadState, realtimeReadMarkers, collapsedReplyThreads),
    [displayedMentionReadState, realtimeReadMarkers, collapsedReplyThreads],
  );
  reviewReadStateRef.current = effectiveMentionReadState;
  const effectiveCachedMentionReadState = useMemo(
    () =>
      applyMentionReadMarkers(
        mentionCacheState.readState,
        realtimeReadMarkers,
        collapsedReplyThreads,
      ),
    [mentionCacheState.readState, realtimeReadMarkers, collapsedReplyThreads],
  );
  // Background scans stay in mentionLoadProgress until the complete result is
  // ready. Feeding partial scan results into PostList makes existing rows move
  // whenever another team's posts arrive and can look like a realtime post.
  const liveDisplayedPosts = postState.posts;
  useEffect(() => {
    if (feedOwner && feedHasReview && currentUserId) captureReview([...postState.posts, ...mentionCacheState.posts]);
  }, [feedOwner, feedHasReview, currentUserId, postState.posts, mentionCacheState.posts]);
  const displayedPosts = useMemo(
    () =>
      mentionCacheActiveForContext
        ? mergePosts(
            liveDisplayedPosts,
            mentionCacheState.posts,
            MENTIONS_MAX_BUFFER,
          )
        : liveDisplayedPosts,
    [
      liveDisplayedPosts,
      mentionCacheActiveForContext,
      mentionCacheState.posts,
    ],
  );
  const selectedTeam = teams.find((team) => team.id === column.teamId);
  const activePosts = useMemo(
    () =>
      mergePosts(
        filterActiveMentionPosts(
          liveDisplayedPosts,
          effectiveMentionReadState,
        ),
        mentionCacheActiveForContext
          ? filterActiveMentionPosts(
              mentionCacheState.posts,
              effectiveCachedMentionReadState,
            )
          : [],
        MENTIONS_MAX_BUFFER,
      ),
    [
      effectiveCachedMentionReadState,
      effectiveMentionReadState,
      liveDisplayedPosts,
      mentionCacheActiveForContext,
      mentionCacheState.posts,
    ],
  );
  const unreadPosts = useMemo(
    () =>
      mergePosts(
        filterUnreadMentionPosts(
          filterActiveMentionPosts(
            liveDisplayedPosts,
            effectiveMentionReadState,
          ),
          effectiveMentionReadState,
        ),
        mentionCacheActiveForContext
          ? filterUnreadMentionPosts(
              filterActiveMentionPosts(
                mentionCacheState.posts,
                effectiveCachedMentionReadState,
              ),
              effectiveCachedMentionReadState,
            )
          : [],
        MENTIONS_MAX_BUFFER,
      ),
    [
      effectiveCachedMentionReadState,
      effectiveMentionReadState,
      liveDisplayedPosts,
      mentionCacheActiveForContext,
      mentionCacheState.posts,
    ],
  );
  const mentionCount = useMemo(
    () => {
      const serverCount = column.teamId
        ? getEffectiveTeamMentionCount(
            unreads.find((entry) => entry.team_id === column.teamId) ?? {
              team_id: column.teamId,
              msg_count: 0,
              mention_count: 0,
            },
            currentUser?.collapsed_reply_threads === true,
          )
        : unreads.reduce(
            (total, entry) =>
              total +
              getEffectiveTeamMentionCount(
                entry,
                currentUser?.collapsed_reply_threads === true,
            ),
            0,
          );
      // Once loading completes, show the actionable count represented by the
      // feed itself. TeamUnread omits DM/GM and can retain deleted-channel CRT
      // counters, so it is only a useful provisional value during loading.
      return postState.status === "ready"
        ? (exclusions.ready ? unreadPosts.filter(post => !isExcluded(post)) : unreadPosts).length
        : Math.max(serverCount, unreadPosts.length);
    },
    [column.teamId, currentUser?.collapsed_reply_threads, postState.status, unreadPosts, unreads, exclusions.ready, isExcluded],
  );
  const resolvedVisiblePosts = useMemo(
    () => (column.unreadOnly ? unreadPosts : activePosts),
    [activePosts, column.unreadOnly, unreadPosts],
  );
  const provisionalPostIds = useMemo(() => {
    if (!mentionLoadProgress.active || mentionLoadProgress.posts.length === 0) {
      return new Set<string>();
    }
    const authoritativePostIds = new Set(
      postState.posts.map((post) => post.id),
    );
    return new Set(
      mentionLoadProgress.posts
        .filter((post) => !authoritativePostIds.has(post.id))
        .map((post) => post.id),
    );
  }, [
    mentionLoadProgress.active,
    mentionLoadProgress.posts,
    postState.posts,
  ]);
  const cachedPostIds = useMemo(
    () =>
      mentionCacheActiveForContext
        ? new Set(mentionCacheState.posts.map((post) => post.id))
        : new Set<string>(),
    [mentionCacheActiveForContext, mentionCacheState.posts],
  );
  const hasVisibleCachedMentionBaseline =
    mentionCacheActiveForContext &&
    resolvedVisiblePosts.some((post) =>
      mentionCacheStoredPostIdsRef.current.has(post.id),
    );
  const deferredMentionPostIds = useMemo(
    () => new Set([...provisionalPostIds, ...cachedPostIds]),
    [cachedPostIds, provisionalPostIds],
  );
  const snapshotPosts = useMemo(
    () =>
      mentionDisplaySnapshot?.posts.filter(
        (post) => !deletedPostIdsRef.current?.has(post.id),
      ) ?? null,
    [deletedPostIds, deletedPostIdsRef, mentionDisplaySnapshot],
  );
  const reviewPosts = useMemo(() => review.entries.filter(entry => (showConfirmed ? entry.confirmedAt !== null : entry.confirmedAt === null) && entry.post.user_id !== currentUserId).map(entry => entry.post).filter(post => !deletedPostIdsRef.current?.has(post.id)), [review.entries, showConfirmed, currentUserId, deletedPostIds, deletedPostIdsRef]);
  const visiblePosts = useMemo(() => {
    if (!exclusions.loaded) return [];
    const posts = column.mentionReview ? reviewPosts : snapshotPosts ?? resolvedVisiblePosts;
    return showExcluded || !exclusions.ready ? posts : posts.filter(post => !isExcluded(post));
  }, [exclusions.loaded, exclusions.ready, column.mentionReview, reviewPosts, snapshotPosts, resolvedVisiblePosts, showExcluded, isExcluded]);
  const reviewPendingCount = useMemo(
    () => exclusions.loaded ? review.entries.filter(entry => entry.confirmedAt === null && entry.post.user_id !== currentUserId && !(exclusions.ready && isExcluded(entry.post))).length : 0,
    [exclusions.loaded, exclusions.ready, review.entries, currentUserId, isExcluded],
  );
  const visibleDeferredMentionPostIds = useMemo(
    () =>
      mentionDisplaySnapshot
        ? new Set(mentionDisplaySnapshot.deferredPostIds)
        : deferredMentionPostIds,
    [deferredMentionPostIds, mentionDisplaySnapshot],
  );
  const pendingMentionChanges = useMemo(
    () =>
      snapshotPosts && exclusions.loaded
        ? summariseMentionPresentationChanges(
            exclusions.ready && !showExcluded ? snapshotPosts.filter(post => !isExcluded(post)) : snapshotPosts,
            exclusions.ready && !showExcluded ? resolvedVisiblePosts.filter(post => !isExcluded(post)) : resolvedVisiblePosts,
          )
        : {
            count: 0,
            additionCount: 0,
            hasAdditionsOrUpdates: false,
          },
    [resolvedVisiblePosts, snapshotPosts, exclusions.loaded, exclusions.ready, isExcluded, showExcluded],
  );
  const pendingMentionUpdateCount = pendingMentionChanges.count;
  const pendingMentionHasAdditionsOrUpdates =
    pendingMentionChanges.hasAdditionsOrUpdates;
  const mentionPostListId = `mattermost-deck-mentions-${column.id}`;

  useEffect(() => {
    mentionPostsRef.current = postState.posts;
  }, [postState.posts]);

  useEffect(() => {
    if (!shouldCaptureMentionDisplaySnapshot({
      refreshActive: mentionLoadProgress.active,
      hasSnapshot: Boolean(mentionDisplaySnapshot),
      visiblePostCount: resolvedVisiblePosts.length,
      hasVerifiedLiveResult:
        hasCompletedInitialLoad && mentionCacheSaveVersion > 0,
      hasVisibleCachedBaseline: hasVisibleCachedMentionBaseline,
    })) {
      return;
    }

    const visiblePostIds = new Set(
      resolvedVisiblePosts.map((post) => post.id),
    );
    setMentionDisplaySnapshot({
      runId: mentionLoadProgress.runId,
      posts: resolvedVisiblePosts.slice(0, MENTIONS_MAX_BUFFER),
      deferredPostIds: Array.from(deferredMentionPostIds).filter(
        (postId) => visiblePostIds.has(postId),
      ),
    });
  }, [
    deferredMentionPostIds,
    hasCompletedInitialLoad,
    hasVisibleCachedMentionBaseline,
    mentionCacheSaveVersion,
    mentionDisplaySnapshot,
    mentionLoadProgress.active,
    mentionLoadProgress.runId,
    resolvedVisiblePosts,
  ]);

  useEffect(() => {
    if (
      mentionDisplaySnapshot &&
      !mentionLoadProgress.active &&
      hasCompletedInitialLoad &&
      (
        pendingMentionUpdateCount === 0 ||
        !pendingMentionHasAdditionsOrUpdates
      )
    ) {
      setSuppressAppliedMentionNotifications(true);
      setMentionDisplaySnapshot(null);
    }
  }, [
    hasCompletedInitialLoad,
    mentionDisplaySnapshot,
    mentionLoadProgress.active,
    pendingMentionHasAdditionsOrUpdates,
    pendingMentionUpdateCount,
  ]);

  useEffect(() => {
    setMentionDisplaySnapshot(null);
  }, [column.unreadOnly]);

  // Read markers are user-driven state, not background discoveries. Apply
  // them to the held snapshot immediately so marking a channel or thread read
  // still removes unread rows without also revealing buffered scan additions.
  useEffect(() => {
    if (!mentionDisplaySnapshot) {
      return;
    }
    const activeSnapshotPosts = filterActiveMentionPosts(
      mentionDisplaySnapshot.posts,
      effectiveMentionReadState,
    );
    const posts = column.unreadOnly
      ? filterUnreadMentionPosts(
          activeSnapshotPosts,
          effectiveMentionReadState,
        )
      : activeSnapshotPosts;
    if (
      posts.length === mentionDisplaySnapshot.posts.length &&
      posts.every(
        (post, index) =>
          post.id === mentionDisplaySnapshot.posts[index]?.id,
      )
    ) {
      return;
    }
    const postIds = new Set(posts.map((post) => post.id));
    setSuppressAppliedMentionNotifications(true);
    setMentionDisplaySnapshot({
      ...mentionDisplaySnapshot,
      posts,
      deferredPostIds:
        mentionDisplaySnapshot.deferredPostIds.filter(
          (postId) => postIds.has(postId),
        ),
    });
  }, [mentionReadState, realtimeReadMarkers]);

  useEffect(() => {
    if (!suppressAppliedMentionNotifications) {
      return;
    }
    const frame = window.requestAnimationFrame(() => {
      setSuppressAppliedMentionNotifications(false);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [suppressAppliedMentionNotifications]);

  const handleApplyMentionUpdates = useCallback(() => {
    const focusTarget = sectionNode?.querySelector(
      "[data-deck-mention-apply-focus='true']",
    );
    const fallbackFocusTarget = sectionNode?.querySelector(
      ".deck-list-viewport",
    );
    setSuppressAppliedMentionNotifications(true);
    setMentionFollowLatestGeneration((previous) => previous + 1);
    setMentionDisplaySnapshot(null);
    window.requestAnimationFrame(() => {
      if (
        focusTarget instanceof HTMLElement &&
        focusTarget.isConnected
      ) {
        focusTarget.focus({ preventScroll: true });
      } else if (fallbackFocusTarget instanceof HTMLElement) {
        fallbackFocusTarget.focus({ preventScroll: true });
      }
    });
  }, [sectionNode]);

  const mentionsTeamLabelId = React.useId();
  const teamOptions = useMemo<CustomSelectOption[]>(
    () => [{ value: "", label: text.allTeams }, ...teams.map((team) => ({ value: team.id, label: team.display_name || team.name }))],
    [teams, text.allTeams],
  );
  const mentionKeySignature = currentUser
    ? JSON.stringify({
        username: currentUser.username,
        firstName: currentUser.first_name ?? "",
        notifyProps: currentUser.notify_props ?? {},
        groupNames: currentUser.mention_group_names ?? [],
      })
    : "";
  const mentionKeys = useMemo<MattermostMentionKey[]>(
    () => (currentUser ? getMattermostMentionKeys(currentUser) : []),
    [mentionKeySignature],
  );
  const mentionSearchTerms = useMemo(
    () => (currentUser ? buildMentionSearchTerms(currentUser) : ""),
    [mentionKeySignature],
  );
  const mentionLoadMoreContext = `${teamIds.join(",")}|${currentUserId ?? ""}|${mentionSearchTerms}`;
  const mentionLoadMoreContextRef = useRef(mentionLoadMoreContext);
  mentionLoadMoreContextRef.current = mentionLoadMoreContext;
  const commentsNotify = currentUser?.notify_props?.comments;
  const mentionCacheSignature = useMemo(
    () =>
      JSON.stringify({
        mentionKeySignature,
        collapsedReplyThreads,
        commentsNotify: commentsNotify ?? "",
        groupNames: [
          ...(currentUser?.mention_group_names ?? []),
        ].sort(),
      }),
    [
      collapsedReplyThreads,
      commentsNotify,
      currentUser?.mention_group_names,
      mentionKeySignature,
    ],
  );
  const mentionCacheServerScope = getMattermostUrl("/");
  const mentionCacheContext = useMemo<MentionCacheContext | null>(
    () =>
      currentUserId
        ? {
            serverScope: mentionCacheServerScope,
            userId: currentUserId,
            scopeTeamId: column.teamId ?? null,
            teamIds,
            mentionSignature: mentionCacheSignature,
          }
        : null,
    [
      column.teamId,
      currentUserId,
      mentionCacheServerScope,
      mentionCacheSignature,
      teamIds,
    ],
  );
  const mentionCacheEntryId = useMemo(
    () =>
      mentionCacheContext
        ? buildMentionCacheEntryId(mentionCacheContext)
        : null,
    [mentionCacheContext],
  );
  // Read through a ref so that toggling persistence picks up on the next load
  // or save without restarting the feed and refetching every team. Only
  // readiness reaches the poll's dependencies, for the same reason.
  const persistMentionCacheRef = useRef(persistMentionCache);
  persistMentionCacheRef.current = persistMentionCache;
  const mentionCachePersistenceReady = persistMentionCache !== null;
  useEffect(() => subscribeBodyCacheClears(change => {
    if (!currentUserId || !bodyCacheScopeMatches(change, { serverScope: mentionCacheServerScope, userId: currentUserId })) return;
    mentionLoadRunIdRef.current++;
    // A later poll must verify access again instead of reusing a pre-clear
    // team scan or a thread context that embeds post bodies.
    mentionPostsRef.current = [];
    teamScanCacheRef.current.clear();
    teamScanForceRef.current = "";
    specialMentionScanCacheRef.current.clear();
    threadReadContextCacheRef.current.clear();
    mentionCacheSaveEntryIdRef.current = null;
    mentionCacheStoredPostIdsRef.current.clear();
    setMentionCacheSaveVersion(0);
    setMentionCacheState(createMentionCacheDisplayState(mentionCacheEntryId));
    setMentionDisplaySnapshot(null);
    setMentionLoadProgress(createMentionLoadProgressState(mentionLoadRunIdRef.current));
    setPostState({ status: "idle", posts: [], error: null, nextPage: 1, hasMore: false, loadingMore: false });
    if (change.reason === "auth" || change.reason === "logout") setBodyCacheSessionBlocked(true);
    // Retry normal polling after access changes. Immediately restarting here
    // would create a clear/refetch loop while the server still returns 403.
    if (change.reason === "manual") setBodyCacheRevision(value => value + 1);
  }), [currentUserId, mentionCacheServerScope, mentionCacheEntryId]);
  const shouldShowLoadingState = !exclusions.loaded || (Boolean(column.mentionReview) && !review.ready && !review.error) ||
    visiblePosts.length === 0 &&
    (
      mentionLoadProgress.active ||
      postState.status === "idle" ||
      postState.status === "loading"
    ) &&
    teamIds.length > 0 &&
    Boolean(username) &&
    !hasCompletedInitialLoad;
  const showNativeColdLoading = mattermostPostStyle && shouldShowLoadingState;
  const coldLoadingDetail = showNativeColdLoading && mentionLoadProgress.active &&
    mentionLoadProgress.completedTeams > 0 && mentionLoadProgress.completedTeams < mentionLoadProgress.totalTeams
    ? text.loadingMentionsTeamsProgress(mentionLoadProgress.completedTeams, mentionLoadProgress.totalTeams)
    : undefined;
  const suppressMentionNewPostNotifications =
    (
      (mentionLoadProgress.active || mentionCacheActiveForContext) &&
      !hasCompletedInitialLoad
    ) ||
    suppressAppliedMentionNotifications;
  const isPaneVisible = useElementVisibility(sectionNode, { rootMargin: "600px 0px", defaultVisible: true });
  const specialMentionMemberTtlMs = realtimeEnabled
    ? SPECIAL_MENTION_MEMBER_TTL_WS_MS
    : Math.min(
        SPECIAL_MENTION_MEMBER_TTL_MS,
        Math.max(1_000, pollingIntervalSeconds * 1_000),
      );
  const handleMarkRead = useCallback(() => {
    const latestVisiblePostAt = visiblePosts.reduce((latest, post) => Math.max(latest, post.create_at), 0);
    const nextReadAt = latestVisiblePostAt > 0 ? latestVisiblePostAt : Date.now();
    onSetMentionsLastReadAt(nextReadAt);
  }, [onSetMentionsLastReadAt, visiblePosts]);

  useEffect(() => {
    if (!feedOwner) return;
    mentionLoadRunIdRef.current += 1;
    mentionPostsRef.current = [];
    mentionCacheHydratedEntryIdRef.current = null;
    mentionCacheSaveEntryIdRef.current = null;
    mentionCacheStoredPostIdsRef.current = new Set();
    setHasCompletedInitialLoad(false);
    setMentionCacheSaveVersion(0);
    setMentionCacheLastSavedAt(null);
    setPostState({
      status: "idle",
      posts: [],
      error: null,
      nextPage: 1,
      hasMore: false,
      loadingMore: false,
    });
    setMentionReadState({
      channelLastViewedAt: {},
      threadLastViewedAt: {},
      activeChannelIds: null,
    });
    setMentionLoadProgress(
      createMentionLoadProgressState(mentionLoadRunIdRef.current),
    );
    setMentionCacheState(
      createMentionCacheDisplayState(mentionCacheEntryId),
    );
    setMentionDisplaySnapshot(null);
    setSuppressAppliedMentionNotifications(false);
  }, [mentionCacheEntryId]);

  useEffect(() => {
    specialMentionMembersCacheRef.current = {};
    specialMentionScanCacheRef.current.clear();
  }, [
    currentUserId,
    mentionMetadataNonce,
    reconnectNonce,
    refreshNonce,
  ]);

  useEffect(() => {
    if (isFocusedPane) {
      setShowControls(false);
    }
  }, [isFocusedPane]);

  useEffect(() => {
    if (!feedOwner) return;
    if (!paused) {
      return;
    }
    mentionLoadRunIdRef.current += 1;
    setMentionLoadProgress(
      createMentionLoadProgressState(mentionLoadRunIdRef.current),
    );
  }, [paused]);

  const loadUnreadChannelMentionPosts = useCallback(
    async (
      teamId: string,
      onProgress?: (progress: ChannelMentionLoadProgress) => void,
      isCancelled?: () => boolean,
      activeChannelSnapshotPromise?: Promise<MentionActiveChannelSnapshot>,
      onScansCompleted?: (scans: readonly [string, string][]) => void,
    ) => {
      const shouldCancel = () => isCancelled?.() ?? false;
      if (!currentUserId || mentionKeys.length === 0 || shouldCancel()) {
        onProgress?.({
          type: "context",
          members: [],
          activeChannelIds: null,
        });
        return {
          posts: [] as MattermostPost[],
          members: [] as MattermostChannelMember[],
          activeChannelIds: null as Record<string, true> | null,
        };
      }

      const {
        teamId: activeTeamId,
        channelId: activeChannelId,
      } = currentRouteRef.current;
      let hadScanFailure = false;
      const trailingPeriodKeywords = new Map<string, Promise<boolean>>();
      // Membership TTL is measured in this tab; a wall-clock change must
      // not keep an old read marker or mention count alive.
      const now = performance.now();
      const memberCache = specialMentionMembersCacheRef.current;
      for (const [cachedTeamId, cachedEntry] of Object.entries(memberCache)) {
        if (cachedEntry.expiresAt <= now) {
          delete memberCache[cachedTeamId];
        }
      }
      const cachedMembers = memberCache[teamId];
      let members: MattermostChannelMember[];
      if (cachedMembers && cachedMembers.expiresAt > now) {
        members = cachedMembers.members;
        delete memberCache[teamId];
        memberCache[teamId] = cachedMembers;
      } else {
        members = await getChannelMembersForCurrentUser(teamId);
        if (shouldCancel()) {
          return {
            posts: [] as MattermostPost[],
            members: [] as MattermostChannelMember[],
            activeChannelIds: null as Record<string, true> | null,
          };
        }
        memberCache[teamId] = {
          expiresAt: performance.now() + specialMentionMemberTtlMs,
          members,
        };
      }
      const cachedTeamIds = Object.keys(memberCache);
      while (cachedTeamIds.length > SPECIAL_MENTION_MEMBER_CACHE_MAX_TEAMS) {
        const oldestTeamId = cachedTeamIds.shift();
        if (oldestTeamId) {
          delete memberCache[oldestTeamId];
        }
      }

      const serverCountedMembers = members.filter(
        (member) =>
          (member.mention_count ?? 0) > 0 ||
          (member.mention_count_root ?? 0) > 0,
      );
      const serverCountedChannelIds = new Set(
        serverCountedMembers.map((member) => member.channel_id),
      );
      const candidateMembersByChannel = new Map(
        serverCountedMembers.map((member) => [member.channel_id, member]),
      );
      if (activeTeamId === teamId && activeChannelId) {
        const currentMember = members.find((member) => member.channel_id === activeChannelId);
        if (currentMember) {
          // Mattermost does not count a user's own @here/@channel post as an
          // unread mention, but it is still part of their recent-mentions
          // search. Scanning the open channel also bridges search-index delay.
          candidateMembersByChannel.set(activeChannelId, currentMember);
        }
      }
      const candidateMembers = Array.from(candidateMembersByChannel.values());

      const activeChannelSnapshot = await (
        activeChannelSnapshotPromise ?? loadMentionActiveChannelSnapshot()
      );
      if (shouldCancel()) {
        return {
          posts: [] as MattermostPost[],
          members: [] as MattermostChannelMember[],
          activeChannelIds: null as Record<string, true> | null,
        };
      }
      const {
        channels: activeChannels,
        activeChannelIds,
        channelDirectory: candidateChannelDirectory,
      } = activeChannelSnapshot;
      onProgress?.({
        type: "context",
        members,
        activeChannelIds,
      });
      if (candidateMembers.length === 0) {
        recordSpecialMentionScan({ hits: 0, channelsScanned: 0 });
        return { posts: [] as MattermostPost[], members, activeChannelIds };
      }

      const scannableCandidateMembers = activeChannels
        ? candidateMembers.filter(
            (member) =>
              candidateChannelDirectory.has(member.channel_id),
          )
        : candidateMembers;
      const scanCache = specialMentionScanCacheRef.current;
      const filterSignature = JSON.stringify([
        currentUserId,
        collapsedReplyThreads,
        commentsNotify,
        activeChannels !== null,
        mentionKeys,
      ]);
      let scannedChannels = 0;
      let skippedChannels = 0;
      // Return these to the poll without changing the shared scan cache. Even
      // after this team completes, another pipeline can fail or cancel the poll.
      const completedScanSignatures: [string, string][] = [];
      let posts: MattermostPost[] = [];
      await mapInBatches(
        scannableCandidateMembers,
        CHANNEL_FANOUT_BATCH_SIZE,
        async (member) => {
          if (shouldCancel()) {
            return;
          }
          const isCurrentChannel =
            activeTeamId === teamId &&
            activeChannelId === member.channel_id;
          const readMarker = member.last_viewed_at ?? 0;
          const candidateChannel =
            candidateChannelDirectory.get(
              member.channel_id,
            );
          const channelType = candidateChannel?.type;
          const serverCountedChannel = serverCountedChannelIds.has(
            member.channel_id,
          );
          // The open channel is never skipped: scanning it also bridges
          // search-index delay for the user's own @here/@channel posts, and
          // reading along in it moves no counter until the view marks it read.
          const scanSignature =
            candidateChannel && !isCurrentChannel
              ? mentionScanSignature(
                  member,
                  candidateChannel,
                  filterSignature,
                )
              : null;
          if (
            scanSignature !== null &&
            scanCache.get(member.channel_id) === scanSignature
          ) {
            // Contribute nothing: a mention this scan would have found is
            // already held, and the caller reconciles anything the newest scan
            // omits by id, which is both cheaper and how a deletion is spotted.
            skippedChannels += 1;
            return;
          }
          scannedChannels += 1;
          try {
            const recentPosts = isCurrentChannel
              ? await getRecentPosts(
                  member.channel_id,
                  0,
                  POSTS_PAGE_SIZE,
                )
              : [];
            if (shouldCancel()) {
              return;
            }
            // Resolved per channel and shared by every page of its scan, so a
            // thread is fetched once however many unread replies point at it.
            // "failed" is remembered too, to stop a dead thread being retried.
            const fullThreadParticipationCache = new Map<
              string,
              | {
                  firstCurrentUserPostAt: number | null;
                  truncated: boolean;
                }
              | "failed"
            >();
            let memberPosts: MattermostPost[] = [];
            let punctuationLookupFailed = false;
            const filterAndPublishBatch = async (
              batchContextPosts: MattermostPost[],
              batchOrderedPosts: MattermostPost[],
              extraPosts: MattermostPost[] = [],
            ) => {
              const contextById = new Map(
                batchContextPosts.map(
                  (post) => [post.id, post],
                ),
              );
              const threadContextByRoot =
                new Map<string, MattermostPost[]>();
              for (const contextPost of batchContextPosts) {
                if (!contextPost.root_id) {
                  continue;
                }
                const current =
                  threadContextByRoot.get(
                    contextPost.root_id,
                  );
                if (current) {
                  current.push(contextPost);
                } else {
                  threadContextByRoot.set(
                    contextPost.root_id,
                    [contextPost],
                  );
                }
              }
              // Filter before applying the 500-row display bound. Capping raw
              // channel posts first could hide a mention behind ordinary
              // traffic when the read marker is more than 1,000 posts back.
              const candidatePosts = mergePosts(
                batchOrderedPosts.filter(
                  (post) => post.create_at > readMarker,
                ),
                extraPosts,
                batchOrderedPosts.length +
                  extraPosts.length,
              );
              const filteredPosts: MattermostPost[] = [];
              const pendingThreadRootIds: string[] = [];
              const deferredThreadPosts: {
                post: MattermostPost;
                rootId: string;
                hasRootPost: boolean;
              }[] = [];

              for (const post of candidatePosts) {
                if (shouldCancel()) {
                  break;
                }
                const isUnread =
                  post.create_at > readMarker;
                if (
                  postMatchesMentionCandidate(
                    post,
                    channelType,
                    currentUserId,
                    mentionKeys,
                    {
                      channelMetadataAvailable:
                        activeChannels !== null,
                      serverCountedChannel:
                        serverCountedChannel &&
                        isUnread,
                    },
                  )
                ) {
                  filteredPosts.push(post);
                  continue;
                }
                if (!isUnread) {
                  continue;
                }

                if (
                  serverCountedChannel &&
                  (channelType === "O" || channelType === "P") &&
                  post.user_id !== currentUserId &&
                  !post.type?.startsWith("system_")
                ) {
                  const alternates = trailingPeriodMentionAlternates(
                    post.message,
                    currentUser?.username,
                  );
                  if (alternates.length > 0) {
                    try {
                      const checks = alternates.map((username) => {
                        const pending = trailingPeriodKeywords.get(username);
                        if (pending) return pending;
                        const lookup = isExactMentionUsernameAbsent(username);
                        trailingPeriodKeywords.set(username, lookup);
                        return lookup;
                      });
                      const absent = await Promise.all(checks);
                      if (shouldCancel()) break;
                      if (absent.every(Boolean)) {
                        filteredPosts.push(post);
                        continue;
                      }
                    } catch {
                      // A transient lookup failure cannot validate or cache a
                      // partial scan; still publish every unambiguous mention.
                      punctuationLookupFailed = true;
                      hadScanFailure = true;
                    }
                  }
                }

                const rootPost = post.root_id
                  ? contextById.get(post.root_id)
                  : undefined;
                const threadContext = post.root_id
                  ? threadContextByRoot.get(
                      post.root_id,
                    ) ?? []
                  : [];
                const implicitSettings = {
                  currentUserId,
                  collapsedReplyThreads,
                  commentsNotify,
                };
                if (
                  postMatchesImplicitMention(
                    post,
                    rootPost,
                    threadContext,
                    implicitSettings,
                  )
                ) {
                  filteredPosts.push(post);
                  continue;
                }

                if (
                  !collapsedReplyThreads &&
                  post.root_id &&
                  commentsNotify === "root" &&
                  !rootPost &&
                  serverCountedChannel &&
                  post.user_id !== currentUserId
                ) {
                  filteredPosts.push(post);
                  continue;
                }

                const mayNeedFullThread =
                  !collapsedReplyThreads &&
                  Boolean(post.root_id) &&
                  commentsNotify === "any";
                if (
                  !mayNeedFullThread ||
                  !post.root_id
                ) {
                  continue;
                }

                // Only collect the thread here. Resolving each lookup inline
                // would serialise one round trip per unread reply, so the
                // fetches are batched once the page has been classified.
                if (
                  !fullThreadParticipationCache.has(post.root_id) &&
                  !pendingThreadRootIds.includes(post.root_id)
                ) {
                  if (
                    fullThreadParticipationCache.size +
                      pendingThreadRootIds.length >=
                    MENTION_FULL_THREAD_LOOKUP_LIMIT
                  ) {
                    if (
                      serverCountedChannel &&
                      post.user_id !== currentUserId
                    ) {
                      filteredPosts.push(post);
                    }
                    continue;
                  }
                  pendingThreadRootIds.push(post.root_id);
                }
                deferredThreadPosts.push({
                  post,
                  rootId: post.root_id,
                  hasRootPost: Boolean(rootPost),
                });
              }

              await mapInBatches(
                pendingThreadRootIds,
                CHANNEL_FANOUT_BATCH_SIZE,
                async (rootId) => {
                  if (shouldCancel()) {
                    return;
                  }
                  try {
                    const { posts: threadPosts, truncated } =
                      await getCachedPostThreadContext(
                        rootId,
                        MENTION_THREAD_POST_SCAN_LIMIT,
                      );
                    let firstCurrentUserPostAt: number | null = null;
                    for (const threadPost of threadPosts) {
                      if (threadPost.user_id !== currentUserId) {
                        continue;
                      }
                      firstCurrentUserPostAt =
                        firstCurrentUserPostAt === null
                          ? threadPost.create_at
                          : Math.min(
                              firstCurrentUserPostAt,
                              threadPost.create_at,
                            );
                    }
                    fullThreadParticipationCache.set(rootId, {
                      firstCurrentUserPostAt,
                      truncated,
                    });
                  } catch {
                    hadScanFailure = true;
                    fullThreadParticipationCache.set(rootId, "failed");
                  }
                },
                CHANNEL_FANOUT_GAP_MS,
                shouldCancel,
                "interval",
              );

              for (const deferred of deferredThreadPosts) {
                if (shouldCancel()) {
                  break;
                }
                const { post, hasRootPost } = deferred;
                const participation =
                  fullThreadParticipationCache.get(deferred.rootId);
                // A lookup that failed or was cancelled falls back to the
                // server's own unread count, as the inline version did.
                if (participation === undefined || participation === "failed") {
                  if (
                    serverCountedChannel &&
                    post.user_id !== currentUserId
                  ) {
                    filteredPosts.push(post);
                  }
                  continue;
                }
                const { firstCurrentUserPostAt, truncated } = participation;
                if (
                  firstCurrentUserPostAt !== null &&
                  firstCurrentUserPostAt < post.create_at
                ) {
                  filteredPosts.push(post);
                } else if (
                  (truncated || !hasRootPost) &&
                  serverCountedChannel &&
                  post.user_id !== currentUserId
                ) {
                  filteredPosts.push(post);
                }
              }

              if (
                shouldCancel() ||
                filteredPosts.length === 0
              ) {
                return;
              }
              memberPosts = mergePosts(
                filteredPosts,
                memberPosts,
                MENTIONS_MAX_BUFFER,
              );
              posts = mergePosts(
                filteredPosts,
                posts,
                MENTIONS_MAX_BUFFER,
              );
              onProgress?.({ type: "posts", posts: filteredPosts });
            };

            let isFirstPage = true;
            // Scan ordinary posts in bounded 200-post pages until the read
            // marker. Filtering and publishing each page before fetching the
            // next keeps memory flat, while continuing past 1,000 posts when
            // CRT/Threads APIs are unavailable.
            await scanPostsSincePages(
              member.channel_id,
              readMarker,
              0,
              async ({
                posts: pageContextPosts,
                orderedPosts: pageOrderedPosts,
              }) => {
                const pageExtraPosts =
                  isFirstPage ? recentPosts : [];
                isFirstPage = false;
                await filterAndPublishBatch(
                  pageContextPosts,
                  pageOrderedPosts,
                  pageExtraPosts,
                );
              },
              () =>
                shouldCancel() ||
                memberPosts.length >=
                  MENTIONS_MAX_BUFFER,
            );
            if (scanSignature !== null && !punctuationLookupFailed && !shouldCancel()) {
              completedScanSignatures.push([member.channel_id, scanSignature]);
            }
          } catch {
            // One inaccessible or archived channel must not discard the other
            // channels in the mentions feed. Leaving its cache entry untouched
            // also means the next poll retries it rather than replaying a
            // partial result.
            hadScanFailure = true;
            return;
          }
        },
        scannableCandidateMembers.length > CHANNEL_FANOUT_BATCH_SIZE ? CHANNEL_FANOUT_GAP_MS : 0,
        shouldCancel,
        // The channel fetches already pace themselves, so the gap only has to
        // cover batches that returned fast. Charging the batch's own duration
        // against it keeps 15 candidates from adding most of a second of sleep.
        "interval",
      );

      if (!shouldCancel()) {
        onScansCompleted?.(completedScanSignatures);
      }

      recordSpecialMentionScan({
        hits: posts.length,
        channelsScanned: scannedChannels,
        cacheHits:
          skippedChannels +
          (cachedMembers && cachedMembers.expiresAt > now ? 1 : 0),
        cacheMisses:
          scannedChannels +
          (cachedMembers && cachedMembers.expiresAt > now ? 0 : 1),
      });
      return { posts, members, activeChannelIds, failed: hadScanFailure };
    },
    [
      currentUserId,
      collapsedReplyThreads,
      commentsNotify,
      mentionKeys,
      currentUser?.username,
      specialMentionMemberTtlMs,
    ],
  );

  const loadUnreadThreadMentionPosts = useCallback(
    async (
      teamId: string,
      onProgress?: (progress: ThreadMentionLoadProgress) => void,
      isCancelled?: () => boolean,
      activeChannelSnapshotPromise?: Promise<MentionActiveChannelSnapshot>,
      getSearchCoverage?: () => { posts: MattermostPost[]; complete: boolean },
    ) => {
      const shouldCancel = () => isCancelled?.() ?? false;
      if (!currentUserId || shouldCancel()) {
        onProgress?.({ type: "context", threads: [] });
        return { posts: [] as MattermostPost[], threads: [] as MattermostUserThread[] };
      }

      let hasReportedContext = false;
      try {
        const previousContext = threadReadContextCacheRef.current.get(teamId);
        const reuseContext = previousContext?.scope === feedContext && Date.now() - previousContext.savedAt < MEMORY_METADATA_TTL_MS;
        const [recentPage, firstUnreadPage] = await Promise.all([
          reuseContext ? Promise.resolve({ threads: previousContext.threads }) : getUserThreads(currentUserId, teamId, {
            unread: false, perPage: THREADS_PAGE_SIZE,
          }),
          getUserThreads(currentUserId, teamId, {
            unread: true,
            perPage: THREADS_PAGE_SIZE,
          }),
        ]);
        const unreadContext = new Map(firstUnreadPage.threads.map(thread => [thread.id, thread]));
        if (shouldCancel()) {
          return {
            posts: [] as MattermostPost[],
            threads: [] as MattermostUserThread[],
          };
        }
        const serverMentionThreads =
          await collectUnreadMentionThreads(
            firstUnreadPage,
            async (before) => {
              const page = await getUserThreads(currentUserId, teamId, {
                unread: true,
                perPage: THREADS_PAGE_SIZE,
                before,
              });
              for (const thread of page.threads) unreadContext.set(thread.id, thread);
              return page;
            },
            {
              perPage: THREADS_PAGE_SIZE,
              maxMentionThreads:
                MENTION_UNREAD_THREAD_SCAN_LIMIT,
              shouldCancel,
            },
        );
        const activeChannelSnapshot = await (
          activeChannelSnapshotPromise ?? loadMentionActiveChannelSnapshot()
        );
        if (shouldCancel()) {
          return {
            posts: [] as MattermostPost[],
            threads: [] as MattermostUserThread[],
          };
        }
        const {
          channels: candidateChannels,
          channelDirectory: candidateChannelDirectory,
        } = activeChannelSnapshot;
        const candidateThreads = candidateChannels
          ? serverMentionThreads.filter(
              (thread) =>
                candidateChannelDirectory.has(thread.post.channel_id),
            )
          : serverMentionThreads;
        const searchCoverage = candidateChannels && getSearchCoverage
          ? getSearchCoverage()
          : null;
        const coveredPostsByThread = new Map<string, MattermostPost[]>();
        if (searchCoverage?.complete) {
          for (const thread of candidateThreads) {
            const unreadPosts = getSearchCoveredUnreadThreadPosts(
              thread,
              searchCoverage.posts,
              currentUserId,
              {
                searchComplete: searchCoverage.complete,
                channelContextAvailable: candidateChannels !== null,
                mentionKeys,
                channelType: candidateChannelDirectory.get(thread.post.channel_id)?.type,
              },
            );
            if (unreadPosts) coveredPostsByThread.set(thread.id, unreadPosts);
          }
        }
        const readStateThreadDirectory = new Map(
          recentPage.threads.map((thread) => [thread.id, thread]),
        );
        const completeUnreadContext = unreadContext.size >= firstUnreadPage.total_unread_threads;
        if (reuseContext && !completeUnreadContext) {
          const fallback = await getUserThreads(currentUserId, teamId, { unread: false, perPage: THREADS_PAGE_SIZE });
          if (shouldCancel()) return { posts: [] as MattermostPost[], threads: [] as MattermostUserThread[] };
          for (const thread of fallback.threads) readStateThreadDirectory.set(thread.id, thread);
        }
        if (reuseContext && completeUnreadContext) {
          for (const [id, thread] of readStateThreadDirectory) {
            if (!unreadContext.has(id)) readStateThreadDirectory.set(id, {
              ...thread, unread_mentions: 0, unread_replies: 0,
              last_viewed_at: Math.max(thread.last_viewed_at ?? 0, thread.last_reply_at ?? 0),
            });
          }
        }
        for (const thread of unreadContext.values()) {
          readStateThreadDirectory.set(thread.id, thread);
        }
        const readStateThreads = Array.from(
          readStateThreadDirectory.values(),
        );
        threadReadContextCacheRef.current.set(teamId, { scope: feedContext, threads: [...readStateThreads].sort((a, b) => b.last_reply_at - a.last_reply_at).slice(0, MENTION_UNREAD_THREAD_SCAN_LIMIT), savedAt: Date.now() });
        for (const [id, cached] of threadReadContextCacheRef.current) {
          if (cached.scope !== feedContext || Date.now() - cached.savedAt >= MEMORY_METADATA_TTL_MS || threadReadContextCacheRef.current.size > 32) threadReadContextCacheRef.current.delete(id);
        }
        onProgress?.({ type: "context", threads: readStateThreads });
        hasReportedContext = true;

        let posts: MattermostPost[] = [];
        let failed = false;
        await mapInBatches(
          candidateThreads,
          CHANNEL_FANOUT_BATCH_SIZE,
          async (thread) => {
            if (shouldCancel()) {
              return;
            }
            try {
              const threadPosts = coveredPostsByThread.get(thread.id) ?? await getMentionThreadPosts(
                thread,
                MENTION_THREAD_POST_SCAN_LIMIT,
              );
              if (shouldCancel()) {
                return;
              }
              const unreadPosts = getUnreadPostsFromThread(
                thread,
                threadPosts,
                currentUserId,
                candidateChannels ? mentionKeys : undefined,
                candidateChannelDirectory.get(thread.post.channel_id)?.type,
              );
              posts = mergePosts(
                unreadPosts,
                posts,
                MENTIONS_MAX_BUFFER,
              );
              onProgress?.({ type: "posts", posts: unreadPosts });
            } catch {
              failed = true;
              return;
            }
          },
          candidateThreads.length > CHANNEL_FANOUT_BATCH_SIZE ? CHANNEL_FANOUT_GAP_MS : 0,
          shouldCancel,
        );

        return {
          posts,
          threads: readStateThreads,
          failed,
        };
      } catch {
        // Threads were introduced after the first supported Mattermost
        // versions. Falling back to channel read markers keeps compatibility
        // with older or CRT-disabled servers.
        if (!hasReportedContext && !shouldCancel()) {
          onProgress?.({ type: "context", threads: [] });
        }
        return { posts: [] as MattermostPost[], threads: [] as MattermostUserThread[], failed: true };
      }
    },
    [currentUserId, mentionKeys, feedContext],
  );

  // Panes sharing a feed share its fetch, so throttle only when none of them is on screen.
  const [feedVisibility, setFeedVisibility] = useSharedMentionState<Record<string, boolean>>(feedContext, "paneVisibility", {});
  useEffect(() => { setFeedVisibility(previous => previous[column.id] === isPaneVisible ? previous : { ...previous, [column.id]: isPaneVisible }); }, [column.id, isPaneVisible, setFeedVisibility]);
  useEffect(() => () => setFeedVisibility(previous => { if (!(column.id in previous)) return previous; const { [column.id]: _removed, ...rest } = previous; return rest; }), [column.id, setFeedVisibility]);
  const feedVisibilityValues = Object.values(feedVisibility);
  const anyPaneVisible = !feedVisibilityValues.length || feedVisibilityValues.some(Boolean);
  const mentionSyncInterval = getSyncInterval(realtimeEnabled, pollingIntervalSeconds, anyPaneVisible);
  const mentionPollingIntervalMs = anyPaneVisible && !document.hidden
    ? Math.min(mentionSyncInterval, getPerformanceSettings().mentionFullScanIntervalSeconds * 1000)
    : mentionSyncInterval;

  useColumnPolling(
    async (isCancelled) => {
      // Wait for the saved persistence choice as well as the user. Hydrating
      // from the wrong storage area would claim the one hydration this entry
      // gets and leave a persisted snapshot unread until the next reload.
      if (!currentUserId || !mentionCachePersistenceReady) {
        return;
      }
      const resolvedCurrentUserId = currentUserId;
      const runId = mentionLoadRunIdRef.current + 1;
      mentionLoadRunIdRef.current = runId;
      const privacyEpoch = bodyCachePrivacyEpoch();
      mentionCacheRequestStartedAtRef.current = Date.now();
      const activeChannelSnapshotPromise =
        loadMentionActiveChannelSnapshot();
      let successfulSearchCount = 0;
      let firstSearchError: unknown = null;
      let searchHasMore = false;
      let searchPosts: MattermostPost[] = [];
      let cachedPostsForRun = mentionCacheActiveForContext ? mentionCacheState.posts : [];
      const reusedSearchPostIds = new Set<string>();
      let unreadChannelPosts: MattermostPost[] = [];
      let unreadThreadPosts: MattermostPost[] = [];
      const completedScanSignatures: [string, string][] = [];
      let completedMentionReadState = createEmptyMentionReadState();
      const teamProgressById = new Map<string, MentionTeamLoadAccumulator>(
        teamIds.map((teamId) => [
          teamId,
          {
            posts: [],
            channelContext: null,
            threadContext: null,
            readState: null,
            completedPipelines: new Set<MentionLoadPipeline>(),
          },
        ]),
      );
      const completedTeamIds = new Set<string>();
      const pendingTeamProgressIds = new Set<string>();
      let progressFlushTimer: number | null = null;
      const canPublishProgress = () =>
        !isCancelled() && mentionLoadRunIdRef.current === runId && privacyEpoch === bodyCachePrivacyEpoch();
      const publishTeamProgress = (teamId: string) => {
        if (!canPublishProgress()) {
          return;
        }
        const teamProgress = teamProgressById.get(teamId);
        const teamReadState = teamProgress?.readState;
        if (!teamProgress || !teamReadState) {
          return;
        }
        // Root posts can be classified as soon as channel read markers arrive.
        // Replies wait for thread markers so unread-only mode never flashes a
        // reply that the user has already read in collapsed-thread mode.
        const contextSafePosts =
          teamProgress.threadContext === null
            ? teamProgress.posts.filter((post) => !post.root_id)
            : teamProgress.posts;
        const publishablePosts = filterActiveMentionPosts(
          contextSafePosts.filter(
            (post) => !deletedPostIdsRef.current?.has(post.id),
          ),
          teamReadState,
        );
        teamProgress.posts =
          teamProgress.threadContext === null
            ? teamProgress.posts.filter((post) => Boolean(post.root_id))
            : [];
        setMentionLoadProgress((current) => {
          if (current.runId !== runId || !current.active) {
            return current;
          }
          const retainedProgressPosts = current.posts.filter(
            (post) => !deletedPostIdsRef.current?.has(post.id),
          );
          const nextPosts = mergePosts(
            publishablePosts,
            retainedProgressPosts,
            MENTIONS_MAX_BUFFER,
          );
          return {
            ...current,
            posts: nextPosts,
            readState: compactMentionReadState(
              mergeMentionReadStates([
                current.readState,
                teamReadState,
              ]),
              nextPosts,
              { preserveActiveChannelIds: true },
            ),
            completedTeams: completedTeamIds.size,
          };
        });
      };
      const flushTeamProgress = () => {
        progressFlushTimer = null;
        const teamIdsToPublish = Array.from(pendingTeamProgressIds);
        pendingTeamProgressIds.clear();
        for (const teamId of teamIdsToPublish) {
          publishTeamProgress(teamId);
        }
      };
      const scheduleTeamProgress = (teamId: string) => {
        if (!canPublishProgress()) {
          return;
        }
        pendingTeamProgressIds.add(teamId);
        if (progressFlushTimer !== null) {
          return;
        }
        progressFlushTimer = window.setTimeout(
          flushTeamProgress,
          MENTION_PROGRESS_FLUSH_MS,
        );
      };
      const cancelTeamProgressFlush = () => {
        if (progressFlushTimer !== null) {
          window.clearTimeout(progressFlushTimer);
          progressFlushTimer = null;
        }
        pendingTeamProgressIds.clear();
      };
      const appendTeamProgressPosts = (
        teamId: string,
        posts: MattermostPost[],
      ) => {
        if (!canPublishProgress() || posts.length === 0) {
          return;
        }
        captureReview(posts);
        const teamProgress = teamProgressById.get(teamId);
        if (!teamProgress) {
          return;
        }
        teamProgress.posts = mergePosts(
          posts,
          teamProgress.posts,
          MENTIONS_MAX_BUFFER,
        );
        scheduleTeamProgress(teamId);
      };
      const setTeamChannelContext = (
        teamId: string,
        members: MattermostChannelMember[],
        activeChannelIds: Record<string, true> | null,
      ) => {
        if (!canPublishProgress()) {
          return;
        }
        const teamProgress = teamProgressById.get(teamId);
        if (!teamProgress) {
          return;
        }
        teamProgress.channelContext = { members, activeChannelIds };
        teamProgress.readState = buildMentionReadState(
          members,
          teamProgress.threadContext ?? [],
          activeChannelIds,
          collapsedReplyThreads,
        );
        scheduleTeamProgress(teamId);
      };
      const setTeamThreadContext = (
        teamId: string,
        threads: MattermostUserThread[],
      ) => {
        if (!canPublishProgress()) {
          return;
        }
        const teamProgress = teamProgressById.get(teamId);
        if (!teamProgress) {
          return;
        }
        teamProgress.threadContext = threads;
        if (teamProgress.channelContext) {
          teamProgress.readState = buildMentionReadState(
            teamProgress.channelContext.members,
            threads,
            teamProgress.channelContext.activeChannelIds,
            collapsedReplyThreads,
          );
        }
        scheduleTeamProgress(teamId);
      };
      const completeTeamPipeline = (
        teamId: string,
        pipeline: MentionLoadPipeline,
      ) => {
        if (!canPublishProgress()) {
          return;
        }
        const teamProgress = teamProgressById.get(teamId);
        if (!teamProgress) {
          return;
        }
        teamProgress.completedPipelines.add(pipeline);
        if (teamProgress.completedPipelines.size === 3) {
          completedTeamIds.add(teamId);
          if (teamProgress.readState) {
            Object.assign(
              completedMentionReadState.channelLastViewedAt,
              teamProgress.readState.channelLastViewedAt,
            );
            Object.assign(
              completedMentionReadState.threadLastViewedAt,
              teamProgress.readState.threadLastViewedAt,
            );
            if (teamProgress.readState.activeChannelIds !== null) {
              if (
                completedMentionReadState.activeChannelIds === null
              ) {
                completedMentionReadState.activeChannelIds =
                  teamProgress.readState.activeChannelIds;
              } else if (
                completedMentionReadState.activeChannelIds !==
                teamProgress.readState.activeChannelIds
              ) {
                completedMentionReadState.activeChannelIds = {
                  ...completedMentionReadState.activeChannelIds,
                  ...teamProgress.readState.activeChannelIds,
                };
              }
            }
          }
          pendingTeamProgressIds.delete(teamId);
          publishTeamProgress(teamId);
          teamProgress.posts = [];
          teamProgress.channelContext = null;
          teamProgress.threadContext = null;
          teamProgress.readState = null;
          return;
        }
        scheduleTeamProgress(teamId);
      };
      setMentionLoadProgress(
        createMentionLoadProgressState(runId, teamIds.length, true),
      );
      setPostState((current) => ({
        ...current,
        status: current.posts.length > 0 ? current.status : "loading",
        error: null,
      }));

      if (
        mentionCacheContext &&
        mentionCacheEntryId &&
        mentionCacheHydratedEntryIdRef.current !== mentionCacheEntryId
      ) {
        mentionCacheHydratedEntryIdRef.current = mentionCacheEntryId;
        const cached = await loadMentionCache(
          mentionCacheContext,
          Date.now(),
          persistMentionCacheRef.current === true,
        );
        if (!canPublishProgress()) {
          return;
        }
        cachedPostsForRun = cached?.posts ?? [];
        setMentionCacheState(
          cached && cached.posts.length > 0
            ? {
                entryId: mentionCacheEntryId,
                ownerUserId: cached.userId,
                scopeTeamId: cached.scopeTeamId,
                active: true,
                posts: cached.posts.filter(
                  (post) =>
                    !deletedPostIdsRef.current?.has(post.id),
                ),
                readState: cached.readState,
                savedAt: cached.savedAt,
              }
            : createMentionCacheDisplayState(mentionCacheEntryId),
        );
        mentionCacheStoredPostIdsRef.current = new Set(
          cached?.posts.map((post) => post.id) ?? [],
        );
      }

      try {
        const tuning = getPerformanceSettings();
        const forceKey = JSON.stringify([feedContext, mentionSearchTerms, collapsedReplyThreads, commentsNotify, feedRequiresReadMentions, refreshNonce, reconnectNonce, mentionMetadataNonce]);
        const forceScan = teamScanForceRef.current !== forceKey;
        let latestUnreads: TeamUnread[] | null = null;
        try { latestUnreads = await getTeamUnread(resolvedCurrentUserId); } catch { /* Unknown counters require a full scan. */ }
        const activeSnapshot = await activeChannelSnapshotPromise;
        // TeamUnread excludes DM/GM. One membership request supplies their
        // read markers even in polling mode, so unchanged team counters cannot
        // hide a new direct message or retain one that was read elsewhere.
        const directIds = new Set(activeSnapshot.channels?.filter(channel => channel.type === "D" || channel.type === "G").map(channel => channel.id));
        let directMembers: MattermostChannelMember[] | null = directIds.size ? null : [];
        if (directIds.size && teamIds[0]) {
          try {
            const members = await getChannelMembersForCurrentUser(teamIds[0]);
            directMembers = members.filter(member => directIds.has(member.channel_id));
            specialMentionMembersCacheRef.current[teamIds[0]] = { members, expiresAt: performance.now() + specialMentionMemberTtlMs };
            for (const [id, cache] of Object.entries(specialMentionMembersCacheRef.current)) {
              if (id === teamIds[0]) continue;
              cache.members = [...cache.members.filter(member => !directIds.has(member.channel_id)), ...directMembers];
            }
          } catch { /* Unknown direct read state requires the normal scans. */ }
        }
        if (!canPublishProgress()) return;
        const nextTeamScans = new Map<string, CachedMentionTeamScan>();
        const failedTeams = new Set<string>();
        for (const id of teamScanCacheRef.current.keys()) if (!teamIds.includes(id)) teamScanCacheRef.current.delete(id);
        await mapInBatches(
          teamIds,
          tuning.mentionTeamConcurrency,
          async (teamId) => {
            if (!canPublishProgress()) {
              return;
            }
            const cached = teamScanCacheRef.current.get(teamId);
            const unread = latestUnreads?.find(entry => entry.team_id === teamId);
            const counterSignature = mentionTeamUnreadSignature(unread);
            const channelIds = new Set(cached?.channelContext.members.map(member => member.channel_id));
            const threadIds = new Set(cached?.threads.map(thread => thread.id));
            const markers = latestRealtimeReadMarkersRef.current;
            const signature = JSON.stringify([forceKey, counterSignature,
              teamId === teamIds[0] ? directMembers?.map(member => [member.channel_id, member.last_viewed_at, member.msg_count, member.mention_count]).sort() ?? null : [],
              activeSnapshot.channels?.filter(channel => channel.team_id === teamId || !channel.team_id).map(channel => channel.id).sort() ?? null,
              postedEventsRef.current.filter(event => event.teamId === teamId || channelIds.has(event.channelId))
                .map(event => [event.post.id, event.eventType, event.post.update_at, event.post.edit_at, event.post.message]),
              cached?.posts.filter(post => deletedPostIdsRef.current?.has(post.id)).map(post => post.id) ?? [],
              Object.entries(markers.channelLastViewedAt).filter(([id]) => channelIds.has(id)).sort(),
              Object.entries(markers.threadLastViewedAt).filter(([id]) => threadIds.has(id)).sort(),
            ]);
            // Only this tab consumes the scan cache. A wall-clock adjustment
            // must not force otherwise identical teams to search again.
            const scanNow = performance.now();
            const reuse = shouldReuseMentionTeamScan(cached, signature, scanNow, tuning.mentionFullScanIntervalSeconds * 1000,
              forceScan || counterSignature === null || activeSnapshot.channels === null || directMembers === null);
            if (isDebugEnabled()) {
              const previousParts = cached ? JSON.parse(cached.signature) as unknown[] : [];
              debugLog("app.mentions.team-plan", { teamId, reuse, forceScan, knownCounters: counterSignature !== null,
                cached: Boolean(cached), ageMs: cached ? Math.round(scanNow - cached.completedAt) : null,
                changedParts: cached ? (JSON.parse(signature) as unknown[]).map((part, index) => JSON.stringify(part) === JSON.stringify(previousParts[index]) ? null : index).filter(index => index !== null) : [] });
            }
            if (reuse) {
              // Persist reconciliation back to reused scans without extending
              // their lifetime. Otherwise a later poll can replay removed posts.
              nextTeamScans.set(teamId, cached!);
              for (const post of cached!.posts) reusedSearchPostIds.add(post.id);
              successfulSearchCount++;
              searchHasMore ||= cached!.searchHasMore;
              searchPosts = mergePosts(cached!.posts, searchPosts, MENTIONS_MAX_BUFFER);
              appendTeamProgressPosts(teamId, cached!.posts);
              setTeamChannelContext(teamId, cached!.channelContext.members, cached!.channelContext.activeChannelIds);
              setTeamThreadContext(teamId, cached!.threads);
              for (const pipeline of ["search", "channel", "thread"] as const) completeTeamPipeline(teamId, pipeline);
              return;
            }
            let teamSearchHasMore = false;
            let searchCoverage = { posts: [] as MattermostPost[], complete: false };
            let scanPosts: MattermostPost[] = [];
            let scanChannelContext: CachedMentionTeamScan["channelContext"] | null = null;
            let scanThreads: MattermostUserThread[] | null = null;
            await Promise.all([
              (async () => {
                if (!canPublishProgress()) {
                  return;
                }
                try {
                  const skipped = canSkipEmptyMentionTeamSearch(unread, !feedRequiresReadMentions, feedHasReview);
                  const posts = skipped ? [] : await searchPostsInTeam(
                    teamId,
                    mentionSearchTerms,
                    0,
                    MENTIONS_PAGE_SIZE,
                    { isOrSearch: true, reason: "mention-team-search" },
                  );
                  searchCoverage = { posts, complete: !skipped && posts.length < MENTIONS_PAGE_SIZE };
                  if (!canPublishProgress()) {
                    return;
                  }
                  captureReview(posts);
                  scanPosts = mergePosts(posts, scanPosts, MENTIONS_MAX_BUFFER);
                  teamSearchHasMore = posts.length === MENTIONS_PAGE_SIZE;
                  successfulSearchCount += 1;
                  searchHasMore =
                    searchHasMore ||
                    posts.length === MENTIONS_PAGE_SIZE;
                  searchPosts = mergePosts(
                    posts,
                    searchPosts,
                    MENTIONS_MAX_BUFFER,
                  );
                  appendTeamProgressPosts(teamId, posts);
                } catch (error) {
                  failedTeams.add(teamId);
                  if (firstSearchError === null) {
                    firstSearchError = error;
                  }
                } finally {
                  completeTeamPipeline(teamId, "search");
                }
              })(),
              (async () => {
                if (!canPublishProgress()) {
                  return;
                }
                try {
                  const result = await loadUnreadChannelMentionPosts(
                    teamId,
                    (progress) => {
                      if (progress.type === "context") {
                        setTeamChannelContext(
                          teamId,
                          progress.members,
                          progress.activeChannelIds,
                        );
                      } else {
                        appendTeamProgressPosts(
                          teamId,
                          progress.posts,
                        );
                      }
                    },
                    () => !canPublishProgress(),
                    activeChannelSnapshotPromise,
                    scans => completedScanSignatures.push(...scans),
                  );
                  if (!canPublishProgress()) {
                    return;
                  }
                  unreadChannelPosts = mergePosts(
                    result.posts,
                    unreadChannelPosts,
                    MENTIONS_MAX_BUFFER,
                  );
                  scanPosts = mergePosts(result.posts, scanPosts, MENTIONS_MAX_BUFFER);
                  scanChannelContext = { members: result.members, activeChannelIds: result.activeChannelIds };
                  if ("failed" in result && result.failed) failedTeams.add(teamId);
                  if (
                    !teamProgressById.get(teamId)?.channelContext
                  ) {
                    setTeamChannelContext(
                      teamId,
                      result.members,
                      result.activeChannelIds,
                    );
                  }
                } catch {
                  failedTeams.add(teamId);
                  if (canPublishProgress()) {
                    setTeamChannelContext(teamId, [], null);
                  }
                } finally {
                  completeTeamPipeline(teamId, "channel");
                }
              })(),
              (async () => {
                if (!canPublishProgress()) {
                  return;
                }
                try {
                  const result = await loadUnreadThreadMentionPosts(
                    teamId,
                    (progress) => {
                      if (progress.type === "context") {
                        setTeamThreadContext(
                          teamId,
                          progress.threads,
                        );
                      } else {
                        appendTeamProgressPosts(
                          teamId,
                          progress.posts,
                        );
                      }
                    },
                    () => !canPublishProgress(),
                    activeChannelSnapshotPromise,
                    () => searchCoverage,
                  );
                  if (!canPublishProgress()) {
                    return;
                  }
                  if ("failed" in result && result.failed) failedTeams.add(teamId);
                  unreadThreadPosts = mergePosts(
                    result.posts,
                    unreadThreadPosts,
                    MENTIONS_MAX_BUFFER,
                  );
                  scanPosts = mergePosts(result.posts, scanPosts, MENTIONS_MAX_BUFFER);
                  scanThreads = result.threads;
                  if (
                    teamProgressById.get(teamId)?.threadContext === null
                  ) {
                    setTeamThreadContext(teamId, result.threads);
                  }
                } catch {
                  failedTeams.add(teamId);
                  if (canPublishProgress()) {
                    setTeamThreadContext(teamId, []);
                  }
                } finally {
                  completeTeamPipeline(teamId, "thread");
                }
              })(),
            ]);
            if (!failedTeams.has(teamId) && scanChannelContext && scanThreads) {
              nextTeamScans.set(teamId, { signature, completedAt: performance.now(), posts: scanPosts,
                channelContext: scanChannelContext, threads: scanThreads, searchHasMore: teamSearchHasMore });
            } else teamScanCacheRef.current.delete(teamId);
          },
          teamIds.length > tuning.mentionTeamConcurrency
            ? TEAM_FANOUT_GAP_MS
            : 0,
          () => !canPublishProgress(),
        );
        if (!canPublishProgress()) {
          cancelTeamProgressFlush();
          return;
        }
        if (progressFlushTimer !== null) {
          window.clearTimeout(progressFlushTimer);
          progressFlushTimer = null;
        }
        flushTeamProgress();

        if (teamIds.length > 0 && successfulSearchCount === 0) {
          throw firstSearchError ?? new Error(text.failedToLoadMentions);
        }

        captureReview([...searchPosts, ...unreadChannelPosts, ...unreadThreadPosts]);
        const rawLatestPosts = mergePosts(
          searchPosts,
          [...unreadChannelPosts, ...unreadThreadPosts],
          MENTIONS_MAX_BUFFER,
        );
        for (const member of directMembers ?? []) {
          if (member.last_viewed_at !== undefined) completedMentionReadState.channelLastViewedAt[member.channel_id] = member.last_viewed_at;
        }
        const nextMentionReadState = compactMentionReadState(
          completedMentionReadState,
          [...rawLatestPosts, ...mentionPostsRef.current],
          { preserveActiveChannelIds: true },
        );
        const retainedPostSnapshotById = new Map(
          mergePosts(mentionPostsRef.current, cachedPostsForRun, MENTIONS_MAX_BUFFER).map((post) => [post.id, post]),
        );
        for (const post of rawLatestPosts) {
          if (reusedSearchPostIds.has(post.id) && !retainedPostSnapshotById.has(post.id)) {
            retainedPostSnapshotById.set(post.id, post);
          }
        }
        const editedEventsById = new Map(
          postedEventsRef.current
            .filter(
              (event) =>
                event.eventType === "post_edited" &&
                (
                  !column.teamId ||
                  event.teamId === column.teamId ||
                  channelDirectory[event.channelId]?.team_id === column.teamId ||
                  mentionPostsRef.current.some((post) => post.id === event.post.id) ||
                  rawLatestPosts.some((post) => post.id === event.post.id) ||
                  event.channelType === "D" ||
                  event.channelType === "G"
                ),
            )
            .map((event) => [event.post.id, event]),
        );
        const validateEditedPosts = async (
          posts: MattermostPost[],
        ): Promise<MattermostPost[]> => {
          const validated: MattermostPost[] = [];
          for (const post of posts) {
            const editedEvent = editedEventsById.get(post.id);
            const retainedPost = retainedPostSnapshotById.get(post.id);
            if (
              !editedEvent &&
              (
                !retainedPost ||
                !hasMentionRelevantPostChanged(retainedPost, post)
              )
            ) {
              validated.push(post);
              continue;
            }

            const editedPost = editedEvent?.post ?? post;
            if ((editedPost.delete_at ?? 0) > 0) {
              continue;
            }
            let channelType =
              editedEvent?.channelType ??
              channelDirectory[editedPost.channel_id]?.type;
            let channelLookupFailed = false;
            if (!channelType) {
              try {
                channelType = (
                  await getChannelsByIds([editedPost.channel_id])
                )[0]?.type;
              } catch {
                channelLookupFailed = true;
              }
            }
            if (
              editedEvent?.mentionsUser ||
              postMatchesMentionCandidate(
                editedPost,
                channelType,
                resolvedCurrentUserId,
                mentionKeys,
                {
                  channelMetadataAvailable: true,
                  serverCountedChannel: false,
                },
              ) ||
              postMatchesImplicitMention(
                editedPost,
                undefined,
                [],
                {
                  currentUserId: resolvedCurrentUserId,
                  collapsedReplyThreads,
                  commentsNotify,
                },
              )
            ) {
              validated.push(editedPost);
              continue;
            }

            if (channelLookupFailed && retainedPost) {
              // Keep the previous object so its difference from the API post
              // remains detectable and DM/GM classification can retry.
              validated.push(retainedPost);
              continue;
            }

            if (
              !editedPost.root_id ||
              collapsedReplyThreads ||
              (commentsNotify !== "root" && commentsNotify !== "any")
            ) {
              continue;
            }

            try {
              const [rootPosts, threadPosts] = await Promise.all([
                getPostsByIds([editedPost.root_id], {
                  maxAgeMs: MENTION_HISTORY_RECONCILE_CACHE_MS,
                }),
                commentsNotify === "any"
                  ? getPostThreadSince(
                      editedPost.root_id,
                      0,
                      200,
                      MENTION_THREAD_POST_SCAN_LIMIT,
                    )
                  : Promise.resolve([] as MattermostPost[]),
              ]);
              if (postMatchesImplicitMention(
                editedPost,
                rootPosts[0],
                threadPosts,
                {
                  currentUserId: resolvedCurrentUserId,
                  collapsedReplyThreads,
                  commentsNotify,
                },
              )) {
                validated.push(editedPost);
              }
            } catch {
              // A transient context failure must not discard a potentially
              // implicit non-CRT reply; the next poll will retry.
              validated.push(editedPost);
            }
          }
          return validated;
        };
        const latestPosts = await validateEditedPosts(rawLatestPosts);
        if (!canPublishProgress()) {
          return;
        }
        const latestPostIds = new Set(latestPosts.map((post) => post.id));
        const retainedPostsSnapshot = filterActiveMentionPosts(
          mergePosts(mentionPostsRef.current, cachedPostsForRun, MENTIONS_MAX_BUFFER),
          nextMentionReadState,
        ).filter(
          (post) => !deletedPostIdsRef.current?.has(post.id),
        );
        // Reused scan rows need verification even if they have already been
        // removed from the visible feed. Edits need not change unread counters.
        const postIdsToReconcile = new Set(
          retainedPostsSnapshot.filter(post => !latestPostIds.has(post.id)).map(post => post.id),
        );
        for (const post of rawLatestPosts) {
          if (reusedSearchPostIds.has(post.id)) postIdsToReconcile.add(post.id);
        }
        let reconciledPostIds: Set<string> | null = null;
        let reconciledPostsById: Map<string, MattermostPost> | null = null;
        if (postIdsToReconcile.size > 0) {
          try {
            // One shared batch also covers startup-cache rows missing from a
            // bounded search. A failed batch must retain the previous bodies.
            const checkedPosts = await getPostsByIds([...postIdsToReconcile], {
              maxAgeMs: Math.min(
                MENTION_UNREAD_RECONCILE_CACHE_MAX_MS,
                Math.max(1_000, Math.floor(mentionPollingIntervalMs / 2)),
              ),
            });
            if (!canPublishProgress()) {
              return;
            }
            // A soft-deleted body is explicit deletion evidence. Unlike a
            // missing/inaccessible ID, it can safely hide the durable review
            // entry without erasing the user's confirmation judgment.
            const deletedReviewIds = checkedPosts.filter(post => (post.delete_at ?? 0) > 0).map(post => post.id);
            if (accountReviewPrefix && deletedReviewIds.length) {
              void recordKnownReviewDeletions(accountReviewPrefix, deletedReviewIds).catch(() => undefined);
            }
            const reconciledPosts = await validateEditedPosts(
              checkedPosts.filter(
                (post) => (post.delete_at ?? 0) === 0,
              ),
            );
            reconciledPostIds = postIdsToReconcile;
            reconciledPostsById = new Map(
              reconciledPosts.map((post) => [post.id, post]),
            );
          } catch {
            // Keep the bounded local history if reconciliation is temporarily
            // unavailable. Active channel filtering and WebSocket deletions
            // still remove known-invalid entries.
          }
        }
        if (!canPublishProgress()) {
          return;
        }
        const reconciledLatestPosts = latestPosts.flatMap(post =>
          reconciledPostIds?.has(post.id) ? (reconciledPostsById?.get(post.id) ? [reconciledPostsById.get(post.id)!] : []) : [post],
        );
        const removedPostIds = new Set(
          [...(reconciledPostIds ?? [])].filter(id => !reconciledPostsById?.has(id)),
        );
        // Keep edits/deletions immediate while preserving the held order and
        // leaving genuinely new arrivals behind the update affordance.
        setMentionDisplaySnapshot(current => {
          if (!current) return current;
          const verified = [...reconciledLatestPosts, ...(reconciledPostsById?.values() ?? [])];
          const verifiedIds = new Set(verified.map(post => post.id));
          const posts = reconcileMentionPresentation(current.posts, verified, removedPostIds);
          const ids = new Set(posts.map(post => post.id));
          return { ...current, posts, deferredPostIds: current.deferredPostIds.filter(id => ids.has(id) && !verifiedIds.has(id)) };
        });
        for (const [id, scan] of nextTeamScans) {
          if (!reconciledPostIds) break;
          let reconciledScanPosts: MattermostPost[] | null = null;
          for (let index = 0; index < scan.posts.length; index += 1) {
            const post = scan.posts[index];
            if (!reconciledPostIds.has(post.id)) {
              if (reconciledScanPosts) reconciledScanPosts.push(post);
              continue;
            }
            const reconciledPost = reconciledPostsById?.get(post.id);
            if (reconciledPost === post) {
              if (reconciledScanPosts) reconciledScanPosts.push(post);
              continue;
            }
            if (!reconciledScanPosts) reconciledScanPosts = scan.posts.slice(0, index);
            if (reconciledPost) reconciledScanPosts.push(reconciledPost);
          }
          if (reconciledScanPosts) nextTeamScans.set(id, { ...scan, posts: reconciledScanPosts });
        }
        setMentionReadState(nextMentionReadState);
        void ensureUsers([
          ...latestPosts,
          ...(reconciledPostsById?.values() ?? []),
        ].map((post) => post.user_id));
        setPostState((current) => {
          const retained = filterActiveMentionPosts(
            mergePosts(current.posts, cachedPostsForRun, MENTIONS_MAX_BUFFER), nextMentionReadState,
          ).filter(post => !deletedPostIdsRef.current?.has(post.id));
          const verified = [...reconciledLatestPosts, ...(reconciledPostsById?.values() ?? [])];
          const posts = mergePosts(
            reconcileMentionPresentation(retained, verified, removedPostIds),
            reconciledLatestPosts.filter(post => !deletedPostIdsRef.current?.has(post.id)),
            MENTIONS_MAX_BUFFER,
          );
          return {
            status: "ready",
            posts,
            error: null,
            nextPage: current.nextPage,
            hasMore: searchHasMore,
            loadingMore: false,
          };
        });
        setMentionCacheState(
          createMentionCacheDisplayState(mentionCacheEntryId),
        );
        // The complete poll has successfully published its posts. Failed or
        // cancelled polls leave signatures untouched so the next run rescans.
        for (const [channelId, signature] of completedScanSignatures) {
          rememberMentionScan(
            specialMentionScanCacheRef.current,
            channelId,
            signature,
            SPECIAL_MENTION_SCAN_CACHE_MAX_CHANNELS,
          );
        }
        cancelTeamProgressFlush();
        setMentionLoadProgress((current) =>
          current.runId === runId
            ? createMentionLoadProgressState(runId)
            : current,
        );
        setHasCompletedInitialLoad(true);
        teamScanForceRef.current = forceKey;
        for (const [id, scan] of nextTeamScans) teamScanCacheRef.current.set(id, scan);
        debugLog("app.mentions.team-cache", { entries: teamScanCacheRef.current.size, failedTeams: Array.from(failedTeams) });
        let retained = Array.from(teamScanCacheRef.current.values()).reduce((sum, scan) => sum + scan.posts.length, 0);
        for (const [id, scan] of teamScanCacheRef.current) {
          if (retained <= 5000 && teamScanCacheRef.current.size <= 128) break;
          retained -= scan.posts.length;
          teamScanCacheRef.current.delete(id);
        }
        mentionCacheSaveEntryIdRef.current = mentionCacheEntryId;
        setMentionCacheSaveVersion((current) => current + 1);
        finishRefresh();
      } catch (error) {
        cancelTeamProgressFlush();
        if (!canPublishProgress()) {
          return;
        }
        setPostState((current) => ({
          status: isTransientMattermostFailure(error) && current.posts.length > 0 ? "ready" : "error",
          posts: current.posts,
          error: getLocalizedApiErrorMessage(error, text.failedToLoadMentions),
          nextPage: current.nextPage,
          hasMore: current.hasMore,
          loadingMore: false,
        }));
        setMentionLoadProgress((current) =>
          current.runId === runId
            ? createMentionLoadProgressState(runId)
            : current,
        );
        setHasCompletedInitialLoad(true);
        finishRefresh();
      }
    },
    mentionPollingIntervalMs,
    {
      enabled: feedOwner && !bodyCacheSessionBlocked && teamIds.length > 0 && Boolean(currentUserId) && Boolean(mentionSearchTerms),
      paused,
      onDisabled: () => {
        if (!feedOwner) return;
        mentionLoadRunIdRef.current += 1;
        setHasCompletedInitialLoad(false);
        setPostState({
          status: "idle",
          posts: [],
          error: null,
          nextPage: 1,
          hasMore: false,
          loadingMore: false,
        });
        setMentionReadState({
          channelLastViewedAt: {},
          threadLastViewedAt: {},
          activeChannelIds: null,
        });
        setMentionLoadProgress(
          createMentionLoadProgressState(mentionLoadRunIdRef.current),
        );
        setMentionCacheState(
          createMentionCacheDisplayState(mentionCacheEntryId),
        );
        setMentionDisplaySnapshot(null);
        setSuppressAppliedMentionNotifications(false);
        finishRefresh();
      },
      dependencies: [
        feedOwner,
        bodyCacheRevision,
        bodyCacheSessionBlocked,
        feedRequiresReadMentions,
        column.teamId,
        currentUserId,
        ensureUsers,
        finishRefresh,
        loadUnreadChannelMentionPosts,
        loadUnreadThreadMentionPosts,
        mentionCacheContext,
        mentionCacheEntryId,
        mentionCachePersistenceReady,
        mentionSearchTerms,
        paused,
        reconnectNonce,
        mentionReconcileNonce,
        refreshNonce,
        teamIds,
        username,
      ],
    },
  );

  useEffect(() => {
    if (
      !feedOwner ||
      mentionCacheSaveVersion === 0 ||
      !mentionCacheContext ||
      !mentionCacheEntryId ||
      mentionCacheSaveEntryIdRef.current !== mentionCacheEntryId ||
      postState.status !== "ready"
    ) {
      return;
    }

    let cancelled = false;
    const savedAt = Date.now();
    const posts = postState.posts.filter(
      (post) => !deletedPostIdsRef.current?.has(post.id),
    );
    const readState = applyMentionReadMarkers(
      mentionReadState,
      realtimeReadMarkers,
      collapsedReplyThreads,
    );
    // Track the in-flight snapshot synchronously. If an edit or deletion
    // arrives before storage.set resolves, the queued cache removal must
    // still run after this write and invalidate the stale snapshot.
    mentionCacheStoredPostIdsRef.current = new Set(
      posts.map((post) => post.id),
    );
    void saveMentionCache(
      mentionCacheContext,
      posts,
      readState,
      savedAt,
      persistMentionCacheRef.current === true,
      mentionCacheRequestStartedAtRef.current,
    ).then(() => {
      if (!cancelled) {
        setMentionCacheLastSavedAt(savedAt);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [
    mentionCacheEntryId,
    mentionCacheSaveVersion,
    collapsedReplyThreads,
  ]);

  useEffect(() => {
    if (!feedOwner) return;
    const processedEvents = processedMentionPostedEventsRef.current;
    if (!processedEvents) {
      return;
    }
    const knownPostIds = new Set([
      ...mentionPostsRef.current.map((post) => post.id),
      ...mentionCacheState.posts.map((post) => post.id),
      ...(mentionDisplaySnapshot?.posts.map((post) => post.id) ?? []),
    ]);
    const scopedEvents = takeScopedMentionPostedEvents(
      postedEvents,
      processedEvents,
      {
        columnTeamId: column.teamId,
        channelDirectory,
        knownPostIds,
      },
    );
    if (scopedEvents.length === 0) {
      return;
    }

    const matchingEvents = scopedEvents.filter((event) => event.mentionsUser);
    const editedPostIds = new Set(
      scopedEvents
        .filter(
          (event) =>
            event.eventType === "post_edited" &&
            (event.mentionsUser || knownPostIds.has(event.post.id)),
        )
        .map((event) => event.post.id),
    );
    if (matchingEvents.length === 0 && editedPostIds.size === 0) {
      return;
    }
    captureReview(matchingEvents.map(event => event.post));
    const activeRealtimePosts = filterActiveMentionPosts(
      matchingEvents.map((event) => event.post),
      effectiveMentionReadState,
    );
    const realtimePosts = column.unreadOnly
      ? filterUnreadMentionPosts(
          activeRealtimePosts,
          effectiveMentionReadState,
        )
      : activeRealtimePosts;
    if (activeRealtimePosts.length > 0) {
      void ensureUsers(Array.from(new Set(activeRealtimePosts.map((post) => post.user_id))));
    }
    if (editedPostIds.size > 0) {
      // Apply only edits that already belong to this feed or now match it.
      // Ambiguous thread replies are reconciled separately with bounded
      // thread context.
      setSuppressAppliedMentionNotifications(true);
    }
    const mergeRealtimePosts = (
      currentPosts: MattermostPost[],
      incomingPosts: MattermostPost[],
    ) =>
      mergePosts(
        incomingPosts,
        currentPosts.filter((post) => !editedPostIds.has(post.id)),
        MENTIONS_MAX_BUFFER,
      );
    setPostState((current) => ({
      ...current,
      status: "ready",
      error: null,
      posts: mergeRealtimePosts(current.posts, activeRealtimePosts),
    }));
    setMentionCacheState((current) => ({
      ...current,
      posts: mergeRealtimePosts(current.posts, activeRealtimePosts),
    }));
    setMentionLoadProgress((current) => ({
      ...current,
      posts: mergeRealtimePosts(current.posts, activeRealtimePosts),
    }));
    setMentionDisplaySnapshot((current) =>
      current
        ? {
            ...current,
            posts: mergeRealtimePosts(current.posts, realtimePosts),
            deferredPostIds: current.deferredPostIds.filter(
              (postId) => !editedPostIds.has(postId),
            ),
          }
        : current
    );
    if (realtimePosts.length === 0) {
      return;
    }

    // A genuine WebSocket mention must retain PostList's normal new-post
    // affordance even if a read-marker update just finished in the same turn.
    setSuppressAppliedMentionNotifications(false);
    // Realtime events are genuine new activity, so keep them immediate even
    // while a background scan result is waiting for explicit application.
  }, [
    channelDirectory,
    column.teamId,
    column.unreadOnly,
    effectiveMentionReadState,
    ensureUsers,
    mentionCacheState.posts,
    mentionDisplaySnapshot?.posts,
    postedEvents,
  ]);

  useEffect(() => {
    if (deletedPostIds.length === 0) {
      return;
    }
    const deletionKey = `${mentionCacheEntryId ?? ""}:${deletedPostIds.join(",")}`;
    if (processedMentionDeletionKeyRef.current === deletionKey) {
      return;
    }
    processedMentionDeletionKeyRef.current = deletionKey;
    const deletedPostIdSet = new Set(deletedPostIds);
    const removesInMemoryPost =
      mentionPostsRef.current.some((post) => deletedPostIdSet.has(post.id)) ||
      mentionLoadProgress.posts.some((post) =>
        deletedPostIdSet.has(post.id)
      ) ||
      mentionCacheState.posts.some((post) =>
        deletedPostIdSet.has(post.id)
      ) ||
      Boolean(
        mentionDisplaySnapshot?.posts.some((post) =>
          deletedPostIdSet.has(post.id)
        ),
      );
    const invalidatesStoredCache =
      mentionCacheState.posts.some((post) =>
        deletedPostIdSet.has(post.id)
      ) ||
      [...mentionCacheStoredPostIdsRef.current].some((postId) =>
        deletedPostIdSet.has(postId)
      );
    if (removesInMemoryPost) {
      setSuppressAppliedMentionNotifications(true);
      setPostState((current) => {
        const posts = current.posts.filter((post) =>
          !deletedPostIdSet.has(post.id)
        );
        return posts.length === current.posts.length
          ? current
          : { ...current, posts };
      });
      setMentionLoadProgress((current) => {
        const posts = current.posts.filter(
          (post) => !deletedPostIdSet.has(post.id),
        );
        return posts.length === current.posts.length
          ? current
          : { ...current, posts };
      });
      setMentionCacheState((current) => {
        const posts = current.posts.filter(
          (post) => !deletedPostIdSet.has(post.id),
        );
        return posts.length === current.posts.length
          ? current
          : { ...current, posts };
      });
      setMentionDisplaySnapshot((current) => {
        if (!current) {
          return current;
        }
        const posts = current.posts.filter(
          (post) => !deletedPostIdSet.has(post.id),
        );
        if (posts.length === current.posts.length) {
          return current;
        }
        return {
          ...current,
          posts,
          deferredPostIds: current.deferredPostIds.filter(
            (postId) => !deletedPostIdSet.has(postId),
          ),
        };
      });
    }
    if (invalidatesStoredCache && mentionCacheContext) {
      mentionCacheStoredPostIdsRef.current = new Set();
      void removeMentionCache(mentionCacheContext);
    }
  }, [
    deletedPostIds,
    mentionCacheEntryId,
    mentionCacheContext,
  ]);

  useEffect(() => {
    const editedPostIds = new Set(
      postedEvents
        .filter((event) => event.eventType === "post_edited")
        .map((event) => event.post.id),
    );
    if (
      editedPostIds.size === 0 ||
      !mentionCacheState.posts.some((post) =>
        editedPostIds.has(post.id)
      ) &&
      ![...mentionCacheStoredPostIdsRef.current].some((postId) =>
        editedPostIds.has(postId)
      )
    ) {
      return;
    }
    setMentionCacheState((current) => ({
      ...current,
      posts: current.posts.filter(
        (post) => !editedPostIds.has(post.id),
      ),
    }));
    if (mentionCacheContext) {
      mentionCacheStoredPostIdsRef.current = new Set();
      void removeMentionCache(mentionCacheContext);
    }
  }, [
    mentionCacheContext,
    mentionCacheState.posts,
    postedEvents,
  ]);

  useEffect(() => {
    if (!feedOwner) return;
    // A restored snapshot is rendered before the team scan finishes. Hydrate
    // its labels in the same batched metadata pass as live cards so cached
    // authors and channels do not stay blank for the duration of that scan.
    const metadataPosts = [
      ...postState.posts,
      ...(mentionCacheActiveForContext ? mentionCacheState.posts : []),
      ...(feedHasReview ? review.entries.map(entry => entry.post) : []),
    ];
    const { channelIds, userIds } = getMentionCacheMetadataIds(metadataPosts);
    void ensureUsers(userIds);
    const requiredChannelIds = new Set(
      channelIds,
    );
    const missingChannelIds = [...requiredChannelIds].filter((channelId) => !channelDirectory[channelId] || Date.now() - (mentionChannelTimesRef.current.get(channelId) ?? 0) >= MEMORY_METADATA_TTL_MS);
    if (missingChannelIds.length === 0) {
      return;
    }

    let cancelled = false;
    const run = async () => {
      try {
        const channels = await getChannelsByIds(missingChannelIds);
        if (cancelled) {
          return;
        }

        for (const channel of channels) {
          mentionChannelTimesRef.current.delete(channel.id);
          mentionChannelTimesRef.current.set(channel.id, Date.now());
        }
        while (mentionChannelTimesRef.current.size > MENTION_METADATA_DIRECTORY_MAX_ENTRIES) mentionChannelTimesRef.current.delete(mentionChannelTimesRef.current.keys().next().value!);
        setChannelDirectory((current) => {
          const next = { ...current };
          for (const channel of channels) {
            delete next[channel.id];
            next[channel.id] = channel;
          }
          // Durable review entries can exceed the live feed's cache limit.
          // Evict only unused metadata, otherwise this effect fetches evicted
          // required channels repeatedly on every directory update.
          const channelIds = Object.keys(next).filter((id) => !requiredChannelIds.has(id));
          while (
            Object.keys(next).length >
            MENTION_METADATA_DIRECTORY_MAX_ENTRIES
          ) {
            const oldestChannelId = channelIds.shift();
            if (!oldestChannelId) {
              break;
            }
            delete next[oldestChannelId];
          }
          return next;
        });

        const dmChannels = channels.filter((channel) => channel.type === "D" || channel.type === "G");
        if (dmChannels.length === 0) {
          return;
        }

        const nextMemberDirectory: Record<string, string[]> = {};
        for (const channel of dmChannels) {
          if (channel.type === "D") {
            nextMemberDirectory[channel.id] = parseDmChannelUserIds(channel);
          }
        }

        const groupChannels = dmChannels.filter((channel) => channel.type === "G");
        if (groupChannels.length > 0) {
          const groupEntries = await Promise.all(
            groupChannels.map(async (channel) => ({
              channelId: channel.id,
              userIds: (await getChannelMembers(channel.id)).map((m) => m.user_id),
            })),
          );
          if (cancelled) {
            return;
          }
          for (const entry of groupEntries) {
            nextMemberDirectory[entry.channelId] = entry.userIds;
          }
        }

        setMemberDirectory((current) => {
          const next = { ...current };
          for (const [channelId, userIds] of Object.entries(
            nextMemberDirectory,
          )) {
            delete next[channelId];
            next[channelId] = userIds;
          }
          const channelIds = Object.keys(next).filter((id) => !requiredChannelIds.has(id));
          while (
            Object.keys(next).length >
            MENTION_METADATA_DIRECTORY_MAX_ENTRIES
          ) {
            const oldestChannelId = channelIds.shift();
            if (!oldestChannelId) {
              break;
            }
            delete next[oldestChannelId];
          }
          return next;
        });
        void ensureUsers(Object.values(nextMemberDirectory).flat());
      } catch {
        return;
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [channelDirectory, ensureUsers, postState.posts, mentionCacheActiveForContext, mentionCacheState.posts, feedOwner, feedHasReview, review.entries]);

  const nameFormat = useContext(PostNameContext);
  // Used only by the current render, not as a stable list prop. Memoizing
  // this closure can hold the creating render's Review posts after exit.
  const renderPostMeta = (post: MattermostPost) => {
    const channel = channelDirectory[post.channel_id];
    if (!channel) {
      // Keep the metadata line box stable while channel details are loading.
      // Otherwise the late label changes every card's height and moves the
      // scroll anchor during mention-cache revalidation.
      return <PendingPostMeta />;
    }

    const channelLabel = getChannelLabel(channel, userDirectory, memberDirectory, null, nameFormat);
    if (channel.type === "D" || channel.type === "G") {
      const kindLabel = getChannelKindLabel(channel);
      return channel.type === "G" ? `${text.groupDirectMessage} / ${channelLabel}` : `${text.directMessage} / ${channelLabel}`;
    }

    const teamLabel = channel.team_id ? teamDirectory[channel.team_id]?.display_name || teamDirectory[channel.team_id]?.name : null;
    return teamLabel ? `${channelLabel} / ${teamLabel}` : channelLabel;
  };

  const handleLoadMore = async () => {
    if (teamIds.length === 0 || !currentUser || !mentionSearchTerms || postState.loadingMore || !postState.hasMore) {
      return;
    }

    const requestContext = mentionLoadMoreContext;
    const requestRunId = mentionLoadRunIdRef.current;
    const requestPage = postState.nextPage;
    setPostState((current) => ({ ...current, loadingMore: true, error: null }));

    try {
      let posts: MattermostPost[] = [];
      let hasFullPage = false;
      await Promise.all([
        mapInBatches(
          teamIds,
          getPerformanceSettings().mentionTeamConcurrency,
          async (teamId) => {
            const teamPosts = await searchPostsInTeam(
              teamId,
              mentionSearchTerms,
              requestPage,
              MENTIONS_PAGE_SIZE,
              { isOrSearch: true },
            );
            if (mentionLoadMoreContextRef.current !== requestContext || mentionLoadRunIdRef.current !== requestRunId) return;
            captureReview(teamPosts);
            hasFullPage =
              hasFullPage ||
              teamPosts.length === MENTIONS_PAGE_SIZE;
            posts = mergePosts(
              teamPosts,
              posts,
              MENTIONS_MAX_BUFFER,
            );
          },
          teamIds.length > getPerformanceSettings().mentionTeamConcurrency ? TEAM_FANOUT_GAP_MS : 0,
        ),
        new Promise((resolve) => window.setTimeout(resolve, MIN_LOAD_MORE_MS)),
      ]);
      if (
        mentionLoadMoreContextRef.current !== requestContext ||
        mentionLoadRunIdRef.current !== requestRunId
      ) {
        return;
      }
      void ensureUsers(posts.map((post) => post.user_id));
      setPostState((current) => {
        if (current.nextPage !== requestPage) {
          return current;
        }
        const merged = appendPostPage(
          current.posts,
          posts,
          MENTIONS_PAGE_SIZE,
          MENTIONS_MAX_BUFFER,
        );
        return {
          status: "ready",
          posts: merged.posts,
          error: null,
          nextPage: current.nextPage + 1,
          hasMore: hasFullPage,
          loadingMore: false,
        };
      });
    } catch (error) {
      if (
        mentionLoadMoreContextRef.current !== requestContext ||
        mentionLoadRunIdRef.current !== requestRunId
      ) {
        return;
      }
      setPostState((current) => ({
        ...current,
        status: "error",
        error: getLocalizedApiErrorMessage(error, text.failedToLoadMentions),
        loadingMore: false,
      }));
    }
  };

  useEffect(() => {
    if (!__MATTERMOST_DECK_E2E_DEBUG__ || !isDebugEnabled()) {
      return;
    }

    window.__mattermostDeckDebugColumnState ??= {};
    window.__mattermostDeckDebugColumnState[column.id] = {
      type: "mentions",
      postStatus: postState.status,
      postIds: postState.posts.map((post) => post.id),
      postMessages: postState.posts.map((post) => post.message),
      displayedPostIds: displayedPosts.map((post) => post.id),
      displayedPostMessages: displayedPosts.map((post) => post.message),
      visiblePostIds: visiblePosts.map((post) => post.id),
      visiblePostMessages: visiblePosts.map((post) => post.message),
      channelLastViewedAt: effectiveMentionReadState.channelLastViewedAt,
      threadLastViewedAt: effectiveMentionReadState.threadLastViewedAt,
      mentionCount,
      mentionLoadActive: mentionLoadProgress.active,
      mentionLoadCompletedTeams: mentionLoadProgress.completedTeams,
      mentionLoadTotalTeams: mentionLoadProgress.totalTeams,
      mentionBufferedPostIds: mentionLoadProgress.posts.map(
        (post) => post.id,
      ),
      mentionBufferedPostMessages: mentionLoadProgress.posts.map(
        (post) => post.message,
      ),
      mentionUpdatePending:
        Boolean(mentionDisplaySnapshot) &&
        !mentionLoadProgress.active &&
        pendingMentionUpdateCount > 0,
      mentionPendingUpdateCount: pendingMentionUpdateCount,
      mentionDisplaySnapshotRunId:
        mentionDisplaySnapshot?.runId ?? null,
      mentionRefreshPhase: mentionLoadProgress.active
        ? "loading"
        : mentionDisplaySnapshot && pendingMentionUpdateCount > 0
          ? "pending"
          : "ready",
      provisionalPostIds: Array.from(provisionalPostIds),
      cachedPostIds: Array.from(cachedPostIds),
      mentionCacheActive: mentionCacheActiveForContext,
      mentionCacheSavedAt: mentionCacheState.savedAt,
      mentionCacheLastSavedAt,
      mentionNotificationsSuppressed:
        suppressMentionNewPostNotifications,
      mentionCachePhase: mentionCacheActiveForContext
        ? mentionLoadProgress.active
          ? "revalidating"
          : "stale"
        : mentionLoadProgress.active
          ? "miss"
          : hasCompletedInitialLoad
            ? "ready"
            : "idle",
      teamId: column.teamId,
    };

    return () => {
      if (window.__mattermostDeckDebugColumnState) {
        delete window.__mattermostDeckDebugColumnState[column.id];
      }
    };
  }, [
    column.id,
    column.teamId,
    cachedPostIds,
    hasCompletedInitialLoad,
    mentionCount,
    effectiveMentionReadState.channelLastViewedAt,
    effectiveMentionReadState.threadLastViewedAt,
    displayedPosts,
    mentionLoadProgress.active,
    mentionLoadProgress.completedTeams,
    mentionLoadProgress.posts,
    mentionLoadProgress.totalTeams,
    mentionDisplaySnapshot,
    pendingMentionUpdateCount,
    mentionCacheLastSavedAt,
    mentionCacheActiveForContext,
    mentionCacheState.savedAt,
    postState.posts,
    postState.status,
    provisionalPostIds,
    suppressMentionNewPostNotifications,
    visiblePosts,
  ]);

  const pendingReviewRechecks = useMemo(() => new Set<string>(), [accountReviewPrefix]);
  useEffect(() => {
    if (!feedOwner || !feedHasReview || !accountReviewPrefix || !deletedPostIds.length || !review.ready) return;
    // If another tab was still capturing a post when its deletion first
    // arrived, the membership can appear after the initial keys-only check.
    // Reconcile it while the delete is in the rolling buffer, as Review did
    // before lazy hydration. Keep no lifetime set of past deletions.
    const awaiting = new Set(deletedPostIds.filter(id => !pendingReviewRechecks.has(id) && !review.values[accountReviewPrefix + "deleted:" + id]));
    if (!awaiting.size) return;
    const start = accountReviewPrefix + "post:";
    const known = new Set<string>();
    for (const key of Object.keys(review.values)) {
      if (!key.startsWith(start)) continue;
      const id = key.slice(key.lastIndexOf(":") + 1);
      if (awaiting.has(id)) known.add(id);
    }
    if (!known.size) return;
    for (const id of known) pendingReviewRechecks.add(id);
    void recordKnownReviewDeletions(accountReviewPrefix, [...known]).catch(() => undefined)
      .finally(() => { for (const id of known) pendingReviewRechecks.delete(id); });
  }, [feedOwner, feedHasReview, accountReviewPrefix, deletedPostIds, pendingReviewRechecks, review.ready, review.values]);
  useEffect(() => { if (column.mentionReview && currentUserId) void ensureUsers(reviewPosts.map(post => post.user_id)); }, [column.mentionReview, currentUserId, reviewPosts, ensureUsers]);
  const paneSearch = usePaneSearch(visiblePosts, userDirectory);
  const mentionPaneQuery = paneSearch.query.trim();
  const newMentionCount = mentionPaneQuery ? 0 : pendingMentionChanges.additionCount;
  const mentionUpdateLabel = newMentionCount > 0
    ? text.showNewMentionPosts(newMentionCount)
    : text.applyMentionChanges;
  // Keep the existing stable snapshot while the search/fan-out is running.
  // At completion (or when the reader returns to the edge), apply it without
  // focusing anything. Only the explicit button should move keyboard focus.
  useLayoutEffect(() => {
    if (
      column.mentionReview || mentionPaneQuery || !mentionDisplaySnapshot ||
      mentionLoadProgress.active || !hasCompletedInitialLoad || pendingMentionUpdateCount < 1
    ) return;
    const viewport = sectionNode?.querySelector(".deck-list-viewport");
    if (!(viewport instanceof HTMLElement)) return;
    let applied = false;
    let resumeFrame: number | undefined;
    const root = viewport.getRootNode();
    const hasSelectionInPane = () => {
      const selection = document.getSelection();
      if (!selection || selection.isCollapsed) return false;
      const ranges = typeof selection.getComposedRanges === "function"
        ? selection.getComposedRanges({ shadowRoots: root instanceof ShadowRoot ? [root] : [] })
        : Array.from({ length: selection.rangeCount }, (_, index) => selection.getRangeAt(index));
      return ranges.some(range =>
        viewport.contains(range.startContainer) || viewport.contains(range.endContainer),
      );
    };
    const tryApply = () => {
      const active = root instanceof ShadowRoot ? root.activeElement : document.activeElement;
      if (
        applied || document.visibilityState !== "visible" ||
        (active && active !== viewport && viewport.contains(active)) ||
        (active instanceof HTMLElement && sectionNode?.contains(active) && active.closest(".deck-mention-updates-button")) ||
        hasSelectionInPane()
      ) return;
      applied = true;
      // Merge the data even while reading history. VirtualPostList preserves the visible anchor.
      if ((alwaysFollowNewPosts && pendingMentionChanges.additionCount > 0) || isAtLatestMentionEdge(viewport.scrollTop, viewport.scrollHeight, viewport.clientHeight, reversedPostOrder)) {
        setMentionFollowLatestGeneration((previous) => previous + 1);
      }
      setMentionDisplaySnapshot(null);
    };
    const retryAfterInteraction = () => {
      if (applied || resumeFrame !== undefined) return;
      resumeFrame = window.requestAnimationFrame(() => {
        resumeFrame = undefined;
        tryApply();
      });
    };
    tryApply();
    viewport.addEventListener("scroll", tryApply, { passive: true });
    sectionNode?.addEventListener("focusout", retryAfterInteraction);
    document.addEventListener("selectionchange", retryAfterInteraction);
    document.addEventListener("visibilitychange", tryApply);
    return () => {
      viewport.removeEventListener("scroll", tryApply);
      sectionNode?.removeEventListener("focusout", retryAfterInteraction);
      document.removeEventListener("selectionchange", retryAfterInteraction);
      document.removeEventListener("visibilitychange", tryApply);
      if (resumeFrame !== undefined) window.cancelAnimationFrame(resumeFrame);
    };
  }, [
    column.mentionReview, mentionPaneQuery, mentionDisplaySnapshot, mentionLoadProgress.active,
    hasCompletedInitialLoad, pendingMentionUpdateCount, sectionNode, reversedPostOrder, alwaysFollowNewPosts, pendingMentionChanges.additionCount,
  ]);
  const exclusionChannelLabels = useMemo(() => Object.fromEntries(Object.values(channelDirectory).map(channel => [channel.id, getChannelLabel(channel, userDirectory, memberDirectory, null, nameFormat)])), [channelDirectory, userDirectory, memberDirectory, nameFormat]);
  const mentionPostDirectory = useMemo(() => new Map([...postState.posts, ...mentionCacheState.posts, ...review.entries.map(entry => entry.post)].map(post => [post.id, post])), [postState.posts, mentionCacheState.posts, review.entries]);

  useEffect(() => {
    if (!mentionLoadProgress.active && isRefreshing) finishRefresh();
  }, [mentionLoadProgress.active, isRefreshing, finishRefresh]);

  return (
    <section
      key={retiredReviewPanes}
      ref={setSectionNode}
      data-deck-mention-review={column.mentionReview ? "true" : undefined}
      className={`deck-column deck-column--mentions${isFocusedPane ? " deck-column--pane-focused" : ""}`}
      style={getColumnAccentStyle(column.type, columnColors)}
      data-deck-column-id={column.id}
    >
      <header className="deck-column-header">
        <div className="deck-column-heading">
          <PaneTitle
            title={column.mentionReview ? reviewText.title : text.addMentions}
            {...paneHeader.titleProps}
            focusAfterMentionApply
            paused={paused}
          >
            <span className="deck-title-with-icon">
              <ColumnTypeBadge type="mentions" />
              <span>{column.mentionReview ? reviewText.title : text.addMentions}</span>
            </span>
          </PaneTitle>
        </div>
        <div className="deck-badge" data-empty={(column.mentionReview ? (review.ready ? reviewPendingCount : 0) : mentionCount) === 0 ? "true" : undefined} aria-label={column.mentionReview ? `${reviewText.pending}: ${review.ready ? reviewPendingCount : "—"}` : text.mentionBadge(mentionCount, Boolean(column.teamId))} data-deck-tooltip={column.mentionReview ? `${reviewText.pending}: ${review.ready ? reviewPendingCount : "—"}` : text.mentionBadge(mentionCount, Boolean(column.teamId))}>
          {column.mentionReview ? (review.ready ? reviewPendingCount : "—") : mentionCount}
        </div>
        <div className="deck-column-actions">
          <PaneSearchToggle search={paneSearch} icon={<SearchIcon />} />
          <PaneFocusButton active={isFocusedPane} onClick={() => onToggleFocus(column.id)} />
        </div>
        <div className="deck-mention-subtitle">
          {!showNativeColdLoading && mentionLoadProgress.active ? (
            <ColumnLoadingProgress
              title={
                mentionCacheActiveForContext
                  ? text.refreshingMentions
                  : text.loadingMentions
              }
              detail={
                mentionCacheActiveForContext
                  ? text.refreshingCachedMentionsProgress(
                      visiblePosts.length,
                      mentionLoadProgress.completedTeams,
                      mentionLoadProgress.totalTeams,
                    )
                  : text.loadingMentionsProgress(
                      visiblePosts.length,
                      mentionLoadProgress.completedTeams,
                      mentionLoadProgress.totalTeams,
                    )
              }
              announcement={
                visiblePosts.length > 0 &&
                (!hasCompletedInitialLoad || isRefreshing)
                  ? text.loadingMentionsTeamsProgress(
                      mentionLoadProgress.completedTeams,
                      mentionLoadProgress.totalTeams,
                    )
                  : undefined
              }
              completed={mentionLoadProgress.completedTeams}
              total={mentionLoadProgress.totalTeams}
            />
          ) : !showNativeColdLoading && !column.mentionReview && mentionDisplaySnapshot &&
            pendingMentionUpdateCount > 0 ? (
            <div className="deck-mention-updates">
              <button
                type="button"
                className="deck-mention-updates-button"
                data-update-count={pendingMentionUpdateCount}
                data-new-count={newMentionCount}
                onClick={handleApplyMentionUpdates}
                aria-controls={mentionPostListId}
                aria-label={mentionUpdateLabel} data-deck-tooltip={mentionUpdateLabel}
              >
                <span className="deck-mention-updates-button-icon" aria-hidden="true">
                  <JumpToLatestIcon reversed={reversedPostOrder} />
                </span>
                <span className="deck-mention-updates-button-label">
                  {mentionUpdateLabel}
                </span>
              </button>
              <span
                className="deck-sr-only"
                role="status"
                aria-live="polite"
                aria-atomic="true"
              >
                {mentionUpdateLabel}
              </span>
            </div>
          ) : (
            <p data-deck-tooltip={selectedTeam ? selectedTeam.display_name || selectedTeam.name : text.allTeams}>
              {column.mentionReview && showConfirmed ? `${reviewText.history} / ` : ""}
              {selectedTeam ? selectedTeam.display_name || selectedTeam.name : text.allTeams}
            </p>
          )}
        </div>
      </header>
      <div className="deck-column-body">
      {/* Retire only the views that held Review data, not the settings popover.
          Changing teams can leave a shared Review feed while editing settings. */}
      <PaneSearchField key={retiredReviewViews} search={paneSearch} icon={<SearchIcon />} closeIcon={<CloseIcon />} />

      {column.mentionReview && (lastConfirmed || reviewBusy) ? <div className="deck-review-feedback" role="status" aria-live="polite">
        {lastConfirmed ? <>
          <span>{language === "ja" ? "確認済みにしました" : "Marked as confirmed"}</span>
          <button type="button" className="deck-review-undo" data-deck-review-undo disabled={reviewBusy} onClick={() => void changeConfirmation(lastConfirmed, false)}>{language === "ja" ? "取り消す" : "Undo"}</button>
        </> : null}
        {reviewBusy ? <span>{reviewText.saving}</span> : null}
      </div> : null}
      {(column.mentionReview || (feedOwner && feedHasReview)) && review.error ? <div className="deck-exclusion-error" role="alert" data-deck-review-error>
        <span>{language === "ja" ? "確認状態を読み込み・保存できませんでした" : "Could not load or save review state"}: {review.error}</span>
        {isReviewContextInvalidated(review.error)
          ? <span>{language === "ja" ? "拡張機能が更新されたようです。拡張機能を再読み込みしてからページを更新してください。" : "The extension may have been updated. Reload the extension, then reload this page."}</span> : null}
        {isReviewContextInvalidated(review.error)
          ? <button type="button" className="deck-exclusion-link" onClick={() => window.location.reload()}>{language === "ja" ? "ページを再読み込み" : "Reload page"}</button>
          : <button type="button" className="deck-exclusion-link" onClick={() => void review.retry()}>{language === "ja" ? "再試行" : "Retry"}</button>}
      </div> : null}
      {exclusions.error ? <div className="deck-exclusion-error" role="alert"><span>{language === "ja" ? "表示の除外を読み込み・保存できませんでした" : "Could not load or save display exclusions"}: {exclusions.error}</span><button type="button" className="deck-exclusion-link" onClick={() => void exclusions.retry()}>{language === "ja" ? "再試行" : "Retry"}</button></div> : null}
      {exclusionFeedback ? <div className="deck-exclusion-feedback" role="status"><span>{exclusionFeedback.text}</span><button type="button" className="deck-exclusion-link" disabled={exclusionUndoBusy} onClick={async () => { setExclusionUndoBusy(true); try { await exclusionFeedback.undo(); setExclusionFeedback(null); } catch { /* Shared store exposes the failure. */ } finally { setExclusionUndoBusy(false); } }}>{language === "ja" ? "取り消す" : "Undo"}</button></div> : null}
      {showControls ? (
        <PaneSettingsPopover {...paneHeader.popoverProps} paneName={column.mentionReview ? reviewText.title : text.addMentions}
          quickActions={<CompactPaneQuickActions active={isFocusedPane} onFocus={() => onToggleFocus(column.id)} paneHeader={paneHeader} search={paneSearch} />} onRemove={() => onRemove(column.id)}
          management={<PaneManagementActions paneId={column.id} />}>
          <PaneSettingsGroup section="source" title={i18n.t("deck.paneSettingsPosts")}>
            {!column.mentionReview ? <details className="deck-controls-disclosure deck-review-mode-disclosure">
              <summary>{language === "ja" ? "タブの作成・切替" : "Create or switch tabs"}</summary>
              <div className="deck-review-mode-actions">
                <MentionModeAction kind="duplicate" label={reviewText.create} onClick={onCreateReview}
                  explanation={language === "ja" ? "元のペインを残し、同じ対象チームの要確認タブを隣に追加します。取得データを共有します。既読とは独立して確認し、元に戻す・確認済み履歴から未確認に戻すことができます。同じ投稿の確認状態は、このブラウザーに保存され、要確認タブ間で共有されます。" : "Keeps the original pane and adds an adjacent review pane for the same team, sharing fetched data. Confirmation is separate from reading. Undo or reopen posts from confirmed history. Confirmation state is saved in this browser and shared across review panes."} />
                <MentionModeAction kind="convert" label={language === "ja" ? "要確認モードに変更" : "Switch to review mode"}
                  onClick={() => onUpdate(column.id, { mentionReview: true })}
                  explanation={language === "ja" ? "このペインだけを要確認モードに変更します。タブを追加せず、対象チーム・名前・位置を維持します。既読とは独立して確認し、元に戻す・確認済み履歴から未確認に戻すことができます。確認状態は、このブラウザーに保存され、要確認タブ間で共有されます。通常メンションに戻しても履歴は残ります。" : "Changes only the current pane to review mode, preserving its team, name and position without adding a tab. Confirmation is separate from reading. Undo or reopen posts from confirmed history. State is saved in this browser and shared across review panes; switching back keeps the history."} />
              </div>
            </details> : <details className="deck-controls-disclosure deck-review-mode-disclosure">
              <summary>{language === "ja" ? "確認履歴・モード" : "Review history and mode"}</summary>
              <button type="button" className="deck-button deck-button--secondary deck-review-create" data-deck-review-history aria-pressed={showConfirmed} onClick={() => setShowConfirmed(value => !value)}>{showConfirmed ? reviewText.pending : reviewText.history}</button>
              <button type="button" data-deck-exit-review className="deck-button deck-button--secondary deck-review-create"
                onClick={() => onUpdate(column.id, { mentionReview: false })}>{language === "ja" ? "通常メンションに戻す" : "Back to normal mentions"}</button>
              <p className="deck-review-note">{language === "ja" ? "取得範囲は通常のメンションと同じです。取得済みの投稿は、既読にしても明示的に確認するまで残ります。確認状態と履歴は通常メンションに戻しても保持します。" : "Uses the same retrieval range as Mentions. Collected posts remain pending until explicitly confirmed, even after reading. Switching back keeps confirmations and history."}</p>
            </details>}
            <div className="deck-controls">
              <div className="deck-pane-targets">
                <div className="deck-field">
                  <span id={mentionsTeamLabelId}>{text.teamLabel}</span>
                  <CustomSelect
                    options={teamOptions}
                    value={column.teamId ?? ""}
                    placeholder={text.allTeams}
                    variant="pane-target"
                    ariaLabelledBy={mentionsTeamLabelId}
                    allowClear={false}
                    onChange={(teamId) => onUpdate(column.id, { teamId: teamId || undefined })}
                  />
                </div>
              </div>
              {!column.mentionReview ? <label className="deck-toggle">
                <input
                  type="checkbox"
                  checked={Boolean(column.unreadOnly)}
                  onChange={(event) => onUpdate(column.id, { unreadOnly: event.currentTarget.checked })}
                />
                <span>{text.unreadOnly}</span>
              </label> : null}
            </div>

            <MentionExclusionControls key={exclusionContext} rules={exclusions} directory={userDirectory} channelLabels={exclusionChannelLabels} showExcluded={showExcluded} onShowExcluded={setShowExcluded} language={language} onFeedback={setExclusionFeedback} />
            <details className="deck-controls-disclosure deck-mention-scope-disclosure">
              <summary>{language === "ja" ? "このペインについて" : "About this pane"}</summary>
              <article className="deck-card deck-card--muted">
                <strong>{text.scope}</strong>
                <p>{selectedTeam ? selectedTeam.display_name || selectedTeam.name : text.allTeams}</p>
              </article>
              <article className="deck-card deck-card--muted">
                <strong>{column.mentionReview ? reviewText.title : text.addMentions}</strong>
                <p>{column.mentionReview ? `${reviewText.pending}: ${reviewPendingCount}` : text.mentionBadge(mentionCount, Boolean(column.teamId))}</p>
              </article>
              {column.unreadOnly && !column.mentionReview ? (
                <article className="deck-card deck-card--muted">
                  <strong>{text.unreadOnly}</strong>
                  <p>{text.unreadOnlyNote}</p>
                </article>
              ) : null}
              {!column.teamId ? (
                <article className="deck-card">
                  <strong>{text.allTeams}</strong>
                  <p>{text.allTeamsNote}</p>
                </article>
              ) : null}
            </details>
          </PaneSettingsGroup>

          <PaneSettingsGroup section="update" title={i18n.t("deck.paneSettingsUpdate")}>
            <PaneUpdateControls paused={paused} onPause={() => setPaused(current => !current)}
              onRefresh={() => { startRefresh(); setRefreshNonce(current => current + 1); }} refreshing={isRefreshing} />
          </PaneSettingsGroup>
        </PaneSettingsPopover>
      ) : null}

      {postState.status === "error" &&
      !mentionLoadProgress.active &&
      visiblePosts.length === 0 ? (
        <PaneErrorState
          title={text.failedToLoadMentions}
          error={postState.error ?? text.unknownError}
          onRetry={() => {
            setPaused(false);
            startRefresh();
            setRefreshNonce((current) => current + 1);
          }}
          onReselect={
            column.channelId && postState.error === i18n.t("deck.apiPermissionDenied")
              ? () => onUpdate(column.id, { channelId: undefined, channelLabel: undefined })
              : undefined
          }
        />
      ) : showNativeColdLoading ? (
        <MentionPaneLoading title={text.loadingMentions} detail={coldLoadingDetail} />
      ) : shouldShowLoadingState ? (
        <ColumnLoadingState
          title={text.loadingMentions}
          detail={text.loadingMentionsProgress(
            visiblePosts.length,
            mentionLoadProgress.completedTeams,
            mentionLoadProgress.totalTeams || teamIds.length,
          )}
        />
      ) : (
        <>
          {postState.status === "error" &&
          !mentionLoadProgress.active &&
          visiblePosts.length > 0 ? (
            <PaneErrorState
              title={text.failedToLoadMentions}
              detail={text.showingCachedMentions}
              error={postState.error ?? text.unknownError}
              muted
              onRetry={() => {
                setPaused(false);
                startRefresh();
                setRefreshNonce((current) => current + 1);
              }}
            />
          ) : null}
          {((!column.mentionReview || review.ready) && !mentionLoadProgress.active &&
            (!mentionDisplaySnapshot || column.mentionReview)) || visiblePosts.length > 0 || mentionDisplaySnapshot ? (
            <PostList key={retiredReviewViews} paneSearch={paneSearch} replyContextPosts={mentionPostDirectory}
              posts={visiblePosts}
              emptyState={column.mentionReview ? <article className="deck-card">
                <strong>{showConfirmed ? reviewText.history : reviewText.empty}</strong>
                {!showConfirmed && <p>{i18n.t("deck.mentionReviewEmpty")}</p>}
              </article> : <MentionPaneEmpty title={text.noMentions}
                detail={column.unreadOnly ? text.noUnreadMentions : text.mentionsWillAppear} />}
              userDirectory={userDirectory}
              compactMode={compactMode}
              hasMore={postState.hasMore && (Boolean(column.mentionReview) || postState.posts.length < MENTIONS_MAX_BUFFER)}
              loadingMore={postState.loadingMore}
              onLoadMore={handleLoadMore}
              isPostExcluded={isExcluded}
              renderActions={(post, onViewSurrounding) => {
                const rootPost = mentionPostDirectory.get(post.root_id || post.id);
                return <div className="deck-post-action-group">{column.mentionReview ? <button type="button" className="deck-icon-button deck-icon-button--ghost deck-review-confirm" data-deck-review-confirm={!showConfirmed ? post.id : undefined} data-deck-review-restore={showConfirmed ? post.id : undefined} disabled={reviewBusy || !review.ready} aria-label={showConfirmed ? reviewText.restore : reviewText.confirm} data-deck-tooltip={showConfirmed ? reviewText.restore : reviewText.confirm} onClick={event => { event.stopPropagation(); void changeConfirmation(post.id, !showConfirmed); }} onKeyDown={event => event.stopPropagation()}>{showConfirmed ? "↶" : <svg className="deck-type-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="m3 8 3 3 7-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>}</button> : null}<MentionPostMenu key={exclusionContext} post={post} user={userDirectory[post.user_id]} rootPost={rootPost} rootUser={rootPost ? userDirectory[rootPost.user_id] : undefined} channelLabel={exclusionChannelLabels[post.channel_id] || post.channel_id} rules={exclusions} language={language} linkLabels={text.postLinkMenuLabels} onViewSurrounding={onViewSurrounding} onFeedback={setExclusionFeedback} /></div>;
              }}
              renderMeta={post => <span className="deck-review-post-meta"><span>{renderPostMeta(post)}{isExcluded(post) ? <span className="deck-excluded-badge">{language === "ja" ? "除外中" : "Excluded"}</span> : null}</span></span>}
              onOpenPost={(post, readThreadInDeck) => {
                const channel = channelDirectory[post.channel_id];
                const teamId = channel?.team_id;
                onOpenPost(post, {
                  teamName: teamId ? teamDirectory[teamId]?.name : selectedTeam?.name,
                  channelName: channel?.name,
                  readThreadInDeck,
                });
              }}
              postClickAction={postClickAction}
              showImagePreviews={showImagePreviews}
              language={language}
              reversedPostOrder={reversedPostOrder}
              highlightTerms={highlightTerms}
              currentUserId={currentUserId}
              disclosureTarget={JSON.stringify([column.teamId, Boolean(column.mentionReview)])}
              lastViewedAt={column.mentionReview ? null : mentionsLastReadAt}
              onMarkRead={column.mentionReview ? undefined : handleMarkRead}
              unreadSeparatorLabel={text.unreadSeparatorLabel}
              markReadLabel={text.markRead}
              jumpToLatestLabel={text.jumpToLatest}
              newPostsLabel={text.showNewMentionPosts}
              suppressEndState={
                mentionLoadProgress.active ||
                mentionCacheActiveForContext ||
                Boolean(mentionDisplaySnapshot)
              }
              suppressNewPostNotifications={
                suppressMentionNewPostNotifications
              }
              deferredPostIds={visibleDeferredMentionPostIds}
              busy={mentionLoadProgress.active}
              listId={mentionPostListId}
              arrivalPane={column.mentionReview ? undefined : { id: column.id, title: column.customTitle || text.addMentions,
                scope: JSON.stringify([Boolean(column.unreadOnly), exclusionContext]), subtitle: selectedTeam?.display_name || selectedTeam?.name || column.teamLabel || text.allTeams }}
              followLatestGeneration={mentionFollowLatestGeneration}
              floatingNewPosts
              alwaysFollowNewPosts={alwaysFollowNewPosts}
            />
          ) : null}
        </>
      )}
      </div>
    </section>
  );
}

function useRuntimePerformanceSnapshot(
  enabled: boolean,
): RuntimePerformanceSnapshot {
  const [snapshot, setSnapshot] = useState<RuntimePerformanceSnapshot>(() => {
    const api = getApiPerformanceSnapshot();
    const diagnostics = getDeckDiagnosticsSnapshot();
    const memory = "memory" in performance ? (performance as Performance & { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } }).memory : undefined;
    const memoryUsedMb = memory ? memory.usedJSHeapSize / (1024 * 1024) : null;
    const memoryLimitMb = memory ? memory.jsHeapSizeLimit / (1024 * 1024) : null;
    return {
      domNodeCount: document.getElementsByTagName("*").length,
      memoryUsedMb,
      memoryLimitMb,
      memoryUsageRatio: memory && memory.jsHeapSizeLimit > 0 ? memory.usedJSHeapSize / memory.jsHeapSizeLimit : null,
      api,
      diagnostics,
    };
  });

  useEffect(() => {
    if (!enabled) {
      return;
    }

    const collect = () => {
      const api = getApiPerformanceSnapshot();
      const diagnostics = getDeckDiagnosticsSnapshot();
      const performanceWithMemory = performance as Performance & {
        memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number };
      };
      const memory = performanceWithMemory.memory;
      const memoryUsedMb = memory ? memory.usedJSHeapSize / (1024 * 1024) : null;
      const memoryLimitMb = memory ? memory.jsHeapSizeLimit / (1024 * 1024) : null;

      setSnapshot({
        domNodeCount: document.getElementsByTagName("*").length,
        memoryUsedMb,
        memoryLimitMb,
        memoryUsageRatio: memory && memory.jsHeapSizeLimit > 0 ? memory.usedJSHeapSize / memory.jsHeapSizeLimit : null,
        api,
        diagnostics,
      });
    };

    return startVisiblePolling(collect, 2_000);
  }, [enabled]);

  return snapshot;
}

function PinnedPostList({ posts, ensureUsers, ...list }: Pick<React.ComponentProps<typeof PostList>,
  "posts" | "userDirectory" | "compactMode" | "onOpenPost" | "postClickAction" | "showImagePreviews" |
  "language" | "highlightTerms" | "currentUserId" | "disclosureTarget"> & {
  ensureUsers: (ids: string[]) => Promise<void>;
}) {
  const { t } = useTranslation();
  const { postLinkMenuLabels } = useAppText();
  useEffect(() => { void ensureUsers(posts.map(post => post.user_id)); }, [posts, ensureUsers]);
  return <PostList {...list} posts={posts} suppressEndState suppressNewPostNotifications
    renderActions={(post, onViewSurrounding) => <PostLinkMenu postId={post.id} labels={postLinkMenuLabels} onViewSurrounding={onViewSurrounding} allowNativeSave={canOfferNativeSave(post)}>
      {dismiss => <button type="button" data-deck-native-post-jump="" onClick={() => {
        dismiss();
        jumpToNativePost(post.id);
      }}>{t("deck.postOpenInMattermost")}</button>}
    </PostLinkMenu>} />;
}

function MergedWatchColumn({
  column, currentUserId, realtimeEnabled, teams, userDirectory, ensureUsers, postedEvents, deletedPostIds,
  reconnectNonce, pollingIntervalSeconds, onUpdate, onRemove, onSplit, onOpenPost, postClickAction, compactMode,
  columnColors, showImagePreviews, language, reversedPostOrder, alwaysFollowNewPosts, highlightTerms, isFocusedPane, onToggleFocus,
}: {
  column: DeckColumn;
  currentUserId: string | null;
  realtimeEnabled: boolean;
  teams: MattermostTeam[];
  userDirectory: Record<string, MattermostUser>;
  ensureUsers: (ids: string[]) => Promise<void>;
  postedEvents: PostedEvent[];
  deletedPostIds: string[];
  reconnectNonce: number;
  pollingIntervalSeconds: number;
  onUpdate: (id: string, patch: Partial<Pick<DeckColumn, "teamId" | "channelIds" | "teamLabel">>) => void;
  onRemove: (id: string) => void;
  onSplit?: (id: string, source: string | "all", labels: ReadonlyMap<string, string>) => void;
  onOpenPost: (post: MattermostPost, target?: OpenPostTarget) => void;
  postClickAction: PostClickAction;
  compactMode: boolean;
  columnColors: ColumnColorSettings;
  showImagePreviews: boolean;
  language: DeckLanguage;
  reversedPostOrder: boolean;
  alwaysFollowNewPosts: boolean;
  highlightTerms: PostHighlights;
  isFocusedPane: boolean;
  onToggleFocus: (id: string) => void;
}): React.JSX.Element {
  const text = useAppText();
  const { t } = useTranslation();
  const [section, setSection] = useState<HTMLElement | null>(null);
  const sectionVisible = useElementVisibility(section, { defaultVisible: false });
  const documentVisible = useMergedWatchDocumentVisible(true);
  const visible = sectionVisible && documentVisible;
  const [paused, setPaused] = useState(false);
  const [manualRefresh, setManualRefresh] = useState(0);
  const requestRefresh = () => setManualRefresh(previous => previous + 1);
  const paneHeader = usePaneHeaderSettings(column.id);
  const selected = useMemo(() => normaliseMergedWatchChannels(column.channelIds), [column.channelIds]);
  const team = teams.find(item => item.id === column.teamId);
  const enabledTeam = team?.id;
  const baseUrl = getMattermostUrl("/");
  const filterScope = JSON.stringify([baseUrl, currentUserId, enabledTeam]);
  const [channelFilter, setChannelFilter] = useState<{ scope: string; channelId: string } | null>(null);
  const feed = useMergedWatchFeed({
    baseUrl, accountId: currentUserId, teamId: enabledTeam,
    selectedIds: selected, visible, paused, manualRefresh, reconnectNonce,
    interval: getSyncInterval(realtimeEnabled, pollingIntervalSeconds, visible),
    events: postedEvents, deletedPostIds,
  });
  const title = t("deck.addMergedWatch");
  const channelById = useMemo(() => new Map(feed.selectedChannels.map(channel => [channel.id, channel])), [feed.selectedChannels]);
  // This scope is presentation only. The feed and permission reconciliation
  // still run for every configured source, whether a chip is pressed or not.
  const filterIsCurrent = !channelFilter || channelFilter.scope === filterScope &&
    selected.includes(channelFilter.channelId) && !feed.unavailableChannelIds.has(channelFilter.channelId) &&
    (!feed.authorised || channelById.has(channelFilter.channelId)) &&
    !isMergedWatchSourceUnavailable(feed.rosterError);
  const activeChannelId = filterIsCurrent ? channelFilter?.channelId ?? null : null;
  useEffect(() => {
    if (!filterIsCurrent) setChannelFilter(current => current === channelFilter ? null : current);
  }, [channelFilter, filterIsCurrent]);
  const visiblePosts = useMemo(() => activeChannelId
    ? feed.posts.filter(post => post.channel_id === activeChannelId) : feed.posts, [activeChannelId, feed.posts]);
  const paneSearch = usePaneSearch(visiblePosts, userDirectory);
  const addOptions = useMemo(() => feed.channels.filter(channel => !selected.includes(channel.id))
    .map(channel => ({ value: channel.id, label: channel.display_name || channel.name }))
    .sort((a, b) => a.label.localeCompare(b.label, language)), [feed.channels, language, selected]);
  const selectedTitle = t("deck.mergedWatchSelected", { count: feed.selectedChannels.length });
  const labelFor = (channel: MattermostChannel) => channel.display_name || channel.name;
  const [sourceMenu, setSourceMenu] = useState<string | null>(null);
  const sourceMenuAction = useRef<HTMLButtonElement>(null);
  const sourceMenuTrigger = useRef<HTMLButtonElement>(null);
  const sourceHeadingId = React.useId();
  useLayoutEffect(() => { setSourceMenu(null); }, [column, paneHeader.showControls]);
  useLayoutEffect(() => {
    if (sourceMenu) sourceMenuAction.current?.focus({ preventScroll: true });
  }, [sourceMenu]);
  const canSplit = !!onSplit && !!enabledTeam && feed.authorised && selected.length > 1 &&
    selected.every(id => channelById.has(id) && !feed.unavailableChannelIds.has(id)) &&
    !feed.rosterError;
  const splitUnavailable = selected.length > 1 && !canSplit && !!onSplit;
  const splitUnavailableHint = React.useId();
  const split = (source: string | "all") => {
    if (canSplit) onSplit?.(column.id, source, new Map(feed.selectedChannels.map(channel => [channel.id, labelFor(channel)])));
  };
  const sourcesUnavailable = feed.sourcesFailed || feed.authorised && !feed.selectedChannels.length;
  const emptyMessage = activeChannelId ? t("deck.mergedWatchFilterEmpty")
    : sourcesUnavailable ? t("deck.mergedWatchUnavailable") : t("deck.mergedWatchEmpty");

  useEffect(() => {
    if (isFocusedPane) paneHeader.setShowControls(false);
  }, [isFocusedPane, paneHeader.setShowControls]);
  useEffect(() => {
    if (!visible || !feed.posts.length) return;
    void ensureUsers([...new Set(feed.posts.map(post => post.user_id))]);
  }, [ensureUsers, feed.posts, visible]);

  return <section ref={setSection} data-deck-merged-watch="" className={`deck-column deck-column--channel deck-column--merged-watch${isFocusedPane ? " deck-column--pane-focused" : ""}`}
    style={getColumnAccentStyle(column.type, columnColors)}>
    <header className="deck-column-header">
      <div className="deck-column-heading">
        <PaneTitle title={title} {...paneHeader.titleProps} paused={paused}>
          <span className="deck-title-with-icon"><ColumnTypeBadge type={column.type} /><span>{title}</span></span>
        </PaneTitle>
        {feed.selectedChannels.length > 0 ? <div className="deck-merged-watch-filter-slot" data-many={feed.selectedChannels.length > 4 || undefined}>
          <div className="deck-merged-watch-chips deck-merged-watch-chips--header" role="group"
          aria-label={t("deck.mergedWatchFilterByChannel")}>
          <button type="button" className="deck-merged-watch-chip deck-merged-watch-filter"
            data-merged-watch-filter="all" aria-pressed={activeChannelId === null}
            onClick={() => setChannelFilter(null)}><span>{t("deck.mergedWatchFilterAll")}</span></button>
          {feed.selectedChannels.map(channel => <button key={channel.id} type="button"
            data-merged-watch-channel-id={channel.id} data-merged-watch-filter={channel.id}
            className="deck-merged-watch-chip deck-merged-watch-filter" data-deck-tooltip={labelFor(channel)}
            aria-pressed={activeChannelId === channel.id} disabled={feed.unavailableChannelIds.has(channel.id)}
            onClick={() => setChannelFilter({ scope: filterScope, channelId: channel.id })}><span># {labelFor(channel)}</span></button>)}
        </div>
          <select className="deck-merged-watch-filter-select" value={activeChannelId ?? ""}
            aria-label={t("deck.mergedWatchFilterByChannel")}
            onChange={event => {
              const channelId = event.currentTarget.value;
              setChannelFilter(channelId ? { scope: filterScope, channelId } : null);
            }}>
            <option value="">{t("deck.mergedWatchFilterAll")}</option>
            {feed.selectedChannels.map(channel => <option key={channel.id} value={channel.id}
              disabled={feed.unavailableChannelIds.has(channel.id)}># {labelFor(channel)}</option>)}
          </select>
        </div> : <p>{selectedTitle}</p>}
      </div>
      <div className="deck-column-actions">
        <PaneSearchToggle search={paneSearch} icon={<SearchIcon />} />
        <PaneFocusButton active={isFocusedPane} onClick={() => onToggleFocus(column.id)} />
      </div>
    </header>
    <div className="deck-column-body">
      {paneHeader.showControls && <PaneSettingsPopover {...paneHeader.popoverProps}
        paneName={title}
          quickActions={<CompactPaneQuickActions active={isFocusedPane} onFocus={() => onToggleFocus(column.id)} paneHeader={paneHeader} search={paneSearch} />} onRemove={() => onRemove(column.id)} maxWidth={320}
        management={<PaneManagementActions paneId={column.id} />}>
        <PaneSettingsGroup section="source" title={t("deck.paneSettingsPosts")}>
          <div className="deck-controls deck-pane-targets">
            <TeamSelect teams={teams} teamId={enabledTeam} language={language} paneTarget onChange={id => {
              if ((id || undefined) === enabledTeam) return;
              const next = teams.find(candidate => candidate.id === id);
              onUpdate(column.id, { teamId: next?.id, teamLabel: next ? next.display_name || next.name : undefined, channelIds: [] });
            }} />
            {selected.length > 0 && <div className="deck-merged-watch-sources" role="group" aria-labelledby={sourceHeadingId}>
              <strong className="deck-merged-watch-source-heading" id={sourceHeadingId}>
                {t("deck.mergedWatchSourceHeading", { count: selected.length })}
              </strong>
              {feed.selectedChannels.map(channel => <div className="deck-merged-watch-source" key={channel.id}>
                <span className="deck-merged-watch-source-name" data-deck-tooltip={labelFor(channel)}># {labelFor(channel)}</span>
                {selected.length > 1 && <button type="button" className="deck-merged-watch-source-split"
                  disabled={!canSplit} data-merged-watch-split={channel.id}
                  aria-describedby={splitUnavailable ? splitUnavailableHint : undefined}
                  aria-label={t("deck.mergedWatchSplitChannel", { name: labelFor(channel) })}
                  onClick={() => split(channel.id)}>{t("deck.mergedWatchSplitOne")}</button>}
                <div className={`deck-merged-watch-source-menu${sourceMenu === channel.id ? " deck-merged-watch-source-menu--open" : ""}`}
                  onBlur={event => {
                    if (!event.relatedTarget || !event.currentTarget.contains(event.relatedTarget)) setSourceMenu(current => current === channel.id ? null : current);
                  }}
                  onKeyDown={event => {
                    if (sourceMenu !== channel.id || event.key !== "Escape") return;
                    event.preventDefault();
                    event.stopPropagation();
                    sourceMenuTrigger.current?.focus({ preventScroll: true });
                    setSourceMenu(null);
                  }}>
                  <button type="button" className="deck-merged-watch-source-more" aria-haspopup="menu"
                    data-merged-watch-source-menu={channel.id} aria-expanded={sourceMenu === channel.id}
                    aria-controls={sourceMenu === channel.id ? `${sourceHeadingId}-${channel.id}-actions` : undefined}
                    aria-label={t("deck.mergedWatchSourceActions", { name: labelFor(channel) })}
                    onKeyDown={event => {
                      if (event.key !== "ArrowDown" || sourceMenu === channel.id) return;
                      event.preventDefault();
                      sourceMenuTrigger.current = event.currentTarget;
                      setSourceMenu(channel.id);
                    }}
                    onClick={event => {
                      sourceMenuTrigger.current = event.currentTarget;
                      setSourceMenu(current => current === channel.id ? null : channel.id);
                    }}><span aria-hidden="true">⋯</span></button>
                  {sourceMenu === channel.id && <div role="menu" className="deck-merged-watch-source-menu-popover"
                    id={`${sourceHeadingId}-${channel.id}-actions`}
                    aria-label={t("deck.mergedWatchSourceActions", { name: labelFor(channel) })}>
                    <button type="button" role="menuitem" ref={sourceMenuAction} data-merged-watch-remove={channel.id}
                      onClick={() => {
                        paneHeader.controlsToggleRef.current?.focus({ preventScroll: true });
                        setSourceMenu(null);
                        onUpdate(column.id, { channelIds: selected.filter(id => id !== channel.id) });
                      }}>{t("deck.mergedWatchStopWatching")}</button>
                  </div>}
                </div>
              </div>)}
              {selected.length > 1 && <button type="button" className="deck-merged-watch-source-split deck-merged-watch-source-split--all"
                data-merged-watch-split="all" disabled={!canSplit}
                aria-describedby={splitUnavailable ? splitUnavailableHint : undefined}
                onClick={() => split("all")}>{t("deck.mergedWatchSplitAll", { count: selected.length })}</button>}
              {canSplit && <small className="deck-merged-watch-split-unavailable">{t("deck.mergedWatchSplitKeepsWatching")}</small>}
              {splitUnavailable && <small className="deck-merged-watch-split-unavailable" id={splitUnavailableHint}>
                {t("deck.mergedWatchSplitUnavailable")}
              </small>}
              {feed.authorised && feed.selectedChannels.length < selected.length && <button type="button"
                className="deck-button deck-button--secondary" onClick={() =>
                  onUpdate(column.id, { channelIds: feed.selectedChannels.map(channel => channel.id) })}>
                {t("deck.mergedWatchRemoveUnavailable")}
              </button>}
            </div>}
            <div className="deck-field" data-merged-watch-add-channel="">
              <span>{t("deck.mergedWatchAddChannel")}</span>
              <CustomSelect variant="pane-target" ariaLabel={t("deck.mergedWatchAddChannel")} options={addOptions} value=""
                disabled={!feed.authorised || !addOptions.length || selected.length >= MERGED_WATCH_MAX_CHANNELS}
                placeholder={selected.length >= MERGED_WATCH_MAX_CHANNELS ? t("deck.mergedWatchLimit") : text.selectChannel}
                onChange={id => {
                  if (!addOptions.some(option => option.value === id)) return;
                  onUpdate(column.id, { channelIds: normaliseMergedWatchChannels([...selected, id]) });
                }} />
            </div>
          </div>
        </PaneSettingsGroup>
        <PaneSettingsGroup section="update" title={t("deck.paneSettingsUpdate")}>
          <PaneUpdateControls paused={paused} onPause={() => setPaused(previous => !previous)}
            onRefresh={requestRefresh} refreshing={feed.refreshing} disabled={!enabledTeam} />
        </PaneSettingsGroup>
      </PaneSettingsPopover>}
      <div className="deck-channel-feed">
        <PaneSearchField search={paneSearch} icon={<SearchIcon />} closeIcon={<CloseIcon />} />
        {feed.rosterError ? <PaneErrorState title={text.failedToLoadChannels}
          error={getLocalizedApiErrorMessage(feed.rosterError, text.failedToLoadChannels)} onRetry={requestRefresh} />
          : (!enabledTeam || !selected.length) ? <div className="deck-pane-setup-empty">
            {!paneHeader.showControls && <button type="button" className="deck-button deck-button--secondary"
              onClick={() => paneHeader.setShowControls(true)}>{t("deck.mergedWatchSetup")}</button>}
          </div>
          : (feed.rosterLoading || feed.sourcesPending && !paused) && !feed.posts.length ? <ColumnLoadingState
              feed title={text.loadingChannelPosts} detail={text.loadingChannelPostsDesc} />
          : <>
            {feed.sourcesFailed && feed.posts.length > 0 && <span className="deck-merged-watch-status" role="status">
              {t("deck.mergedWatchPartial")}
            </span>}
            <PostList paneSearch={paneSearch} posts={visiblePosts}
              emptyState={sourcesUnavailable
                ? <article className="deck-card"><p>{emptyMessage}</p></article>
                : <ColumnEmptyState detail={emptyMessage} />}
              userDirectory={userDirectory} compactMode={compactMode} showImagePreviews={showImagePreviews}
              postClickAction={postClickAction} language={language} highlightTerms={highlightTerms}
              currentUserId={currentUserId} disclosureTarget={`merged:${enabledTeam}:${selected.join(",")}`}
              reversedPostOrder={reversedPostOrder} suppressEndState groupAdjacentMeta inlineMeta listId={`mattermost-deck-merged-${column.id}`}
              floatingNewPosts alwaysFollowNewPosts={alwaysFollowNewPosts}
              liveNoticeScope={JSON.stringify([filterScope, selected, activeChannelId])}
              renderMeta={post => {
                const channel = channelById.get(post.channel_id);
                return channel ? <span className="deck-merged-watch-post-source"
                  data-deck-tooltip={labelFor(channel)} data-merged-watch-source={channel.id}># {labelFor(channel)}</span> : null;
              }}
              onOpenPost={(post, readThreadInDeck) => onOpenPost(post, { readThreadInDeck, teamName: team?.name, channelName: channelById.get(post.channel_id)?.name })} />
          </>}
      </div>
    </div>
  </section>;
}

function ChannelWatchColumn({
  column,
  mode,
  shareWithMergedWatch = false,
  showTeamInHeading = false,
  currentUserId,
  currentTeamId,
  currentChannelId,
  currentTeamLabel,
  currentChannelLabel,
  resolvedRouteIdentity,
  realtimeEnabled,
  teams,
  userDirectory,
  ensureUsers,
  postedEvents,
  deletedPostIds,
  reconnectNonce,
  pollingIntervalSeconds,
  onRememberTarget,
  onUpdate,
  onRemove,
  onOpenPost,
  postClickAction,
  compactMode,
  columnColors,
  showImagePreviews,
  language,
  reversedPostOrder,
  alwaysFollowNewPosts,
  highlightTerms,
  isFocusedPane,
  onToggleFocus,
}: {
  column: DeckColumn;
  mode: "channel" | "dm";
  shareWithMergedWatch?: boolean;
  showTeamInHeading?: boolean;
  currentUserId: string | null;
  currentTeamId?: string;
  currentChannelId?: string;
  currentTeamLabel?: string | null;
  currentChannelLabel?: string | null;
  resolvedRouteIdentity?: string | null;
  realtimeEnabled: boolean;
  teams: MattermostTeam[];
  userDirectory: Record<string, MattermostUser>;
  ensureUsers: (userIds: string[]) => Promise<void>;
  postedEvents: PostedEvent[];
  deletedPostIds: string[];
  reconnectNonce: number;
  pollingIntervalSeconds: number;
  onRememberTarget: (target: RecentChannelTarget) => void;
  onUpdate: (id: string, patch: Partial<Pick<DeckColumn, "teamId" | "channelId" | "teamLabel" | "channelLabel" | "query" | "unreadOnly" | "mentionReview" | "width" | "row" | "customTitle">>) => void;
  onRemove: (id: string) => void;
  onOpenPost: (post: MattermostPost, target?: OpenPostTarget) => void;
  postClickAction: PostClickAction;
  compactMode: boolean;
  columnColors: ColumnColorSettings;
  showImagePreviews: boolean;
  language: DeckLanguage;
  reversedPostOrder: boolean;
  alwaysFollowNewPosts: boolean;
  highlightTerms: PostHighlights;
  isFocusedPane: boolean;
  onToggleFocus: (id: string) => void;
}): React.JSX.Element {
  const text = useAppText();
  const channelDirectoryScope = JSON.stringify([getMattermostUrl("/"), currentUserId, mode, column.teamId]);
  const [channelState, setChannelState] = useState<ChannelState & { scope?: string }>({ status: "idle", channels: [], error: null });
  const deletedPostIdsRef = useRef(deletedPostIds);
  deletedPostIdsRef.current = deletedPostIds;
  const [postState, setPostState] = useState<PostState>({
    status: "idle",
    posts: [],
    error: null,
    nextPage: 1,
    hasMore: false,
    loadingMore: false,
  });
  const postStateRef = useRef(postState);
  postStateRef.current = postState;
  const loadMoreRequestRef = useRef<object | null>(null);
  const loadMoreContext = `${mode}|${column.teamId ?? ""}|${column.channelId ?? ""}`;
  const loadMoreContextRef = useRef(loadMoreContext);
  loadMoreContextRef.current = loadMoreContext;
  const [memberDirectory, setMemberDirectory] = useState<Record<string, string[]>>({});
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [mergedSourceRefreshNonce, setMergedSourceRefreshNonce] = useState(0);
  const { isRefreshing, startRefresh, finishRefresh } = useRefreshIndicator();
  const [paused, setPaused] = useState(false);
  const [lastViewedAt, setLastViewedAt] = useState<number | null>(null);
  const [hasCompletedInitialLoad, setHasCompletedInitialLoad] = useState(false);
  const [sectionNode, setSectionNode] = useState<HTMLElement | null>(null);
  const hasConfiguredTarget = mode === "dm" ? Boolean(column.channelId) : Boolean(column.teamId && column.channelId);
  const shouldShowLoadingState =
    hasConfiguredTarget &&
    postState.posts.length === 0 &&
    (postState.status === "idle" || postState.status === "loading") &&
    !hasCompletedInitialLoad;
  const isPaneVisible = useElementVisibility(sectionNode, { rootMargin: "600px 0px", defaultVisible: true });
  const paneHeader = usePaneHeaderSettings(column.id);
  const { showControls, setShowControls } = paneHeader;
  const membersPopoverId = "members:" + column.id;
  const [showMembers, setShowMembers] = usePaneSettingsState(membersPopoverId);
  const [openedMemberScope, setOpenedMemberScope] = useState<string | null>(null);
  const [openedPinScope, setOpenedPinScope] = useState<string | null>(null);
  const pinReturnPosition = useRef<{ scope: string; viewport: HTMLElement; scrollTop: number } | null>(null);
  const pinScope = mode === "channel" && currentUserId && column.teamId && column.channelId
    ? JSON.stringify([channelDirectoryScope, column.channelId]) : null;
  const pinsOpen = pinScope !== null && openedPinScope === pinScope;
  useLayoutEffect(() => {
    if (pinsOpen) return;
    const point = pinReturnPosition.current;
    pinReturnPosition.current = null;
    if (point?.scope === pinScope && point.viewport.isConnected && Math.abs(point.viewport.scrollTop - point.scrollTop) > 0.5) {
      point.viewport.scrollTop = point.scrollTop;
    }
  }, [pinScope, pinsOpen]);
  useEffect(() => {
    if (openedPinScope !== null && openedPinScope !== pinScope) setOpenedPinScope(null);
  }, [openedPinScope, pinScope]);
  const currentWatchTargetId = React.useId();
  const targetChannelLabelId = React.useId();
  const { controlsToggleRef } = paneHeader;
  const closePins = () => {
    setOpenedPinScope(null);
    controlsToggleRef.current?.focus({ preventScroll: true });
  };
  const markReadFiredRef = useRef(false);
  const teamDirectory = useMemo(() => Object.fromEntries(teams.map((team) => [team.id, team])), [teams]);
  const selectedTeam = column.teamId ? teamDirectory[column.teamId] : undefined;

  useEffect(() => {
    loadMoreRequestRef.current = null;
    setHasCompletedInitialLoad(false);
    setPostState({
      status: "idle",
      posts: [],
      error: null,
      nextPage: 1,
      hasMore: false,
      loadingMore: false,
    });
  }, [mode, column.teamId, column.channelId]);

  useEffect(() => {
    if (isFocusedPane) {
      setShowControls(false);
      setShowMembers(false);
    }
  }, [isFocusedPane, setShowControls, setShowMembers]);

  useEffect(() => {
    if (hasConfiguredTarget) setShowControls(false);
  }, [hasConfiguredTarget, column.channelId, setShowControls]);

  useEffect(() => {
    let cancelled = false;

    if (mode === "channel" && !column.teamId) {
      setChannelState({ status: "idle", channels: [], error: null });
      setPostState({
        status: "idle",
        posts: [],
        error: null,
        nextPage: 1,
        hasMore: false,
        loadingMore: false,
      });
      finishRefresh();
      return () => {
        cancelled = true;
      };
    }

    const run = async () => {
      setChannelState((current) => ({ ...current, status: "loading", error: null }));
      try {
        const channels =
          mode === "dm"
            ? (await getDirectChannelsForCurrentUser()).filter(isDirectMessageChannel)
            : (await getChannelsForCurrentUser(column.teamId as string)).filter(isStandardChannel);
        if (cancelled) {
          return;
        }

        if (mode === "dm") {
          const nextMemberDirectory: Record<string, string[]> = {};
          for (const channel of channels) {
            if (channel.type === "D") {
              nextMemberDirectory[channel.id] = parseDmChannelUserIds(channel);
            }
          }

          const groupChannels = channels.filter((channel) => channel.type === "G");
          if (groupChannels.length > 0) {
            const groupEntries = await Promise.all(
              groupChannels.map(async (channel) => ({
                channelId: channel.id,
                userIds: (await getChannelMembers(channel.id)).map((m) => m.user_id),
              })),
            );
            if (cancelled) {
              return;
            }
            for (const entry of groupEntries) {
              nextMemberDirectory[entry.channelId] = entry.userIds;
            }
          }

          setMemberDirectory(nextMemberDirectory);
          void ensureUsers(Object.values(nextMemberDirectory).flat());
        }

        setChannelState({ status: "ready", channels, error: null, scope: channelDirectoryScope });
        finishRefresh();
      } catch (error) {
        if (cancelled) {
          return;
        }
        setChannelState((current) => isTransientMattermostFailure(error) && current.scope === channelDirectoryScope
          ? { ...current, status: "ready", error: null }
          : { status: "error", channels: [], error: getLocalizedApiErrorMessage(error, text.failedToLoadChannels) });
        finishRefresh();
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [
    column.id,
    column.teamId,
    channelDirectoryScope,
    ensureUsers,
    finishRefresh,
    mode,
    onUpdate,
    reconnectNonce,
    refreshNonce,
  ]);

  useEffect(() => {
    // A team change can render before its directory request has completed.
    // Validate the selected channel only against a successful load for its scope.
    if (channelState.status !== "ready" || channelState.scope !== channelDirectoryScope) {
      return;
    }
    if (column.channelId && !channelState.channels.some((channel) => channel.id === column.channelId)) {
      onUpdate(column.id, { channelId: undefined, channelLabel: undefined });
    }
  }, [channelDirectoryScope, channelState, column.channelId, column.id, onUpdate]);

  // Fetch lastViewedAt for the channel
  useEffect(() => {
    if (!column.channelId) {
      setLastViewedAt(null);
      return;
    }
    let cancelled = false;
    const run = async () => {
      try {
        const member = await getMyChannelMember(column.channelId as string);
        if (!cancelled) {
          setLastViewedAt(member.last_viewed_at ?? null);
        }
      } catch {
        // ignore - lastViewedAt stays null
      }
    };
    void run();
    return () => { cancelled = true; };
  }, [column.channelId, reconnectNonce]);

  const handleMarkRead = useCallback(() => {
    const channelId = column.channelId;
    if (!channelId) return;
    markReadFiredRef.current = true;
    const optimisticAt = Date.now();
    setLastViewedAt(optimisticAt);
    void (async () => {
      try {
        await viewChannel(channelId);
        const member = await getMyChannelMember(channelId);
        setLastViewedAt(member.last_viewed_at ?? optimisticAt);
      } catch {
        markReadFiredRef.current = false;
      }
    })();
  }, [column.channelId]);

  const nameFormat = useContext(PostNameContext);
  const channelOptions = useMemo<CustomSelectOption[]>(
    () =>
      channelState.scope === channelDirectoryScope ? channelState.channels.map((channel) => ({
        value: channel.id,
        label: getChannelLabel(channel, userDirectory, memberDirectory, currentUserId, nameFormat),
      })) : [],
    [channelDirectoryScope, channelState.scope, channelState.channels, currentUserId, memberDirectory, userDirectory, nameFormat],
  );

  const selectedChannel = useMemo(
    () => channelState.scope === channelDirectoryScope
      ? channelState.channels.find((entry) => entry.id === column.channelId)
      : undefined,
    [channelState.channels, channelState.scope, channelDirectoryScope, column.channelId],
  );
  const memberChannel = mode === "channel" && currentUserId && channelState.status === "ready"
    && selectedChannel && selectedTeam && isStandardChannel(selectedChannel) ? selectedChannel : undefined;
  const memberScope = memberChannel ? JSON.stringify([channelDirectoryScope, memberChannel.id, refreshNonce]) : null;
  const memberChannelId = memberChannel?.id;
  const observeCount = useCallback((notify: () => void) =>
    memberChannelId ? observeWatchedChannelMemberCount(memberChannelId, notify) : () => {}, [memberChannelId]);
  const readCount = useCallback(() => currentUserId && memberChannelId
    ? readWatchedChannelMemberCount(currentUserId, memberChannelId) : null, [currentUserId, memberChannelId, memberScope]);
  const memberCount = React.useSyncExternalStore(observeCount, readCount);
  const formattedMemberCount = memberCount === null ? null : new Intl.NumberFormat(language).format(memberCount);
  const membersLabel = formattedMemberCount === null ? i18n.t("deck.channelRoster")
    : i18n.t("deck.channelRosterWithCount", { formattedCount: formattedMemberCount });
  const memberPopoverOpen = showMembers && memberScope !== null && openedMemberScope === memberScope;
  const toggleMembers = () => {
    setOpenedMemberScope(memberScope);
    setShowControls(false);
    setShowMembers(current => !current);
  };
  const handleMembersKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if ((event.key === " " || event.key === "Enter") && !event.nativeEvent.isComposing &&
        !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) toggleMembers();
    }
  };

  useEffect(() => {
    if ((showControls || memberPopoverOpen) && memberScope && memberChannelId && currentUserId) {
      void getWatchedChannelMemberCount(currentUserId, memberChannelId);
    }
  }, [currentUserId, memberChannelId, memberScope, memberPopoverOpen, showControls]);

  useEffect(() => {
    if (showMembers && !memberPopoverOpen) setShowMembers(false);
  }, [memberPopoverOpen, setShowMembers, showMembers]);
  const selectedChannelLabel = selectedChannel
    ? getChannelLabel(selectedChannel, userDirectory, memberDirectory, currentUserId, nameFormat)
    : column.channelId ? column.channelLabel : undefined;
  const selectedChannelKindLabel = getChannelKindLabel(selectedChannel);
  const selectedTeamLabel = selectedTeam ? selectedTeam.display_name || selectedTeam.name : column.teamId ? column.teamLabel : undefined;
  const showSubtitle = mode === "dm" || !selectedChannelLabel || showTeamInHeading;
  const subtitle = mode === "dm"
    ? (selectedChannel ? selectedChannelKindLabel ?? text.directMessage : text.pickDmOrGroup)
    : (selectedChannel || column.channelId ? selectedTeamLabel ?? text.unknownTeam : text.pickTeamAndChannel);
  const canWatchCurrentChannel = mode === "channel" && !column.channelId &&
    Boolean(currentChannelId && currentTeamId) &&
    (!column.teamId || column.teamId === currentTeamId) &&
    resolvedRouteIdentity === getCurrentRouteIdentity();

  useEffect(() => {
    if (!selectedChannel) {
      return;
    }
    onRememberTarget({
      type: mode === "dm" ? "dmWatch" : "channelWatch",
      teamId: selectedTeam?.id ?? "",
      teamLabel: selectedTeam ? selectedTeam.display_name || selectedTeam.name : selectedChannelKindLabel ?? text.directMessage,
      channelId: selectedChannel.id,
      channelLabel: selectedChannelLabel ?? (selectedChannel.display_name || selectedChannel.name),
    });
  }, [mode, onRememberTarget, selectedChannel, selectedChannelKindLabel, selectedChannelLabel, selectedTeam]);

  const mergedSourceKey = mode === "channel" && currentUserId && column.channelId
    ? mergedWatchSourceKey(getMattermostUrl("/"), currentUserId, column.channelId) : null;
  const lastMergedWatchSource = useRef<{ key: string; result: MergedWatchFeedResult } | undefined>(undefined);
  const actualSourceVisible = useElementVisibility(shareWithMergedWatch ? sectionNode : null, { defaultVisible: false });
  const sourceDocumentVisible = useMergedWatchDocumentVisible(shareWithMergedWatch);
  const refreshMergedSource = useCallback(() => setMergedSourceRefreshNonce(previous => previous + 1), []);
  useLayoutEffect(() => {
    if (!mergedSourceKey || !shareWithMergedWatch || !actualSourceVisible || !sourceDocumentVisible || paused) return;
    const stop = mergedWatchSources.registerProducer(mergedSourceKey, refreshMergedSource);
    const last = lastMergedWatchSource.current;
    if (last?.key === mergedSourceKey) mergedWatchSources.publish(mergedSourceKey, last.result);
    return stop;
  }, [mergedSourceKey, shareWithMergedWatch, actualSourceVisible, sourceDocumentVisible, paused, refreshMergedSource]);

  const channelPostPollingIntervalMs = useMemo(
    () => getSyncInterval(realtimeEnabled, pollingIntervalSeconds, isPaneVisible),
    [isPaneVisible, pollingIntervalSeconds, realtimeEnabled],
  );

  useColumnPolling(
    async (isCancelled) => {
      loadMoreRequestRef.current = null;
      const refreshNextPage = postStateRef.current.nextPage;
      const refreshLimit = getLoadedPostRefreshLimit(
        refreshNextPage,
        POSTS_PAGE_SIZE,
        POSTS_MAX_BUFFER,
      );
      const requestStartedAt = Date.now();
      setPostState((current) => reuseUnchangedPostState(current, {
        ...current,
        status: current.posts.length > 0 ? current.status : "loading",
        error: null,
        loadingMore: false,
      }));
      try {
        const latestPosts = await getRecentPosts(column.channelId as string, 0, refreshLimit, "interactive");
        if (isCancelled()) {
          return;
        }
        if (mergedSourceKey) {
          const result = { status: "ready", posts: latestPosts.slice(0, POSTS_PAGE_SIZE), startedAt: requestStartedAt } as const;
          lastMergedWatchSource.current = { key: mergedSourceKey, result };
          mergedWatchSources.publish(mergedSourceKey, result);
        }
        void ensureUsers(latestPosts.map((post) => post.user_id));
        const deletedPostIdSet = new Set(deletedPostIdsRef.current);
        setPostState((current) => {
          const posts = replacePolledPostWindow(latestPosts, current.posts, {
            maxPosts: POSTS_MAX_BUFFER,
            requestStartedAt,
            deletedPostIds: deletedPostIdSet,
          });
          return reuseUnchangedPostState(current, {
            status: "ready",
            posts,
            error: null,
            nextPage: refreshNextPage,
            hasMore: latestPosts.length === refreshLimit && posts.length < POSTS_MAX_BUFFER,
            loadingMore: false,
          });
        });
        setHasCompletedInitialLoad(true);
        finishRefresh();
      } catch (error) {
        if (isCancelled()) {
          return;
        }
        if (mergedSourceKey) {
          const unavailable = isMergedWatchSourceUnavailable(error);
          const last = lastMergedWatchSource.current;
          if (unavailable || !isTransientMattermostFailure(error) ||
            !mergedWatchSources.hasWindow(mergedSourceKey) && !(last?.key === mergedSourceKey && last.result.status === "ready")) {
            const result = { status: unavailable ? "unavailable" : "error", startedAt: requestStartedAt } as const;
            lastMergedWatchSource.current = { key: mergedSourceKey, result };
            mergedWatchSources.publish(mergedSourceKey, result);
          }
        }
        setPostState((current) => isTransientMattermostFailure(error) && current.posts.length > 0
          ? { ...current, status: "ready", error: null, loadingMore: false }
          : {
              status: "error",
              posts: [],
              error: getLocalizedApiErrorMessage(error, text.failedToLoadPosts),
              nextPage: 1,
              hasMore: false,
              loadingMore: false,
            });
        setHasCompletedInitialLoad(true);
        finishRefresh();
      }
    },
    channelPostPollingIntervalMs,
    {
      enabled: !((mode === "channel" && !column.teamId) || !column.channelId),
      paused,
      onDisabled: () => {
        setHasCompletedInitialLoad(false);
        setPostState({
          status: "idle",
          posts: [],
          error: null,
          nextPage: 1,
          hasMore: false,
          loadingMore: false,
        });
        finishRefresh();
      },
      dependencies: [
        column.channelId,
        column.teamId,
        ensureUsers,
        finishRefresh,
        mode,
        paused,
        reconnectNonce,
        refreshNonce,
        mergedSourceKey,
        mergedSourceRefreshNonce,
      ],
    },
  );

  useEffect(() => {
    if (deletedPostIds.length === 0) {
      return;
    }
    const deletedPostIdSet = new Set(deletedPostIds);
    setPostState((current) => {
      const posts = current.posts.filter((post) => !deletedPostIdSet.has(post.id));
      return posts.length === current.posts.length ? current : { ...current, posts };
    });
  }, [deletedPostIds]);

  useEffect(() => {
    const matchingEvents = postedEvents.filter((event) => event.channelId === column.channelId);
    if (matchingEvents.length === 0) {
      return;
    }
    void ensureUsers(Array.from(new Set(matchingEvents.map((event) => event.post.user_id))));
    setPostState((current) => ({
      ...current,
      status: "ready",
      error: null,
      posts: mergePosts(
        matchingEvents.map((event) => event.post),
        current.posts,
        POSTS_MAX_BUFFER,
      ),
    }));
  }, [column.channelId, ensureUsers, postedEvents]);

  const handleLoadMore = async () => {
    if (!column.channelId || postState.loadingMore || !postState.hasMore) {
      return;
    }

    const requestToken = {};
    const requestContext = loadMoreContext;
    const requestPage = postState.nextPage;
    loadMoreRequestRef.current = requestToken;
    setPostState((current) => ({ ...current, loadingMore: true, error: null }));
    try {
      const [posts] = await Promise.all([
        getRecentPosts(column.channelId, requestPage, POSTS_PAGE_SIZE, "interactive"),
        new Promise((resolve) => window.setTimeout(resolve, MIN_LOAD_MORE_MS)),
      ]);
      if (
        loadMoreRequestRef.current !== requestToken ||
        loadMoreContextRef.current !== requestContext
      ) {
        return;
      }
      void ensureUsers(posts.map((post) => post.user_id));
      setPostState((current) => {
        if (current.nextPage !== requestPage) {
          return current;
        }
        const merged = appendPostPage(
          current.posts,
          posts.filter((post) => !deletedPostIdsRef.current.includes(post.id)),
          POSTS_PAGE_SIZE,
          POSTS_MAX_BUFFER,
        );
        return {
          status: "ready",
          posts: merged.posts,
          error: null,
          nextPage: current.nextPage + 1,
          hasMore: merged.hasMore,
          loadingMore: false,
        };
      });
    } catch (error) {
      if (
        loadMoreRequestRef.current !== requestToken ||
        loadMoreContextRef.current !== requestContext
      ) {
        return;
      }
      setPostState((current) => ({
        ...current,
        status: "error",
        error: getLocalizedApiErrorMessage(error, text.failedToLoadPosts),
        loadingMore: false,
      }));
    }
  };

  const triggerRefresh = useCallback(() => {
    if (memberChannel && currentUserId) invalidateWatchedChannelMemberCount(currentUserId, memberChannel.id);
    startRefresh();
    setRefreshNonce((current) => current + 1);
  }, [currentUserId, memberChannel?.id, startRefresh]);

  useEffect(() => {
    if (!__MATTERMOST_DECK_E2E_DEBUG__ || !isDebugEnabled()) {
      return;
    }

    window.__mattermostDeckDebugColumnState ??= {};
    window.__mattermostDeckDebugColumnState[column.id] = {
      kind: "channelWatch",
      mode,
      channelStatus: channelState.status,
      channelOptions,
      selectedTeamId: column.teamId ?? null,
      selectedChannelId: column.channelId ?? null,
      showControls,
    };

    return () => {
      if (window.__mattermostDeckDebugColumnState) {
        delete window.__mattermostDeckDebugColumnState[column.id];
      }
    };
  }, [channelOptions, channelState.status, column.channelId, column.id, column.teamId, mode, showControls]);

  const paneSearch = usePaneSearch(postState.posts, userDirectory);

  return (
    <section
      ref={setSectionNode}
      className={`deck-column deck-column--${mode === "dm" ? "dm" : "channel"}${isFocusedPane ? " deck-column--pane-focused" : ""}`}
      style={getColumnAccentStyle(column.type, columnColors)}
    >
      <header className="deck-column-header" data-pane-single-line={mode === "channel" && !showSubtitle || undefined}>
        <div className="deck-column-heading">
          <div className={mode === "channel" ? "deck-channel-heading-line" : undefined}>
            <PaneTitle title={selectedChannelLabel ?? (mode === "dm" ? text.addDmWatch : text.addChannelWatch)}
              {...paneHeader.titleProps}
              paused={paused}
              headingContext={mode === "channel" && showTeamInHeading ? subtitle : undefined}
              beforeRename={() => { paneHeader.titleProps.beforeRename(); setShowMembers(false); }}>
            <span className="deck-title-with-icon">
              {mode === "channel" && memberChannel?.type === "P"
                ? <span className="deck-title-type-glyph"><ChannelPaneGlyph name="lock" /></span>
                : <ColumnTypeBadge type={column.type} />}
              <span>{selectedChannelLabel ?? (mode === "dm" ? text.addDmWatch : text.addChannelWatch)}</span>
            </span>
          </PaneTitle>
          </div>
          {showSubtitle && <p
            data-pane-channel-subtitle=""
            data-deck-tooltip={subtitle}
          >
            {subtitle}
          </p>}
        </div>
        <div className="deck-column-actions">
          {!pinsOpen && <PaneSearchToggle search={paneSearch} icon={<SearchIcon />} />}
          <PaneFocusButton active={isFocusedPane} onClick={() => onToggleFocus(column.id)} />
        </div>
      </header>
      <div className="deck-column-body">
      {memberPopoverOpen && memberChannel && currentUserId && <ChannelMembersPopover
        key={memberScope} id={membersPopoverId} accountId={currentUserId} channelId={memberChannel.id}
        teamName={selectedTeam?.name} nameFormat={nameFormat} count={memberCount} onClose={() => setShowMembers(false)} />}

      {showControls ? (
        <PaneSettingsPopover {...paneHeader.popoverProps}
          paneName={hasConfiguredTarget ? selectedChannelLabel ?? undefined : undefined}
          quickActions={<CompactPaneQuickActions active={isFocusedPane} onFocus={() => onToggleFocus(column.id)} paneHeader={paneHeader} search={pinsOpen ? undefined : paneSearch} />} onRemove={() => onRemove(column.id)} maxWidth={mode === "channel" ? 320 : undefined}
          management={<PaneManagementActions paneId={column.id} />}>
          <PaneSettingsGroup section="source" title={i18n.t("deck.paneSettingsPosts")}>
                  {canWatchCurrentChannel ? (
                    <div className="deck-watch-current-section">
            <small className="deck-watch-current-target" id={currentWatchTargetId}>
              {[currentTeamLabel, currentChannelLabel].filter(Boolean).join(" / ")}
            </small>
            <button
              type="button"
              className="deck-button deck-watch-current"
              aria-describedby={currentWatchTargetId}
              onClick={() => {
                // The host can navigate before React sees the next route.
                if (resolvedRouteIdentity !== getCurrentRouteIdentity()) return;
                onUpdate(column.id, {
                  teamId: currentTeamId,
                  channelId: currentChannelId,
                  teamLabel: currentTeamLabel ?? undefined,
                  channelLabel: currentChannelLabel ?? undefined,
                });
                setShowControls(false);
                controlsToggleRef.current?.focus({ preventScroll: true });
              }}
            >
              <span>{text.watchCurrentChannel}</span>
              <ArrowIcon direction="right" />
            </button>
                    </div>
                  ) : null}

            <div className="deck-controls deck-pane-targets">
              {mode === "channel" ? (
                <TeamSelect
                  teams={teams}
                  teamId={column.teamId}
                  onChange={(teamId) => {
                    if ((teamId || undefined) === column.teamId) return;
                    const nextTeam = teamDirectory[teamId];
                    onUpdate(column.id, {
                      teamId: teamId || undefined,
                      teamLabel: nextTeam ? nextTeam.display_name || nextTeam.name : undefined,
                      channelId: undefined,
                      channelLabel: undefined,
                    });
                  }}
                  language={language}
                  paneTarget
                />
              ) : null}
              <div className="deck-field">
                <span id={targetChannelLabelId}>{mode === "dm" ? text.addDmWatch : text.channelLabel}</span>
                <CustomSelect
                  variant="pane-target"
                  ariaLabelledBy={targetChannelLabelId}
                  options={channelOptions}
                  value={column.channelId ?? ""}
                  disabled={(mode === "channel" && (!column.teamId || channelState.scope !== channelDirectoryScope)) || channelState.status === "loading"}
                  placeholder={mode === "dm" ? text.selectDm : text.selectChannel}
                  onChange={(channelId) => {
                    const channel = channelState.channels.find((entry) => entry.id === channelId);
                    onUpdate(column.id, {
                      channelId: channelId || undefined,
                      channelLabel: channel ? getChannelLabel(channel, userDirectory, memberDirectory, currentUserId, nameFormat) : undefined,
                      teamLabel: selectedTeam ? selectedTeam.display_name || selectedTeam.name : undefined,
                    });
                  }}
                />
              </div>
            </div>

            {!column.channelId && channelState.status === "error" ? (
              <PaneErrorState
                title={text.failedToLoadChannels}
                error={channelState.error ?? text.unknownError}
                onRetry={() => {
                  startRefresh();
                  setRefreshNonce((current) => current + 1);
                }}
              />
            ) : null}

            {mode === "channel" && selectedTeamLabel && <div className="deck-pane-team-context" data-pane-team-context="">
              <span>{text.teamLabel}</span><strong>{selectedTeamLabel}</strong>
            </div>}
            {memberChannel && currentUserId && selectedTeam && <ChannelPaneDetails key={memberScope}
              channel={memberChannel} teamName={selectedTeam.name} onOpen={() => setShowControls(false)}
              membersAction={<button type="button" className="deck-channel-details-action deck-channel-members-menu-action"
                data-pane-members-menu="" aria-haspopup="dialog" onClick={toggleMembers} onKeyDown={handleMembersKeyDown}>
                <ChannelPaneGlyph name="members" /><span>{membersLabel}</span><ChannelPaneGlyph name="chevron" />
              </button>}
              onShowPins={() => {
                const viewport = sectionNode?.querySelector<HTMLElement>(".deck-channel-feed .deck-list-viewport");
                pinReturnPosition.current = pinScope && viewport ? { scope: pinScope, viewport, scrollTop: viewport.scrollTop } : null;
                setShowControls(false);
                setOpenedPinScope(pinScope);
              }} />}
          </PaneSettingsGroup>

          <PaneSettingsGroup section="update" title={i18n.t("deck.paneSettingsUpdate")}>
            <PaneUpdateControls paused={paused} onPause={() => {
              setPaused(current => !current);
            }} onRefresh={triggerRefresh} refreshing={isRefreshing} disabled={!hasConfiguredTarget} />
          </PaneSettingsGroup>
        </PaneSettingsPopover>
      ) : null}

      <div className="deck-channel-feed" inert={pinsOpen || undefined}>
      <PaneSearchField search={paneSearch} icon={<SearchIcon />} closeIcon={<CloseIcon />} />
      {!hasConfiguredTarget ? (
        showControls ? null : <div className="deck-pane-setup-empty">
          <button type="button" className="deck-button deck-button--secondary" onClick={() => setShowControls(true)}>
            {mode === "dm" ? text.selectDm : text.selectChannel}
          </button>
        </div>
      ) : postState.status === "error" ? (
        <PaneErrorState
          title={text.failedToLoadPosts}
          error={postState.error ?? text.unknownError}
          onRetry={() => {
            setPaused(false);
            startRefresh();
            setRefreshNonce((current) => current + 1);
          }}
        />
      ) : shouldShowLoadingState ? (
        <ColumnLoadingState
          feed title={mode === "dm" ? text.loadingDirectMessages : text.loadingChannelPosts}
          detail={mode === "dm" ? text.loadingDirectMessagesDesc : text.loadingChannelPostsDesc}
        />
      ) : (
        <PostList paneSearch={paneSearch}
          posts={postState.posts}
          emptyState={<ColumnEmptyState title={text.noPostsYet}
            detail={mode === "dm" ? text.noDirectPosts : text.noChannelPosts} />}
          userDirectory={userDirectory}
          compactMode={compactMode}
          hasMore={postState.hasMore}
          loadingMore={postState.loadingMore}
          onLoadMore={handleLoadMore}
          onOpenPost={(post, readThreadInDeck) => onOpenPost(post, { readThreadInDeck, teamName: selectedTeam?.name, channelName: selectedChannel?.name })}
          postClickAction={postClickAction}
          showImagePreviews={showImagePreviews}
          language={language}
          reversedPostOrder={reversedPostOrder}
          highlightTerms={highlightTerms}
          currentUserId={currentUserId}
          disclosureTarget={loadMoreContext}
          lastViewedAt={lastViewedAt}
          onMarkRead={handleMarkRead}
          unreadSeparatorLabel={text.unreadSeparatorLabel}
          markReadLabel={text.markRead}
          jumpToLatestLabel={text.jumpToLatest}
          newPostsLabel={text.newPosts}
          listId={`mattermost-deck-watch-${column.id}`}
          estimateWatchHistory
          arrivalPane={{ id: column.id,
            title: column.customTitle || selectedChannelLabel || (mode === "dm" ? text.addDmWatch : text.addChannelWatch),
            subtitle: mode === "dm" ? selectedChannelKindLabel ?? text.directMessage : selectedTeamLabel ?? text.unknownTeam }}
          floatingNewPosts
          alwaysFollowNewPosts={alwaysFollowNewPosts}
        />
      )}
      </div>
      {pinsOpen && currentUserId && selectedTeam && column.channelId && <ChannelPinnedPostsView key={pinScope}
        accountId={currentUserId} channelId={column.channelId} onBack={closePins}
        renderPosts={(posts, page) => <PinnedPostList key={page} posts={posts} userDirectory={userDirectory}
          ensureUsers={ensureUsers} currentUserId={currentUserId} compactMode={compactMode} language={language}
          postClickAction={postClickAction} showImagePreviews={showImagePreviews} highlightTerms={highlightTerms}
          disclosureTarget={"pins:" + pinScope}
          onOpenPost={(post, readThreadInDeck) => onOpenPost(post, { readThreadInDeck, teamName: selectedTeam.name, channelName: selectedChannel?.name })} />} />}
      </div>
    </section>
  );
}
function InitialLoadingState({ message }: { message: string }): React.JSX.Element {
  const text = useAppText();
  return (
    <section className="deck-loading-state" aria-live="polite">
      <div className="deck-loading-spinner" aria-hidden="true" />
      <strong>{message}</strong>
      <p>{text.initialLoadingDesc}</p>
      <div className="deck-loading-skeletons" aria-hidden="true">
        <div className="deck-loading-skeleton" />
        <div className="deck-loading-skeleton" />
        <div className="deck-loading-skeleton" />
      </div>
    </section>
  );
}

function ColumnEmptyState({ title, detail }: { title?: string; detail: string }): React.JSX.Element {
  return <article className="deck-card" data-deck-feed-state="empty">
    {title ? <strong>{title}</strong> : null}
    <p>{detail}</p>
  </article>;
}

function ColumnLoadingState({
  title,
  detail,
  feed = false,
}: {
  title: string;
  detail: string;
  feed?: boolean;
}): React.JSX.Element {
  const heading = <>
    <div className="deck-loading-spinner" aria-hidden="true" />
    <strong>{title}</strong>
  </>;
  return (
    <article
      className="deck-loading-state deck-loading-state--column"
      data-deck-feed-state={feed ? "loading" : undefined}
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      {feed ? <div className="deck-feed-loading-heading">{heading}</div> : heading}
      <p>{detail}</p>
    </article>
  );
}

function PaneErrorState({
  title,
  error,
  detail,
  muted = false,
  onRetry,
  onReselect,
}: {
  title: string;
  error: string;
  detail?: string;
  muted?: boolean;
  onRetry: () => void;
  onReselect?: () => void;
}): React.JSX.Element {
  return (
    <article
      className={`deck-card${muted ? " deck-card--muted" : ""}`}
      role={muted ? "status" : "alert"}
      aria-live={muted ? "polite" : "assertive"}
      aria-atomic="true"
    >
      <strong>{title}</strong>
      {detail ? <p>{detail}</p> : null}
      <p>{error}</p>
      <div className="deck-inline-actions">
        <button
          type="button"
          className="deck-add-item deck-add-item--secondary"
          onClick={onRetry}
        >
          {i18n.t("deck.retry")}
        </button>
        {onReselect ? (
          <button
            type="button"
            className="deck-add-item deck-add-item--secondary"
            data-deck-reselect-channel
            onClick={onReselect}
          >
            {i18n.t("deck.reselectChannel")}
          </button>
        ) : null}
      </div>
    </article>
  );
}

function ColumnLoadingProgress({
  title,
  detail,
  announcement,
  completed,
  total,
}: {
  title: string;
  detail: string;
  announcement?: string;
  completed: number;
  total: number;
}): React.JSX.Element {
  const progress = total > 0
    ? Math.min(100, Math.max(0, (completed / total) * 100))
    : 0;

  return (
    <div
      className="deck-column-loading-status"
      data-deck-tooltip={`${title} ${detail}`}
      data-completed={completed}
      data-total={total}
    >
      <div className="deck-loading-spinner" aria-hidden="true" />
      <span className="deck-column-loading-copy">
        <strong>{title}</strong>
        <span aria-hidden="true"> · </span>
        <span>{detail}</span>
      </span>
      <span
        className="deck-column-loading-track"
        role="progressbar"
        aria-label={title}
        aria-valuemin={0}
        aria-valuemax={Math.max(1, total)}
        aria-valuenow={Math.min(completed, Math.max(1, total))}
        aria-valuetext={detail}
      >
        <span style={{ width: `${progress}%` }} />
      </span>
      {announcement ? (
        <span
          className="deck-sr-only"
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          {announcement}
        </span>
      ) : null}
    </div>
  );
}

function SearchLikeColumn({
  column,
  currentUserId,
  teams,
  userDirectory,
  ensureUsers,
  deletedPostIds,
  pollingIntervalSeconds,
  reconnectNonce,
  onUpdate,
  onRemove,
  onOpenPost,
  postClickAction,
  compactMode,
  columnColors,
  showImagePreviews,
  language,
  reversedPostOrder,
  highlightTerms: baseHighlightTerms,
  isFocusedPane,
  onToggleFocus,
}: {
  column: DeckColumn;
  currentUserId?: string | null;
  teams: MattermostTeam[];
  userDirectory: Record<string, MattermostUser>;
  ensureUsers: (userIds: string[]) => Promise<void>;
  deletedPostIds: string[];
  pollingIntervalSeconds: number;
  reconnectNonce: number;
  onUpdate: (id: string, patch: Partial<Pick<DeckColumn, "teamId" | "channelId" | "teamLabel" | "channelLabel" | "query" | "unreadOnly" | "mentionReview" | "width" | "row" | "customTitle">>) => void;
  onRemove: (id: string) => void;
  onOpenPost: (post: MattermostPost, target?: OpenPostTarget) => void;
  postClickAction: PostClickAction;
  compactMode: boolean;
  columnColors: ColumnColorSettings;
  showImagePreviews: boolean;
  language: DeckLanguage;
  reversedPostOrder: boolean;
  highlightTerms: PostHighlights;
  isFocusedPane: boolean;
  onToggleFocus: (id: string) => void;
}): React.JSX.Element {
  const text = useAppText();
  const mentionNames = useContext(PostMentionNamesContext);
  const deletedPostIdsRef = useRef(deletedPostIds);
  deletedPostIdsRef.current = deletedPostIds;
  const [postState, setPostState] = useState<PostState>({
    status: "idle",
    posts: [],
    error: null,
    nextPage: 1,
    hasMore: false,
    loadingMore: false,
  });
  const postStateRef = useRef(postState);
  postStateRef.current = postState;
  const loadMoreRequestRef = useRef<object | null>(null);
  const { isRefreshing, startRefresh, finishRefresh } = useRefreshIndicator();
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [paused, setPaused] = useState(false);
  const paneHeader = usePaneHeaderSettings(column.id);
  const { showControls, setShowControls } = paneHeader;
  const [draftQuery, setDraftQuery] = useState(column.query ?? "");
  const nameFormat = useContext(PostNameContext);
  const filterChannelScope = JSON.stringify([getMattermostUrl("/"), currentUserId, column.teamId]);
  const [filterChannelRequest, setFilterChannelRequest] = useState<{ scope: string } | null>(null);
  const [filterChannelResult, setFilterChannelResult] = useState<{ scope: string; values: SearchFilterOption[] } | null>(null);
  const filterUserOptions = useMemo<SearchFilterOption[]>(() => showControls ? Object.values(userDirectory)
    .filter(user => Boolean(user.username))
    .map(user => ({ value: user.username, label: getUserLabel(user, user.id, nameFormat) }))
    .sort((a, b) => a.label.localeCompare(b.label)) : [], [nameFormat, showControls, userDirectory]);
  const requestFilterChannels = () => {
    if (column.teamId && currentUserId && filterChannelResult?.scope !== filterChannelScope) {
      setFilterChannelRequest({ scope: filterChannelScope });
    }
  };
  useEffect(() => {
    const teamId = column.teamId;
    if (!showControls || !teamId || filterChannelRequest?.scope !== filterChannelScope || filterChannelResult?.scope === filterChannelScope) return;
    let active = true;
    // This is a pick-list, not a background refresh: only ask when opening
    // the channel filter. A failed lookup still allows typing a channel slug.
    void getChannelsForCurrentUser(teamId).then(channels => {
      if (active) setFilterChannelResult({ scope: filterChannelScope, values: channels.filter(isStandardChannel)
        .map(channel => ({ value: channel.name, label: channel.display_name || channel.name }))
        .sort((a,b) => a.label.localeCompare(b.label)) });
    }).catch(() => {});
    return () => { active = false; };
  }, [column.teamId, filterChannelRequest, filterChannelResult?.scope, filterChannelScope, showControls]);
  useEffect(() => {
    if (!showControls) setFilterChannelRequest(null);
  }, [showControls]);
  const [savedSearches, setSavedSearches] = useState<string[]>([]);
  const searchesLoadedRef = useRef(false);
  const [hasCompletedInitialLoad, setHasCompletedInitialLoad] = useState(false);
  const [sectionNode, setSectionNode] = useState<HTMLElement | null>(null);

  useEffect(() => {
    void persistUiSetting(loadStoredJson<string[]>(SAVED_SEARCHES_KEY, []).then(value => { searchesLoadedRef.current = true; setSavedSearches(value); }));
  }, []);

  const handleSaveSearch = () => {
    if (!searchesLoadedRef.current) { void persistUiSetting(Promise.reject(new Error("Searches are not loaded"))); return; }
    const q = draftQuery.trim();
    if (!q || savedSearches.includes(q)) return;
    const next = [...savedSearches, q];
    setSavedSearches(next);
    void persistUiSetting(saveStoredJson(SAVED_SEARCHES_KEY, next));
  };

  const handleDeleteSavedSearch = (q: string) => {
    if (!searchesLoadedRef.current) { void persistUiSetting(Promise.reject(new Error("Searches are not loaded"))); return; }
    const next = savedSearches.filter((s) => s !== q);
    setSavedSearches(next);
    void persistUiSetting(saveStoredJson(SAVED_SEARCHES_KEY, next));
  };
  const selectedTeam = teams.find((team) => team.id === column.teamId);
  const query = column.query?.trim() ?? "";
  const highlightTerms = useMemo(
    () => withSearchHighlights(baseHighlightTerms, extractSearchTerms(query)),
    [baseHighlightTerms, query],
  );
  const apiQuery = useMemo(() => expandSearchQueryForApi(query), [query]);
  const loadMoreContext = `${column.teamId ?? ""}|${apiQuery}`;
  const loadMoreContextRef = useRef(loadMoreContext);
  loadMoreContextRef.current = loadMoreContext;
  const ready = Boolean(column.teamId && query);
  const shouldShowLoadingState =
    ready &&
    postState.posts.length === 0 &&
    (postState.status === "idle" || postState.status === "loading") &&
    !hasCompletedInitialLoad;
  const isPaneVisible = useElementVisibility(sectionNode, { rootMargin: "600px 0px", defaultVisible: true });
  const title = query || text.addSearch;

  useEffect(() => {
    loadMoreRequestRef.current = null;
    setHasCompletedInitialLoad(false);
    setPostState({
      status: "idle",
      posts: [],
      error: null,
      nextPage: 1,
      hasMore: false,
      loadingMore: false,
    });
  }, [column.teamId, query]);

  useEffect(() => {
    if (isFocusedPane) {
      setShowControls(false);
    }
  }, [isFocusedPane]);

  useEffect(() => {
    if (ready) setShowControls(false);
  }, [ready, column.query, setShowControls]);

  useEffect(() => {
    setDraftQuery(column.query ?? "");
  }, [column.query]);

  const searchChannelDirectory = useChannelDirectory(postState.posts, currentUserId);

  const searchPollingIntervalMs = useMemo(
    () => Math.max(getSyncInterval(false, pollingIntervalSeconds, isPaneVisible), SEARCH_SYNC_INTERVAL_FLOOR_MS),
    [isPaneVisible, pollingIntervalSeconds],
  );

  useColumnPolling(
    async (isCancelled) => {
      loadMoreRequestRef.current = null;
      const refreshNextPage = postStateRef.current.nextPage;
      const refreshLimit = getLoadedPostRefreshLimit(
        refreshNextPage,
        POSTS_PAGE_SIZE,
        POSTS_MAX_BUFFER,
      );
      setPostState((current) => reuseUnchangedPostState(current, {
        ...current,
        status: current.posts.length > 0 ? current.status : "loading",
        error: null,
        loadingMore: false,
      }));

      try {
        const latestPosts = await searchPostsInTeam(column.teamId as string, apiQuery, 0, refreshLimit);
        if (isCancelled()) {
          return;
        }
        ensureUsers(latestPosts.map((post) => post.user_id));
        const posts = replacePolledPostWindow(latestPosts, [], {
          maxPosts: POSTS_MAX_BUFFER,
          deletedPostIds: new Set(deletedPostIdsRef.current),
        });
        setPostState((current) => reuseUnchangedPostState(current, {
          status: "ready",
          posts,
          error: null,
          nextPage: refreshNextPage,
          hasMore: latestPosts.length === refreshLimit && posts.length < POSTS_MAX_BUFFER,
          loadingMore: false,
        }));
        setHasCompletedInitialLoad(true);
        finishRefresh();
      } catch (error) {
        if (isCancelled()) {
          return;
        }
        setPostState((current) => isTransientMattermostFailure(error) && current.posts.length > 0
          ? { ...current, status: "ready", error: null, loadingMore: false }
          : {
              status: "error",
              posts: [],
              error: getLocalizedApiErrorMessage(error, text.failedToLoadResults),
              nextPage: 1,
              hasMore: false,
              loadingMore: false,
            });
        setHasCompletedInitialLoad(true);
        finishRefresh();
      }
    },
    searchPollingIntervalMs,
    {
      enabled: ready,
      paused,
      onDisabled: () => {
        setHasCompletedInitialLoad(false);
        setPostState({
          status: "idle",
          posts: [],
          error: null,
          nextPage: 1,
          hasMore: false,
          loadingMore: false,
        });
        finishRefresh();
      },
      dependencies: [
        apiQuery,
        column.teamId,
        ensureUsers,
        finishRefresh,
        paused,
        ready,
        reconnectNonce,
        refreshNonce,
      ],
    },
  );

  useEffect(() => {
    if (deletedPostIds.length === 0) {
      return;
    }
    const deletedPostIdSet = new Set(deletedPostIds);
    setPostState((current) => {
      const posts = current.posts.filter((post) => !deletedPostIdSet.has(post.id));
      return posts.length === current.posts.length ? current : { ...current, posts };
    });
  }, [deletedPostIds]);

  const handleLoadMore = async () => {
    if (!ready || postState.loadingMore || !postState.hasMore) {
      return;
    }

    const requestToken = {};
    const requestContext = loadMoreContext;
    const requestPage = postState.nextPage;
    loadMoreRequestRef.current = requestToken;
    setPostState((current) => ({ ...current, loadingMore: true, error: null }));
    try {
      const [posts] = await Promise.all([
        searchPostsInTeam(column.teamId as string, apiQuery, requestPage, POSTS_PAGE_SIZE),
        new Promise((resolve) => window.setTimeout(resolve, MIN_LOAD_MORE_MS)),
      ]);
      if (
        loadMoreRequestRef.current !== requestToken ||
        loadMoreContextRef.current !== requestContext
      ) {
        return;
      }
      ensureUsers(posts.map((post) => post.user_id));
      setPostState((current) => {
        if (current.nextPage !== requestPage) {
          return current;
        }
        const merged = appendPostPage(
          current.posts,
          posts.filter((post) => !deletedPostIdsRef.current.includes(post.id)),
          POSTS_PAGE_SIZE,
          POSTS_MAX_BUFFER,
        );
        return {
          status: "ready",
          posts: merged.posts,
          error: null,
          nextPage: current.nextPage + 1,
          hasMore: merged.hasMore,
          loadingMore: false,
        };
      });
    } catch (error) {
      if (
        loadMoreRequestRef.current !== requestToken ||
        loadMoreContextRef.current !== requestContext
      ) {
        return;
      }
      setPostState((current) => ({
        ...current,
        status: "error",
        error: getLocalizedApiErrorMessage(error, text.failedToLoadResults),
        loadingMore: false,
      }));
    }
  };

  const handleApplyQuery = () => {
    const nextQuery = draftQuery.trim();
    if (!column.teamId || !nextQuery) return;
    onUpdate(column.id, { query: nextQuery });
    setShowControls(false);
  };

  const paneSearch = usePaneSearch(postState.posts, userDirectory);

  return (
    <section
      ref={setSectionNode}
      className={`deck-column deck-column--search${isFocusedPane ? " deck-column--pane-focused" : ""}`}
      style={getColumnAccentStyle(column.type, columnColors)}
    >
      <header className="deck-column-header">
        <div className="deck-column-heading">
          <PaneTitle title={title} {...paneHeader.titleProps} paused={paused}>
            <span className="deck-title-with-icon">
              <ColumnTypeBadge type={column.type} />
              <span>{title}</span>
            </span>
          </PaneTitle>
          <p data-deck-tooltip={selectedTeam ? selectedTeam.display_name || selectedTeam.name : text.pickTeam}>
            {selectedTeam ? selectedTeam.display_name || selectedTeam.name : text.pickTeam}
          </p>
        </div>
        <div className="deck-column-actions">
          <PaneSearchToggle search={paneSearch} icon={<SearchIcon />} />
          <PaneFocusButton active={isFocusedPane} onClick={() => onToggleFocus(column.id)} />
        </div>
      </header>
      <div className="deck-column-body">
      <PaneSearchField search={paneSearch} icon={<SearchIcon />} closeIcon={<CloseIcon />} />

      {showControls ? (
        <PaneSettingsPopover {...paneHeader.popoverProps} paneName={ready ? title : undefined}
          quickActions={<CompactPaneQuickActions active={isFocusedPane} onFocus={() => onToggleFocus(column.id)} paneHeader={paneHeader} search={paneSearch} />} onRemove={() => onRemove(column.id)}
          management={<PaneManagementActions paneId={column.id} />}>
          <PaneSettingsGroup section="source" title={i18n.t("deck.paneSettingsPosts")}>
            <div className="deck-controls">
              <div className="deck-pane-targets">
                <TeamSelect paneTarget teams={teams} teamId={column.teamId} onChange={(teamId) => onUpdate(column.id, { teamId: teamId || undefined })} language={language} />
              </div>
              <label className="deck-field">
                <span>{text.queryLabel}</span>
                <input
                  className="deck-input"
                  value={draftQuery}
                  enterKeyHint="search"
                  placeholder={text.searchTerms}
                  onChange={(event) => setDraftQuery(event.target.value)}
                  onFocus={stopDeckInputPropagation}
                  onClick={stopDeckInputPropagation}
                  onPointerDown={stopDeckInputPropagation}
                  onKeyDown={(event) => {
                    event.stopPropagation();
                    if (event.key === "Enter" && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) {
                      event.preventDefault();
                      handleApplyQuery();
                    }
                  }}
                  onKeyUp={stopDeckInputPropagation}
                />
              </label>
              <div className="deck-inline-actions">
                <button type="button" className="deck-load-more" onClick={handleApplyQuery} disabled={!column.teamId || !draftQuery.trim()}>
                  {text.applySearch}
                </button>
                <button
                  type="button"
                  className="deck-icon-button deck-icon-button--ghost"
                  onClick={handleSaveSearch}
                  disabled={!draftQuery.trim() || savedSearches.includes(draftQuery.trim())}
                  data-deck-tooltip={text.saveSearchQuery}
                  aria-label={text.saveSearchQuery}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
                  </svg>
                </button>
              </div>
              <SearchFilterControls query={draftQuery} onChange={setDraftQuery} users={filterUserOptions}
              channels={filterChannelResult?.scope === filterChannelScope ? filterChannelResult.values : undefined}
              onRequestChannels={requestFilterChannels} strings={text.searchFilterStrings} />
            {savedSearches.length > 0 && (
                <div className="deck-saved-searches">
                  <span className="deck-saved-searches-label">{text.savedSearches}</span>
                  <div className="deck-saved-searches-list">
                    {savedSearches.map((q) => (
                      <div key={q} className="deck-saved-search-chip">
                        <button
                          type="button"
                          className="deck-saved-search-apply"
                          onClick={() => {
                            setDraftQuery(q);
                            onUpdate(column.id, { query: q });
                          }}
                          aria-label={q} data-deck-tooltip={q}
                        >
                          {q}
                        </button>
                        <button
                          type="button"
                          className="deck-saved-search-delete"
                          onClick={() => handleDeleteSavedSearch(q)}
                          aria-label={text.removeSavedSearch(q)}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <details className="deck-controls-disclosure">
              <summary>{text.searchSyntax}</summary>
              <p>{text.searchSyntaxDesc}</p>
            </details>
          </PaneSettingsGroup>

          <PaneSettingsGroup section="update" title={i18n.t("deck.paneSettingsUpdate")}>
            <PaneUpdateControls paused={paused} onPause={() => setPaused(current => !current)}
              onRefresh={() => { startRefresh(); setRefreshNonce(current => current + 1); }} refreshing={isRefreshing} disabled={!ready} />
          </PaneSettingsGroup>
        </PaneSettingsPopover>
      ) : null}

      {!ready ? (
        showControls ? null : <div className="deck-pane-setup-empty">
          <button type="button" className="deck-button deck-button--secondary" onClick={() => setShowControls(true)}>
            {i18n.t("deck.paneSetSearch")}
          </button>
        </div>
      ) : postState.status === "error" ? (
        <PaneErrorState
          title={text.failedToLoadResults}
          error={postState.error ?? text.unknownError}
          onRetry={() => {
            setPaused(false);
            startRefresh();
            setRefreshNonce((current) => current + 1);
          }}
        />
      ) : shouldShowLoadingState ? (
        <ColumnLoadingState
          feed title={column.type === "keywordWatch" ? text.loadingKeywordMatches : text.loadingSearchResults}
          detail={text.loadingSearchDesc}
        />
      ) : postState.posts.length === 0 ? (
        <ColumnEmptyState title={text.noResults} detail={text.noResultsDesc} />
      ) : (
        <PostList paneSearch={paneSearch}
          posts={postState.posts}
          userDirectory={userDirectory}
          compactMode={compactMode}
          hasMore={postState.hasMore}
          loadingMore={postState.loadingMore}
          onLoadMore={handleLoadMore}
          renderMeta={() => (selectedTeam ? selectedTeam.display_name || selectedTeam.name : null)}
          renderBody={(post, { isVisible }) => {
            const snippet = buildSearchSnippet(post.message, query);
            return isVisible ? renderPostSnippet(post.message, highlightTerms, query, mentionNames) : snippet;
          }}
          onOpenPost={(post, readThreadInDeck) => onOpenPost(post, {
            readThreadInDeck,
            teamName: selectedTeam?.name,
            channelName: searchChannelDirectory[post.channel_id]?.name,
          })}
          postClickAction={postClickAction}
          showImagePreviews={showImagePreviews}
          language={language}
          reversedPostOrder={reversedPostOrder}
          highlightTerms={highlightTerms}
          currentUserId={currentUserId}
        />
      )}
      </div>
    </section>
  );
}

function FavoritesColumn(props: React.ComponentProps<typeof SavedPostsColumn> & { teams: MattermostTeam[] }): React.JSX.Element {
  const favorites = useFavorites()!;
  const text = useAppText();
  const { column, userDirectory, ensureUsers, onOpenPost, compactMode, postClickAction,
    showImagePreviews, language, currentUserId, columnColors } = props;
  const posts = useMemo(() => favorites.entries.flatMap(f => f.post && !props.deletedPostIds.includes(f.id) ? [f.post] : [])
    .sort((a, b) => b.create_at - a.create_at), [favorites.entries, props.deletedPostIds]);
  const unavailable = favorites.entries.filter(f => !f.post);
  const channels = useChannelDirectory(posts, currentUserId);
  const [paused, setPaused] = useState(false);
  const paneHeader = usePaneHeaderSettings(column.id);
  const { showControls } = paneHeader;
  useEffect(() => { void ensureUsers(posts.map(p => p.user_id)).catch(() => undefined); }, [ensureUsers, posts]);

  useEffect(() => {
    if (paused) return;
    return startVisiblePolling(() => favorites.refresh(), FAVORITES_REFRESH_MS, { refreshOnOnline: true });
  }, [favorites.refresh, paused, props.reconnectNonce]);
  const paneSearch = usePaneSearch(posts, userDirectory);

  return <section className={`deck-column deck-column--favorites${props.isFocusedPane ? " deck-column--pane-focused" : ""}`}
    style={getColumnAccentStyle("favorites", columnColors)}>
    <header className="deck-column-header">
      <div className="deck-column-heading"><PaneTitle title={text.addFavorites} {...paneHeader.titleProps} paused={paused}><span className="deck-title-with-icon"><ColumnTypeBadge type="favorites" /><span>{text.addFavorites}</span></span></PaneTitle>
        <p>{i18n.t("deck.favoritesDescription")}</p></div>
      <div className="deck-column-actions">
          <PaneSearchToggle search={paneSearch} icon={<SearchIcon />} />
        <PaneFocusButton active={props.isFocusedPane} onClick={() => props.onToggleFocus(column.id)} />
      </div>
    </header>
      <div className="deck-column-body">
      <PaneSearchField search={paneSearch} icon={<SearchIcon />} closeIcon={<CloseIcon />} />
    {showControls ? (
        <PaneSettingsPopover {...paneHeader.popoverProps} paneName={text.addFavorites}
          quickActions={<CompactPaneQuickActions active={props.isFocusedPane} onFocus={() => props.onToggleFocus(column.id)} paneHeader={paneHeader} search={paneSearch} />} onRemove={() => props.onRemove(column.id)}
          management={<PaneManagementActions paneId={column.id} />}>
          <PaneSettingsGroup section="update" title={i18n.t("deck.paneSettingsUpdate")}>
                <p className="deck-favorites-status" role="status">{favorites.refreshing ? text.loading : i18n.t("deck.favoritesCacheHint")}</p>
            <PaneUpdateControls paused={paused} onPause={() => setPaused(current => !current)}
              onRefresh={() => void favorites.refresh(true)} refreshing={favorites.refreshing} disabled={!favorites.ready} />
          </PaneSettingsGroup>
        </PaneSettingsPopover>
      ) : null}
    {!favorites.ready ? <p>{text.loading}</p> : favorites.entries.length === 0 ? <ColumnEmptyState detail={i18n.t("deck.favoritesEmpty")} /> : null}
    {unavailable.length ? <div className="deck-favorites-unavailable">{unavailable.map(f => <article className="deck-card" key={f.id}>
      <p>{i18n.t("deck.favoritesUnavailable")}</p>
      <button type="button" className="deck-button" onClick={() => void favorites.remove(f.id)}>{i18n.t("deck.favoriteRemove")}</button>
    </article>)}</div> : null}
    {posts.length ? <PostList paneSearch={paneSearch} posts={posts} userDirectory={userDirectory} compactMode={compactMode}
      onOpenPost={(post, readThreadInDeck) => onOpenPost(post, {
        readThreadInDeck,
        teamName: props.teams.find(t => t.id === channels[post.channel_id]?.team_id)?.name,
        // Favorites span channels: always use a permalink rather than the
        // currently open channel's thread route.
        channelName: "",
      })} postClickAction={postClickAction} showImagePreviews={showImagePreviews}
      renderMeta={post => channels[post.channel_id]?.display_name ?? null}
      language={language} currentUserId={currentUserId} reversedPostOrder={props.reversedPostOrder}
      highlightTerms={props.highlightTerms} suppressNewPostNotifications /> : null}
    </div>
  </section>;
}

function SavedPostsColumn({
  column,
  currentUserId,
  userDirectory,
  ensureUsers,
  deletedPostIds,
  pollingIntervalSeconds,
  reconnectNonce,
  onRemove,
  onOpenPost,
  postClickAction,
  compactMode,
  columnColors,
  showImagePreviews,
  language,
  reversedPostOrder,
  highlightTerms,
  isFocusedPane,
  onToggleFocus,
}: {
  column: DeckColumn;
  currentUserId?: string | null;
  userDirectory: Record<string, MattermostUser>;
  ensureUsers: (userIds: string[]) => Promise<void>;
  deletedPostIds: string[];
  pollingIntervalSeconds: number;
  reconnectNonce: number;
  onRemove: (id: string) => void;
  onOpenPost: (post: MattermostPost, target?: OpenPostTarget) => void;
  postClickAction: PostClickAction;
  compactMode: boolean;
  columnColors: ColumnColorSettings;
  showImagePreviews: boolean;
  language: DeckLanguage;
  reversedPostOrder: boolean;
  highlightTerms: PostHighlights;
  isFocusedPane: boolean;
  onToggleFocus: (id: string) => void;
}): React.JSX.Element {
  const text = useAppText();
  const deletedPostIdsRef = useRef(deletedPostIds);
  deletedPostIdsRef.current = deletedPostIds;
  const [postState, setPostState] = useState<PostState>({
    status: "idle",
    posts: [],
    error: null,
    nextPage: 1,
    hasMore: false,
    loadingMore: false,
  });
  const postStateRef = useRef(postState);
  postStateRef.current = postState;
  const loadMoreRequestRef = useRef<object | null>(null);
  const { isRefreshing, startRefresh, finishRefresh } = useRefreshIndicator();
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [paused, setPaused] = useState(false);
  const paneHeader = usePaneHeaderSettings(column.id);
  const { showControls } = paneHeader;
  const [hasCompletedInitialLoad, setHasCompletedInitialLoad] = useState(false);
  const [sectionNode, setSectionNode] = useState<HTMLElement | null>(null);
  const shouldShowLoadingState =
    postState.posts.length === 0 &&
    (postState.status === "idle" || postState.status === "loading") &&
    !hasCompletedInitialLoad;
  const isPaneVisible = useElementVisibility(sectionNode, { rootMargin: "600px 0px", defaultVisible: true });

  const savedPollingIntervalMs = useMemo(
    () => Math.max(getSyncInterval(false, pollingIntervalSeconds, isPaneVisible), SEARCH_SYNC_INTERVAL_FLOOR_MS),
    [isPaneVisible, pollingIntervalSeconds],
  );
  const nativeSavedPosts = useContext(NativeSavedPostsContext);
  const nativeSavedListRevision = React.useSyncExternalStore(nativeSavedPosts?.subscribeList ?? emptySavedListSubscription,
    nativeSavedPosts?.getListRevision ?? emptySavedListRevision);
  const savedRevisionChanged = () => (nativeSavedPosts?.getListRevision() ?? 0) !== nativeSavedListRevision;

  useColumnPolling(
    async (isCancelled) => {
      loadMoreRequestRef.current = null;
      const refreshNextPage = postStateRef.current.nextPage;
      const refreshLimit = getLoadedPostRefreshLimit(
        refreshNextPage,
        POSTS_PAGE_SIZE,
        POSTS_MAX_BUFFER,
      );
      setPostState((current) => reuseUnchangedPostState(current, {
        ...current,
        status: current.posts.length > 0 ? current.status : "loading",
        error: null,
        loadingMore: false,
      }));
      try {
        const latestPosts = await getFlaggedPosts(0, refreshLimit, nativeSavedListRevision);
        if (isCancelled() || savedRevisionChanged()) {
          return;
        }
        ensureUsers(latestPosts.map((post) => post.user_id));
        const posts = replacePolledPostWindow(latestPosts, [], {
          maxPosts: POSTS_MAX_BUFFER,
          deletedPostIds: new Set(deletedPostIdsRef.current),
        });
        setPostState((current) => reuseUnchangedPostState(current, {
          status: "ready",
          posts,
          error: null,
          nextPage: refreshNextPage,
          hasMore: latestPosts.length === refreshLimit && posts.length < POSTS_MAX_BUFFER,
          loadingMore: false,
        }));
        setHasCompletedInitialLoad(true);
        finishRefresh();
      } catch (error) {
        if (isCancelled() || savedRevisionChanged()) {
          return;
        }
        setPostState((current) => isTransientMattermostFailure(error) && current.posts.length > 0
          ? { ...current, status: "ready", error: null, loadingMore: false }
          : {
              status: "error",
              posts: [],
              error: getLocalizedApiErrorMessage(error, text.failedToLoadSavedPosts),
              nextPage: 1,
              hasMore: false,
              loadingMore: false,
            });
        setHasCompletedInitialLoad(true);
        finishRefresh();
      }
    },
    savedPollingIntervalMs,
    {
      paused,
      dependencies: [
        ensureUsers,
        finishRefresh,
        paused,
        reconnectNonce,
        refreshNonce,
        nativeSavedPosts,
        nativeSavedListRevision,
      ],
    },
  );

  useEffect(() => {
    if (deletedPostIds.length === 0) {
      return;
    }
    const deletedPostIdSet = new Set(deletedPostIds);
    setPostState((current) => {
      const posts = current.posts.filter((post) => !deletedPostIdSet.has(post.id));
      return posts.length === current.posts.length ? current : { ...current, posts };
    });
  }, [deletedPostIds]);

  const handleLoadMore = async () => {
    if (postState.loadingMore || !postState.hasMore) {
      return;
    }

    const requestToken = {};
    const requestPage = postState.nextPage;
    loadMoreRequestRef.current = requestToken;
    setPostState((current) => ({ ...current, loadingMore: true, error: null }));
    try {
      const [posts] = await Promise.all([
        getFlaggedPosts(requestPage, POSTS_PAGE_SIZE, nativeSavedListRevision),
        new Promise((resolve) => window.setTimeout(resolve, MIN_LOAD_MORE_MS)),
      ]);
      if (loadMoreRequestRef.current !== requestToken || savedRevisionChanged()) {
        return;
      }
      ensureUsers(posts.map((post) => post.user_id));
      setPostState((current) => {
        if (current.nextPage !== requestPage) {
          return current;
        }
        const merged = appendPostPage(
          current.posts,
          posts.filter((post) => !deletedPostIdsRef.current.includes(post.id)),
          POSTS_PAGE_SIZE,
          POSTS_MAX_BUFFER,
        );
        return {
          status: "ready",
          posts: merged.posts,
          error: null,
          nextPage: current.nextPage + 1,
          hasMore: merged.hasMore,
          loadingMore: false,
        };
      });
    } catch (error) {
      if (loadMoreRequestRef.current !== requestToken || savedRevisionChanged()) {
        return;
      }
      setPostState((current) => ({
        ...current,
        status: "error",
        error: getLocalizedApiErrorMessage(error, text.failedToLoadSavedPosts),
        loadingMore: false,
      }));
    }
  };

  const paneSearch = usePaneSearch(postState.posts, userDirectory);

  return (
    <section
      ref={setSectionNode}
      className={`deck-column deck-column--saved${isFocusedPane ? " deck-column--pane-focused" : ""}`}
      style={getColumnAccentStyle(column.type, columnColors)}
    >
      <header className="deck-column-header">
        <div className="deck-column-heading">
          <PaneTitle title={text.addSaved} {...paneHeader.titleProps} paused={paused}><span className="deck-title-with-icon"><ColumnTypeBadge type="saved" /><span>{text.addSaved}</span></span></PaneTitle>
          <p>{text.flaggedPosts}</p>
        </div>
        <div className="deck-column-actions">
          <PaneSearchToggle search={paneSearch} icon={<SearchIcon />} />
          <PaneFocusButton active={isFocusedPane} onClick={() => onToggleFocus(column.id)} />
        </div>
      </header>
      <div className="deck-column-body">
      <PaneSearchField search={paneSearch} icon={<SearchIcon />} closeIcon={<CloseIcon />} />
      {showControls ? (
        <PaneSettingsPopover {...paneHeader.popoverProps} paneName={text.addSaved}
          quickActions={<CompactPaneQuickActions active={isFocusedPane} onFocus={() => onToggleFocus(column.id)} paneHeader={paneHeader} search={paneSearch} />} onRemove={() => onRemove(column.id)}
          management={<PaneManagementActions paneId={column.id} />}>
          <PaneSettingsGroup section="update" title={i18n.t("deck.paneSettingsUpdate")}>
            <PaneUpdateControls paused={paused} onPause={() => setPaused(current => !current)}
              onRefresh={() => { startRefresh(); setRefreshNonce(current => current + 1); }} refreshing={isRefreshing} />
          </PaneSettingsGroup>
        </PaneSettingsPopover>
      ) : null}
      {postState.status === "error" ? (
        <PaneErrorState
          title={text.failedToLoadSavedPosts}
          error={postState.error ?? text.unknownError}
          onRetry={() => {
            setPaused(false);
            startRefresh();
            setRefreshNonce((current) => current + 1);
          }}
        />
      ) : shouldShowLoadingState ? (
        <ColumnLoadingState
          feed title={text.loadingSavedPosts}
          detail={text.loadingSavedPostsDesc}
        />
      ) : postState.posts.length === 0 ? (
        <ColumnEmptyState title={text.noSavedPosts} detail={text.noSavedPostsDesc} />
      ) : (
        <PostList paneSearch={paneSearch}
          posts={postState.posts}
          userDirectory={userDirectory}
          compactMode={compactMode}
          hasMore={postState.hasMore}
          loadingMore={postState.loadingMore}
          onLoadMore={handleLoadMore}
          onOpenPost={(post, readThreadInDeck) => onOpenPost(post, { readThreadInDeck, resolveOwningTeam: true })}
          postClickAction={postClickAction}
          showImagePreviews={showImagePreviews}
          language={language}
          reversedPostOrder={reversedPostOrder}
          highlightTerms={highlightTerms}
          currentUserId={currentUserId}
        />
      )}
      </div>
    </section>
  );
}

function DiagnosticsColumn({
  column,
  wsStatus,
  syncLogStore,
  apiHealth,
  realtimeEnabled,
  realtimeAuthFailed,
  connectionNotice,
  onRetryConnection,
  onRemove,
  onOpenSettings,
  columnColors,
  language = "ja",
  isFocusedPane,
  onToggleFocus,
}: {
  column: DeckColumn;
  wsStatus: WebSocketStatus;
  syncLogStore: SyncLogStore;
  apiHealth: ApiHealth;
  realtimeEnabled: boolean;
  realtimeAuthFailed: boolean;
  connectionNotice: DeckConnectionNotice | null;
  onRetryConnection: () => void;
  onRemove: (id: string) => void;
  onOpenSettings: () => void;
  columnColors: ColumnColorSettings;
  language?: DeckLanguage;
  isFocusedPane: boolean;
  onToggleFocus: (id: string) => void;
}): React.JSX.Element {
  const [sectionNode, setSectionNode] = useState<HTMLElement | null>(null);
  const isVisible = useElementVisibility(sectionNode, { defaultVisible: false });
  const [showPerformance, setShowPerformance] = useState(false);
  const runtimeMetrics = useRuntimePerformanceSnapshot(isVisible && showPerformance);
  const text = useAppText();
  const paneHeader = usePaneHeaderSettings(column.id);
  const { showControls, setShowControls } = paneHeader;
  const syncLogs = useSyncLogs(syncLogStore);
  const lastPostSyncSuccessAt = React.useSyncExternalStore(subscribePostSyncSuccess, lastPostSyncSuccess, lastPostSyncSuccess);
  const diagnosticsLogs = useMemo(() => buildDiagnosticsLogEntries(syncLogs), [syncLogs]);
  useEffect(() => {
    if (isFocusedPane) {
      setShowControls(false);
    }
  }, [isFocusedPane]);

  return (
    <section ref={setSectionNode} className={`deck-column deck-column--diagnostics${isFocusedPane ? " deck-column--pane-focused" : ""}`} style={getColumnAccentStyle(column.type, columnColors)}>
      <header className="deck-column-header">
        <div className="deck-column-heading">
          <PaneTitle title={text.diagnosticsTitle} {...paneHeader.titleProps}><span className="deck-title-with-icon"><ColumnTypeBadge type="diagnostics" /><span>{text.diagnosticsTitle}</span></span></PaneTitle>
          <p>{text.diagnosticsDesc}</p>
        </div>
        <div className="deck-column-actions">
          <PaneFocusButton active={isFocusedPane} onClick={() => onToggleFocus(column.id)} />
        </div>
      </header>
      <div className="deck-column-body">
      {showControls ? (
        <PaneSettingsPopover {...paneHeader.popoverProps} paneName={text.diagnosticsTitle}
          quickActions={<CompactPaneQuickActions active={isFocusedPane} onFocus={() => onToggleFocus(column.id)} paneHeader={paneHeader} />} onRemove={() => onRemove(column.id)}
          management={<>
          <button type="button" className="deck-button deck-button--secondary deck-pane-refresh" aria-label={text.settingsButton} data-deck-tooltip={text.settingsButton} onClick={onOpenSettings}>
            <SettingsIcon />{text.settingsButton}
          </button>
            <PaneManagementActions paneId={column.id} />
          </>}>
        </PaneSettingsPopover>
      ) : null}
      <DiagnosticsPaneBody apiHealth={apiHealth} wsStatus={wsStatus}
        realtimeEnabled={realtimeEnabled} realtimeAuthFailed={realtimeAuthFailed}
        runtimeMetrics={runtimeMetrics} logs={diagnosticsLogs} recentFailureLogs={syncLogs} language={language}
        connectionNotice={connectionNotice} canRetryConnection={canRetryDeckConnectionNotice(connectionNotice)}
        onRetryConnection={onRetryConnection} lastPostSyncSuccessAt={lastPostSyncSuccessAt}
        onPerformanceToggle={setShowPerformance} />
      </div>
    </section>
  );
}

export function App({ routeKey, shadowRoot }: AppProps): React.JSX.Element {
  const railTooltip = usePointerTooltip({ root: shadowRoot, placement: "side" });
  const renderStartedAt = window.performance.now();
  useLayoutEffect(() => {
    // Keep diagnostics bounded without enabling React's full-subtree Profiler
    // mode. React's development Profiler writes User Timing measures whose
    // structured details remain retained until navigation or clearMeasures().
    recordRenderCommit(window.performance.now() - renderStartedAt);
  });

  useEffect(() => {
    debugLog("app.mount", { routeKey, path: window.location.pathname });
    return () => {
      debugLog("app.unmount", { routeKey, path: window.location.pathname });
    };
  }, []);

  useEffect(() => {
    debugLog("app.routeKey", { routeKey, path: window.location.pathname });
  }, [routeKey]);

  const currentRouteKey = useCurrentRouteKey(routeKey);
  useEffect(() => {
    debugLog("app.currentRouteKey", { routeKey: currentRouteKey, path: window.location.pathname });
  }, [currentRouteKey]);

  const currentRoute = useMemo(() => readDeckCurrentRoute(), [currentRouteKey]);
  const [reconnectNonce, setReconnectNonce] = useState(0);
  const [realtimeReadMarkers, setRealtimeReadMarkers] = useState<MentionReadMarkers>({
    channelLastViewedAt: {},
    threadLastViewedAt: {},
  });
  const [stateRefreshNonce, setStateRefreshNonce] = useState(0);
  const [mentionReconcileNonce, setMentionReconcileNonce] = useState(0);
  const [mentionMetadataNonce, setMentionMetadataNonce] = useState(0);
  const [postedEvents, setPostedEvents] = useState<PostedEvent[]>([]);
  const [deletedPostIds, setDeletedPostIds] = useState<string[]>([]);
  const deletedPostIdsRef = useRef<Set<string>>(new Set());
  const implicitMentionReconcilePostIdsRef = useRef<Set<string>>(new Set());
  const realtimeMentionScopeRef = useRef<{
    hasAllMentionsColumn: boolean;
    hasAnyMentionsColumn: boolean;
    teamIds: Set<string>;
  }>({
    hasAllMentionsColumn: false,
    hasAnyMentionsColumn: false,
    teamIds: new Set(),
  });
  const [realtimeAuthError, setRealtimeAuthError] = useState<string | null>(null);
  const mentionReconcileTimerRef = useRef<number | null>(null);
  const mentionReconcileStartedAtRef = useRef<number | null>(null);
  const mentionReconcileLastRunAtRef = useRef<number | null>(null);
  const [drawerOpen, setDrawerOpen] = useStoredBoolean(DRAWER_OPEN_STORAGE_KEY, true);
  const [contentMounted, setContentMounted] = useState(true);
  const unmountTimerRef = useRef<number | null>(null);
  const [storageFailure, setStorageFailure] = useState(false);
  useLayoutEffect(() => {
    const failed = () => setStorageFailure(true);
    window.addEventListener(STORAGE_ERROR_EVENT, failed);
    return () => window.removeEventListener(STORAGE_ERROR_EVENT, failed);
  }, []);
  const storedDeckSettings = useDeckSettingsState();
  const activeLanguage = useResolvedLanguage(storedDeckSettings.language);
  const deckSettings = { ...storedDeckSettings, language: activeLanguage };
  const isMattermostPostStyle = deckSettings.postDisplayStyle === "mattermost";
  const isCompactPostStyle = deckSettings.postDisplayStyle === "compact";
  const { postAvatarMattermost, postAvatarStandard, postAvatarCompact } = deckSettings;
  const postAvatars = useMemo(() => ({ postAvatarMattermost, postAvatarStandard, postAvatarCompact }),
    [postAvatarMattermost, postAvatarStandard, postAvatarCompact]);
  const displayPostsNewestAtBottom = isMattermostPostStyle || deckSettings.reversedPostOrder;
  const initialDeckLanguageRef = useRef(deckSettings.language);
  const text = useAppText();
  useEffect(() => { void i18n.changeLanguage(deckSettings.language); }, [deckSettings.language]);
  const activeWebSocketScope = normaliseServerUrl(getMattermostUrl("/"));
  const effectiveRealtimeEnabled = Boolean(deckSettings.wsPat.trim() &&
    deckSettings.wsPatServerUrl === activeWebSocketScope && !realtimeAuthError);
  const { state, connectionNotice, retryConnection } = useDeckState(currentRouteKey, stateRefreshNonce, effectiveRealtimeEnabled, deckSettings.pollingIntervalSeconds);
  const { highlightKeywords, highlightOwnMentions, highlightBroadcastMentions } = deckSettings;
  const displayHighlightTerms = useMemo(
    () => resolvePostHighlights(highlightKeywords, state.username, { highlightOwnMentions, highlightBroadcastMentions }),
    [highlightKeywords, state.username, highlightOwnMentions, highlightBroadcastMentions],
  );
  const postClockValue = usePostClockValue(
    deckSettings.language,
    deckSettings.postClockPreference === "mattermost" ? state.postClockHour12 : deckSettings.postClockPreference === "12h",
    deckSettings.postTimeZonePreference === "mattermost" ? state.postClockTimeZone : deckSettings.postTimeZonePreference,
  );
  const nameFormat = resolveTeammateNameFormat(deckSettings.teammateNamePreference, state.mattermostNameSettings);
  const { directory: userDirectory, ensureUsers, updateUsers } = useUserDirectory(getMattermostUrl("/"), state.currentUser, mentionMetadataNonce);
  const mentionNames = useMemo(() => buildPostMentionNames(userDirectory, nameFormat, state.currentUser), [userDirectory, nameFormat, state.currentUser]);
  const updateUsersRef = useRef(updateUsers);
  useLayoutEffect(() => { updateUsersRef.current = updateUsers; }, [updateUsers]);
  const cacheServerScope = getMattermostUrl("/");
  const savedUserId = state.sessionExpired ? null : state.userId;
  const savedConnectionGeneration = getMattermostConnectionGeneration();
  const mentionNamesRef = useRef(mentionNames);
  useLayoutEffect(() => { mentionNamesRef.current = mentionNames; }, [mentionNames]);
  const mentionLookup = useMemo(() => savedUserId ? createPostMentionLookup({
    known: name => mentionNamesRef.current?.has(name) ?? false,
    fetchUsers: getUsersByUsernames,
    publish: updateUsers,
    current: () => savedConnectionGeneration === getMattermostConnectionGeneration(),
  }) : null, [savedUserId, savedConnectionGeneration, updateUsers]);
  useLayoutEffect(() => () => mentionLookup?.reset(), [mentionLookup]);
  const nativeSavedPosts = useMemo(() => savedUserId ? createNativeSavedPosts({
    current: () => savedConnectionGeneration === getMattermostConnectionGeneration(),
    read: () => getOwnSavedPostIds(savedUserId, savedConnectionGeneration),
    write: (postId, saved) => setOwnSavedPost(postId, savedUserId, savedConnectionGeneration, saved),
  }) : null, [cacheServerScope, savedUserId, savedConnectionGeneration]);
  const arrivalTrackingEnabled = deckSettings.loaded && deckSettings.showPaneArrivals && state.status === "ready" && !state.sessionExpired;
  const arrivalRegistry = useMemo(() => arrivalTrackingEnabled ? createPaneArrivals() : null,
    [arrivalTrackingEnabled, cacheServerScope, deckSettings.activeProfileId, state.userId]);
  const arrivalPanes = React.useSyncExternalStore(
    arrivalRegistry?.subscribe ?? emptyArrivalSubscription,
    arrivalRegistry?.snapshot ?? emptyArrivalSnapshot,
    emptyArrivalSnapshot,
  );
  useLayoutEffect(() => {
    if (state.status === "ready" && state.userId) bindBodyCacheIdentity({ serverScope: cacheServerScope, userId: state.userId });
  }, [cacheServerScope, state.status, state.userId]);
  useEffect(() => subscribeBodyCacheClears(change => {
    if (state.userId && bodyCacheScopeMatches(change, { serverScope: cacheServerScope, userId: state.userId })) {
      invalidateBodyResponseCaches();
      setPostedEvents([]);
    }
  }), [cacheServerScope, state.userId]);
  // Enforce the disabled setting for this connected account. The options save
  // also removes existing persistent snapshots globally, even without a Deck.
  useEffect(() => {
    if (!deckSettings.loaded || deckSettings.persistMentionCache || state.status !== "ready" || !state.userId) return;
    void clearPersistedMentionCache({ serverScope: cacheServerScope, userId: state.userId });
  }, [deckSettings.loaded, deckSettings.persistMentionCache, cacheServerScope, state.status, state.userId]);
  useEffect(() => {
    setRealtimeReadMarkers({
      channelLastViewedAt: {},
      threadLastViewedAt: {},
    });
  }, [state.userId]);
  useEffect(() => {
    if (state.currentUser?.collapsed_reply_threads !== true) {
      setRealtimeReadMarkers((current) => ({
        ...current,
        threadLastViewedAt: {},
      }));
    }
  }, [state.userId, state.currentUser?.collapsed_reply_threads]);
  const [mentionsLastReadAt, setMentionsLastReadAt] = useMentionsLastReadAt();
  const postStyleNotice = usePostStyleNotice();
  const initialLayout = useInitialLayout(cacheServerScope, state.userId, state.status === "ready", state.currentTeamId, state.currentChannelId);
  const [columns, addColumn, removeColumn, updateColumn, moveColumnInOrder, replaceColumns, reorderColumn, refreshLayout, restoreLayout] = useDeckLayout(initialLayout.layoutKey, initialLayout.failed, initialLayout.waitingForChannel);
  const hasMentions = Boolean(columns?.some(column => column.type === "mentions"));
  const deletionReviewPrefix = state.userId && !state.sessionExpired ? reviewPrefix(cacheServerScope, state.userId) : null;
  const handledReviewDeletions = useMemo(() => new Set<string>(), [deletionReviewPrefix]);
  useEffect(() => {
    if (!hasMentions || !deletionReviewPrefix) return;
    // The global delete events are already bounded. Submit an ID only once
    // per buffer, not once per pane and not once per content render.
    const activeIds = new Set(deletedPostIds);
    for (const id of handledReviewDeletions) if (!activeIds.has(id)) handledReviewDeletions.delete(id);
    const unseen = deletedPostIds.filter(id => !handledReviewDeletions.has(id));
    if (!unseen.length) return;
    for (const id of unseen) handledReviewDeletions.add(id);
    void recordKnownReviewDeletions(deletionReviewPrefix, unseen).catch(() => {
      for (const id of unseen) handledReviewDeletions.delete(id);
    });
  }, [hasMentions, deletionReviewPrefix, handledReviewDeletions, deletedPostIds]);
  const mergedWatchChannelIds = useMemo(() => new Set((columns ?? []).flatMap(column =>
    column.type === "mergedWatch" ? normaliseMergedWatchChannels(column.channelIds) : [])), [columns]);
  // A temporary preference belongs to the signed-in account and active layout profile in this tab.
  // It survives ordinary feed readiness changes; a sign-out or account/profile change drops it.
  const arrivalMuteStore = useMemo(() => createPaneArrivalMuteStore(),
    [cacheServerScope, state.userId, state.sessionExpired, deckSettings.activeProfileId]);
  const arrivalMuteTargets = useMemo(() => getPaneArrivalMuteTargets(columns ?? []), [columns]);
  const arrivalMuteContext = useMemo(() => ({ store: arrivalMuteStore, targets: arrivalMuteTargets }),
    [arrivalMuteStore, arrivalMuteTargets]);
  useLayoutEffect(() => {
    const stop = arrivalMuteStore.start();
    const doc = shadowRoot?.ownerDocument ?? document;
    const view = doc.defaultView;
    doc.addEventListener("visibilitychange", arrivalMuteStore.refresh);
    view?.addEventListener("pageshow", arrivalMuteStore.refresh);
    view?.addEventListener("focus", arrivalMuteStore.refresh);
    return () => {
      doc.removeEventListener("visibilitychange", arrivalMuteStore.refresh);
      view?.removeEventListener("pageshow", arrivalMuteStore.refresh);
      view?.removeEventListener("focus", arrivalMuteStore.refresh);
      stop();
    };
  }, [arrivalMuteStore, shadowRoot]);
  useLayoutEffect(() => {
    if (columns !== null) arrivalMuteStore.retain(arrivalMuteTargets);
  }, [arrivalMuteStore, arrivalMuteTargets, columns]);
  const mentionFeedOwnersRef = useRef(new Map<string, string>());
  mentionFeedOwnersRef.current = reconcileMentionFeedOwners(mentionFeedOwnersRef.current, columns ?? [], getMattermostUrl("/"), state.userId);
  const [layoutMode, setLayoutMode] = useState<"row" | "twoRows">("row");
  const [layoutDimensionsReady, setLayoutDimensionsReady] = useState(false);
  const [rowSplit, setRowSplit] = useState(50);
  const [rowHeights, setRowHeights] = useState<Array<number | null>>([]);
  const layoutModeKey = deckLayoutModeKey(initialLayout.layoutKey ?? STORAGE_KEY);
  const rowSplitKey = initialLayout.layoutKey && initialLayout.layoutKey !== STORAGE_KEY ? `${initialLayout.layoutKey}:rowSplit` : "mattermostDeck.rowSplit.v1";
  const rowHeightKey = initialLayout.layoutKey && initialLayout.layoutKey !== STORAGE_KEY ? `${initialLayout.layoutKey}:rowHeights` : "mattermostDeck.rowHeights.v1";
  const paneWidthPreferences = usePaneWidthPreferences(initialLayout.layoutKey);
  const autoFitPaneWidths = paneWidthPreferences.automatic;
  const layoutModeReady = layoutDimensionsReady && paneWidthPreferences.ready;
  useEffect(() => {
    let cancelled = false;
    setLayoutDimensionsReady(false);
    if (!initialLayout.layoutKey) return () => { cancelled = true; };
    void persistUiSetting(Promise.all([loadStoredJson(layoutModeKey, "row"), loadStoredJson(rowSplitKey, 50), loadStoredJson<unknown>(rowHeightKey, [])]).then(([mode, split, heights]) => {
      if (!cancelled) {
        setLayoutMode(mode === "twoRows" ? "twoRows" : "row");
        setRowSplit(normaliseRowSplit(split));
        setRowHeights(normaliseDeckRowHeights(heights));
        setLayoutDimensionsReady(true);
      }
    }));
    return () => { cancelled = true; };
  }, [initialLayout.layoutKey, layoutModeKey, rowSplitKey, rowHeightKey]);
  useEffect(() => {
    if (layoutModeReady && layoutMode === "twoRows" && columns) {
      const initialized = columns.some(column => column.row === undefined) ? initialisePaneRows(columns) : columns;
      // Keep the parked row address while a full-height pane is configured.
      const next = initialized.some(column => column.fullHeight) ? initialized : compactExtraPaneRows(initialized);
      if (next !== columns) replaceColumns(next);
    }
  }, [layoutModeReady, layoutMode, columns, replaceColumns]);
  const moveColumn = (id: string, direction: "left" | "right") => {
    if (layoutMode === "row") { moveColumnInOrder(id, direction); return; }
    const source = columns?.find(column => column.id === id);
    if (!source || id === fullHeightPaneId) return;
    const siblings = (columns ?? []).filter(column => column.row === source.row && column.id !== fullHeightPaneId);
    const neighbor = siblings[siblings.indexOf(source) + (direction === "left" ? -1 : 1)];
    if (neighbor && columns) replaceColumns(orderWithoutFullHeightPane(columns, fullHeightPaneId,
      (panes, options) => movePaneRelative(panes, id, neighbor.id, direction === "right", source.row, options)));
  };
  const changeLayoutMode = (mode: "row" | "twoRows") => {
    if (!initialLayout.layoutKey) return;
    setLayoutMode(mode);
    void persistUiSetting(saveDeckLayoutMode(initialLayout.layoutKey, mode));
  };
  const savePaneWidthMode = async (enabled: boolean, locks: "keep" | "reset") => {
    await paneWidthPreferences.commit({ operation: "set", automatic: enabled, locks });
    if (locks === "reset") await persistUiSetting(refreshLayout());
  };
  const pendingPaneWidthMode = useRef<{ layoutKey: string | null; automatic: boolean } | null>(null);
  const changeAutoFitPaneWidths = (enabled: boolean, locks: "keep" | "reset" = "keep") => {
    autoWidthTrial.stop(false);
    const request = { layoutKey: initialLayout.layoutKey, automatic: enabled };
    pendingPaneWidthMode.current = request;
    void persistUiSetting(savePaneWidthMode(enabled, locks).finally(() => {
      if (pendingPaneWidthMode.current === request) pendingPaneWidthMode.current = null;
    }));
  };
  const changeRowSplit = (value: number) => {
    const next = normaliseRowSplit(value);
    setRowSplit(next);
    void persistUiSetting(saveStoredJson(rowSplitKey, next));
  };
  const changeRowHeights = (value: unknown) => {
    const next = normaliseDeckRowHeights(value);
    setRowHeights(next);
    void persistUiSetting(saveStoredJson(rowHeightKey, next));
  };
  const resizeIndividualRow = (measured: number[], index: number, value: number | null) => {
    if (value === null && rowHeights[index] == null) return;
    const next = rowHeights.length ? [...rowHeights] : measured;
    next[index] = value;
    changeRowHeights(next);
  };
  const handleFitPaneWidths = () => {
    const viewport = scrollWrapRef.current;
    if (!viewport || !columns?.length || focusedColumnId || autoFitPaneWidths) return;
    const px = (value: string) => Number.parseFloat(value) || 0;
    const viewportStyle = getComputedStyle(viewport);
    const viewportWidth = viewport.clientWidth - px(viewportStyle.paddingLeft) - px(viewportStyle.paddingRight);
    const rowFor = (column: DeckColumn, index: number) => layoutMode === "row" ? 0 : paneRow(column, index, columns.length);
    const counts = new Map<number, number>();
    columns.forEach((column, index) => {
      if (column.id === fullHeightPaneId) return;
      const row = rowFor(column, index);
      counts.set(row, (counts.get(row) ?? 0) + 1);
    });
    const widths = new Map<number, number>();
    for (const [index, count] of counts) {
      const row = paneRows.current[index];
      if (!row) continue;
      const style = getComputedStyle(row);
      const tail = row.querySelector(".deck-column-tail")?.getBoundingClientRect().width ?? 0;
      const availableWidth = (layoutMode === "row" ? viewportWidth : row.clientWidth) - px(style.paddingLeft) - px(style.paddingRight);
      if (availableWidth <= 0) continue;
      const gutters = px(style.columnGap) * (tail ? count : count - 1);
      widths.set(index, normalisePreferredColumnWidth(Math.floor((availableWidth - tail - gutters) / count)));
    }
    if (widths.size) replaceColumns(columns.map((column, index) => {
      const width = widths.get(rowFor(column, index));
      return column.id === fullHeightPaneId || width == null || width === column.width ? column : { ...column, width };
    }));
  };

  const renderLayoutModeControls = (launcher: "views" | "actions") => {
    const widthHintId = "deck-pane-width-hint-" + launcher;
    const canChangePaneWidthMode = layoutModeReady && !!columns?.length && !focusedColumnId;
    return <>
      <div className="deck-layout-mode" role="group" aria-label={i18n.t("deck.layoutMode")}>
        {(["row", "twoRows"] as const).map(mode => <button key={mode} type="button"
          className="deck-add-item" disabled={!layoutModeReady} aria-pressed={layoutMode === mode}
          onClick={() => changeLayoutMode(mode)}><ViewMenuIcon kind={mode === "row" ? "row" : "stack"} /><span>{i18n.t(mode === "row" ? "deck.layoutRow" : "deck.layoutTwoRows")}</span></button>)}
      </div>
      <button type="button" className="deck-add-item deck-layout-action" data-view-pane-reorder="" disabled={!reorderEntry.enabled}
        onClick={() => reorderEntry.start(undefined, launcher)}>
        <PaneReorderGripIcon /><span>{i18n.t("deck.paneReorder")}</span>
      </button>
      <div className="deck-view-section">
        <div className="deck-view-section-title">{i18n.t("deck.paneWidth")}</div>
        <div className="deck-pane-width-modes" role="group" aria-label={i18n.t("deck.paneWidth")} aria-describedby={widthHintId}>
          {(["auto", "manual"] as const).map(mode => {
            const selected = paneWidthsAreAutomatic === (mode === "auto");
            return <button key={mode} type="button" className="deck-add-item" data-pane-width-mode={mode}
              disabled={!canChangePaneWidthMode} aria-pressed={selected}
              onClick={() => {
                const enableAuto = mode === "auto";
                if (previewAutoWidth) {
                  if (!enableAuto) autoWidthTrial.stop();
                  return;
                }
                // A second click is a new choice even before the first write
                // appears in storage/React. Clicking the same choice still
                // must not reset width locks.
                const pending = pendingPaneWidthMode.current;
                const latest = pending?.layoutKey === initialLayout.layoutKey ? pending.automatic : autoFitPaneWidths;
                if (enableAuto === latest) return;
                changeAutoFitPaneWidths(enableAuto, enableAuto ? "reset" : "keep");
              }}>
              <ViewMenuIcon kind={mode === "auto" ? "width" : "manualWidth"} />
              <span>{i18n.t(mode === "auto" ? "deck.autoFitPaneWidths" : "deck.paneWidthManual")}</span>
            </button>;
          })}
        </div>
        <p id={widthHintId} className="deck-pane-width-hint">
          {i18n.t(paneWidthsAreAutomatic ? "deck.autoFitPaneWidthsHint" : "deck.paneWidthManualHint")}
        </p>
        {!paneWidthsAreAutomatic && <>
          <button type="button" className="deck-add-item deck-layout-action deck-fit-pane-widths" disabled={!canChangePaneWidthMode}
            data-deck-tooltip={i18n.t("deck.fitPaneWidthsHint")} aria-description={i18n.t("deck.fitPaneWidthsHint")}
            onClick={handleFitPaneWidths}><ViewMenuIcon kind="width" /><span>{i18n.t("deck.fitPaneWidths")}</span></button>
          <button type="button" className="deck-add-item deck-layout-action deck-reset-pane-widths"
            disabled={!layoutModeReady || !columns?.some(column => column.width !== undefined)}
            data-deck-tooltip={i18n.t("deck.resetPaneWidthsHint")} aria-description={i18n.t("deck.resetPaneWidthsHint")}
            onClick={() => replaceColumns((columns ?? []).map(column => column.width === undefined ? column : { ...column, width: undefined }))}>
            <ViewMenuIcon kind="reset" /><span>{i18n.t("deck.resetPaneWidths")}</span>
          </button>
        </>}
      </div>
      {layoutMode === "twoRows" && <div className="deck-view-section">
        <div className="deck-view-section-title">{i18n.t("deck.rowAdjustments")}</div>
        <button type="button" className="deck-add-item deck-layout-action deck-balance-rows" disabled={!columns?.length || !layoutModeReady}
          data-deck-tooltip={i18n.t("deck.balanceRowsHint")} aria-description={i18n.t("deck.balanceRowsHint")}
          onClick={() => replaceColumns(orderWithoutFullHeightPane(columns ?? [], fullHeightPaneId, balancePaneRows))}><ViewMenuIcon kind="stack" /><span>{i18n.t("deck.balanceRows")}</span></button>
        <button type="button" className="deck-add-item deck-layout-action deck-reset-row-heights"
          data-deck-tooltip={i18n.t("deck.resetRowHeightsHint")} aria-description={i18n.t("deck.resetRowHeightsHint")}
          disabled={!layoutModeReady || (rowSplit === 50 && !rowHeights.length)}
          onClick={() => { changeRowSplit(50); changeRowHeights([]); }}><ViewMenuIcon kind="height" /><span>{i18n.t("deck.resetRowHeights")}</span></button>
      </div>}
    </>;
  };

  realtimeMentionScopeRef.current = {
    hasAllMentionsColumn: (columns ?? []).some(
      (column) => column.type === "mentions" && !column.teamId,
    ),
    hasAnyMentionsColumn: (columns ?? []).some(
      (column) => column.type === "mentions",
    ),
    teamIds: new Set(
      (columns ?? [])
        .filter((column) => column.type === "mentions" && column.teamId)
        .map((column) => column.teamId as string),
    ),
  };
  const [recentTargets, rememberRecentTarget] = useRecentTargets();
  const [savedViews, saveView, removeView, getView] = useSavedViews();
  const [saveViewDraft, setSaveViewDraft] = useState<string | null>(null);
  const saveViewDialogRef = useRef<HTMLDialogElement>(null);
  const saveViewTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [pendingViewRemoval, setPendingViewRemoval] = useState<{ id: string; name: string } | null>(null);
  const removeViewDialogRef = useRef<HTMLDialogElement>(null);
  const removeViewTriggerRef = useRef<HTMLButtonElement | null>(null);
  const removeViewDialogOpen = pendingViewRemoval !== null;
  useDeckAreaDialog(removeViewDialogOpen, removeViewDialogRef, () => setPendingViewRemoval(null));
  useLayoutEffect(() => {
    const dialog = removeViewDialogRef.current;
    if (removeViewDialogOpen && dialog && !dialog.open) dialog.showModal();
  }, [removeViewDialogOpen]);
  const saveViewDialogOpen = saveViewDraft !== null;
  useDeckAreaDialog(saveViewDialogOpen, saveViewDialogRef, () => setSaveViewDraft(null));
  useLayoutEffect(() => {
    const dialog = saveViewDialogRef.current;
    if (saveViewDialogOpen && dialog && !dialog.open) dialog.showModal();
  }, [saveViewDialogOpen]);

  const automaticThreadLayoutEnabled = (
    deckSettings.loaded &&
    deckSettings.autoAdjustThreadLayout
  );
  // Keep measuring Mattermost chrome and the native RHS even when automatic
  // pane adjustment is off: manual widths still need the center safety limit.
  const hostLayout = useMattermostHostLayout(true);
  const [threadLayoutOverride, setThreadLayoutOverride] = useState(false);
  const [
    railWidth,
    setRailWidth,
    persistRailWidth,
    threadLayoutMode,
    requestedRailWidth,
    maximumInteractiveRailWidth,
  ] = useRailWidth(
    drawerOpen,
    deckSettings.preferredRailWidth,
    hostLayout,
    threadLayoutOverride || !automaticThreadLayoutEnabled,
  );
  const autoCollapsed = (
    drawerOpen &&
    threadLayoutMode === "collapsed"
  );
  const effectiveDrawerOpen = drawerOpen && !autoCollapsed;
  const threadLayoutConstrained = (
    hostLayout.rightSidebarWidth > 0 &&
    threadLayoutMode !== "normal" &&
    !threadLayoutOverride
  );
  // Keep the resize handle available while the open Deck is temporarily
  // compacted for Mattermost's right pane. A real drag switches to a manual
  // override; an automatically collapsed Deck remains closed until the user
  // explicitly opens it with the drawer toggle.
  const canResizeRail = effectiveDrawerOpen;
  const [threadLayoutAnnouncement, setThreadLayoutAnnouncement] = useState("");
  const previousThreadLayoutModeRef = useRef<ResponsiveRailMode>("normal");
  const [isResizing, setIsResizing] = useState(false);
  useLayoutEffect(() => {
    if (!isResizing) return;
    setCompactWidthChange("rail", true);
    const release = pausePostDisclosureForWidthGesture(document);
    return () => {
      setCompactWidthChange("rail", false);
      release();
    };
  }, [isResizing]);
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [headerAddPlacement, setHeaderAddPlacement] = useState<"right" | "below">("right");
  const [headerAddRowSelection, setHeaderAddRowSelection] = useState<DeckRow | null>(null);
  const recentHeaderAddRow = useRef<{ key: string; row: DeckRow } | null>(null);
  const [showViewsMenu, setShowViewsMenu] = useState(false);
  const [showActionsMenu, setShowActionsMenu] = useState(false);
  const [showRailAddMenu, setShowRailAddMenu] = useState(false);
  const [railAddAnchor, setRailAddAnchor] = useState<HTMLButtonElement | null>(null);
  const [railAddMenuPosition, setRailAddMenuPosition] = useState<{ top: number | "auto"; bottom: number | "auto"; right: number; maxHeight: number } | null>(null);
  const compactHeaderBreakpoint = COMPACT_HEADER_BREAKPOINT_PX + Math.max(0, deckSettings.fontScalePercent - 95) * 3;
  const isCompactHeader = railWidth < compactHeaderBreakpoint;
  const [focusedColumnId, setFocusedColumnId] = useState<string | null>(null);
  const arrivalFocusTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(arrivalFocusTimer.current), []);
  const restoreAfterPaneFocusRef = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    if (focusedColumnId || !restoreAfterPaneFocusRef.current) return;
    const restore = restoreAfterPaneFocusRef.current;
    restoreAfterPaneFocusRef.current = null;
    restore();
  }, [focusedColumnId]);
  const togglePaneFocus = (id: string) => {
    if (focusedColumnId === id) {
      setFocusedColumnId(null);
      return;
    }
    const scrollRoot = scrollWrapRef.current;
    if (scrollRoot && !focusedColumnId) {
      const scrollLeft = scrollRoot.scrollLeft;
      const scrollTop = scrollRoot.scrollTop;
      const restoreNested = preservePaneScroll(scrollRoot);
      restoreAfterPaneFocusRef.current = () => {
        scrollRoot.scrollTop = scrollTop;
        scrollRoot.scrollLeft = scrollLeft;
        restoreNested();
      };
    }
    setFocusedColumnId(id);
  };
  const [pendingScrollColumnId, setPendingScrollColumnId] = useState<string | null>(null);
  const showAddedPaneCue = useAddedPaneCue(initialLayout.layoutKey, effectiveDrawerOpen);
  const [paneSettingsId, setPaneSettingsId] = useState<string | null>(null);
  const paneSettingsContext = useMemo(() => ({ id: paneSettingsId, setId: setPaneSettingsId }), [paneSettingsId]);
  const [reorderDraft, setReorderDraft] = useState<{
    key: string; from: string; returnTo: "pane" | "views" | "actions"; columns: DeckColumn[];
    selectedSource?: string;
    merge?: { base: DeckColumn[]; source: string; target: string; count: number };
    hasPairSwap?: true;
    lastAdded?: { id: string; needsSetup: boolean };
    keyboardFocus?: { id: string };
  } | null>(null);
  const reorderReturnFocus = useRef<Pick<NonNullable<typeof reorderDraft>, "from" | "returnTo"> | null>(null);
  const displayedReorderCommit = useRef<DeckColumn[] | null>(null);
  const reorderSavePending = useRef(false);
  const [savingReorder, setSavingReorder] = useState(false);
  const reorderKey = JSON.stringify([initialLayout.layoutKey, layoutMode, (columns ?? []).map(column => [column.id, column.row, column.fullHeight])]);
  const activeReorder = reorderDraft?.key === reorderKey && effectiveDrawerOpen && !focusedColumnId ? reorderDraft : null;
  const autoWidthTrialScope = layoutModeReady && columns && columns.length > 1 && !autoFitPaneWidths &&
    effectiveDrawerOpen && !focusedColumnId && !activeReorder && !state.sessionExpired
    ? JSON.stringify([reorderKey, cacheServerScope, state.userId, deckSettings.activeProfileId, paneWidthPreferences.generation]) : null;
  const autoWidthTrial = useAutoWidthTrial(autoWidthTrialScope);
  const featureUpdateNotice = useFeatureUpdateNotice(notice => {
    if (!deckSettings.loaded || state.status !== "ready") return false;
    switch (notice.id) {
      case POST_STYLE_FEATURE_NOTICE.id:
        return !isMattermostPostStyle || postStyleNotice.trial !== null;
      case AUTO_WIDTH_FEATURE_NOTICE.id:
        return autoWidthTrialScope !== null && postStyleNotice.trial === null;
    }
  });
  const showAutoWidthNotice = featureUpdateNotice?.id === AUTO_WIDTH_FEATURE_NOTICE.id;
  const previewAutoWidth = autoWidthTrial.active;
  const paneWidthsAreAutomatic = autoFitPaneWidths || previewAutoWidth;
  // Another tab can dismiss the notice while this tab previews it.
  const acceptingAutoWidth = useRef(false);
  useLayoutEffect(() => {
    if (autoWidthTrial.active && !showAutoWidthNotice && state.status === "ready" && !acceptingAutoWidth.current) autoWidthTrial.stop();
  }, [autoWidthTrial.active, showAutoWidthNotice, state.status]);

  const acceptAutoWidthTrial = async () => {
    if (!previewAutoWidth) return;
    acceptingAutoWidth.current = true;
    try {
      const accepted = await paneWidthPreferences.commit({ operation: "accept", generation: paneWidthPreferences.generation });
      if (accepted) await persistUiSetting(refreshLayout());
      autoWidthTrial.stop(!accepted);
    } finally {
      acceptingAutoWidth.current = false;
    }
  };
  const dismissAutoWidthNotice = async () => {
    autoWidthTrial.stop();
    await paneWidthPreferences.commit({ operation: "dismiss" });
  };
  const displayedColumns = useMemo(() => {
    if (!activeReorder || !columns) return columns ?? [];
    // A staged merge changes pane identity, not just position. Keep that
    // draft intact and compare its original layout atomically on Done.
    if (activeReorder.merge) return activeReorder.columns;
    const latest = new Map(columns.map(column => [column.id, column]));
    return activeReorder.columns.map(column => {
      const live = latest.get(column.id) ?? column;
      return live.row === column.row && live.fullHeight === column.fullHeight ? live
        : { ...live, row: column.row, fullHeight: column.fullHeight };
    });
  }, [activeReorder, columns]);
  const channelTeamDisambiguation = useMemo(() => channelPanesNeedingTeam(displayedColumns), [displayedColumns]);
  const configuredFullHeightPaneId = displayedColumns.find(column => column.fullHeight)?.id ?? null;
  const allowFullHeight = layoutModeReady && layoutMode === "twoRows" && !focusedColumnId && displayedColumns.length > 1;
  // The outer scroller now keeps both sides reachable at every open rail width.
  const fullHeightPaneId = allowFullHeight ? configuredFullHeightPaneId : null;
  const { lastOrdinaryPaneByRow, maxOrdinaryColumns } = useMemo(() => {
    const last = new Map<number, string>();
    const counts = new Map<number, number>();
    let max = 1;
    displayedColumns.forEach((column, index) => {
      if (column.id === fullHeightPaneId) return;
      const row = layoutMode === "twoRows" ? paneRow(column, index, displayedColumns.length) : 0;
      last.set(row, column.id);
      if (fullHeightPaneId) {
        const count = (counts.get(row) ?? 0) + 1;
        counts.set(row, count);
        max = Math.max(max, count);
      }
    });
    return { lastOrdinaryPaneByRow: last, maxOrdinaryColumns: max };
  }, [displayedColumns, fullHeightPaneId, layoutMode]);
  const fullHeightPane = fullHeightPaneId ? displayedColumns.find(column => column.id === fullHeightPaneId) : undefined;
  const fullHeightWorkspaceScroll = Boolean(fullHeightPane && shouldScrollFullHeightWorkspace(railWidth,
    paneWidthsAreAutomatic
      ? (previewAutoWidth ? undefined : effectiveAutoWidthLock(fullHeightPane, paneWidthPreferences.generation)) ?? getFullHeightAutoColumnWidth(railWidth, maxOrdinaryColumns, deckSettings.paneGap)
      : normalisePreferredColumnWidth(fullHeightPane.width ?? deckSettings.preferredColumnWidth),
    deckSettings.paneGap));
  const fullHeightSlotRef = useRef<HTMLDivElement | null>(null);
  const fullHeightSettingsFocus = useRef<string | null>(null);
  const changeFullHeightPane = (id: string) => {
    if (!allowFullHeight || !columns) return;
    if (activeReorder) {
      setReorderDraft(draft => draft?.key === reorderKey ? { ...draft, selectedSource: id, columns: toggleFullHeightPane(draft.columns, id) } : draft);
      return;
    }
    setPaneSettingsId(null);
    fullHeightSettingsFocus.current = id;
    replaceColumns(toggleFullHeightPane(columns, id));
  };
  const reorderEntry = {
    enabled: layoutModeReady && Boolean(columns && columns.length > 1),
    start: (id?: string, returnTo: "pane" | "views" | "actions" = "pane") => {
      if (!columns || columns.length < 2 || !layoutModeReady || reorderSavePending.current) return;
      const viewport = scrollWrapRef.current?.getBoundingClientRect();
      const visible = viewport && columns.find(column => {
        const pane = columnRefs.current[column.id]?.getBoundingClientRect();
        return pane && pane.right > viewport.left && pane.left < viewport.right &&
          pane.bottom > viewport.top && pane.top < viewport.bottom;
      });
      const from = id ?? visible?.id ?? columns[0].id;
      setPaneSettingsId(null);
      setFocusedColumnId(null);
      setShowAddMenu(false);
      setShowViewsMenu(false);
      setShowActionsMenu(false);
      setShowRailAddMenu(false);
      setReorderDraft({ key: reorderKey, from, returnTo, columns });
    },
  };
  const finishReorder = (save: boolean) => {
    if (!activeReorder || reorderSavePending.current) return;
    const { from, returnTo } = activeReorder;
    const draftChanged = activeReorder.columns.length !== columns?.length || activeReorder.columns.some((column, index) =>
      column.id !== columns?.[index]?.id || column.row !== columns?.[index]?.row || column.fullHeight !== columns?.[index]?.fullHeight);
    const close = (saved: boolean) => {
      reorderReturnFocus.current = { from, returnTo };
      if (saved && activeReorder.lastAdded) {
        setPendingScrollColumnId(activeReorder.lastAdded.id);
        if (activeReorder.lastAdded.needsSetup) {
          reorderReturnFocus.current = null;
          setPaneSettingsId(activeReorder.lastAdded.id);
        }
      }
      setShowRailAddMenu(false);
      setReorderDraft(draft => draft?.key === activeReorder.key ? null : draft);
    };
    if (save && draftChanged && columns) {
      // Keep the visible order until storage accepts or rejects the draft.
      displayedReorderCommit.current = displayedColumns;
      if (activeReorder.merge || activeReorder.hasPairSwap) {
        reorderSavePending.current = true;
        setSavingReorder(true);
        const pending = activeReorder.merge
          ? saveStagedPaneMerge(activeReorder.merge, displayedColumns)
          : saveGuardedPaneEdit(columns, displayedColumns);
        void pending.then(result => {
          if (result !== "restored") displayedReorderCommit.current = null;
          // A transport failure does not prove this draft is out of date.
          // Retain it so Done can be retried. A confirmed conflict closes it.
          if (result !== "failed" && livePaneMergeScope.current === paneMergeScope) close(result === "restored");
        }).finally(() => {
          reorderSavePending.current = false;
          setSavingReorder(false);
        });
        return;
      }
      replaceColumns(displayedColumns);
      close(true);
      return;
    }
    close(false);
  };
  useEffect(() => {
    if (reorderDraft && (!effectiveDrawerOpen || (!reorderSavePending.current && reorderDraft.key !== reorderKey))) setReorderDraft(null);
  }, [reorderDraft, reorderKey, effectiveDrawerOpen, savingReorder]);
  const addedReorderPane = activeReorder?.lastAdded?.id;
  const reorderFocusId = addedReorderPane ?? activeReorder?.from;
  useLayoutEffect(() => {
    if (!reorderFocusId) return;
    const focusGrip = () => {
      const grip = columnRefs.current[reorderFocusId]?.querySelector<HTMLButtonElement>("[data-pane-order-grip]");
      // The pending reveal owns scrolling for newly added draft panes.
      grip?.focus({ preventScroll: Boolean(addedReorderPane) });
      return Boolean(grip);
    };
    // Existing grips are available now, while a new portal may mount after this effect.
    if (focusGrip()) return;
    const frame = requestAnimationFrame(() => {
      if (!focusGrip()) shellRef.current?.querySelector<HTMLButtonElement>("[data-pane-order-done]")?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [reorderFocusId, addedReorderPane]);
  const paneMergeScopeFor = (mode: typeof layoutMode) => JSON.stringify([initialLayout.layoutKey, state.userId, mode, deckSettings.activeProfileId]);
  const paneMergeScope = paneMergeScopeFor(layoutMode);
  const [paneMergeUndo, setPaneMergeUndo] = useState<{
    scope: string; before: DeckColumn[]; after: DeckColumn[]; source: string; target: string; count: number; split?: true; staged?: true;
  } | null>(null);
  const [paneUndoConflict, setPaneUndoConflict] = useState<{ scope: string; kind: "save" | "undo" } | null>(null);
  const [undoingPaneEdit, setUndoingPaneEdit] = useState(false);
  const paneUndoBusy = useRef(false);
  const currentPaneUndo = useRef<typeof paneMergeUndo>(null);
  const paneMergeFocus = useRef<string | null>(null);
  const paneMergeGestureScope = useMemo(() =>
    JSON.stringify([paneMergeScope, Boolean(activeReorder), displayedColumns.map(
      ({ id, type, row, fullHeight, teamId, channelId, channelIds }) =>
        [id, type, row, fullHeight, teamId, channelId, channelIds],
    )]),
  [paneMergeScope, Boolean(activeReorder), displayedColumns]);
  const livePaneMergeScope = useRef(paneMergeScope);
  livePaneMergeScope.current = paneMergeScope;
  const reconcilePaneConflict = (kind: "save" | "undo", isCurrent: () => boolean) => {
    setPaneUndoConflict({ scope: paneMergeScope, kind });
    void persistUiSetting(refreshLayout(mode => {
      setPaneUndoConflict({ scope: paneMergeScopeFor(mode), kind });
      setLayoutMode(mode);
    }, isCurrent));
  };
  // A gesture is computed against this tab’s pane list. Use the same guarded
  // writer as Undo so another tab’s completed edit cannot be lost.
  const saveGuardedPaneEdit = (base: DeckColumn[], next: DeckColumn[], onSaved: () => void = () => {}) => {
    const isCurrent = () => livePaneMergeScope.current === paneMergeScope;
    setPaneUndoConflict(null);
    return restoreLayout(layoutModeKey, layoutMode, base, next, isCurrent, onSaved).then(result => {
      if (result === "changed" && isCurrent()) {
        reconcilePaneConflict("save", isCurrent);
      }
      return isCurrent() ? result : "cancelled" as const;
    }).catch(error => {
      void persistUiSetting(Promise.reject(error));
      return "failed" as const;
    });
  };
  const saveStagedPaneMerge = (merge: NonNullable<NonNullable<typeof reorderDraft>["merge"]>, next: DeckColumn[]) => {
    return saveGuardedPaneEdit(merge.base, next, () => {
      paneMergeFocus.current = merge.target;
      setPaneMergeUndo({ scope: paneMergeScope, before: merge.base, after: next,
        source: merge.source, target: merge.target, count: merge.count, staged: true });
    });
  };
  const canUndoPaneMerge = paneMergeUndo?.scope === paneMergeScope && paneMergeUndo.after === columns;
  currentPaneUndo.current = canUndoPaneMerge ? paneMergeUndo : null;
  useEffect(() => {
    if (paneMergeUndo && !canUndoPaneMerge) setPaneMergeUndo(null);
  }, [paneMergeUndo, canUndoPaneMerge]);
  const undoPaneEdit = async () => {
    const request = currentPaneUndo.current;
    if (!request || paneUndoBusy.current) return;
    paneUndoBusy.current = true;
    setUndoingPaneEdit(true);
    try {
      const result = await restoreLayout(layoutModeKey, layoutMode, request.after, request.before,
        () => currentPaneUndo.current === request, () => { paneMergeFocus.current = request.source; });
      if (result === "changed" && currentPaneUndo.current === request) {
        reconcilePaneConflict("undo", () => livePaneMergeScope.current === request.scope);
      }
    } catch (error) {
      void persistUiSetting(Promise.reject(error));
    } finally {
      setPaneMergeUndo(current => current === request ? null : current);
      paneUndoBusy.current = false;
      setUndoingPaneEdit(false);
    }
  };
  useLayoutEffect(() => {
    if (!paneMergeFocus.current) return;
    const target = paneMergeFocus.current;
    paneMergeFocus.current = null;
    // PaneFrame repositions its portal hosts after a layout change; moving
    // a focused DOM node can blur it. Restore focus once those writes settle.
    const frame = requestAnimationFrame(() => {
      const title = columnRefs.current[target]?.querySelector<HTMLButtonElement>("[data-pane-reorder-trigger]");
      title?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [columns]);
  const splitMergedWatch = (paneId: string, source: string | "all", labels: ReadonlyMap<string, string>) => {
    if (!columns || activeReorder) return;
    const next = splitChannelPanes(columns, paneId, source, labels, layoutMode === "twoRows");
    if (next === columns) return;
    saveGuardedPaneEdit(columns, next, () => {
      setPaneMergeUndo({ scope: paneMergeScope, before: columns, after: next,
        source: paneId, target: paneId, count: next.length - columns.length, split: true });
      setPaneSettingsId(null);
      if (focusedColumnId) setFocusedColumnId(null);
      paneMergeFocus.current = paneId;
    });
  };
  const paneReorder = usePaneReorder(!focusedColumnId && !savingReorder, (source, target, after, row) => {
    const move = (list: DeckColumn[]) => source === fullHeightPaneId && activeReorder
      ? dropFullHeightPane(list, source, target, after, row)
      : orderWithoutFullHeightPane(list, fullHeightPaneId, (panes, options) => movePaneRelative(panes, source, target, after, row, options));
    if (!activeReorder) {
      if (columns && fullHeightPaneId) replaceColumns(move(columns));
      else reorderColumn(source, target, after, row);
      return;
    }
    setReorderDraft(draft => draft?.key === reorderKey ? { ...draft, selectedSource: source, columns: move(draft.columns) } : draft);
  }, activeReorder ? () => finishReorder(false) : undefined, fullHeightPaneId ? (source, target) => {
    if (target !== fullHeightPaneId) return;
    if (activeReorder) {
      setReorderDraft(draft => draft?.key === reorderKey
        ? { ...draft, selectedSource: source, columns: swapPaneIntoFullHeight(draft.columns, source, target) } : draft);
    } else if (columns) {
      // A direct header drag commits on drop, just like other direct moves.
      replaceColumns(swapPaneIntoFullHeight(columns, source, target));
    }
  } : undefined, columns && !previewAutoWidth ? {
    scope: paneMergeGestureScope,
    targets(source) {
      const from = displayedColumns.find(column => column.id === source);
      const eligible = new Map<string, number | "duplicate">();
      // Resolve legal destinations once per gesture rather than parsing
      // channel selections and walking the layout on each pointer frame.
      if (!from) return eligible;
      for (const to of displayedColumns) {
        const result = describePaneMerge(from, to);
        if (result === "duplicate") eligible.set(to.id, result);
        else if (result) eligible.set(to.id, result.length);
      }
      return eligible;
    },
    commit(source, target, action) {
      if (reorderSavePending.current) return;
      if (activeReorder) {
        const next = action === "swap"
          ? swapPaneSlots(displayedColumns, source, target, layoutMode === "twoRows")
          : mergeChannelPanes(displayedColumns, source, target);
        if (next === displayedColumns) return;
        const focus = action === "merge" ? target : source;
        const merge = action === "merge" ? {
          base: activeReorder.merge?.base ?? columns, source, target,
          count: next.find(column => column.id === target)?.channelIds?.length ?? 0,
        } : activeReorder.merge;
        setReorderDraft(draft => draft?.key === reorderKey ? { ...draft, columns: next, merge,
          hasPairSwap: action === "swap" ? true : draft.hasPairSwap,
          selectedSource: action === "merge" ? undefined : source, keyboardFocus: { id: focus },
          lastAdded: action === "merge" && draft.lastAdded?.id === source ? undefined : draft.lastAdded } : draft);
        return;
      }
      if (action === "swap") {
        const next = swapPaneSlots(columns, source, target, layoutMode === "twoRows");
        if (next === columns) return;
        saveGuardedPaneEdit(columns, next, () => { paneMergeFocus.current = source; });
        return;
      }
      const next = mergeChannelPanes(columns, source, target);
      if (next === columns) return;
      const count = next.find(column => column.id === target)?.channelIds?.length ?? 0;
      saveGuardedPaneEdit(columns, next, () => {
        setPaneMergeUndo({ scope: paneMergeScope, before: columns, after: next, source, target, count });
        setPaneSettingsId(null);
        paneMergeFocus.current = target;
      });
    },
  } : undefined, activeReorder ? source => {
    setReorderDraft(draft => draft?.key === reorderKey && draft.selectedSource !== source
      ? { ...draft, selectedSource: source } : draft);
  } : undefined);
  useEffect(() => {
    if (!focusedColumnId || !shadowRoot || paneSettingsId) return;
    const exitPaneFocus = (event: Event) => {
      const key = event as KeyboardEvent;
      if (key.key !== "Escape" || key.defaultPrevented || key.isComposing ||
        shadowRoot.querySelector('dialog:modal, [aria-modal="true"]') ||
        key.composedPath().some(node => node instanceof Element && node.matches(".deck-pane-search-row"))) return;
      key.preventDefault();
      key.stopPropagation();
      setFocusedColumnId(null);
    };
    shadowRoot.addEventListener("keydown", exitPaneFocus);
    return () => shadowRoot.removeEventListener("keydown", exitPaneFocus);
  }, [focusedColumnId, shadowRoot, paneSettingsId]);
  useEffect(() => {
    if (!effectiveDrawerOpen) setPaneSettingsId(null);
  }, [effectiveDrawerOpen]);
  const shellRef = useRef<HTMLElement | null>(null);
  const drawerToggleRef = useRef<HTMLButtonElement | null>(null);
  const deckContentRef = useRef<HTMLDivElement | null>(null);
  const scrollWrapRef = useRef<HTMLDivElement | null>(null);
  const lastHorizontalScrollLeftRef = useRef(0);
  const threadScrollLeftRef = useRef<number | null>(null);
  const wasThreadConstrainedRef = useRef(false);
  const deckContentHadFocusRef = useRef(false);
  const paneOrderKey = JSON.stringify([layoutMode, fullHeightPaneId, displayedColumns.map(column => [column.id, column.row])]);
  const lastOccupiedRow = occupiedPaneRows(displayedColumns).at(-1) ?? 0;
  const rowCount = layoutMode === "twoRows" ? Math.max(2, lastOccupiedRow + 1) : 1;
  const scrollableRows = rowCount > 2 && !focusedColumnId;
  const autoPaneAdd = layoutModeReady && paneWidthsAreAutomatic;
  const rowsWithVisiblePanes = useMemo(() => {
    const rows = new Set<number>();
    if (autoPaneAdd) displayedColumns.forEach((column, index) => {
      if (column.id !== fullHeightPaneId) rows.add(layoutMode === "twoRows" ? paneRow(column, index, displayedColumns.length) : 0);
    });
    return rows;
  }, [autoPaneAdd, displayedColumns, fullHeightPaneId, layoutMode]);
  const canAddRowFromHeader = layoutModeReady && (columns?.length ?? 0) > 0 && rowCount < MAX_DECK_ROWS;
  const headerAddsRow = headerAddPlacement === "below" && canAddRowFromHeader;
  const rememberedAddRow = recentHeaderAddRow.current;
  const preferredHeaderRow = headerAddRowSelection ?? (rememberedAddRow?.key === layoutModeKey ? rememberedAddRow.row : null);
  const headerExistingRow = layoutMode === "row" ? 0 : autoPaneAdd && preferredHeaderRow !== null && preferredHeaderRow < rowCount
    ? preferredHeaderRow : lastOccupiedRow;
  const chooseExistingHeaderRow = (row: DeckRow) => {
    setHeaderAddRowSelection(row);
    setHeaderAddPlacement("right");
  };
  const visibleAddRows = autoPaneAdd && layoutMode === "twoRows"
    ? Array.from({ length: rowCount }, (_, row) => row).filter(isDeckRow)
    : [headerExistingRow];
  const placementLabel = i18n.t("deck.addPlacementLabel");
  const headerAddPlacementControl = (
    <div className="deck-add-placement" role="group" aria-label={placementLabel}>
      <div className="deck-add-menu-title deck-add-placement-label" aria-hidden="true">{placementLabel}</div>
      <div className="deck-add-placement-chips">
        <div className="deck-add-placement-existing">
          {visibleAddRows.map(row => {
            const selected = !headerAddsRow && headerExistingRow === row;
            const label = layoutMode === "twoRows" ? i18n.t("deck.addPlacementRow", { row: row + 1 })
              : i18n.t("deck.addPlacementRight");
            return (
              <button key={row} type="button" className="deck-add-item" data-add-target-row={row}
                aria-pressed={selected} onClick={() => chooseExistingHeaderRow(row)}>
                <span>{label}</span><SelectOptionCheck selected={selected} />
              </button>
            );
          })}
        </div>
        <button type="button" className="deck-add-item deck-add-placement-new-row" aria-pressed={headerAddsRow} disabled={!canAddRowFromHeader}
          data-deck-tooltip={rowCount >= MAX_DECK_ROWS ? i18n.t("deck.addRowLimit", { count: MAX_DECK_ROWS }) : undefined}
          onClick={() => setHeaderAddPlacement("below")}>
          <PlusIcon /><span>{i18n.t("deck.addPlacementNewRow")}</span>
        </button>
      </div>
    </div>
  );
  const paneRows = useRef<Array<HTMLDivElement | null>>([]);
  const columnRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const previousColumnRectsRef = useRef<Record<string, DOMRect>>({});
  const previousColumnOrderRef = useRef<string[]>([]);
  const appliedReorderKeyboardFocus = useRef<{ id: string } | undefined>(undefined);
  const addMenuRef = useRef<HTMLDivElement | null>(null);
  const viewsMenuRef = useRef<HTMLDivElement | null>(null);
  const actionsMenuRef = useRef<HTMLDivElement | null>(null);
  const saveReorderFromOutside = useEffectEvent(() => finishReorder(true));
  const isReorderingPanes = activeReorder !== null;
  useLayoutEffect(() => {
    if (isReorderingPanes || !reorderReturnFocus.current) return;
    // A native outside click may not commit React state before the next frame.
    // Wait for the launcher to be back in the DOM before restoring focus.
    const { from, returnTo } = reorderReturnFocus.current;
    reorderReturnFocus.current = null;
    const frame = requestAnimationFrame(() => {
      const pane = columnRefs.current[from]?.querySelector<HTMLButtonElement>("[data-pane-settings-toggle]");
      const views = viewsMenuRef.current?.querySelector<HTMLButtonElement>("button[aria-expanded]");
      const actions = actionsMenuRef.current?.querySelector<HTMLButtonElement>(".deck-actions-button");
      const preferred = returnTo === "views" ? views : returnTo === "actions" ? actions : pane;
      const target = preferred?.getClientRects().length ? preferred : actions ?? pane;
      target?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [isReorderingPanes]);
  useEffect(() => {
    if (!isReorderingPanes || !shadowRoot) return;
    let pressedOutside = false;
    let touchGap: { id: number; x: number; y: number; released: boolean } | null = null;
    const isRetargeted = (event: Event, path: EventTarget[]) =>
      event.currentTarget === document && path.includes(shadowRoot.host);
    const isInsidePaneOrControls = (path: EventTarget[]) =>
      path.some(node => node instanceof Element &&
        node.matches(".deck-pane-frame, .deck-pane-reorder-toolbar, .deck-reorder-add-surface, .deck-add-menu--tail") &&
        shellRef.current?.contains(node));
    const isBlankAt = (x: number, y: number) => {
      const hit = shadowRoot.elementFromPoint(x, y);
      return hit?.matches(".deck-scroll-wrap, .deck-columns, .deck-spanning-rows, .deck-column-row, .deck-row-scroll, .deck-full-height-slot") &&
        shellRef.current?.contains(hit);
    };
    const handlePointerDown = (event: Event) => {
      const pointer = event as PointerEvent;
      const path = pointer.composedPath();
      if (!pointer.isPrimary || pointer.button !== 0 || isRetargeted(pointer, path)) return;
      pressedOutside = !isInsidePaneOrControls(path);
      touchGap = null;
      // Chromium can snap a tap in a narrow gap to the nearest pane grip.
      // Use the physical touch point only for this case; don't retarget other buttons.
      if (pointer.pointerType === "touch" && event.currentTarget === shadowRoot &&
        path.some(node => node instanceof Element && node.matches("[data-pane-order-grip]")) &&
        isBlankAt(pointer.clientX, pointer.clientY)) {
        touchGap = { id: pointer.pointerId, x: pointer.clientX, y: pointer.clientY, released: false };
        pointer.stopPropagation();
      }
    };
    const handleTouchGapEnd = (event: Event) => {
      const pointer = event as PointerEvent;
      if (!touchGap || touchGap.id !== pointer.pointerId || isRetargeted(pointer, pointer.composedPath())) return;
      touchGap.released = pointer.type === "pointerup" &&
        Math.hypot(pointer.clientX - touchGap.x, pointer.clientY - touchGap.y) < 6 &&
        Boolean(isBlankAt(pointer.clientX, pointer.clientY));
    };
    const handleClick = (event: Event) => {
      const click = event as MouseEvent;
      const path = click.composedPath();
      // Internal events need the unretargeted path from the closed Deck root.
      if (isRetargeted(click, path) || click.detail === 0 || click.button !== 0) return;
      const beganOutside = pressedOutside;
      const tappedGap = touchGap?.released && (click as PointerEvent).pointerType === "touch";
      pressedOutside = false;
      touchGap = null;
      // A release after dragging may target the grid. Only a new press in
      // the background should save. Keep Done and Cancel independent.
      if (!tappedGap && (!beganOutside || isInsidePaneOrControls(path))) return;
      click.preventDefault();
      click.stopImmediatePropagation();
      saveReorderFromOutside();
    };
    const targets = [document, shadowRoot];
    for (const target of targets) {
      target.addEventListener("pointerdown", handlePointerDown, true);
      target.addEventListener("pointerup", handleTouchGapEnd, true);
      target.addEventListener("pointercancel", handleTouchGapEnd, true);
      target.addEventListener("click", handleClick, true);
    }
    return () => {
      for (const target of targets) {
        target.removeEventListener("pointerdown", handlePointerDown, true);
        target.removeEventListener("pointerup", handleTouchGapEnd, true);
        target.removeEventListener("pointercancel", handleTouchGapEnd, true);
        target.removeEventListener("click", handleClick, true);
      }
    };
  }, [isReorderingPanes, shadowRoot]);
  const railAddMenuRef = useRef<HTMLDivElement | null>(null);
  const railAddButtonRef = useRef<HTMLButtonElement | null>(null);
  const railAddOverlayMenuRef = useRef<HTMLDivElement | null>(null);
  const importFileInputRef = useRef<HTMLInputElement | null>(null);
  const threadLayoutConstrainedRef = useRef(threadLayoutConstrained);
  threadLayoutConstrainedRef.current = threadLayoutConstrained;
  const resizeStateRef = useRef<{
    pointerId: number;
    didMove: boolean;
    startClientX: number;
    startRailWidth: number;
    startedThreadConstrained: boolean;
    overrideActivated: boolean;
  } | null>(null);
  const resizeFrameRef = useRef<number | null>(null);
  const pendingWidthRef = useRef<number | null>(null);
  const { status: wsStatus, wasConnected: wasRealtimeConnected } = useWebSocketStatus();
  const retryWebSocketRef = useRef<(() => void) | null>(null);
  const retryingRealtime = effectiveRealtimeEnabled && wasRealtimeConnected && (wsStatus === "reconnecting" || wsStatus === "error");
  const [showRealtimeRetry, setShowRealtimeRetry] = useState(false);
  useEffect(() => {
    if (!retryingRealtime) {
      setShowRealtimeRetry(false);
      return;
    }
    const timer = window.setTimeout(() => setShowRealtimeRetry(true), 2_000);
    return () => window.clearTimeout(timer);
  }, [retryingRealtime]);
  const headerConnectionNotice = state.userId && !state.sessionExpired
    ? connectionNotice ?? (retryingRealtime && showRealtimeRetry ? "realtime-reconnecting" : null)
    : null;
  const handleConnectionRetry = () => {
    if (!canRetryDeckConnectionNotice(headerConnectionNotice)) return;
    if (headerConnectionNotice === "realtime-reconnecting") retryWebSocketRef.current?.();
    else retryConnection(() => setReconnectNonce(current => current + 1));
  };
  const syncLogStore = useSyncLogStore();
  const mattermostThemeState = useMattermostThemeStyle(deckSettings.theme);
  const mattermostThemeStyle = mattermostThemeState.style;
  useEffect(() => {
    if (!deckSettings.loaded || state.status !== "ready" || state.sessionExpired || !state.userId) return;
    return listenForAppearancePreview(
      { serverUrl: activeWebSocketScope, profileId: deckSettings.activeProfileId },
      () => ({
        hour12: state.postClockHour12,
        timeZone: state.postClockTimeZone,
        // A draft may follow Mattermost while the live Deck is fixed. Read
        // the already open host DOM in that case; never fetch to serve this.
        theme: deckSettings.theme === "mattermost" && mattermostThemeStyle
          ? mattermostThemeStyle : extractMattermostThemeStyle(),
      }),
    );
  }, [deckSettings.loaded, deckSettings.activeProfileId, deckSettings.theme, mattermostThemeStyle, activeWebSocketScope,
    state.status, state.sessionExpired, state.userId, state.postClockHour12, state.postClockTimeZone]);
  const presetThemeStyle = useMemo(() => getDeckThemePresetStyle(deckSettings.theme), [deckSettings.theme]);
  const apiHealth = useApiHealth(state.status, deckSettings.healthCheckPath, deckSettings.pollingIntervalSeconds);
  const shellStyle = useMemo(
    () =>
      ({
        ...(deckSettings.theme === "mattermost" ? mattermostThemeStyle : presetThemeStyle),
        ["--deck-font-scale"]: String(deckSettings.fontScalePercent / 100),
        ["--deck-post-fold-lines"]: String(deckSettings.postFoldLines),
        ["--deck-column-width"]: `${normalisePreferredColumnWidth(deckSettings.preferredColumnWidth)}px`,
        ["--deck-density-scale"]: isCompactPostStyle ? "0.86" : "1",
      }) as MattermostThemeStyle,
    [isCompactPostStyle, deckSettings.fontScalePercent, deckSettings.postFoldLines, deckSettings.preferredColumnWidth, deckSettings.theme, mattermostThemeStyle, presetThemeStyle],
  );


  const scheduleMentionReconcile = useCallback((reason: string) => {
    // Reconcile delays measure elapsed time, not the system clock.
    const now = performance.now();
    const lastRunAt = mentionReconcileLastRunAtRef.current;
    const startedAt = mentionReconcileStartedAtRef.current ?? now;
    mentionReconcileStartedAtRef.current = startedAt;
    const remainingMs = Math.max(
      0,
      MENTION_RECONCILE_MAX_WAIT_MS - (now - startedAt),
    );
    const delayMs = Math.max(
      Math.min(MENTION_RECONCILE_DEBOUNCE_MS, remainingMs),
      lastRunAt === null ? 0 : getPerformanceSettings().mentionReconcileMinIntervalSeconds * 1000 - (now - lastRunAt),
    );
    if (mentionReconcileTimerRef.current !== null) {
      window.clearTimeout(mentionReconcileTimerRef.current);
    }
    mentionReconcileTimerRef.current = window.setTimeout(() => {
      mentionReconcileTimerRef.current = null;
      mentionReconcileStartedAtRef.current = null;
      mentionReconcileLastRunAtRef.current = performance.now();
      debugLog("app.ws.mention-reconcile", { reason });
      setMentionReconcileNonce((current) => current + 1);
    }, delayMs);
  }, []);

  useEffect(
    () => () => {
      if (mentionReconcileTimerRef.current !== null) {
        window.clearTimeout(mentionReconcileTimerRef.current);
      }
      mentionReconcileTimerRef.current = null;
      mentionReconcileStartedAtRef.current = null;
    },
    [],
  );

  useEffect(() => {
    if (hostLayout.rightSidebarWidth <= 0) {
      setThreadLayoutOverride(false);
    }
  }, [hostLayout.rightSidebarWidth]);

  useEffect(() => {
    const previousMode = previousThreadLayoutModeRef.current;
    if (previousMode === threadLayoutMode) {
      return;
    }

    if (threadLayoutMode === "compact") {
      setThreadLayoutAnnouncement(text.threadLayoutCompactStatus);
    } else if (threadLayoutMode === "collapsed") {
      setThreadLayoutAnnouncement(text.threadLayoutCollapsedStatus);
    } else {
      setThreadLayoutAnnouncement(text.threadLayoutRestoredStatus);
    }
    previousThreadLayoutModeRef.current = threadLayoutMode;
  }, [
    text.threadLayoutCollapsedStatus,
    text.threadLayoutCompactStatus,
    text.threadLayoutRestoredStatus,
    threadLayoutMode,
  ]);

  useLayoutEffect(() => {
    const wasConstrained = wasThreadConstrainedRef.current;
    const scrollWrap = scrollWrapRef.current;

    if (threadLayoutConstrained && !wasConstrained && scrollWrap) {
      threadScrollLeftRef.current = lastHorizontalScrollLeftRef.current;
    } else if (!threadLayoutConstrained && wasConstrained && scrollWrap) {
      const restoreLeft = threadScrollLeftRef.current;
      if (restoreLeft !== null) {
        scrollWrap.scrollLeft = restoreLeft;
        lastHorizontalScrollLeftRef.current = restoreLeft;
        window.requestAnimationFrame(() => {
          if (scrollWrap.isConnected) {
            scrollWrap.scrollLeft = restoreLeft;
          }
        });
      }
      threadScrollLeftRef.current = null;
    }

    wasThreadConstrainedRef.current = threadLayoutConstrained;
  }, [threadLayoutConstrained]);

  useLayoutEffect(() => {
    if (!autoCollapsed) {
      return;
    }

    const activeElement = shadowRoot?.activeElement;
    const contentContainsFocus = Boolean(
      activeElement &&
      deckContentRef.current?.contains(activeElement),
    );
    if (contentContainsFocus || deckContentHadFocusRef.current) {
      drawerToggleRef.current?.focus();
      deckContentHadFocusRef.current = false;
    }
  }, [autoCollapsed, shadowRoot]);

  useEffect(() => {
    setRealtimeAuthError(null);
  }, [deckSettings.wsPat, deckSettings.wsPatServerUrl, state.userId]);
  useEffect(() => {
    setPostedEvents([]);
    setDeletedPostIds([]);
  }, [state.userId]);
  const statusText = useMemo(() => {
    if (state.status === "error") {
      return state.sessionExpired ? text.sessionExpired : state.error ?? text.failedToLoad;
    }
    if (state.status === "loading" || columns === null) {
      return text.loading;
    }

    const layoutText = columns.length === 1 ? `1 ${text.column}` : `${columns.length} ${text.columns}`;
    return layoutText;
  }, [columns, state.error, state.sessionExpired, state.status, text]);
  const formatRecentTargetLabel = useCallback(
    (target: RecentChannelTarget) => getRecentTargetLabel(target.channelLabel, userDirectory, state.userId, nameFormat),
    [state.userId, userDirectory, nameFormat],
  );
  const connectionModeLabel = realtimeAuthError ? text.pollingRealtimeAuthFailed : effectiveRealtimeEnabled ? text.realtime : text.polling;
  const shouldSafeStop = shouldSafeStopDeckState(state);
  const openPostDialogRef = useRef<HTMLDialogElement>(null);
  const [openPostDialogOpen, setOpenPostDialogOpen] = useState(false);
  const pendingOpenPostRef = useRef<{ mattermost?: () => void; deck?: () => void } | null>(null);
  const openReplyChoice = openPostDialogOpen && !!pendingOpenPostRef.current?.deck;
  const savedPostOpenRef = useRef<AbortController | null>(null);
  const [savedPostOpenStatus, setSavedPostOpenStatus] = useState<"opening" | "error" | null>(null);
  const cancelSavedPostOpen = useCallback(() => {
    savedPostOpenRef.current?.abort();
    savedPostOpenRef.current = null;
    setSavedPostOpenStatus(null);
  }, []);
  const handleOpenPost = useCallback(
    (post: MattermostPost, target?: OpenPostTarget) => {
      const targetTeam = target?.teamName ?? currentRoute.teamName;
      const nativeAvailable = Boolean(targetTeam || target?.resolveOwningTeam);
      const readInDeck = deckSettings.postClickAction === "ask" ? target?.readThreadInDeck : undefined;
      if (deckSettings.postClickAction === "none" || (!nativeAvailable && !readInDeck)) return;
      const dialog = openPostDialogRef.current;
      if (deckSettings.postClickAction === "ask" && (!dialog || dialog.open || pendingOpenPostRef.current)) return;
      cancelSavedPostOpen();
      const sourceUrl = window.location.href;
      const navigate = (teamName: string | null) => {
        if (!teamName) return;
        openMattermostThread(
          teamName,
          { postId: post.id, rootId: post.root_id },
          resolvePostChannelName(target, currentRoute.channelName),
        );
      };
      const open = () => {
        if (window.location.href !== sourceUrl) return;
        if (!target?.resolveOwningTeam) {
          navigate(targetTeam);
          return;
        }
        // Do not try the current team's permalink when the owner is unknown:
        // Mattermost can switch channels while silently dropping the reply.
        const request = new AbortController();
        savedPostOpenRef.current = request;
        setSavedPostOpenStatus("opening");
        const finish = (teamName: string | null) => {
          if (savedPostOpenRef.current !== request || request.signal.aborted) return;
          savedPostOpenRef.current = null;
          if (window.location.href !== sourceUrl) {
            setSavedPostOpenStatus(null);
            return;
          }
          setSavedPostOpenStatus(teamName ? null : "error");
          if (teamName) navigate(teamName);
        };
        void resolveSavedPostTeam(post.channel_id, state.teams, targetTeam, request.signal)
          .then(finish, () => finish(null));
      };
      if (deckSettings.postClickAction === "navigate") {
        open();
        return;
      }
      // Keep confirmation in Deck so embedded/controlled browsers cannot
      // silently dismiss a blocking window.confirm before the user sees it.
      if (dialog) {
        pendingOpenPostRef.current = {
          mattermost: nativeAvailable ? open : undefined,
          deck: readInDeck ? () => { if (window.location.href === sourceUrl) readInDeck(); } : undefined,
        };
        setOpenPostDialogOpen(true);
      }
    },
    [cancelSavedPostOpen, currentRoute.channelName, currentRoute.teamName, deckSettings.postClickAction, state.teams],
  );
  const closePostDialog = useCallback((choice: "cancel" | "mattermost" | "deck") => {
    const open = pendingOpenPostRef.current;
    pendingOpenPostRef.current = null;
    openPostDialogRef.current?.close();
    setOpenPostDialogOpen(false);
    if (choice !== "cancel") open?.[choice]?.();
  }, []);
  useDeckAreaDialog(openPostDialogOpen, openPostDialogRef, () => closePostDialog("cancel"));
  useLayoutEffect(() => {
    const dialog = openPostDialogRef.current;
    if (openPostDialogOpen && pendingOpenPostRef.current && dialog && !dialog.open) dialog.showModal();
  }, [openPostDialogOpen]);
  useEffect(() => {
    cancelSavedPostOpen();
    closePostDialog("cancel");
  }, [cancelSavedPostOpen, closePostDialog, currentRouteKey, state.userId]);
  useEffect(() => () => savedPostOpenRef.current?.abort(), []);
  useEffect(() => {
    const handleDialogEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !openPostDialogRef.current?.open) return;
      event.preventDefault();
      event.stopPropagation();
      closePostDialog("cancel");
    };
    // Let the active Deck dialog handle Escape before Mattermost's
    // document-level keyboard shortcuts can consume it.
    window.addEventListener("keydown", handleDialogEscape, true);
    return () => window.removeEventListener("keydown", handleDialogEscape, true);
  }, [closePostDialog]);

  useEffect(() => {
    if (!__MATTERMOST_DECK_E2E_DEBUG__) {
      return;
    }

    try {
      if (window.localStorage.getItem(DEBUG_FLAG_KEY) !== "1") {
        return;
      }
      const handleDebugOpenThread = (event: Event) => {
        const customEvent = event as CustomEvent<{ teamName?: string; postId?: string; rootId?: string; channelName?: string }>;
        const teamName = customEvent.detail?.teamName;
        const postId = customEvent.detail?.postId;
        const rootId = customEvent.detail?.rootId;
        const channelName = customEvent.detail?.channelName;
        if (!teamName || !postId) {
          return;
        }
        openMattermostThread(teamName, { postId, rootId }, channelName ?? readDeckCurrentRoute().channelName);
      };
      window.addEventListener("mattermost-deck-debug-open-thread", handleDebugOpenThread as EventListener);
      return () => {
        window.removeEventListener("mattermost-deck-debug-open-thread", handleDebugOpenThread as EventListener);
      };
    } catch {
      return;
    }
  }, []);

  useEffect(() => {
    document.body.classList.toggle("mattermost-deck-resizing", isResizing);
    return () => {
      document.body.classList.remove("mattermost-deck-resizing");
    };
  }, [isResizing]);

  useEffect(() => {
    if (!canResizeRail && isResizing) {
      resizeStateRef.current = null;
      setIsResizing(false);
    }
  }, [canResizeRail, isResizing]);

  useEffect(() => {
    if (!focusedColumnId) {
      return;
    }
    if ((columns ?? []).some((column) => column.id === focusedColumnId)) {
      return;
    }
    setFocusedColumnId(null);
  }, [columns, focusedColumnId]);

  useEffect(() => {
    if (drawerOpen) {
      if (unmountTimerRef.current !== null) {
        window.clearTimeout(unmountTimerRef.current);
        unmountTimerRef.current = null;
      }
      setContentMounted(true);
    } else {
      unmountTimerRef.current = window.setTimeout(() => {
        setContentMounted(false);
        unmountTimerRef.current = null;
      }, DRAWER_UNMOUNT_DELAY_MS);
    }
    return () => {
      if (unmountTimerRef.current !== null) {
        window.clearTimeout(unmountTimerRef.current);
      }
    };
  }, [drawerOpen]);

  const keyboardMoveFocus = activeReorder?.keyboardFocus;
  useLayoutEffect(() => {
    const root = paneRows.current[0]?.closest<HTMLElement>(".deck-scroll-wrap");
    if (!root) return;
    const restoreScroll = preservePaneScroll(root);
    const active = shadowRoot?.activeElement;
    const requestedFocus = keyboardMoveFocus !== appliedReorderKeyboardFocus.current ? keyboardMoveFocus : undefined;
    appliedReorderKeyboardFocus.current = keyboardMoveFocus;
    // React may delete the source row before this effect moves its pane host.
    // Restore the keyboard grip even when removing that row already blurred it.
    const activeInDocument = root.ownerDocument.activeElement;
    const fellBackToDeck = !active && root.ownerDocument.hasFocus() &&
      (activeInDocument === shadowRoot?.host || activeInDocument === root.ownerDocument.body);
    const grip = active instanceof HTMLButtonElement && active.matches("[data-pane-order-grip], [data-pane-order-full-height]")
      ? active
      : fellBackToDeck && requestedFocus
        ? columnRefs.current[requestedFocus.id]?.querySelector<HTMLButtonElement>("[data-pane-order-grip]")
        : null;
    displayedColumns.forEach((column, index) => {
      const row = column.id === fullHeightPaneId ? fullHeightSlotRef.current
        : paneRows.current[layoutMode === "twoRows" ? paneRow(column, index, displayedColumns.length) : 0];
      const frame = columnRefs.current[column.id];
      if (row && frame) row.insertBefore(frame, row.querySelector(".deck-column-tail"));
    });
    restoreScroll();
    if (grip?.isConnected && shadowRoot?.activeElement !== grip) grip.focus({ preventScroll: true });
  }, [paneOrderKey, keyboardMoveFocus, shadowRoot]);
  useLayoutEffect(() => {
    const id = fullHeightSettingsFocus.current;
    if (!id) return;
    fullHeightSettingsFocus.current = null;
    columnRefs.current[id]?.querySelector<HTMLButtonElement>("[data-pane-settings-toggle]")?.focus({ preventScroll: true });
  }, [configuredFullHeightPaneId]);

  useLayoutEffect(() => {
    const currentColumns = columns ?? [];
    const currentOrder = currentColumns.map((column) => column.id);
    const previousOrder = previousColumnOrderRef.current;
    const nextRects: Record<string, DOMRect> = {};
    const animated: HTMLDivElement[] = [];
    const reduceMotion = getPreferredScrollBehavior() === "auto";
    const alreadyDisplayed = currentColumns === displayedReorderCommit.current;
    displayedReorderCommit.current = null;

    for (const column of currentColumns) {
      const element = columnRefs.current[column.id];
      if (!element) {
        continue;
      }

      const nextRect = element.getBoundingClientRect();
      nextRects[column.id] = nextRect;
      const previousRect = previousColumnRectsRef.current[column.id];
      if (!previousRect || reduceMotion || alreadyDisplayed) {
        continue;
      }

      const deltaX = previousRect.left - nextRect.left;
      const deltaY = previousRect.top - nextRect.top;
      if (Math.abs(deltaX) < 1 && Math.abs(deltaY) < 1) {
        continue;
      }

      element.style.transition = "none";
      element.style.transform = `translate(${deltaX}px, ${deltaY}px)`;
      animated.push(element);
    }

    previousColumnRectsRef.current = nextRects;
    previousColumnOrderRef.current = currentOrder;

    const orderChanged =
      currentOrder.length !== previousOrder.length || currentOrder.some((id, index) => id !== previousOrder[index]);

    const resetAnimatedStyles = () => {
      for (const element of animated) {
        element.style.transition = "";
        element.style.transform = "";
      }
    };
    if (animated.length === 0 || !orderChanged) {
      resetAnimatedStyles();
      return;
    }

    const frame = window.requestAnimationFrame(() => {
      for (const element of animated) {
        element.style.transition = "transform 160ms ease, opacity 160ms ease";
        element.style.transform = "translate(0, 0)";
      }
    });

    const cleanupTimer = window.setTimeout(resetAnimatedStyles, 220);

    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(cleanupTimer);
      // A newer layout can interrupt FLIP before the timer runs.
      resetAnimatedStyles();
    };
  }, [columns]);

  const realtimeMentionKeySignature = state.currentUser
    ? JSON.stringify({
        username: state.currentUser.username,
        firstName: state.currentUser.first_name ?? "",
        notifyProps: state.currentUser.notify_props ?? {},
        groupNames: state.currentUser.mention_group_names ?? [],
        collapsedReplyThreads:
          state.currentUser.collapsed_reply_threads === true,
      })
    : "";
  const realtimeMentionKeys = useMemo(
    () =>
      state.currentUser
        ? getMattermostMentionKeys(state.currentUser)
        : [],
    [realtimeMentionKeySignature],
  );

  useEffect(() => {
    if (!state.username) {
      return;
    }

    let websocketEffectActive = true;
    let postedEventMetadataSequence = 0;
    const pendingPostedEventMetadata = new Map<string, number>();

    const publishPostedEvent = (event: PostedEvent, privacyEpoch = bodyCachePrivacyEpoch()) => {
      if (
        !websocketEffectActive ||
        privacyEpoch !== bodyCachePrivacyEpoch() ||
        deletedPostIdsRef.current.has(event.post.id)
      ) {
        return;
      }

      const channelWideMentionsEnabled =
        state.currentUser?.notify_props?.channel === "true";
      const mentionsCurrentUser = state.userId
        ? postMatchesRealtimeMentionCandidate(
            event.post,
            event.channelType,
            state.userId,
            realtimeMentionKeys,
            event.mentionsUser,
            channelWideMentionsEnabled,
          )
        : false;
      const localEvent: PostedEvent = {
        ...event,
        // Recompute this from the current user's notification keys. The
        // generic WebSocket parser recognizes @channel/@all/@here, but it
        // does not know whether this user disabled channel-wide mentions.
        mentionsUser: mentionsCurrentUser,
      };
      debugLog("app.ws.posted", {
        eventType: localEvent.eventType,
        channelId: localEvent.channelId,
        channelType: localEvent.channelType ?? null,
        teamId: localEvent.teamId ?? null,
        mentionsUser: localEvent.mentionsUser,
        postId: localEvent.post.id,
      });
      setPostedEvents((current) =>
        appendPostedEvent(current, localEvent, POSTED_EVENT_BUFFER_SIZE),
      );
      invalidatePostThreadContext(localEvent.post.root_id || localEvent.post.id);
      if (localEvent.eventType === "post_edited") {
        invalidatePostByIdCache(localEvent.post.id);
      }

      const mentionScope = realtimeMentionScopeRef.current;
      const affectsMentionScope =
        mentionScope.hasAllMentionsColumn ||
        (
          localEvent.teamId &&
          mentionScope.teamIds.has(localEvent.teamId)
        ) ||
        localEvent.channelType === "D" ||
        localEvent.channelType === "G";
      const commentsNotify =
        state.currentUser?.notify_props?.comments;
      const needsImplicitMentionContext =
        mentionScope.hasAnyMentionsColumn &&
        affectsMentionScope &&
        !localEvent.mentionsUser &&
        Boolean(localEvent.post.root_id) &&
        localEvent.post.user_id !== state.userId &&
        state.currentUser?.collapsed_reply_threads !== true &&
        (commentsNotify === "root" || commentsNotify === "any");
      const rootId = localEvent.post.root_id;
      if (
        needsImplicitMentionContext &&
        rootId &&
        implicitMentionReconcilePostIdsRef.current.size <
          MAX_IMPLICIT_MENTION_RECONCILES_IN_FLIGHT &&
        !implicitMentionReconcilePostIdsRef.current.has(localEvent.post.id)
      ) {
        implicitMentionReconcilePostIdsRef.current.add(localEvent.post.id);
        debugLog("app.ws.mention-context-reconcile", {
          teamId: localEvent.teamId ?? null,
          channelId: localEvent.channelId,
          postId: localEvent.post.id,
          rootId,
        });
        const threadContext =
          commentsNotify === "any"
            ? getPostThreadSinceWithMetadata(rootId, 0, 200, 200)
            : Promise.resolve({
                posts: [] as MattermostPost[],
                truncated: false,
              });
        void Promise.all([
          getPostsByIds([rootId]),
          threadContext,
        ])
          .then(([rootPosts, { posts: threadPosts, truncated }]) => {
            if (
              !websocketEffectActive ||
              privacyEpoch !== bodyCachePrivacyEpoch() ||
              deletedPostIdsRef.current.has(localEvent.post.id)
            ) {
              return;
            }
            const reconciledThreadPosts = [
              ...threadPosts.filter(
                (post) => post.id !== localEvent.post.id
              ),
              localEvent.post,
            ];
            if (
              !postMatchesBoundedImplicitMention(
                localEvent.post,
                rootPosts[0],
                reconciledThreadPosts,
                {
                  currentUserId: state.userId ?? "",
                  collapsedReplyThreads: false,
                  commentsNotify,
                },
                truncated,
              )
            ) {
              return;
            }
            setPostedEvents((current) =>
              appendPostedEvent(
                current,
                { ...localEvent, mentionsUser: true },
                POSTED_EVENT_BUFFER_SIZE,
              )
            );
          })
          .catch((error: unknown) => {
            debugLog("app.ws.mention-context-reconcile-failed", {
              postId: localEvent.post.id,
              message:
                error instanceof Error ? error.message : String(error),
            });
          })
          .finally(() => {
            implicitMentionReconcilePostIdsRef.current.delete(
              localEvent.post.id,
            );
          });
      }
    };

    const disconnect = connectMattermostWebSocket({
      userId: state.userId,
      username: state.username,
      enabled: effectiveRealtimeEnabled && !state.sessionExpired &&
        deckSettings.wsPatServerUrl === normaliseServerUrl(getMattermostUrl("/")),
      token: deckSettings.wsPat,
      registerRetry: retry => { retryWebSocketRef.current = retry; },
      onReconnect: () => {
        debugLog("app.ws.reconnect-refresh", { reason: "websocket-reconnect" });
        setStateRefreshNonce((current) => current + 1);
        setReconnectNonce((current) => current + 1);
      },
      onPosted: (event) => {
        const privacyEpoch = bodyCachePrivacyEpoch();
        if (websocketEffectActive && !deletedPostIdsRef.current.has(event.post.id)) recordPostSyncSuccess(privacyEpoch);
        pendingPostedEventMetadata.delete(event.post.id);
        publishPostedEvent(event, privacyEpoch);
        if (!postedEventNeedsChannelMetadata(event)) {
          return;
        }

        const metadataSequence = ++postedEventMetadataSequence;
        pendingPostedEventMetadata.set(event.post.id, metadataSequence);
        void getChannelsByIds([event.channelId])
          .then(([channel]) => {
            if (
              !websocketEffectActive ||
              privacyEpoch !== bodyCachePrivacyEpoch() ||
              !channel ||
              pendingPostedEventMetadata.get(event.post.id) !==
                metadataSequence ||
              deletedPostIdsRef.current.has(event.post.id)
            ) {
              return;
            }
            publishPostedEvent(
              withPostedEventChannelMetadata(event, channel),
              privacyEpoch,
            );
          })
          .catch((error: unknown) => {
            if (
              websocketEffectActive &&
              privacyEpoch === bodyCachePrivacyEpoch() &&
              pendingPostedEventMetadata.get(event.post.id) ===
                metadataSequence
            ) {
              debugLog("app.ws.posted-channel-metadata-failed", {
                channelId: event.channelId,
                postId: event.post.id,
                message:
                  error instanceof Error ? error.message : String(error),
              });
              // A bounded mentions refresh is the fallback if the targeted
              // lookup is temporarily unavailable.
              scheduleMentionReconcile("posted-channel-metadata-failed");
            }
          })
          .finally(() => {
            if (
              pendingPostedEventMetadata.get(event.post.id) ===
              metadataSequence
            ) {
              pendingPostedEventMetadata.delete(event.post.id);
            }
          });
      },
      onPostDeleted: (postId) => {
        debugLog("app.ws.post-deleted", { postId });
        pendingPostedEventMetadata.delete(postId);
        invalidatePostByIdCache(postId);
        setPostedEvents((current) =>
          current.filter((event) => event.post.id !== postId),
        );
        const nextDeletedPostIds = [
          ...Array.from(deletedPostIdsRef.current).filter(
            (currentPostId) => currentPostId !== postId,
          ),
          postId,
        ].slice(-POSTED_EVENT_BUFFER_SIZE);
        deletedPostIdsRef.current = new Set(nextDeletedPostIds);
        setDeletedPostIds(nextDeletedPostIds);
      },
      onUserUpdated: (user) => { updateUsersRef.current([user]); },
      onDisplayPreferenceChanged: () => setStateRefreshNonce((current) => current + 1),
      onSavedPostsChanged: nativeSavedPosts?.receive,
      onMentionMetadataChanged: () => {
        debugLog("app.ws.mention-metadata-refresh", {
          reason: "mention-definition-changed",
        });
        invalidateMentionMetadataCaches();
        setMentionMetadataNonce((current) => current + 1);
        setStateRefreshNonce((current) => current + 1);
        scheduleMentionReconcile("mention-definition-changed");
      },
      onUnreadChanged: (change) => {
        const hasChannelMarkers =
          Object.keys(change.channelLastViewedAt).length > 0;
        const hasThreadMarkers =
          Object.keys(change.threadLastViewedAt).length > 0;
        if (hasChannelMarkers || hasThreadMarkers) {
          debugLog("app.ws.unread-local-update", {
            eventType: change.eventType,
            channelCount: Object.keys(change.channelLastViewedAt).length,
            threadCount: Object.keys(change.threadLastViewedAt).length,
          });
          setRealtimeReadMarkers((current) =>
            mergeMentionReadMarkers(current, change)
          );
          return;
        }

        if (isChannelReadStateEvent(change.eventType)) {
          if (change.channelIds.length === 0) {
            debugLog("app.ws.unread-local-noop", {
              eventType: change.eventType,
              reason: "channel-read-event-without-markers",
            });
            return;
          }
          debugLog("app.ws.unread-marker-lookup", {
            eventType: change.eventType,
            channelCount: change.channelIds.length,
          });
          void Promise.all(
            change.channelIds.map(async (channelId) => {
              for (let attempt = 0; attempt < 2; attempt += 1) {
                try {
                  return await getMyChannelMember(channelId, { fresh: true });
                } catch (error) {
                  if (
                    isMattermostSessionExpiredError(error) ||
                    attempt === 1
                  ) {
                    return null;
                  }
                  await new Promise((resolve) =>
                    window.setTimeout(resolve, 750)
                  );
                  if (!websocketEffectActive) {
                    return null;
                  }
                }
              }
              return null;
            }),
          ).then((members) => {
            if (!websocketEffectActive) {
              return;
            }
            const channelLastViewedAt = Object.fromEntries(
              members.flatMap((member) =>
                member?.channel_id && member.last_viewed_at !== undefined
                  ? [[
                      member.channel_id,
                      Math.max(0, member.last_viewed_at),
                    ] as const]
                  : []
              ),
            );
            if (Object.keys(channelLastViewedAt).length > 0) {
              setRealtimeReadMarkers((current) =>
                mergeMentionReadMarkers(current, {
                  channelLastViewedAt,
                  threadLastViewedAt: {},
                })
              );
            } else {
              debugLog("app.ws.unread-marker-lookup-failed", {
                eventType: change.eventType,
                channelCount: change.channelIds.length,
                reason: "read-marker-will-reconcile-on-next-poll",
              });
            }
          });
          return;
        }

        if (
          change.eventType === "thread_read_changed" ||
          change.eventType === "post_unread"
        ) {
          if (change.eventType === "post_unread") {
            setRealtimeReadMarkers((current) =>
              invalidateMentionReadMarkers(current, change)
            );
          }
          debugLog("app.ws.unread-mentions-refresh", {
            eventType: change.eventType,
            reason: "read-marker-not-in-event",
          });
          scheduleMentionReconcile("read-marker-not-in-event");
          return;
        }

        debugLog("app.ws.unread-structural-refresh", {
          eventType: change.eventType,
          reason: "channel-or-membership-changed",
        });
        setStateRefreshNonce((current) => current + 1);
        setReconnectNonce((current) => current + 1);
      },
      onAuthFailure: (message) => {
        setRealtimeAuthError(message);
      },
    });
    return () => {
      websocketEffectActive = false;
      pendingPostedEventMetadata.clear();
      retryWebSocketRef.current = null;
      disconnect();
    };
  }, [
    deckSettings.wsPat,
    deckSettings.wsPatServerUrl,
    activeWebSocketScope,
    effectiveRealtimeEnabled,
    realtimeMentionKeys,
    scheduleMentionReconcile,
    nativeSavedPosts,
    state.sessionExpired,
    state.userId,
    state.username,
  ]);

  useEffect(() => {
    const handlePointerMove = (event: PointerEvent) => {
      const resizeState = resizeStateRef.current;
      if (!resizeState || event.pointerId !== resizeState.pointerId) {
        return;
      }

      // Preserve the point where the user grabbed the 14px handle. Using the
      // viewport edge directly makes a centered grab introduce a 7px jump and
      // can briefly move in the opposite direction.
      const nextWidth = (
        resizeState.startRailWidth +
        resizeState.startClientX -
        event.clientX
      );
      if (
        threadLayoutConstrainedRef.current &&
        !resizeState.overrideActivated
      ) {
        if (resizeState.startedThreadConstrained) {
          const dragDistance = Math.abs(
            resizeState.startClientX - event.clientX,
          );
          const normalizedNextWidth = clampUserRailWidth(
            nextWidth,
            maximumInteractiveRailWidth,
          );
          const renderedDelta = normalizedNextWidth - resizeState.startRailWidth;
          const pointerDelta = nextWidth - resizeState.startRailWidth;
          if (
            dragDistance < RAIL_RESIZE_DRAG_THRESHOLD_PX ||
            renderedDelta === 0 ||
            Math.sign(renderedDelta) !== Math.sign(pointerDelta)
          ) {
            return;
          }
        }

        resizeState.overrideActivated = true;
        resizeState.didMove = true;
        // Apply the pointer-derived width in the same turn as the override so
        // the rail never jumps back to the previously requested width.
        setRailWidth(nextWidth);
        setThreadLayoutOverride(true);
        return;
      }

      if (!resizeState.didMove) {
        if (event.clientX === resizeState.startClientX) {
          return;
        }
        resizeState.didMove = true;
      }
      pendingWidthRef.current = nextWidth;
      if (resizeFrameRef.current !== null) {
        return;
      }

      resizeFrameRef.current = window.requestAnimationFrame(() => {
        resizeFrameRef.current = null;
        if (pendingWidthRef.current !== null) {
          setRailWidth(pendingWidthRef.current);
          pendingWidthRef.current = null;
        }
      });
    };

    const finishResize = (event: PointerEvent) => {
      if (!resizeStateRef.current || event.pointerId !== resizeStateRef.current.pointerId) {
        return;
      }

      const didMove = resizeStateRef.current.didMove;
      resizeStateRef.current = null;
      setIsResizing(false);
      if (resizeFrameRef.current !== null) {
        window.cancelAnimationFrame(resizeFrameRef.current);
        resizeFrameRef.current = null;
      }
      if (pendingWidthRef.current !== null) {
        setRailWidth(pendingWidthRef.current);
        pendingWidthRef.current = null;
      }
      if (didMove) {
        persistRailWidth();
      }
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", finishResize);
    window.addEventListener("pointercancel", finishResize);

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", finishResize);
      window.removeEventListener("pointercancel", finishResize);
      if (resizeFrameRef.current !== null) {
        window.cancelAnimationFrame(resizeFrameRef.current);
        resizeFrameRef.current = null;
      }
      pendingWidthRef.current = null;
    };
  }, [maximumInteractiveRailWidth, persistRailWidth, setRailWidth]);

  useEffect(() => {
    const root = document.getElementById(DECK_ROOT_ID);
    if (!root) return;
    root.style.transition = isResizing ? "none" : "";
  }, [isResizing]);

  const handleResizeStart = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (!canResizeRail || !event.isPrimary || event.button !== 0) {
      return;
    }

    resizeStateRef.current = {
      pointerId: event.pointerId,
      didMove: false,
      startClientX: event.clientX,
      startRailWidth: railWidth,
      startedThreadConstrained: threadLayoutConstrained,
      overrideActivated: threadLayoutOverride,
    };
    setIsResizing(true);
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  };

  const handleResizeKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (!canResizeRail || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) {
      return;
    }

    const step = event.shiftKey ? 80 : 32;
    const nextWidth = railWidth + (event.key === "ArrowLeft" ? step : -step);
    if (threadLayoutConstrained) {
      setThreadLayoutOverride(true);
    }
    persistRailWidth(nextWidth);
    event.preventDefault();
  };

  const handleDrawerToggle = (event: React.MouseEvent<HTMLButtonElement>) => {
    // The same control remains mounted in both states and across account hydration.
    event.currentTarget.focus({ preventScroll: true });
    setPaneSettingsId(null);
    if (!effectiveDrawerOpen && threadLayoutMode === "collapsed") {
      setThreadLayoutOverride(true);
      if (!drawerOpen) {
        setDrawerOpen(true);
      }
      return;
    }

    setDrawerOpen(!drawerOpen);
  };

  const openSettings = (section: "appearance" | "connection") => {
    void chrome.runtime?.sendMessage?.({ type: "mattermost-deck:open-options", section }).catch(() => undefined);
  };
  const handleOpenSettings = () => openSettings("appearance");
  const handleOpenConnectionSettings = () => openSettings("connection");

  const toggleRailAdd = (button: HTMLButtonElement) => {
    const same = railAddButtonRef.current === button;
    railAddButtonRef.current = button;
    railAddMenuRef.current = button.closest<HTMLDivElement>("[data-deck-add-surface], .deck-column-tail");
    setRailAddAnchor(button);
    setShowAddMenu(false);
    setShowViewsMenu(false);
    setShowActionsMenu(false);
    setShowRailAddMenu(current => !current || !same);
  };

  const renderEmptyPaneAdd = (row: number) => (
    <div className="deck-empty-add-surface" data-deck-add-surface="">
      <button type="button" className="deck-button deck-topbar-button"
        data-add-row={row} data-deck-add-context="empty" aria-controls={RAIL_ADD_MENU_ID}
        aria-label={displayedColumns.length && layoutMode === "twoRows" ? i18n.t("deck.addToDeckRow", { row: row + 1 }) : undefined}
        aria-expanded={showRailAddMenu && railAddAnchor?.dataset.deckAddContext === "empty" &&
          railAddAnchor.dataset.addRow === String(row)}
        onClick={event => toggleRailAdd(event.currentTarget)}>
        <PlusIcon />{i18n.t("deck.addPaneLabel")}
      </button>
    </div>
  );

  const handleAddColumn = (
    type: DeckColumnType,
    defaults?: Partial<Pick<DeckColumn, "teamId" | "channelId" | "channelIds" | "teamLabel" | "channelLabel" | "query" | "unreadOnly" | "mentionReview" | "width" | "row" | "customTitle">>,
  ): string => {
    const fromHeader = !showRailAddMenu && (showAddMenu || (showActionsMenu && isCompactHeader));
    const addingRow = showRailAddMenu ? railAddButtonRef.current?.dataset.addNewRow === "true" : fromHeader && headerAddsRow;
    if (addingRow && (!layoutModeReady || rowCount >= MAX_DECK_ROWS)) return "";
    const triggerRow = showRailAddMenu ? Number(railAddButtonRef.current?.dataset.addRow)
      : fromHeader ? (addingRow ? lastOccupiedRow + 1 : headerExistingRow) : Number.NaN;
    const row = layoutMode === "twoRows" || columns?.some(column => column.row !== undefined)
      ? isDeckRow(triggerRow) ? triggerRow : 0 : undefined;
    if (activeReorder && showRailAddMenu && railAddAnchor?.dataset.deckAddContext === "reorder") {
      const next = createColumn(type, { row, ...defaults });
      setReorderDraft(draft => draft?.key === reorderKey ? {
        ...draft,
        // In one row, parked row numbers must not undo moves already in this draft.
        columns: layoutMode === "twoRows"
          ? [...draft.columns, next].sort((a, b) => (a.row ?? 0) - (b.row ?? 0))
          : [...draft.columns, next],
        lastAdded: { id: next.id, needsSetup: needsPaneSetup(type, defaults) },
      } : draft);
      setShowRailAddMenu(false);
      setPendingScrollColumnId(next.id);
      return next.id;
    }
    const startingRows = layoutMode === "row" && addingRow;
    if (fromHeader && autoPaneAdd && isDeckRow(triggerRow)) {
      recentHeaderAddRow.current = { key: layoutModeKey, row: triggerRow };
    }
    let nextId: string;
    if (startingRows) {
      const next = createColumn(type, { ...defaults, row: 1 });
      replaceColumns([...(columns ?? []).map(column => ({ ...column, row: 0 as const })), next]);
      changeLayoutMode("twoRows");
      nextId = next.id;
    } else {
      nextId = addColumn(type, { row, ...defaults }, layoutMode === "twoRows");
    }
    setPendingScrollColumnId(nextId);
    setPaneSettingsId(needsPaneSetup(type, defaults) ? nextId : null);
    setShowAddMenu(false);
    setShowViewsMenu(false);
    setShowActionsMenu(false);
    setShowRailAddMenu(false);
    return nextId;
  };

  // Use the same identity guard for rendering and activation: the host can
  // navigate before the menu and its callback have received the next state.
  const getCurrentWatchChannel = useCallback(() => {
    const channel = state.resolvedRouteChannel;
    return channel && channel.id === state.currentChannelId &&
      state.resolvedRouteIdentity === getCurrentRouteIdentity() ? channel : null;
  }, [state.currentChannelId, state.resolvedRouteIdentity, state.resolvedRouteChannel]);

  const handleAddCurrentChannelWatch = useCallback(() => {
    const channel = getCurrentWatchChannel();
    if (!channel) return "";
    const direct = isDirectMessageChannel(channel);
    return handleAddColumn(direct || !state.currentTeamId ? "dmWatch" : "channelWatch", {
      teamId: direct ? undefined : state.currentTeamId,
      channelId: channel.id,
    });
  }, [getCurrentWatchChannel, handleAddColumn, state.currentTeamId]);

  const renderAddPaneChoices = () => {
    const channel = getCurrentWatchChannel();
    const currentTarget = channel ? currentWatchTargetLabel(channel, userDirectory, state.userId, nameFormat) : undefined;
    return <>
      <AddPaneMenuActions canWatchCurrent={Boolean(channel)} currentTarget={currentTarget}
        onAdd={handleAddColumn} onWatchCurrent={handleAddCurrentChannelWatch} />
      {recentTargets.length > 0 && <DeckMenuSection section="recent" title={text.recentLabel}>
        {recentTargets.map(target => {
          const label = formatRecentTargetLabel(target);
          const description = target.teamLabel ? target.teamLabel + " / " + label : label;
          return <button key={target.type + ":" + target.teamId + ":" + target.channelId} type="button"
            className="deck-add-item deck-add-item--recent deck-recent-channel"
            onClick={() => handleAddColumn(target.type, { teamId: target.teamId || undefined, channelId: target.channelId })}
            aria-label={description} data-deck-tooltip={description}>
            <ViewMenuIcon kind="recent" />
            <span className="deck-recent-channel-label"><span>{label}</span><small>{target.teamLabel}</small></span>
          </button>;
        })}
      </DeckMenuSection>}
    </>;
  };

  const renderHeaderAddControls = () => <>
    {headerAddPlacementControl}
    {renderAddPaneChoices()}
  </>;

  useEffect(() => {
    if (!pendingScrollColumnId) {
      return;
    }
    const element = columnRefs.current[pendingScrollColumnId];
    if (!element) {
      return;
    }

    const frame = window.requestAnimationFrame(() => {
      element.scrollIntoView({
        behavior: getPreferredScrollBehavior(),
        block: "nearest",
        inline: "end",
      });
      showAddedPaneCue(element, pendingScrollColumnId);
      setPendingScrollColumnId(null);
    });

    return () => {
      window.cancelAnimationFrame(frame);
    };
  }, [displayedColumns, pendingScrollColumnId, showAddedPaneCue]);

  useEffect(() => {
    if (!showAddMenu && !showViewsMenu && !showActionsMenu && !showRailAddMenu) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing) {
        return;
      }
      if (showRailAddMenu && railAddButtonRef.current?.dataset.deckAddContext === "reorder") {
        event.preventDefault();
        event.stopPropagation();
      }

      const trigger = showRailAddMenu ? railAddButtonRef.current
        : showActionsMenu ? actionsMenuRef.current?.querySelector<HTMLButtonElement>(".deck-actions-button")
        : showViewsMenu ? viewsMenuRef.current?.querySelector<HTMLButtonElement>('button[aria-expanded]')
        : addMenuRef.current?.querySelector<HTMLButtonElement>('button[aria-expanded]');
      setShowAddMenu(false);
      setShowViewsMenu(false);
      setShowActionsMenu(false);
      setShowRailAddMenu(false);
      window.requestAnimationFrame(() => trigger?.focus());
    };

    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [showActionsMenu, showAddMenu, showRailAddMenu, showViewsMenu]);

  useLayoutEffect(() => {
    if (!showRailAddMenu) {
      setRailAddMenuPosition(null);
      return;
    }

    const shell = shellRef.current;
    const button = railAddAnchor;
    if (!shell || !button?.isConnected) {
      setShowRailAddMenu(false);
      return;
    }

    const updatePosition = () => {
      const shellRect = shell.getBoundingClientRect();
      const buttonRect = button.getBoundingClientRect();
      const margin = 12;
      const wantedMax = Math.round(Math.min(window.innerHeight * 0.76, 680));
      const belowTop = Math.max(margin, buttonRect.bottom - shellRect.top + 8);
      const aboveBottom = Math.max(margin, shellRect.bottom - buttonRect.top + 8);
      const below = shellRect.height - margin - belowTop;
      const above = shellRect.height - margin - aboveBottom;
      const openBelow = below >= wantedMax || below >= above;
      const available = Math.max(below, above);
      // A compact rail may have too little room on either side of its trigger.
      // In that case give the grouped menu the full rail and keep its body scrollable.
      const overlay = available < 200;
      const maxHeight = Math.max(0, Math.floor(Math.min(wantedMax, overlay ? shellRect.height - margin * 2 : available)));
      const menuWidth = Math.min(320, shellRect.width - 2 * margin);
      const right = Math.max(margin, Math.min(shellRect.right - buttonRect.right, shellRect.width - menuWidth - margin));
      setRailAddMenuPosition({ top: overlay ? margin : openBelow ? belowTop : "auto",
        bottom: !overlay && !openBelow ? aboveBottom : "auto", right, maxHeight });
    };

    updatePosition();
    window.addEventListener("resize", updatePosition);
    const scrollPositions = new Map([...shell.querySelectorAll<HTMLElement>(".deck-row-scroll, .deck-scroll-wrap")]
      .map(element => [element, [element.scrollLeft, element.scrollTop]] as const));
    const closeOnScroll = (event: Event) => {
      const element = event.target as HTMLElement;
      const position = scrollPositions.get(element);
      if (position && (position[0] !== element.scrollLeft || position[1] !== element.scrollTop)) setShowRailAddMenu(false);
    };
    shell.addEventListener("scroll", closeOnScroll, true);
    return () => {
      shell.removeEventListener("scroll", closeOnScroll, true);
      window.removeEventListener("resize", updatePosition);
    };
  }, [showRailAddMenu, railAddAnchor]);

  useEffect(() => {
    if (!showRailAddMenu || !railAddMenuPosition || !railAddAnchor?.dataset.deckAddContext) return;
    // Contextual launchers and the shared menu are not adjacent in the tab order.
    railAddOverlayMenuRef.current?.querySelector<HTMLButtonElement>("[data-pane-add-kind]")?.focus({ preventScroll: true });
  }, [showRailAddMenu, railAddAnchor, Boolean(railAddMenuPosition)]);

  useEffect(() => {
    if (!showAddMenu && !showViewsMenu && !showActionsMenu && !showRailAddMenu) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      const path = event.composedPath();
      const clickedInside =
        (addMenuRef.current && path.includes(addMenuRef.current)) ||
        (viewsMenuRef.current && path.includes(viewsMenuRef.current)) ||
        (actionsMenuRef.current && path.includes(actionsMenuRef.current)) ||
        (railAddMenuRef.current && path.includes(railAddMenuRef.current)) ||
        (railAddOverlayMenuRef.current && path.includes(railAddOverlayMenuRef.current));

      if (clickedInside) {
        return;
      }

      setShowAddMenu(false);
      setShowViewsMenu(false);
      setShowActionsMenu(false);
      setShowRailAddMenu(false);
    };

    const target: EventTarget = shadowRoot ?? document;
    target.addEventListener("pointerdown", handlePointerDown as EventListener, true);
    return () => {
      target.removeEventListener("pointerdown", handlePointerDown as EventListener, true);
    };
  }, [showActionsMenu, showAddMenu, showRailAddMenu, showViewsMenu]);

  const handleSaveCurrentView = () => {
    if (!columns?.length || !layoutModeReady) return;
    // Window prompts can be silently dismissed by an embedded or controlled browser.
    saveViewTriggerRef.current = (showActionsMenu ? actionsMenuRef : viewsMenuRef).current?.querySelector("button[aria-expanded]") ?? null;
    setSaveViewDraft("");
    setShowViewsMenu(false);
    setShowActionsMenu(false);
    setShowRailAddMenu(false);
  };

  const closeSaveCurrentView = () => {
    saveViewDialogRef.current?.close();
    setSaveViewDraft(null);
    saveViewTriggerRef.current?.focus({ preventScroll: true });
  };

  const submitSaveCurrentView = () => {
    const name = saveViewDraft?.trim();
    if (!name || !columns?.length || !layoutModeReady) return;
    saveView(name, snapshotPaneWidths(columns, paneWidthPreferences.generation), layoutMode, rowSplit, rowHeights, autoFitPaneWidths);
    closeSaveCurrentView();
  };

  const requestRemoveSavedView = (view: { id: string; name: string }) => {
    removeViewTriggerRef.current = (showActionsMenu ? actionsMenuRef : viewsMenuRef).current?.querySelector("button[aria-expanded]") ?? null;
    setPendingViewRemoval(view);
    setShowViewsMenu(false);
    setShowActionsMenu(false);
  };

  const closeRemoveSavedView = (confirmed: boolean) => {
    if (confirmed && pendingViewRemoval) removeView(pendingViewRemoval.id);
    removeViewDialogRef.current?.close();
    setPendingViewRemoval(null);
    removeViewTriggerRef.current?.focus({ preventScroll: true });
  };

  const handleLoadSavedView = (id: string) => {
    const view = getView(id);
    if (!view) {
      return;
    }

    setPaneSettingsId(null);
    restoreAfterPaneFocusRef.current = null;
    setFocusedColumnId(null);
    replaceColumns(restorePaneWidths(normaliseColumns(view.columns), paneWidthPreferences.generation));
    changeLayoutMode(view.layoutMode === "twoRows" ? "twoRows" : "row");
    changeRowSplit(normaliseRowSplit(view.rowSplit));
    changeRowHeights(view.rowHeights);
    changeAutoFitPaneWidths(view.autoFitPaneWidths === true);
    setShowViewsMenu(false);
    setShowActionsMenu(false);
    setShowRailAddMenu(false);
  };

  const renderSavedViewControls = () => {
    const help = i18n.t("deck.saveCurrentSetHelp");
    return <>
      <div className="deck-add-menu-title deck-add-menu-title--secondary">{text.savedSetsLabel}</div>
      <button type="button" className="deck-add-item deck-save-current-set" disabled={!columns?.length || !layoutModeReady}
        data-deck-tooltip={help} aria-description={help} onClick={handleSaveCurrentView}>
        <ViewMenuIcon kind="save" /><span className="deck-save-set-label">{text.saveCurrentSet}</span>
        <span className="deck-saved-set-info" aria-hidden="true"><ViewMenuIcon kind="info" /></span>
      </button>
      {savedViews.map(view => {
        const removeLabel = text.removeSavedView(view.name);
        return <div key={view.id} className="deck-menu-row deck-saved-set-row">
          <button type="button" className="deck-add-item deck-add-item--recent deck-saved-set-load" onClick={() => handleLoadSavedView(view.id)}>
            <span>{view.name}</span>
            <small>{text.savedColumns(view.columns.length)}</small>
          </button>
          <button type="button" className="deck-icon-button deck-icon-button--ghost deck-saved-set-remove"
            onClick={() => requestRemoveSavedView(view)} aria-label={removeLabel} data-deck-tooltip={removeLabel}>
            <ViewMenuIcon kind="delete" />
          </button>
        </div>;
      })}
    </>;
  };

  const handleExportLayout = () => {
    const payload = JSON.stringify({
      columns: snapshotPaneWidths(columns ?? [], paneWidthPreferences.generation), layoutMode, rowSplit, rowHeights, autoFitPaneWidths,
    }, null, 2);
    const blob = new Blob([payload], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "mattermost-deck-layout.json";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
    setShowActionsMenu(false);
    setShowRailAddMenu(false);
  };

  const handleImportLayout = () => {
    importFileInputRef.current?.click();
  };

  const handleImportFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }

    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw) as { columns?: DeckColumn[]; layoutMode?: unknown; rowSplit?: unknown; rowHeights?: unknown; autoFitPaneWidths?: unknown };
      if (!Array.isArray(parsed.columns)) {
        return;
      }
      setPaneSettingsId(null);
      restoreAfterPaneFocusRef.current = null;
      setFocusedColumnId(null);
      replaceColumns(restorePaneWidths(normaliseColumns(parsed.columns), paneWidthPreferences.generation));
      changeLayoutMode(parsed.layoutMode === "twoRows" ? "twoRows" : "row");
      changeRowSplit(normaliseRowSplit(parsed.rowSplit));
      changeRowHeights(parsed.rowHeights);
      changeAutoFitPaneWidths(parsed.autoFitPaneWidths === true);
      setShowActionsMenu(false);
      setShowRailAddMenu(false);
    } catch {
      return;
    }
  };

  useEffect(() => {
    if (!__MATTERMOST_DECK_E2E_DEBUG__) {
      return;
    }

    if (!isDebugEnabled()) {
      delete window.__mattermostDeckDebug;
      return;
    }

    const debugShadowRoot = shadowRoot;

    window.__mattermostDeckDebug = {
      getState: () => ({
        contentMounted,
        stateStatus: state.status,
        initialLanguage: initialDeckLanguageRef.current,
        username: state.username,
        routeKey: currentRouteKey,
        currentTeamId: state.currentTeamId,
        currentChannelId: state.currentChannelId,
        currentTeamLabel: state.currentTeamLabel,
        currentChannelLabel: state.currentChannelLabel,
        wsStatus,
        drawerOpen,
        effectiveDrawerOpen,
        railWidth,
        requestedRailWidth,
        focusedColumnId,
        maximumInteractiveRailWidth,
        autoAdjustThreadLayout: deckSettings.autoAdjustThreadLayout,
        canResizeRail,
        threadLayoutMode: (
          threadLayoutOverride &&
          hostLayout.rightSidebarWidth > 0 &&
          threadLayoutMode !== "collapsed"
            ? "override"
            : threadLayoutMode
        ),
        hostLayout,
        hostLayoutMeasurementCount,
        userTimingMeasureCount:
          window.performance.getEntriesByType("measure").length,
        horizontalScrollLeft: scrollWrapRef.current?.scrollLeft ?? 0,
        columns: (columns ?? []).map((column) => ({
          id: column.id,
          type: column.type,
          teamId: column.teamId,
          channelId: column.channelId,
          query: column.query,
          unreadOnly: column.unreadOnly,
        })),
      }),
      getThemeState: () => ({
        initialSource: mattermostThemeState.initialSource,
        activeTheme: deckSettings.theme,
        style: toDeckDebugStyleRecord(mattermostThemeStyle) ?? {},
        cacheKey: deckSettings.theme === "mattermost" ? getMattermostThemeCacheStorageKey() : null,
        cachedStyle: deckSettings.theme === "mattermost"
          ? toDeckDebugStyleRecord(loadCachedMattermostThemeStyle())
          : null,
      }),
      addColumn: handleAddColumn,
      updateColumn,
      moveColumn,
      removeColumn,
    };

    const debugApi = window.__mattermostDeckDebug;

    const handleDebugRequest = (event: Event) => {
      const customEvent = event as CustomEvent<{
        id?: string;
        action?: string;
        payload?: Record<string, unknown>;
      }>;
      const requestId = customEvent.detail?.id;
      const action = customEvent.detail?.action;
      const payload = customEvent.detail?.payload ?? {};
      if (!requestId || !action) {
        return;
      }

      const getDebugColumnScope = (
        columnId: unknown,
      ): Element | ShadowRoot | null => {
        if (!debugShadowRoot) {
          return null;
        }
        if (typeof columnId !== "string" || !columnId) {
          return debugShadowRoot;
        }
        return Array.from(
          debugShadowRoot.querySelectorAll("[data-deck-column-id]"),
        ).find(
          (element) =>
            element.getAttribute("data-deck-column-id") === columnId,
        ) ?? null;
      };

      let result: unknown = null;
      if (action === "getState") {
        result = debugApi?.getState() ?? null;
      } else if (action === "getPerformanceSettings") {
        result = getPerformanceSettings();
      } else if (action === "getApiActivity") {
        const { totalRequests, activeRequestSlots, queuedRequests } = getApiPerformanceSnapshot();
        result = { totalRequests, activeRequestSlots, queuedRequests };
      } else if (action === "reconcileMentions") {
        scheduleMentionReconcile("e2e-reconcile");
        result = true;
      } else if (action === "setHorizontalScrollLeft") {
        const next = Number(payload.value);
        if (scrollWrapRef.current && Number.isFinite(next)) {
          scrollWrapRef.current.scrollLeft = next;
          lastHorizontalScrollLeftRef.current = scrollWrapRef.current.scrollLeft;
          result = scrollWrapRef.current.scrollLeft;
        }
      } else if (action === "clearColumnFocus") {
        setFocusedColumnId(null);
        result = true;
      } else if (action === "ensureDrawerOpen") {
        if (!effectiveDrawerOpen) {
          setThreadLayoutOverride(true);
          if (!drawerOpen) {
            setDrawerOpen(true);
          }
        }
        result = true;
      } else if (action === "getThemeState") {
        result = debugApi?.getThemeState() ?? null;
      } else if (action === "addColumn") {
        result = handleAddColumn(
          payload.type as DeckColumnType,
          payload.defaults as Partial<Pick<DeckColumn, "teamId" | "channelId" | "teamLabel" | "channelLabel" | "query" | "unreadOnly" | "mentionReview" | "width" | "row" | "customTitle">> | undefined,
        );
      } else if (action === "updateColumn") {
        updateColumn(
          payload.id as string,
          payload.patch as Partial<Pick<DeckColumn, "teamId" | "channelId" | "teamLabel" | "channelLabel" | "query" | "unreadOnly" | "mentionReview" | "width" | "row" | "customTitle">>,
        );
      } else if (action === "moveColumn") {
        moveColumn(payload.id as string, payload.direction as "left" | "right");
      } else if (action === "removeColumn") {
        removeColumn(payload.id as string);
      } else if (action === "getColumnState") {
        result = window.__mattermostDeckDebugColumnState?.[payload.id as string] ?? null;
      } else if ((action === "getPostWindowMetrics" || action === "scrollPostWindow") && debugShadowRoot) {
        const allLists = Array.from(debugShadowRoot.querySelectorAll<HTMLElement>(".deck-list-viewport"));
        const scope = payload.id ? getDebugColumnScope(payload.id) : debugShadowRoot;
        const list = Array.from(scope?.querySelectorAll<HTMLElement>(".deck-list-viewport") ?? [])
          .sort((a, b) => b.querySelectorAll("[data-deck-post-id]").length - a.querySelectorAll("[data-deck-post-id]").length)[0];
        if (list && action === "scrollPostWindow") {
          list.closest(".deck-column")?.scrollIntoView({ block: "nearest", inline: "center" });
          if (payload.focus === "first") {
            list.querySelector<HTMLElement>(".deck-card--post[tabindex], .deck-post-keyboard-open")?.focus();
          }
          if (payload.focus === "clear" && debugShadowRoot.activeElement instanceof HTMLElement) debugShadowRoot.activeElement.blur();
          list.scrollTop = payload.edge === "end" ? list.scrollHeight : 0;
        }
        const rows = Array.from(list?.querySelectorAll<HTMLElement>("[data-deck-post-id]") ?? []);
        result = { id: list?.closest("[data-deck-column-id]")?.getAttribute("data-deck-column-id") ?? null,
          postRows: allLists.reduce((count, item) => count + item.querySelectorAll("[data-deck-post-id]").length, 0),
          renderedPostRows: allLists.reduce((count, item) => count + item.querySelectorAll('[data-deck-post-rendered="true"]').length, 0),
          count: rows.length, rendered: rows.filter(row => row.dataset.deckPostRendered === "true").length,
          first: rows[0]?.dataset.deckPostRendered, last: rows.at(-1)?.dataset.deckPostRendered,
          ids: rows.map(row => row.dataset.deckPostId) };
      } else if (action === "getRenderedText" && debugShadowRoot) {
        result = debugShadowRoot.textContent?.replace(/\s+/g, " ").trim() ?? "";
      } else if (action === "getHighlightTexts" && debugShadowRoot) {
        result = Array.from(debugShadowRoot.querySelectorAll("mark.search-highlight"))
          .map((element) => element.textContent?.trim() ?? "")
          .filter(Boolean);
      } else if (action === "getHighlightStyle" && debugShadowRoot) {
        const mark = debugShadowRoot.querySelector("mark.search-highlight");
        if (mark instanceof HTMLElement) {
          const style = window.getComputedStyle(mark);
          result = {
            color: style.color,
            backgroundColor: style.backgroundColor,
            boxShadow: style.boxShadow,
          };
        } else {
          result = null;
        }
      } else if (action === "getLoadingState" && debugShadowRoot) {
        const loadingState = debugShadowRoot.querySelector(".deck-loading-state");
        result = {
          present: Boolean(loadingState),
          spinnerPresent: Boolean(debugShadowRoot.querySelector(".deck-loading-spinner")),
          skeletonCount: debugShadowRoot.querySelectorAll(".deck-loading-skeleton").length,
          text: loadingState?.querySelector("strong")?.textContent?.trim() ?? null,
        };
      } else if (action === "getMentionLoadingProgress" && debugShadowRoot) {
        const columnScope = getDebugColumnScope(payload.id);
        const progressState = columnScope?.querySelector(
          ".deck-column-loading-status",
        );
        result = {
          present: Boolean(progressState),
          spinnerPresent: Boolean(
            progressState?.querySelector(".deck-loading-spinner"),
          ),
          text: progressState?.textContent?.replace(/\s+/g, " ").trim() ?? null,
          completed: Number(
            progressState?.getAttribute("data-completed") ?? 0,
          ),
          total: Number(
            progressState?.getAttribute("data-total") ?? 0,
          ),
        };
      } else if (
        action === "getMentionPresentationState" &&
        debugShadowRoot
      ) {
        const columnScope = getDebugColumnScope(payload.id);
        const viewport = columnScope?.querySelector(
          ".deck-list-viewport",
        );
        const firstPostCard = columnScope?.querySelector(
          ".deck-card--post",
        );
        const progressState = columnScope?.querySelector(
          ".deck-column-loading-status",
        );
        const updateButton = columnScope?.querySelector(
          ".deck-mention-updates-button",
        );
        const viewportRect =
          viewport instanceof HTMLElement
            ? viewport.getBoundingClientRect()
            : null;
        const firstPostRect =
          firstPostCard instanceof HTMLElement
            ? firstPostCard.getBoundingClientRect()
            : null;
        result = {
          progressPresent: Boolean(progressState),
          updateButtonPresent: Boolean(updateButton),
          updateCount: Number(
            updateButton?.getAttribute("data-update-count") ?? 0,
          ),
          newMentionCount: Number(updateButton?.getAttribute("data-new-count") ?? 0),
          updateButtonText:
            updateButton?.textContent?.replace(/\s+/g, " ").trim() ??
            null,
          newPostsButtonPresent: Boolean(
            columnScope?.querySelector(".deck-new-posts-button"),
          ),
          newPostCount: Number(
            columnScope
              ?.querySelector(".deck-new-posts-button")
              ?.getAttribute("data-new-post-count") ?? 0,
          ),
          listFocused: Boolean(
            debugShadowRoot.activeElement?.matches(
              "[data-deck-mention-apply-focus='true']",
            ),
          ),
          skeletonCount:
            columnScope?.querySelectorAll(
              ".deck-loading-skeleton",
            ).length ?? 0,
          viewportTop: viewportRect?.top ?? null,
          viewportHeight: viewport instanceof HTMLElement ? viewport.clientHeight : null,
          viewportScrollTop:
            viewport instanceof HTMLElement
              ? viewport.scrollTop
              : null,
          firstPostTop: firstPostRect?.top ?? null,
          firstPostHeight: firstPostRect?.height ?? null,
        };
      } else if (
        action === "setMentionScrollTop" &&
        debugShadowRoot
      ) {
        const columnScope = getDebugColumnScope(payload.id);
        const viewport = columnScope?.querySelector(
          ".deck-list-viewport",
        );
        if (viewport instanceof HTMLElement) {
          const nextScrollTop = Number(payload.value);
          viewport.scrollTop = Number.isFinite(nextScrollTop)
            ? nextScrollTop
            : 0;
          viewport.dispatchEvent(new Event("scroll", {
            bubbles: true,
          }));
          result = viewport.scrollTop;
        }
      } else if (
        action === "markMentionInteraction" &&
        debugShadowRoot
      ) {
        const columnScope = getDebugColumnScope(payload.id);
        const viewport = columnScope?.querySelector(
          ".deck-list-viewport",
        );
        if (viewport instanceof HTMLElement) {
          viewport.dispatchEvent(new PointerEvent("pointerdown", {
            bubbles: true,
          }));
          result = true;
        } else {
          result = false;
        }
      } else if (
        action === "applyMentionUpdates" &&
        debugShadowRoot
      ) {
        const columnScope = getDebugColumnScope(payload.id);
        const updateButton = columnScope?.querySelector(
          ".deck-mention-updates-button",
        );
        if (updateButton instanceof HTMLButtonElement) {
          updateButton.click();
          result = true;
        } else {
          result = false;
        }
      } else if (
        action === "clickMentionControl" &&
        debugShadowRoot
      ) {
        const columnScope = getDebugColumnScope(payload.id);
        const control = String(payload.control ?? "");
        let button: Element | null = null;
        if (["expandControls", "collapseControls", "toggleControls"].includes(control)) {
          const toggle = columnScope?.querySelector("[data-pane-settings-toggle]");
          const isOpen = toggle?.getAttribute("aria-expanded") === "true";
          if (toggle && ((control === "expandControls" && isOpen) || (control === "collapseControls" && !isOpen))) {
            result = true;
          } else {
            button = toggle ?? null;
          }
        } else if (control === "applyUpdates") {
          button = columnScope?.querySelector(
            ".deck-mention-updates-button",
          ) ?? null;
        } else if (control === "jumpLatest") {
          button = columnScope?.querySelector(
            ".deck-new-posts-button",
          ) ?? null;
        } else {
          if (["moveLeft", "moveRight", "refresh", "pause", "focus"].includes(control)) {
            button = columnScope?.querySelector(`[data-pane-control="${control}"]`) ?? null;
          }
        }
        if (
          button instanceof HTMLButtonElement &&
          !button.disabled
        ) {
          button.click();
          result = true;
        } else if (result !== true) {
          result = false;
        }
      } else if (action === "getPostCardState" && debugShadowRoot) {
        const textToFind = String(payload.text ?? "");
        const columnScope = getDebugColumnScope(payload.columnId);
        const postCard = Array.from(
          columnScope?.querySelectorAll(".deck-card--post") ?? [],
        ).find((card) => card.textContent?.includes(textToFind));
        const viewport = postCard?.closest(".deck-list-viewport");
        const postRect =
          postCard instanceof HTMLElement
            ? postCard.getBoundingClientRect()
            : null;
        const viewportRect =
          viewport instanceof HTMLElement
            ? viewport.getBoundingClientRect()
            : null;
        result = {
          present: Boolean(postCard),
          clickable: postCard?.classList.contains(
            "deck-card--clickable",
          ) ?? false,
          role: postCard?.getAttribute("role") ?? null,
          keyboardOpen: Boolean(postCard?.matches('[role="button"][tabindex="0"]') ||
            postCard?.querySelector("button.deck-post-keyboard-open:not(:disabled)")),
          top: postRect?.top ?? null,
          height: postRect?.height ?? null,
          // A pointer click needs the card's own horizontal span: the pane is
          // narrower than the deck, and its floating controls sit at the pane's
          // right edge, which the deck's own centre line can run straight into.
          left: postRect?.left ?? null,
          right: postRect?.right ?? null,
          relativeTop:
            postRect && viewportRect
              ? postRect.top - viewportRect.top
              : null,
          viewportTop: viewportRect?.top ?? null,
          // A pointer click has to land inside the scroller, not merely below
          // its top edge: a short list clamps its scroll with the last card
          // still hanging past the fold.
          viewportBottom: viewportRect?.bottom ?? null,
          viewportScrollTop:
            viewport instanceof HTMLElement
              ? viewport.scrollTop
              : null,
        };
      } else if (action === "getUnreadDebugInfo" && debugShadowRoot) {
        result = {
          shellTheme: debugShadowRoot.querySelector(".deck-shell")?.getAttribute("data-theme") ?? null,
          postCardCount: debugShadowRoot.querySelectorAll(".deck-post-card").length,
          unreadSeparatorCount: debugShadowRoot.querySelectorAll(".deck-list-separator--unread").length,
          separatorLabels: Array.from(debugShadowRoot.querySelectorAll(".deck-list-separator"))
            .map((element) => element.textContent?.trim() ?? "")
            .filter(Boolean),
        };
      } else if (action === "getUnreadMarkReadStyle" && debugShadowRoot) {
        const separator = debugShadowRoot.querySelector(".deck-list-separator--unread");
        const toggle = separator?.querySelector(".deck-unread-mark-read-toggle");
        if (separator instanceof HTMLElement && toggle instanceof HTMLElement) {
          separator.classList.add("deck-list-separator--preview-active");
          const style = window.getComputedStyle(toggle);
          result = {
            color: style.color,
            backgroundColor: style.backgroundColor,
            borderColor: style.borderColor,
            shellTheme: debugShadowRoot.querySelector(".deck-shell")?.getAttribute("data-theme") ?? null,
            actionLabelVisible: window.getComputedStyle(
              toggle.querySelector(".deck-unread-mark-read-toggle-label--action") as Element,
            ).display,
          };
          separator.classList.remove("deck-list-separator--preview-active");
        } else {
          result = null;
        }
      }

      window.dispatchEvent(new CustomEvent("mattermost-deck-debug-response", {
        detail: { id: requestId, result },
      }));
    };

    window.addEventListener("mattermost-deck-debug-request", handleDebugRequest as EventListener);

    return () => {
      window.removeEventListener("mattermost-deck-debug-request", handleDebugRequest as EventListener);
      delete window.__mattermostDeckDebug;
    };
  }, [
    columns,
    canResizeRail,
    contentMounted,
    currentRouteKey,
    deckSettings.autoAdjustThreadLayout,
    deckSettings.theme,
    drawerOpen,
    effectiveDrawerOpen,
    scheduleMentionReconcile,
    handleAddColumn,
    hostLayout,
    focusedColumnId,
    mattermostThemeState.initialSource,
    mattermostThemeStyle,
    maximumInteractiveRailWidth,
    moveColumn,
    railWidth,
    removeColumn,
    requestedRailWidth,
    state.currentChannelId,
    state.currentChannelLabel,
    state.currentTeamId,
    state.currentTeamLabel,
    state.status,
    state.username,
    threadLayoutMode,
    threadLayoutOverride,
    updateColumn,
    wsStatus,
  ]);

  const arrivalsById = new Map(arrivalPanes.map(pane => [pane.id, pane]));
  const displayedArrivals = (columns ?? []).flatMap(column => {
    const arrival = arrivalsById.get(column.id);
    return arrival && (!focusedColumnId || focusedColumnId === column.id) ? [{ ...arrival, type: column.type }] : [];
  });
  const arrivalMenuBadge = displayedArrivals.length > 0 ? (
    <span className="deck-pane-arrivals-badge" data-deck-pane-arrivals-count aria-hidden="true">
      {displayedArrivals.length > 99 ? "99+" : displayedArrivals.length}
    </span>
  ) : null;
  const renderPaneArrivals = () => displayedArrivals.length > 0 ? (
    <section className="deck-pane-arrivals" aria-label={i18n.t("deck.paneArrivalsTitle")}>
      <div className="deck-add-menu-title">{i18n.t("deck.paneArrivalsTitle")}</div>
      {displayedArrivals.map(({ id, title, subtitle, count, jump, type }) => (
        <button type="button" key={id} className="deck-add-item deck-pane-arrival-target" data-deck-arrival-pane={id}
          aria-label={i18n.t("deck.paneArrivalJumpLabel", { title: subtitle ? title + " / " + subtitle : title, count })}
          onClick={() => {
            const pane = columnRefs.current[id];
            if (!pane?.isConnected) return;
            setShowViewsMenu(false);
            setShowActionsMenu(false);
            revealArrivalPane(pane);
            const previousCue = pane.closest(".deck-columns")?.querySelector("[data-deck-arrival-revealed]");
            previousCue?.removeAttribute("data-deck-arrival-revealed");
            pane.setAttribute("data-deck-arrival-revealed", "");
            window.clearTimeout(arrivalFocusTimer.current);
            arrivalFocusTimer.current = window.setTimeout(() => pane.removeAttribute("data-deck-arrival-revealed"), 1100);
            jump();
          }}>
          <ColumnTypeBadge type={type} />
          <span className="deck-pane-arrival-name"><strong>{title}</strong>{subtitle ? <small>{subtitle}</small> : null}</span>
          <span className="deck-pane-arrival-count">{i18n.t("deck.paneArrivalCount", { count })}</span>
          <ArrowIcon direction="right" />
        </button>
      ))}
    </section>
  ) : null;

  const isInitialLoading =
    state.status === "loading" ||
    (columns === null && state.status !== "error");
  const theme = isDeckThemePreset(deckSettings.theme) ? "preset" : resolveTheme(deckSettings.theme);
  const handleReorderEscape = (event: React.KeyboardEvent<HTMLElement>) => {
    if (!activeReorder || event.key !== "Escape" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    finishReorder(false);
  };

  return (
    <ShadowRootContext.Provider value={shadowRoot}>
    <PaneSettingsContext.Provider value={paneSettingsContext}>
    <PaneReorderEntryContext.Provider value={reorderEntry}>
    <PostStyleContext.Provider value={isMattermostPostStyle}>
    <PostAvatarContext.Provider value={postAvatars}>
    <PostFoldingDisabledContext.Provider value={deckSettings.postFoldLines === POST_FOLD_DISABLED}>
    <PostLinkLabelsContext.Provider value={text.postLinkMenuLabels}>
    <NativeSavedPostsContext.Provider value={nativeSavedPosts}>
    <PostClockContext.Provider value={postClockValue}>
    <PostNameContext.Provider value={nameFormat}>
    <PostMentionNamesContext.Provider value={mentionNames}>
    <ResolvePostMentionsContext.Provider value={mentionLookup?.resolve ?? null}>
    <ReplyNotificationContext.Provider value={state.currentUser?.notify_props?.comments}>
    <PostSurroundingUsersContext.Provider value={state.userId ? ensureUsers : null}>
    <ShowPostReactionsContext.Provider value={deckSettings.loaded && deckSettings.showPostReactions}>
    <PaneArrivalsContext.Provider value={arrivalRegistry}>
    <PaneArrivalMuteContext.Provider value={arrivalMuteContext}>
    <DeckTooltipLayer root={shadowRoot} />
    <button
      type="button"
      className={`deck-resizer${isResizing ? " deck-resizer--active" : ""}`}
      data-resizing={isResizing && resizeStateRef.current?.didMove || undefined}
      lang={deckSettings.language}
      data-theme={theme}
      style={shellStyle}
      onPointerDown={event => { railTooltip.dismiss(); handleResizeStart(event); }}
      onPointerEnter={event => { if (canResizeRail) railTooltip.show(event, event.currentTarget, text.resizeDrag); }}
      onPointerLeave={railTooltip.dismiss}
      onKeyDownCapture={handleReorderEscape}
      onKeyDown={handleResizeKeyDown}
      disabled={!canResizeRail}
      role="separator"
      aria-orientation="vertical"
      aria-valuemin={Math.min(MIN_USABLE_COMPACT_RAIL_WIDTH, railWidth)}
      aria-valuemax={Math.max(railWidth, maximumInteractiveRailWidth)}
      aria-valuenow={railWidth}
      aria-label={text.resizeLabel}
      aria-keyshortcuts="ArrowLeft ArrowRight"
      aria-description={text.resizeDrag}
    >
      <span />
    </button>
    {canResizeRail && railTooltip.node}
    <aside
      ref={shellRef}
      className={`deck-shell${effectiveDrawerOpen ? "" : " deck-shell--collapsed"}`}
      aria-label="Mattermost Deck"
      onKeyDownCapture={handleReorderEscape}
      lang={deckSettings.language}
      data-theme={theme}
      data-theme-preset={isDeckThemePreset(deckSettings.theme) ? deckSettings.theme : undefined}
      data-post-style={deckSettings.postDisplayStyle}
      data-rail-resizing={isResizing || undefined}
      data-column-color-enabled={deckSettings.columnColorEnabled ? "true" : "false"}
      data-thread-layout-mode={
        threadLayoutOverride &&
        hostLayout.rightSidebarWidth > 0 &&
        threadLayoutMode !== "collapsed"
          ? "override"
          : threadLayoutMode
      }
      style={shellStyle}
    >
      <dialog
        ref={openPostDialogRef}
        className="deck-post-open-dialog deck-area-dialog"
        aria-labelledby="deck-post-open-question"
        onKeyDown={event => event.stopPropagation()}
        onClose={event => { if (!event.currentTarget.open) closePostDialog("cancel"); }}
        onCancel={(event) => {
          event.preventDefault();
          closePostDialog("cancel");
        }}
      >
        <p id="deck-post-open-question">{i18n.t(openReplyChoice ? "deck.openReplyChoice" : "deck.openPostConfirm")}</p>
        <div className={"deck-post-open-actions" + (openReplyChoice ? " deck-post-open-actions--reply" : "")}>
          <button type="button" className="deck-button deck-button--secondary" data-deck-post-open-cancel=""
            onClick={() => closePostDialog("cancel")}>{text.cancel}</button>
          {openReplyChoice && <button type="button" className="deck-button" data-deck-post-open-in-deck=""
            onClick={event => { if (event.detail <= 1) closePostDialog("deck"); }}>{i18n.t("deck.readThreadInDeck")}</button>}
          {(!openReplyChoice || pendingOpenPostRef.current?.mattermost) && <button type="button"
            className={"deck-button" + (openReplyChoice ? " deck-button--secondary" : "")} data-deck-post-open-native=""
            onClick={event => { if (event.detail <= 1) closePostDialog("mattermost"); }}>{i18n.t("options.openMattermost")}</button>}
        </div>
      </dialog>
      {saveViewDraft !== null && (
        <dialog className="deck-rename-dialog deck-area-dialog deck-save-view-dialog" ref={saveViewDialogRef}
          aria-labelledby="deck-save-view-title"
          onCancel={event => { event.preventDefault(); closeSaveCurrentView(); }}
          onKeyDown={event => {
            event.stopPropagation();
            if (event.key === "Enter" && event.nativeEvent.isComposing) event.preventDefault();
          }}>
          <form onSubmit={event => { event.preventDefault(); submitSaveCurrentView(); }}>
            <label id="deck-save-view-title" htmlFor="deck-save-view-name">{text.viewNamePrompt}</label>
            <input id="deck-save-view-name" autoFocus value={saveViewDraft}
              maxLength={80} onChange={event => setSaveViewDraft(event.target.value)} />
            <div>
              <button type="button" onClick={closeSaveCurrentView}>{text.cancel}</button>
              <button type="submit" disabled={!saveViewDraft.trim()}>{i18n.t("options.save")}</button>
            </div>
          </form>
        </dialog>
      )}
      {pendingViewRemoval && (
        <dialog className="deck-rename-dialog deck-area-dialog deck-delete-view-dialog" ref={removeViewDialogRef}
          aria-labelledby="deck-delete-view-title" aria-describedby="deck-delete-view-description"
          onCancel={event => { event.preventDefault(); closeRemoveSavedView(false); }}
          onKeyDown={event => event.stopPropagation()}>
          <form onSubmit={event => { event.preventDefault(); closeRemoveSavedView(true); }}>
            <strong id="deck-delete-view-title">{i18n.t("deck.deleteSavedSetTitle")}</strong>
            <p id="deck-delete-view-description">{i18n.t("deck.deleteSavedSetDescription", { name: pendingViewRemoval.name })}</p>
            <div>
              <button type="button" autoFocus onClick={() => closeRemoveSavedView(false)}>{text.cancel}</button>
              <button type="submit">{i18n.t("deck.deleteSavedSetAction")}</button>
            </div>
          </form>
        </dialog>
      )}
      {storageFailure ? <div className="deck-favorites-error" role="alert">
        {deckSettings.language === "ja" ? "設定の読み込み・保存に失敗しました。ページを再読み込みして再試行してください。" : "Settings could not be loaded or saved. Reload the page and try again."}
        <button type="button" className="deck-button" onClick={() => window.location.reload()}>{deckSettings.language === "ja" ? "再読み込み" : "Reload"}</button>
        <button type="button" className="deck-button" onClick={() => setStorageFailure(false)}>{text.close}</button>
      </div> : null}
      {savedPostOpenStatus && !storageFailure ? (
        <div className="deck-favorites-error deck-post-navigation-notice" role={savedPostOpenStatus === "error" ? "alert" : "status"}>
          <span>{i18n.t(savedPostOpenStatus === "error" ? "deck.savedPostOpenFailed" : "deck.savedPostOpening")}</span>
          <button type="button" className="deck-button" onClick={cancelSavedPostOpen}>
            {savedPostOpenStatus === "error" ? text.close : text.cancel}
          </button>
        </div>
      ) : null}
      <input
        ref={importFileInputRef}
        type="file"
        accept="application/json,.json"
        className="deck-hidden-file-input"
        onChange={handleImportFileChange}
      />
      <div className="deck-sr-only" aria-live="polite" aria-atomic="true">
        {threadLayoutAnnouncement}
      </div>
      <button
        ref={drawerToggleRef}
        type="button"
        className="deck-drawer-toggle"
        onClick={handleDrawerToggle}
        aria-controls={DECK_CONTENT_ID}
        aria-expanded={effectiveDrawerOpen}
        aria-label={effectiveDrawerOpen ? text.hideDeck : text.showDeck}
        data-deck-tooltip={effectiveDrawerOpen ? text.hideDeck : text.showDeck}
      >
        {effectiveDrawerOpen ? <DrawerToggleIcon open /> : <>
          <span className="deck-drawer-reopen" aria-hidden="true"><DrawerToggleIcon open={false} /></span>
          <DeckBrandIcon />
          <span className="deck-collapsed-banner" aria-hidden="true">{text.title}</span>
        </>}
      </button>
      {/* Account changes reset favorite data and pane state, not rail controls. */}
      <FavoritesProvider key={`${getMattermostUrl("/")}:${state.userId ?? ""}`} server={getMattermostUrl("/")} userId={state.userId} deletedPostIds={deletedPostIds}>
      {contentMounted && (
        <div
          ref={deckContentRef}
          id={DECK_CONTENT_ID}
          style={{ display: effectiveDrawerOpen ? "contents" : "none" }}
          onFocusCapture={() => {
            deckContentHadFocusRef.current = true;
          }}
          onBlurCapture={() => {
            window.requestAnimationFrame(() => {
              const activeElement = shadowRoot?.activeElement;
              deckContentHadFocusRef.current = Boolean(
                activeElement &&
                deckContentRef.current?.contains(activeElement),
              );
            });
          }}
        >
          <header className={`deck-topbar deck-topbar--compact${isCompactHeader ? " deck-topbar--collapsed" : ""}`}>
            <div className="deck-topbar-copy">
              <h1>
                <span>{text.title}</span>
                <span className="deck-version">v{APP_VERSION}</span>
              </h1>
              <p className="deck-meta deck-meta--compact">
                {state.username ? `${text.signedInAs} @${state.username}` : text.usingSession}
              </p>
            </div>
            {activeReorder ? <div className="deck-pane-reorder-toolbar" role="group" aria-busy={savingReorder || undefined} aria-label={i18n.t("deck.paneReorderActive")}>
              <span role="status" className="deck-pane-reorder-status">{i18n.t("deck.paneReorderActive")}</span>
              <button type="button" className="deck-button deck-button--secondary deck-topbar-button" data-pane-order-cancel="" disabled={savingReorder} onClick={() => finishReorder(false)}>{text.cancel}</button>
              <button type="button" className="deck-button deck-topbar-button" data-pane-order-done="" disabled={savingReorder} onClick={() => finishReorder(true)}>{i18n.t("deck.paneReorderDone")}</button>
            </div> : <div className="deck-topbar-actions">
              <ConnectionBadge health={apiHealth} notice={headerConnectionNotice} modeLabel={connectionModeLabel} compact={isCompactHeader} themeStyle={shellStyle} themeMode={resolveTheme(deckSettings.theme)} />
              <div className="deck-add-wrap deck-views-wrap" ref={viewsMenuRef}>
                <button
                  type="button"
                  className="deck-button deck-button--secondary deck-topbar-button"
                  onClick={() => {
                    setShowViewsMenu((current) => {
                      const next = !current;
                      if (next) {
                        setShowAddMenu(false);
                        setShowActionsMenu(false);
                        setShowRailAddMenu(false);
                      }
                      return next;
                    });
                  }}
                  disabled={columns === null || state.status === "loading"}
                  aria-expanded={showViewsMenu}
                  aria-controls={VIEWS_MENU_ID}
                  aria-label={displayedArrivals.length ? i18n.t("deck.paneArrivalsViewsLabel", { count: displayedArrivals.length }) : undefined}
                  aria-description={layoutModeReady && paneWidthsAreAutomatic ? i18n.t("deck.autoFitPaneWidths") : undefined}
                  data-views-auto-width={layoutModeReady && paneWidthsAreAutomatic || undefined}
                >
                  {layoutModeReady && paneWidthsAreAutomatic ? <ViewMenuIcon kind="width" /> : <ViewsIcon />}
                  <span className="deck-button-label">{text.viewsLabel}</span>
                  {arrivalMenuBadge}
                </button>
                {showViewsMenu ? (
                  <div id={VIEWS_MENU_ID} className="deck-add-menu deck-add-menu--views">
                    {renderPaneArrivals()}
                    <div className="deck-add-menu-title">{text.viewsLabel}</div>
                    {renderLayoutModeControls("views")}
                    {renderSavedViewControls()}
                  </div>
                ) : null}
              </div>
              <div className="deck-add-wrap" data-auto-pane-add={autoPaneAdd ? "" : undefined} ref={addMenuRef}>
                <button
                  type="button"
                  className="deck-button deck-topbar-button"
                  onClick={() => {
                    setHeaderAddPlacement("right");
                    setHeaderAddRowSelection(null);
                    setShowAddMenu((current) => {
                      const next = !current;
                      if (next) {
                        setShowViewsMenu(false);
                        setShowActionsMenu(false);
                        setShowRailAddMenu(false);
                      }
                      return next;
                    });
                  }}
                  disabled={columns === null || state.status === "loading"}
                  aria-expanded={showAddMenu}
                  data-deck-tooltip={isCompactHeader && autoPaneAdd ? i18n.t("deck.addPaneLabel") : undefined}
                  aria-controls={ADD_MENU_ID}
                >
                  <PlusIcon />
                  <span className="deck-button-label">{text.addLabel}</span>
                </button>
                {showAddMenu ? (
                  <div id={ADD_MENU_ID} className="deck-add-menu deck-add-menu--header-add">
                    {renderHeaderAddControls()}
                  </div>
                ) : null}
              </div>
              <div className="deck-add-wrap deck-actions-wrap" ref={actionsMenuRef}>
                <button
                  type="button"
                  className="deck-icon-button deck-icon-button--ghost deck-actions-button"
                  onClick={() => {
                    setHeaderAddPlacement("right");
                    setShowActionsMenu((current) => {
                      const next = !current;
                      if (next) {
                        setShowAddMenu(false);
                        setShowViewsMenu(false);
                        setShowRailAddMenu(false);
                      }
                      return next;
                    });
                  }}
                  aria-label={isCompactHeader && displayedArrivals.length ? i18n.t("deck.paneArrivalsMoreLabel", { count: displayedArrivals.length }) : text.moreActionsLabel}
                  aria-expanded={showActionsMenu}
                  aria-controls={ACTIONS_MENU_ID}
                >
                  <HamburgerIcon />
                  {isCompactHeader ? arrivalMenuBadge : null}
                </button>
                {showActionsMenu ? (
                  <div id={ACTIONS_MENU_ID} className="deck-add-menu deck-add-menu--compact">
                    <div className="deck-add-menu-title deck-more-menu-heading">
                      <span>{i18n.t("deck.moreMenuTitle")}</span>
                      <span className="deck-more-menu-status">{statusText}</span>
                    </div>
                    <DeckMenuSection section="settings" title={text.settingsLabel}>
                      <button type="button" className="deck-add-item" data-deck-menu-action="settings"
                        onClick={() => {
                          handleOpenSettings();
                          setShowActionsMenu(false);
                        }}>
                        <SettingsMenuLabel label={text.settingsButton} />
                      </button>
                    </DeckMenuSection>
                    {columns !== null && state.status !== "loading" && isCompactHeader && <>
                      {renderPaneArrivals()}
                      <div className="deck-add-menu-title deck-add-menu-title--secondary">{text.viewsLabel}</div>
                      {renderLayoutModeControls("actions")}
                      {renderSavedViewControls()}
                      {!autoPaneAdd && <>
                        <div className="deck-add-menu-title deck-add-menu-title--secondary">{text.choosePane}</div>
                        {renderHeaderAddControls()}
                      </>}
                    </>}
                    {columns !== null && state.status !== "loading" && <DeckMenuSection section="transfer" title={i18n.t("deck.layoutTransferGroup")}>
                      <button type="button" className="deck-add-item deck-layout-action" data-deck-menu-action="export" onClick={handleExportLayout}>
                        <ViewMenuIcon kind="export" /><span>{text.exportLayout}</span>
                      </button>
                      <button type="button" className="deck-add-item deck-layout-action" data-deck-menu-action="import" onClick={handleImportLayout}>
                        <ViewMenuIcon kind="import" /><span>{text.importLayout}</span>
                      </button>
                    </DeckMenuSection>}
                  </div>
                ) : null}
              </div>
            </div>}
          </header>

          <ConnectionNotice status={headerConnectionNotice} onRetry={handleConnectionRetry} />
          {featureUpdateNotice?.id === POST_STYLE_FEATURE_NOTICE.id && (
            <PostStyleUpdateBar applied={isMattermostPostStyle} toggle={postStyleNotice.toggle} dismiss={postStyleNotice.dismiss} />
          )}
          {showAutoWidthNotice && (
            <AutoWidthUpdateBar previewing={previewAutoWidth} start={async () => autoWidthTrial.start(scrollWrapRef.current)}
              undo={async () => autoWidthTrial.stop()} keep={acceptAutoWidthTrial} dismiss={dismissAutoWidthNotice} />
          )}
          {effectiveDrawerOpen && !focusedColumnId && !activeReorder && canUndoPaneMerge && paneMergeUndo &&
            <div className="deck-pane-merge-feedback" data-pane-merge-undo="">
              <span role="status">{i18n.t(paneMergeUndo.split ? "deck.mergedWatchSplitComplete" : "deck.paneMergeComplete", { count: paneMergeUndo.count })}</span>
              <button type="button" disabled={undoingPaneEdit} onClick={() => void undoPaneEdit()}>{i18n.t(paneMergeUndo.staged ? "deck.paneReorderUndo" : "deck.paneMergeUndo")}</button>
              <button type="button" disabled={undoingPaneEdit} className="deck-pane-merge-dismiss" aria-label={i18n.t("deck.close")} onClick={() => {
                columnRefs.current[paneMergeUndo.target]?.querySelector<HTMLButtonElement>("[data-pane-reorder-trigger]")?.focus({ preventScroll: true });
                setPaneMergeUndo(null);
              }}><CloseIcon /></button>
            </div>}
          {effectiveDrawerOpen && !focusedColumnId && !activeReorder && paneUndoConflict?.scope === paneMergeScope &&
            <div className="deck-pane-merge-feedback" data-pane-undo-conflict="">
              <span role="status">{i18n.t(paneUndoConflict.kind === "save" ? "deck.paneReorderSaveConflict" : "deck.paneUndoConflict")}</span>
              <button type="button" className="deck-pane-merge-dismiss" aria-label={i18n.t("deck.close")}
                onClick={() => setPaneUndoConflict(null)}><CloseIcon /></button>
            </div>}
          <div
            ref={scrollWrapRef}
            className={`deck-scroll-wrap${scrollableRows ? " deck-scroll-wrap--multi" : ""}`}
            style={{ "--deck-pane-gap": `${deckSettings.paneGap}px` } as React.CSSProperties}
            data-full-height-scroll={fullHeightWorkspaceScroll ? "true" : undefined}
            tabIndex={fullHeightWorkspaceScroll ? 0 : undefined}
            role={fullHeightWorkspaceScroll ? "region" : undefined}
            aria-label={fullHeightWorkspaceScroll ? i18n.t("deck.fullHeightScrollLabel") : undefined}
            onScroll={(event) => {
              if (effectiveDrawerOpen) {
                lastHorizontalScrollLeftRef.current = event.currentTarget.scrollLeft;
              }
            }}
          >
            <div
              {...paneReorder}
              className={`deck-columns${focusedColumnId ? " deck-columns--focus" : layoutMode === "twoRows" && !isInitialLoading && !shouldSafeStop ? " deck-columns--two-rows" : ""}${fullHeightPaneId && !isInitialLoading && !shouldSafeStop ? " deck-columns--full-height" : ""}`}
              data-pane-reordering={activeReorder ? "true" : undefined}
              data-pane-header-drag={!focusedColumnId && !activeReorder && displayedColumns.length > 0 &&
                (displayedColumns.length > 1 || layoutMode === "twoRows") ? "" : undefined}
              data-auto-pane-widths={layoutModeReady && paneWidthsAreAutomatic && !focusedColumnId ? "true" : undefined}
              data-row-count={rowCount}
              data-row-sizing={scrollableRows && rowHeights.length ? "fixed" : undefined}
              style={{
                minWidth: "100%",
                ...(fullHeightPaneId && paneWidthsAreAutomatic && { "--deck-ordinary-columns": maxOrdinaryColumns }),
                "--deck-top-row-grow": rowSplit,
                "--deck-bottom-row-grow": 100 - rowSplit,
                "--deck-multi-min-height": `${rowCount * MIN_DECK_ROW_HEIGHT + (rowCount - 1) * deckSettings.paneGap}px`,
              } as React.CSSProperties}
            >
              {isInitialLoading ? (
                <div className="deck-column-motion">
                  <InitialLoadingState message={text.loading} />
                </div>
              ) : shouldSafeStop ? (
                <div className="deck-column-motion">
                  <section className="deck-column">
                    <article
                      className="deck-card"
                      role="alert"
                      aria-live="assertive"
                      aria-atomic="true"
                    >
                      <strong>
                        {state.sessionExpired
                          ? text.sessionExpired
                          : text.failedToLoad}
                      </strong>
                      <p>
                        {state.error ??
                          (state.sessionExpired
                            ? text.sessionExpiredDesc
                            : text.failedToLoad)}
                      </p>
                      <div className="deck-inline-actions">
                        <button
                          type="button"
                          className="deck-add-item deck-add-item--secondary"
                          onClick={() => {
                            if (state.sessionExpired) {
                              window.location.reload();
                            } else {
                              setStateRefreshNonce((current) => current + 1);
                            }
                          }}
                        >
                          {state.sessionExpired
                            ? text.reloadMattermost
                            : i18n.t("deck.retry")}
                        </button>
                        <button type="button" className="deck-add-item deck-add-item--secondary" onClick={handleOpenConnectionSettings}>
                          {text.settingsButton}
                        </button>
                      </div>
                    </article>
                  </section>
                </div>
              ) : autoPaneAdd && displayedColumns.length === 0 ? renderEmptyPaneAdd(0) : <>
              <div className="deck-full-height-slot" ref={fullHeightSlotRef} />
              <div className="deck-spanning-rows">
              {Array.from({ length: rowCount }, (_, index) => index).map(rowIndex => <div key={rowIndex} className="deck-column-row"
                style={scrollableRows && rowHeights[rowIndex] != null ? { "--deck-row-height": `${rowHeights[rowIndex]}px` } as React.CSSProperties : undefined}>
                <div className="deck-row-scroll" data-deck-add-preview-row={rowIndex} ref={element => { paneRows.current[rowIndex] = element; }}>
              {autoPaneAdd && !activeReorder && !focusedColumnId && !rowsWithVisiblePanes.has(rowIndex) && renderEmptyPaneAdd(rowIndex)}

              {!autoPaneAdd && (layoutMode === "twoRows" || rowIndex === 0) && (
                <div className="deck-column-tail">
                  <button
                    type="button"
                    className="deck-column-add-button"
                    onClick={event => toggleRailAdd(event.currentTarget)}
                    aria-label={i18n.t("deck.addPaneRight")}
                    data-deck-tooltip={i18n.t("deck.addPaneRight")}
                    data-add-row={rowIndex}
                    aria-expanded={showRailAddMenu && railAddButtonRef.current?.dataset.addNewRow !== "true" && railAddButtonRef.current?.dataset.addRow === String(rowIndex)}
                    aria-controls={RAIL_ADD_MENU_ID}
                  >
                    <PlusIcon />
                  </button>
                  {rowIndex === (layoutMode === "row" ? 0 : lastOccupiedRow) && (
                    <span className="deck-row-add-target" data-deck-tooltip={rowCount >= MAX_DECK_ROWS ? i18n.t("deck.addRowLimit", { count: MAX_DECK_ROWS }) : undefined}>
                      <button type="button" className="deck-column-add-button deck-row-add-button"
                        disabled={!layoutModeReady || rowCount >= MAX_DECK_ROWS}
                        aria-label={rowCount >= MAX_DECK_ROWS ? i18n.t("deck.addRowLimit", { count: MAX_DECK_ROWS }) : i18n.t("deck.addRow")}
                        data-deck-tooltip={rowCount < MAX_DECK_ROWS ? i18n.t("deck.addRow") : undefined}
                        data-add-row={layoutMode === "row" ? 1 : lastOccupiedRow + 1} data-add-new-row="true"
                        aria-expanded={showRailAddMenu && railAddButtonRef.current?.dataset.addNewRow === "true"}
                        aria-controls={RAIL_ADD_MENU_ID}
                        onClick={event => toggleRailAdd(event.currentTarget)}>
                        <AddDeckRowIcon />
                      </button>
                    </span>
                  )}
                </div>
              )}
              </div>
                {autoPaneAdd && activeReorder && (
                  <div className="deck-reorder-add-surface" data-deck-add-surface="">
                    <button type="button" className="deck-button deck-button--secondary"
                      data-add-row={rowIndex} disabled={savingReorder} data-deck-add-context="reorder" aria-controls={RAIL_ADD_MENU_ID}
                      aria-label={i18n.t("deck.addToDeckRow", { row: rowIndex + 1 })}
                      aria-expanded={showRailAddMenu && railAddAnchor?.dataset.deckAddContext === "reorder" &&
                        railAddAnchor.dataset.addRow === String(rowIndex)}
                      onClick={event => toggleRailAdd(event.currentTarget)}
                      onKeyDown={event => {
                        if (event.key === "Escape" && !showRailAddMenu) {
                          event.preventDefault();
                          event.stopPropagation();
                          finishReorder(false);
                        }
                      }}>
                      <PlusIcon />{i18n.t("deck.addToThisRow")}
                    </button>
                  </div>
                )}
                {rowIndex === 0 && rowCount === 2 && layoutMode === "twoRows" && !focusedColumnId && layoutModeReady
                  ? <RowSplitter value={rowSplit} onChange={changeRowSplit} /> : null}
                {scrollableRows && layoutModeReady &&
                  <RowHeightHandle rowNumber={rowIndex + 1} height={rowHeights[rowIndex] ?? null} onChange={resizeIndividualRow} />}
              </div>)}
              </div>
                {displayedColumns.map((column, index) => {
                const allColumns = displayedColumns;
                const setColumnRef = (element: HTMLDivElement | null) => {
                  columnRefs.current[column.id] = element;
                };
                const isFocusedPane = focusedColumnId === column.id;
                const isHiddenByFocus = Boolean(focusedColumnId) && !isFocusedPane;
                const motionClassName = `deck-column-motion${isFocusedPane ? " deck-column-motion--focused" : ""}${isHiddenByFocus ? " deck-column-motion--hidden" : ""}`;
                const autoWidth = layoutModeReady && paneWidthsAreAutomatic && !focusedColumnId;
                const liveAutoWidthLock = effectiveAutoWidthLock(column, paneWidthPreferences.generation);
                const row = layoutMode === "twoRows" ? paneRow(column, index, allColumns.length) : 0;
                const frameProps = {
                  paneId: column.id,
                  customTitle: column.customTitle,
                  onRename: (customTitle: string | undefined) => updateColumn(column.id, { customTitle }),
                  getContainer: () => column.id === fullHeightPaneId ? fullHeightSlotRef.current
                    : paneRows.current[row],
                  frameRef: setColumnRef,
                  className: motionClassName,
                  width: normalisePreferredColumnWidth(column.width ?? deckSettings.preferredColumnWidth),
                  focused: isFocusedPane,
                  autoWidth,
                  autoResizeBoundary: column.id === fullHeightPaneId || lastOrdinaryPaneByRow.get(row) !== column.id,
                  autoWorkspaceWidth: railWidth,
                  showPaneResizeGuide: deckSettings.showPaneResizeGuide,
                  autoWidthLock: previewAutoWidth ? undefined : liveAutoWidthLock,
                  widthPreviewOnly: previewAutoWidth,
                  fullHeight: column.id === fullHeightPaneId,
                  fullHeightOption: allowFullHeight ? {
                    selected: column.id === configuredFullHeightPaneId,
                    replacing: configuredFullHeightPaneId !== null && column.id !== configuredFullHeightPaneId,
                    onToggle: () => changeFullHeightPane(column.id),
                  } : undefined,
                  reorderSource: activeReorder?.selectedSource === column.id,
                  reorder: activeReorder ? (key: string) => {
                    if (reorderSavePending.current) return;
                    if (column.id === fullHeightPaneId) {
                      if (key === "ArrowRight") changeFullHeightPane(column.id);
                      return;
                    }
                    setReorderDraft(draft => {
                      if (draft?.key !== reorderKey) return draft;
                      const next = orderWithoutFullHeightPane(draft.columns, fullHeightPaneId,
                        (panes, options) => movePaneByKey(panes, column.id, key, layoutMode === "twoRows", options));
                      return next === draft.columns ? draft : { ...draft, columns: next, selectedSource: column.id, keyboardFocus: { id: column.id } };
                    });
                  } : undefined,
                  onConfirmReorder: activeReorder ? () => finishReorder(true) : undefined,
                  onResize: (width: number | undefined) => {
                    if (previewAutoWidth) return;
                    if (autoWidth) {
                      if (width !== liveAutoWidthLock) updateColumn(column.id, {
                        autoWidthLock: width, autoWidthLockGeneration: width === undefined ? undefined : paneWidthPreferences.generation,
                      });
                    } else updateColumn(column.id, { width });
                  },
                };
                switch (column.type) {
                  case "mentions":
                    return (
                      <PaneFrame key={column.id} {...frameProps}>
        <MentionsColumn
          column={column}
          feedOwner={mentionFeedOwnersRef.current.get(mentionFeedOwnerKey(getMattermostUrl("/"), state.userId, column.teamId)) === column.id}
          feedHasReview={(columns ?? []).some(candidate => candidate.type === "mentions" && candidate.teamId === column.teamId && candidate.mentionReview)}
          feedRequiresReadMentions={(columns ?? []).some(candidate => candidate.type === "mentions" && candidate.teamId === column.teamId && (!candidate.unreadOnly || candidate.mentionReview))}
          onCreateReview={() => {
            const { id: _sourceId, type: _sourceType, autoWidthLock: _lock, autoWidthLockGeneration: _generation, fullHeight: _tall, ...defaults } = column;
            const next = createColumn("mentions", { ...defaults, customTitle: undefined, mentionReview: true });
            const updated = [...(columns ?? [])];
            updated.splice(updated.findIndex(candidate => candidate.id === column.id) + 1, 0, next);
            replaceColumns(updated);
            setPendingScrollColumnId(next.id);
          }}
          username={state.username}
          currentUser={state.currentUser}
          currentUserId={state.userId}
          mentionsLastReadAt={mentionsLastReadAt}
                          onSetMentionsLastReadAt={setMentionsLastReadAt}
                          currentTeamId={state.currentTeamId}
                          currentChannelId={state.currentChannelId}
                          realtimeEnabled={effectiveRealtimeEnabled}
                          teams={state.teams}
                          unreads={state.unreads}
                          userDirectory={userDirectory}
                          ensureUsers={ensureUsers}
                          postedEvents={postedEvents}
                          deletedPostIds={deletedPostIds}
                          deletedPostIdsRef={deletedPostIdsRef}
                          reconnectNonce={reconnectNonce}
                          mentionReconcileNonce={mentionReconcileNonce}
                          mentionMetadataNonce={mentionMetadataNonce}
                          realtimeReadMarkers={realtimeReadMarkers}
                          pollingIntervalSeconds={deckSettings.pollingIntervalSeconds}
                          onUpdate={updateColumn}
                          onRemove={removeColumn}
                          onOpenPost={handleOpenPost}
                          postClickAction={deckSettings.postClickAction}
                          compactMode={isCompactPostStyle}
                          columnColors={deckSettings.columnColors}
                          showImagePreviews={deckSettings.showImagePreviews}
                          language={deckSettings.language}
                          reversedPostOrder={displayPostsNewestAtBottom}
                          alwaysFollowNewPosts={deckSettings.alwaysFollowNewPosts}
                          highlightTerms={displayHighlightTerms}
                          persistMentionCache={deckSettings.loaded ? deckSettings.persistMentionCache : null}
                          isFocusedPane={isFocusedPane}
                          onToggleFocus={togglePaneFocus}
                        />
                      </PaneFrame>
                    );
                  case "mergedWatch":
                    return <PaneFrame key={column.id} {...frameProps}>
                      <MergedWatchColumn column={column} currentUserId={state.userId} realtimeEnabled={effectiveRealtimeEnabled}
                        teams={state.teams} userDirectory={userDirectory} ensureUsers={ensureUsers} postedEvents={postedEvents}
                        deletedPostIds={deletedPostIds} reconnectNonce={reconnectNonce} pollingIntervalSeconds={deckSettings.pollingIntervalSeconds}
                        onUpdate={updateColumn} onRemove={removeColumn} onSplit={activeReorder ? undefined : splitMergedWatch} onOpenPost={handleOpenPost}
                        postClickAction={deckSettings.postClickAction} compactMode={isCompactPostStyle}
                        columnColors={deckSettings.columnColors} showImagePreviews={deckSettings.showImagePreviews}
                        language={deckSettings.language} reversedPostOrder={displayPostsNewestAtBottom} highlightTerms={displayHighlightTerms}
                        alwaysFollowNewPosts={deckSettings.alwaysFollowNewPosts}
                        isFocusedPane={isFocusedPane} onToggleFocus={togglePaneFocus} />
                    </PaneFrame>;
                  case "channelWatch":
                    return (
                      <PaneFrame key={column.id} {...frameProps}>
                        <ChannelWatchColumn
                          column={column}
                          mode="channel"
                          shareWithMergedWatch={Boolean(column.channelId && mergedWatchChannelIds.has(column.channelId))}
                          showTeamInHeading={channelTeamDisambiguation.has(column.id)}
                          currentUserId={state.userId}
                          currentTeamId={state.currentTeamId}
                          currentChannelId={state.currentChannelId}
                          currentTeamLabel={state.currentTeamLabel}
                          currentChannelLabel={state.currentChannelLabel}
                          resolvedRouteIdentity={state.resolvedRouteIdentity}
                          realtimeEnabled={effectiveRealtimeEnabled}
                          teams={state.teams}
                          userDirectory={userDirectory}
                          ensureUsers={ensureUsers}
                          postedEvents={postedEvents}
                          deletedPostIds={deletedPostIds}
                          reconnectNonce={reconnectNonce}
                          pollingIntervalSeconds={deckSettings.pollingIntervalSeconds}
                          onRememberTarget={rememberRecentTarget}
                          onUpdate={updateColumn}
                          onRemove={removeColumn}
                          onOpenPost={handleOpenPost}
                          postClickAction={deckSettings.postClickAction}
                          compactMode={isCompactPostStyle}
                          columnColors={deckSettings.columnColors}
                          showImagePreviews={deckSettings.showImagePreviews}
                          language={deckSettings.language}
                          reversedPostOrder={displayPostsNewestAtBottom}
                          alwaysFollowNewPosts={deckSettings.alwaysFollowNewPosts}
                          highlightTerms={displayHighlightTerms}
                          isFocusedPane={isFocusedPane}
                          onToggleFocus={togglePaneFocus}
                        />
                      </PaneFrame>
                    );
                  case "dmWatch":
                    return (
                      <PaneFrame key={column.id} {...frameProps}>
                        <ChannelWatchColumn
                          column={column}
                          mode="dm"
                          currentUserId={state.userId}
                          realtimeEnabled={effectiveRealtimeEnabled}
                          teams={state.teams}
                          userDirectory={userDirectory}
                          ensureUsers={ensureUsers}
                          postedEvents={postedEvents}
                          deletedPostIds={deletedPostIds}
                          reconnectNonce={reconnectNonce}
                          pollingIntervalSeconds={deckSettings.pollingIntervalSeconds}
                          onRememberTarget={rememberRecentTarget}
                          onUpdate={updateColumn}
                          onRemove={removeColumn}
                          onOpenPost={handleOpenPost}
                          postClickAction={deckSettings.postClickAction}
                          compactMode={isCompactPostStyle}
                          columnColors={deckSettings.columnColors}
                          showImagePreviews={deckSettings.showImagePreviews}
                          language={deckSettings.language}
                          reversedPostOrder={displayPostsNewestAtBottom}
                          alwaysFollowNewPosts={deckSettings.alwaysFollowNewPosts}
                          highlightTerms={displayHighlightTerms}
                          isFocusedPane={isFocusedPane}
                          onToggleFocus={togglePaneFocus}
                        />
                      </PaneFrame>
                    );
                  case "search":
                  case "keywordWatch":
                    return (
                      <PaneFrame key={column.id} {...frameProps}>
                        <SearchLikeColumn
                          column={column}
                          currentUserId={state.userId}
                          teams={state.teams}
                          userDirectory={userDirectory}
                          ensureUsers={ensureUsers}
                          deletedPostIds={deletedPostIds}
                          pollingIntervalSeconds={deckSettings.pollingIntervalSeconds}
                          reconnectNonce={reconnectNonce}
                          onUpdate={updateColumn}
                          onRemove={removeColumn}
                          onOpenPost={handleOpenPost}
                          postClickAction={deckSettings.postClickAction}
                          compactMode={isCompactPostStyle}
                          columnColors={deckSettings.columnColors}
                          showImagePreviews={deckSettings.showImagePreviews}
                          language={deckSettings.language}
                          reversedPostOrder={displayPostsNewestAtBottom}
                          highlightTerms={displayHighlightTerms}
                          isFocusedPane={isFocusedPane}
                          onToggleFocus={togglePaneFocus}
                        />
                      </PaneFrame>
                    );
                  case "favorites":
                    return (
                      <PaneFrame key={column.id} {...frameProps}>
                        <FavoritesColumn
                          teams={state.teams}
                          column={column}
                          currentUserId={state.userId}
                          userDirectory={userDirectory}
                          ensureUsers={ensureUsers}
                          deletedPostIds={deletedPostIds}
                          pollingIntervalSeconds={deckSettings.pollingIntervalSeconds}
                          reconnectNonce={reconnectNonce}
                          onRemove={removeColumn}
                          onOpenPost={handleOpenPost}
                          postClickAction={deckSettings.postClickAction}
                          compactMode={isCompactPostStyle}
                          columnColors={deckSettings.columnColors}
                          showImagePreviews={deckSettings.showImagePreviews}
                          language={deckSettings.language}
                          reversedPostOrder={displayPostsNewestAtBottom}
                          highlightTerms={displayHighlightTerms}
                          isFocusedPane={isFocusedPane}
                          onToggleFocus={togglePaneFocus}
                        />
                      </PaneFrame>
                    );
                  case "saved":
                    return (
                      <PaneFrame key={column.id} {...frameProps}>
                        <SavedPostsColumn
                          column={column}
                          currentUserId={state.userId}
                          userDirectory={userDirectory}
                          ensureUsers={ensureUsers}
                          deletedPostIds={deletedPostIds}
                          pollingIntervalSeconds={deckSettings.pollingIntervalSeconds}
                          reconnectNonce={reconnectNonce}
                          onRemove={removeColumn}
                          onOpenPost={handleOpenPost}
                          postClickAction={deckSettings.postClickAction}
                          compactMode={isCompactPostStyle}
                          columnColors={deckSettings.columnColors}
                          showImagePreviews={deckSettings.showImagePreviews}
                          language={deckSettings.language}
                          reversedPostOrder={displayPostsNewestAtBottom}
                          highlightTerms={displayHighlightTerms}
                          isFocusedPane={isFocusedPane}
                          onToggleFocus={togglePaneFocus}
                        />
                      </PaneFrame>
                    );
                  case "diagnostics":
                    return (
                      <PaneFrame key={column.id} {...frameProps}>
                        <DiagnosticsColumn
                          column={column}
                          wsStatus={wsStatus}
                          syncLogStore={syncLogStore}
                          apiHealth={apiHealth}
                          realtimeAuthFailed={Boolean(realtimeAuthError)}
                          realtimeEnabled={effectiveRealtimeEnabled}
                          connectionNotice={headerConnectionNotice}
                          onRetryConnection={handleConnectionRetry}
                          onRemove={removeColumn}
                          onOpenSettings={handleOpenConnectionSettings}
                          columnColors={deckSettings.columnColors}
                          language={deckSettings.language}
                          isFocusedPane={isFocusedPane}
                          onToggleFocus={togglePaneFocus}
                        />
                      </PaneFrame>
                  );
                }
              })}
              </>}
            </div>
          </div>
          {showRailAddMenu && railAddMenuPosition ? (
            <div
              ref={railAddOverlayMenuRef}
              id={RAIL_ADD_MENU_ID}
              className="deck-add-menu deck-add-menu--tail"
              style={railAddMenuPosition}
            >
              <div className="deck-add-menu-title deck-add-location-title">{
                railAddAnchor?.dataset.deckAddContext === "empty" && displayedColumns.length === 0 ? i18n.t("deck.addPaneLabel")
                  : railAddAnchor?.dataset.deckAddContext ? i18n.t("deck.addToDeckRow", { row: Number(railAddAnchor.dataset.addRow) + 1 })
                  : railAddAnchor?.dataset.addNewRow === "true" ? i18n.t("deck.addRow") : i18n.t("deck.addPaneRight")
              }</div>
              {renderAddPaneChoices()}
            </div>
          ) : null}
        </div>
      )}
      </FavoritesProvider>
    </aside>
    </PaneArrivalMuteContext.Provider>
    </PaneArrivalsContext.Provider>
    </ShowPostReactionsContext.Provider>
    </PostSurroundingUsersContext.Provider>
    </ReplyNotificationContext.Provider>
    </ResolvePostMentionsContext.Provider>
    </PostMentionNamesContext.Provider>
    </PostNameContext.Provider>
    </PostClockContext.Provider>
    </NativeSavedPostsContext.Provider>
    </PostLinkLabelsContext.Provider>
    </PostFoldingDisabledContext.Provider>
    </PostAvatarContext.Provider>
    </PostStyleContext.Provider>
    </PaneReorderEntryContext.Provider>
    </PaneSettingsContext.Provider>
    </ShadowRootContext.Provider>
  );
}
