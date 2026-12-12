import { getMattermostConnectionGeneration, getWebSocketUrl, type MattermostPost, type MattermostUser } from "./api";
import { recordWebSocketReconnectAttempt } from "../diagnostics";
import { addTraceEntry } from "../traceLog";
import { hasMattermostMention } from "./mentions";
import { isMattermostDisplayPreference } from "./clockPreferences";
import { parseSavedPostPreferenceEvent, type SavedPreferenceChange } from "./savedPostPreferences";

export interface PostedEvent {
  eventType: "posted" | "post_edited";
  channelId: string;
  channelType?: string;
  teamId?: string;
  post: MattermostPost;
  mentionsUser: boolean;
}

export function appendPostedEvent(
  current: PostedEvent[],
  event: PostedEvent,
  limit = 100,
): PostedEvent[] {
  const safeLimit = Math.max(1, Math.floor(limit));
  const withoutDuplicate = current.filter(
    (entry) => entry.post.id !== event.post.id,
  );
  return [...withoutDuplicate, event].slice(-safeLimit);
}

export type WebSocketStatus =
  | "idle"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "offline"
  | "error"
  | "auth_failed";

interface WebSocketLogEntry {
  level: "info" | "warn" | "error";
  message: string;
  timestamp: number;
}

interface HookOptions {
  userId: string | null;
  username: string | null;
  enabled: boolean;
  token: string | null;
  registerRetry?: (retry: () => void) => void;
  onReconnect: () => void;
  onPosted: (event: PostedEvent) => void;
  onPostDeleted?: (postId: string) => void;
  onMentionMetadataChanged?: () => void;
  onDisplayPreferenceChanged?: () => void;
  onSavedPostsChanged?: (changes: SavedPreferenceChange[]) => void;
  onUserUpdated?: (user: MattermostUser) => void;
  onUnreadChanged?: (change: UnreadStateChange) => void;
  onAuthFailure: (message: string) => void;
}

export type UnreadStateEvent =
  | "multiple_channels_viewed"
  | "channel_viewed"
  | "thread_read_changed"
  | "post_unread"
  | "channel_deleted"
  | "channel_restored"
  | "user_added"
  | "user_removed";

export interface UnreadStateChange {
  eventType: UnreadStateEvent;
  channelLastViewedAt: Record<string, number>;
  threadLastViewedAt: Record<string, number>;
  channelIds: string[];
  threadIds: string[];
}

interface MattermostEventEnvelope {
  event?: string;
  data?: Record<string, unknown>;
  broadcast?: {
    user_id?: string;
    channel_id?: string;
    team_id?: string;
  };
  status?: string;
  seq_reply?: number;
}

const RECONNECT_BASE_MS = 1_500;
const RECONNECT_MAX_MS = 30_000;
const BACKGROUND_MIN_MS = 10_000;
const HEARTBEAT_INTERVAL_MS = 30_000;
const HEARTBEAT_TIMEOUT_MS = 10_000;
const CONNECTION_TIMEOUT_MS = 30_000;
export function hasMentionForDeck(message: string, username: string | null): boolean {
  return hasMattermostMention(message, username);
}

export function mentionsPayloadIncludesUser(mentions: string, userId: string | null): boolean {
  if (!userId) {
    return false;
  }

  const normalizedUserId = userId.trim();
  if (!normalizedUserId) {
    return false;
  }

  try {
    const parsed = JSON.parse(mentions) as unknown;
    return Array.isArray(parsed) && parsed.some((entry) => entry === normalizedUserId);
  } catch {
    return mentions.split(/[^a-z0-9]+/i).includes(normalizedUserId);
  }
}

export function isUnreadStateEvent(event: string | undefined): event is UnreadStateEvent {
  return event === "multiple_channels_viewed" ||
    event === "channel_viewed" ||
    event === "thread_read_changed" ||
    event === "post_unread" ||
    event === "channel_deleted" ||
    event === "channel_restored" ||
    event === "user_added" ||
    event === "user_removed";
}

export function isChannelReadStateEvent(
  event: UnreadStateEvent,
): boolean {
  return event === "channel_viewed" || event === "multiple_channels_viewed";
}

export function getDeletedPostId(
  event: string | undefined,
  postPayload: unknown,
  postIdPayload?: unknown,
): string | null {
  if (event !== "post_deleted") {
    return null;
  }
  if (typeof postIdPayload === "string" && postIdPayload.trim()) {
    return postIdPayload;
  }

  try {
    const post = typeof postPayload === "string"
      ? JSON.parse(postPayload) as { id?: unknown }
      : postPayload as { id?: unknown } | null;
    return typeof post?.id === "string" && post.id.trim()
      ? post.id
      : null;
  } catch {
    return null;
  }
}

function parseEventValue(value: unknown): unknown {
  if (typeof value !== "string") {
    return value;
  }
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  }
}

function asEventRecord(value: unknown): Record<string, unknown> | null {
  const parsed = parseEventValue(value);
  return parsed && typeof parsed === "object" && !Array.isArray(parsed)
    ? parsed as Record<string, unknown>
    : null;
}

function asEventTimestamp(value: unknown): number | null {
  const numericValue = typeof value === "string" && value.trim()
    ? Number(value)
    : value;
  return typeof numericValue === "number" && Number.isFinite(numericValue)
    ? Math.max(0, Math.floor(numericValue))
    : null;
}

function getEventId(...values: unknown[]): string | null {
  const value = values.find(
    (candidate) => typeof candidate === "string" && candidate.trim(),
  );
  return typeof value === "string" ? value : null;
}

function parseViewedAtMap(value: unknown): Record<string, number> {
  const record = asEventRecord(value);
  if (!record) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(record).flatMap(([id, timestamp]) => {
      const viewedAt = asEventTimestamp(timestamp);
      return id.trim() && viewedAt !== null ? [[id, viewedAt]] : [];
    }),
  );
}

export function parseUnreadStateChange(
  eventType: UnreadStateEvent,
  data?: Record<string, unknown>,
  broadcast?: MattermostEventEnvelope["broadcast"],
): UnreadStateChange {
  const channelLastViewedAt = eventType === "multiple_channels_viewed"
    ? parseViewedAtMap(data?.channel_times)
    : {};
  const threadLastViewedAt: Record<string, number> = {};
  const channelId = getEventId(data?.channel_id, broadcast?.channel_id);
  const threadRecord = asEventRecord(data?.thread);
  const threadId = getEventId(
    data?.thread_id,
    data?.root_id,
    threadRecord?.id,
  );
  const viewedAt = asEventTimestamp(
    data?.last_viewed_at ??
    data?.timestamp ??
    threadRecord?.last_viewed_at,
  );

  if (eventType === "channel_viewed" && channelId && viewedAt !== null) {
    channelLastViewedAt[channelId] = viewedAt;
  }
  if (eventType === "thread_read_changed" && threadId && viewedAt !== null) {
    threadLastViewedAt[threadId] = viewedAt;
  }

  const channelIds = new Set(Object.keys(channelLastViewedAt));
  if (channelId) {
    channelIds.add(channelId);
  }
  const threadIds = new Set(Object.keys(threadLastViewedAt));
  if (threadId) {
    threadIds.add(threadId);
  }

  return {
    eventType,
    channelLastViewedAt,
    threadLastViewedAt,
    channelIds: Array.from(channelIds),
    threadIds: Array.from(threadIds),
  };
}

export function parseUpdatedUser(data?: Record<string, unknown>): MattermostUser | null {
  const user = asEventRecord(data?.user);
  return typeof user?.id === "string" && user.id.length > 0 && typeof user.username === "string"
    ? user as unknown as MattermostUser : null;
}

export function isDisplayPreferenceEvent(event: string | undefined, data: Record<string, unknown> | undefined,
  userId: string | null, broadcastUserId?: string): boolean {
  if (!userId || (broadcastUserId && broadcastUserId !== userId) ||
    (event !== "preference_changed" && event !== "preferences_changed" && event !== "preferences_deleted")) return false;
  const value = parseEventValue(data?.preferences ?? data?.preference);
  return (Array.isArray(value) ? value : [value]).some(row => isMattermostDisplayPreference(row, userId, "use_military_time", broadcastUserId)
    || isMattermostDisplayPreference(row, userId, "name_format", broadcastUserId));
}

export function isMentionMetadataEvent(
  event: string | undefined,
  data?: Record<string, unknown>,
  currentUserId?: string | null,
  broadcastUserId?: string,
): boolean {
  if (event === "user_updated") {
    if (!currentUserId) {
      return false;
    }
    const user = asEventRecord(data?.user);
    const eventUserId =
      typeof user?.id === "string"
        ? user.id
        : typeof data?.user_id === "string"
          ? data.user_id
          : null;
    return eventUserId
      ? eventUserId === currentUserId
      : broadcastUserId === currentUserId;
  }

  if (
    event === "preference_changed" ||
    event === "preferences_changed" ||
    event === "preferences_deleted"
  ) {
    if (!currentUserId) {
      return false;
    }
    const rawPreferences = parseEventValue(
      data?.preferences ?? data?.preference,
    );
    const preferences = Array.isArray(rawPreferences)
      ? rawPreferences
      : rawPreferences
        ? [rawPreferences]
        : [];
    if (preferences.length === 0) {
      return broadcastUserId === currentUserId;
    }
    return preferences.some((value) => {
      const preference = asEventRecord(value);
      if (!preference) {
        return false;
      }
      const belongsToCurrentUser =
        typeof preference.user_id !== "string" ||
        preference.user_id === currentUserId;
      return belongsToCurrentUser &&
        preference.category === "display_settings" &&
        preference.name === "collapsed_reply_threads";
    });
  }

  return event === "config_changed" ||
    event === "group_member_add" ||
    event === "group_member_added" ||
    event === "group_member_delete" ||
    event === "group_member_deleted" ||
    event === "group_updated" ||
    event === "group_deleted";
}

export function resolvePostedEventTeamId(
  broadcastTeamId: unknown,
  dataTeamId: unknown,
): string | undefined {
  if (typeof broadcastTeamId === "string" && broadcastTeamId.trim()) {
    return broadcastTeamId;
  }
  if (typeof dataTeamId === "string" && dataTeamId.trim()) {
    return dataTeamId;
  }
  return undefined;
}

function jitter(ms: number): number {
  const variance = Math.floor(ms * 0.2);
  return ms + Math.floor((Math.random() * (variance * 2 + 1)) - variance);
}

function nextDelay(attempt: number): number {
  const exp = Math.min(RECONNECT_BASE_MS * 2 ** attempt, RECONNECT_MAX_MS);
  const withJitter = jitter(exp);
  return document.hidden ? Math.max(withJitter, BACKGROUND_MIN_MS) : withJitter;
}

export function parsePostedEvent(
  payload: MattermostEventEnvelope,
  username: string | null,
  userId: string | null,
): PostedEvent | null {
  if (
    (payload.event !== "posted" && payload.event !== "post_edited") ||
    typeof payload.data?.post !== "string"
  ) {
    return null;
  }

  try {
    const post = JSON.parse(payload.data.post) as MattermostPost;
    const channelId = payload.broadcast?.channel_id ?? post.channel_id;
    if (!channelId) {
      return null;
    }

    const mentionsUser =
      (typeof post.message === "string" && hasMentionForDeck(post.message, username)) ||
      (typeof payload.data.mentions === "string" &&
        mentionsPayloadIncludesUser(payload.data.mentions, userId));

    return {
      eventType: payload.event,
      channelId,
      channelType:
        typeof payload.data?.channel_type === "string"
          ? payload.data.channel_type
          : undefined,
      // Mattermost 9.x places the posted event's team_id in data while the
      // broadcast envelope commonly contains an empty team_id.
      teamId: resolvePostedEventTeamId(
        payload.broadcast?.team_id,
        payload.data?.team_id,
      ),
      post,
      mentionsUser,
    };
  } catch {
    return null;
  }
}

export function connectMattermostWebSocket(options: HookOptions): () => void {
  if (!options.enabled || !options.userId || !options.username || !options.token) {
    window.dispatchEvent(
      new CustomEvent("mattermost-deck-ws-status", {
        detail: "idle" satisfies WebSocketStatus,
      }),
    );
    return () => undefined;
  }

  // Pin the endpoint to the configuration that supplied this credential.
  // A reconnect must not use a new base path with an old token.
  const socketUrl = getWebSocketUrl();
  const connectionGeneration = getMattermostConnectionGeneration();
  const connectionChanged = () => connectionGeneration !== getMattermostConnectionGeneration();
  let socket: WebSocket | null = null;
  let socketEvents: AbortController | null = null;
  let disposed = false;
  let reconnectTimer: number | null = null;
  let heartbeatTimer: number | null = null;
  let heartbeatTimeout: number | null = null;
  let connectionTimeout: number | null = null;
  let seq = 1;
  let reconnectAttempt = 0;
  let authenticated = false;
  let hasAuthenticatedOnce = false;
  let identityTimeouts = 0;
  let pendingAuthSeq: number | null = null;
  let pendingPingSeq: number | null = null;

  const log = (level: WebSocketLogEntry["level"], message: string) => {
    addTraceEntry({
      source: "ws",
      level,
      event: "ws.log",
      payload: { message },
    });
    window.dispatchEvent(
      new CustomEvent("mattermost-deck-ws-log", {
        detail: {
          level,
          message,
          timestamp: Date.now(),
        } satisfies WebSocketLogEntry,
      }),
    );
  };

  const updateStatus = (status: WebSocketStatus) => {
    window.dispatchEvent(
      new CustomEvent("mattermost-deck-ws-status", {
        detail: status,
      }),
    );
  };

  const clearReconnectTimer = () => {
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  };

  const clearHeartbeat = () => {
    if (heartbeatTimer !== null) window.clearInterval(heartbeatTimer);
    if (heartbeatTimeout !== null) window.clearTimeout(heartbeatTimeout);
    heartbeatTimer = null;
    heartbeatTimeout = null;
    pendingPingSeq = null;
  };

  const clearConnectionTimeout = () => {
    if (connectionTimeout !== null) window.clearTimeout(connectionTimeout);
    connectionTimeout = null;
  };

  const clearSocketEvents = () => {
    socketEvents?.abort();
    socketEvents = null;
  };

  const retireSocket = (currentSocket: WebSocket, reason: string) => {
    if (disposed || socket !== currentSocket) return;
    // Do not wait for a close event: a suspended/failed transport may never
    // deliver one. Late events from this socket are ignored by identity.
    socket = null;
    authenticated = false;
    pendingAuthSeq = null;
    clearConnectionTimeout();
    clearHeartbeat();
    clearSocketEvents();
    log("warn", reason);
    try { currentSocket.close(4000, reason); } catch { /* Already unusable. */ }
    scheduleReconnect();
  };

  const startHeartbeat = (currentSocket: WebSocket) => {
    clearHeartbeat();
    heartbeatTimer = window.setInterval(() => {
      if (disposed || socket !== currentSocket || currentSocket.readyState !== WebSocket.OPEN) return;
      if (connectionChanged()) {
        retireSocket(currentSocket, "WS connection configuration changed");
        return;
      }
      const pingSeq = seq++;
      pendingPingSeq = pingSeq;
      try {
        currentSocket.send(JSON.stringify({ seq: pingSeq, action: "ping" }));
      } catch {
        retireSocket(currentSocket, "Heartbeat send failed");
        return;
      }
      if (heartbeatTimeout !== null) window.clearTimeout(heartbeatTimeout);
      heartbeatTimeout = window.setTimeout(() => {
        retireSocket(currentSocket, "Heartbeat timeout");
      }, HEARTBEAT_TIMEOUT_MS);
    }, HEARTBEAT_INTERVAL_MS);
  };

  const scheduleReconnect = () => {
    if (disposed || reconnectTimer !== null) {
      return;
    }

    if (!navigator.onLine) {
      updateStatus("offline");
    } else {
      updateStatus("reconnecting");
    }

    const delay = nextDelay(reconnectAttempt);
    reconnectAttempt += 1;
    log("warn", `WS reconnect scheduled in ${delay}ms`);
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null;
      void open();
    }, delay);
  };

  const open = async () => {
    if (disposed || connectionChanged()) return;
    if (!navigator.onLine) {
      scheduleReconnect();
      return;
    }

    if (socket && (socket.readyState === WebSocket.CONNECTING || socket.readyState === WebSocket.OPEN)) {
      return;
    }

    if (reconnectAttempt > 0) {
      recordWebSocketReconnectAttempt();
    }
    updateStatus(reconnectAttempt === 0 ? "connecting" : "reconnecting");
    log("info", reconnectAttempt === 0 ? "WS connecting" : "WS reconnecting");

    try {
      clearSocketEvents();
      const currentSocket = new WebSocket(socketUrl);
      socket = currentSocket;
      socketEvents = new AbortController();
      const socketEventOptions = { signal: socketEvents.signal };
      authenticated = false;
      pendingAuthSeq = null;
      let awaitingIdentity = false;
      const rejectAuthentication = (reason: string, message: string) => {
        if (disposed || socket !== currentSocket) return;
        disposed = true;
        socket = null;
        authenticated = false;
        pendingAuthSeq = null;
        clearReconnectTimer();
        clearConnectionTimeout();
        clearHeartbeat();
        clearSocketEvents();
        updateStatus("auth_failed");
        log("error", reason);
        try { currentSocket.close(); } catch { /* Transport already closed. */ }
        options.onAuthFailure(message);
      };

      const waitForIdentity = () => {
        if (awaitingIdentity) return;
        awaitingIdentity = true;
        clearConnectionTimeout();
        // Acknowledgement and matching hello may arrive separately. Give the
        // hello its own deadline and retry once if this was a transient delay.
        connectionTimeout = window.setTimeout(() => {
          if (++identityTimeouts === 1) {
            retireSocket(currentSocket, "WS account confirmation timed out");
          } else {
            rejectAuthentication("WS account identity was not confirmed",
              "Realtime account could not be verified. Falling back to polling.");
          }
        }, CONNECTION_TIMEOUT_MS);
      };
      clearConnectionTimeout();
      connectionTimeout = window.setTimeout(() => {
        retireSocket(currentSocket, "Connection/authentication timeout");
      }, CONNECTION_TIMEOUT_MS);

      const markAuthenticated = () => {
        if (authenticated || disposed || socket !== currentSocket) {
          return;
        }
        const wasReconnecting = reconnectAttempt > 0 || hasAuthenticatedOnce;
        authenticated = true;
        hasAuthenticatedOnce = true;
        identityTimeouts = 0;
        reconnectAttempt = 0;
        clearConnectionTimeout();
        clearReconnectTimer();
        startHeartbeat(currentSocket);
        updateStatus("connected");
        log("info", "WS authenticated");
        if (wasReconnecting) {
          options.onReconnect();
        }
      };

      currentSocket.addEventListener("open", () => {
        if (disposed || socket !== currentSocket) {
          currentSocket.close();
          return;
        }
        if (connectionChanged()) {
          retireSocket(currentSocket, "WS connection configuration changed");
          return;
        }
        log("info", "WS socket open");
        pendingAuthSeq = seq++;
        try {
          currentSocket.send(
            JSON.stringify({
              seq: pendingAuthSeq,
              action: "authentication_challenge",
              data: {
                token: options.token,
              },
            }),
          );
        } catch {
          retireSocket(currentSocket, "Authentication send failed");
          return;
        }
        log("info", "WS authentication challenge sent");
      }, socketEventOptions);

      currentSocket.addEventListener("message", (event) => {
        if (disposed || socket !== currentSocket) return;
        if (connectionChanged()) {
          retireSocket(currentSocket, "WS connection configuration changed");
          return;
        }
        let payload: MattermostEventEnvelope;
        try {
          payload = JSON.parse(String(event.data)) as MattermostEventEnvelope;
          if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
            log("warn", "WS ignored non-object message");
            return;
          }
        } catch (error) {
          log("warn", error instanceof Error ? `WS ignored malformed message: ${error.message}` : "WS ignored malformed message");
          return;
        }

        if (pendingPingSeq !== null && payload.seq_reply === pendingPingSeq) {
          pendingPingSeq = null;
          if (heartbeatTimeout !== null) window.clearTimeout(heartbeatTimeout);
          heartbeatTimeout = null;
          return;
        }

        if (payload.event === "hello") {
          const recipient = payload.broadcast?.user_id;
          if (typeof recipient === "string" && recipient.trim()) {
            if (recipient !== options.userId) {
              rejectAuthentication("WS account differs from the active Mattermost account",
                "Realtime account does not match the signed-in user. Falling back to polling.");
              return;
            }
            // Cookie-authenticated sockets can send hello without replying to
            // the PAT challenge. The recipient is the identity proof in either mode.
            pendingAuthSeq = null;
            markAuthenticated();
          } else {
            waitForIdentity();
          }
          return;
        }

        if (pendingAuthSeq !== null && payload.seq_reply === pendingAuthSeq) {
          pendingAuthSeq = null;
          if (payload.status === "OK") {
            // Challenge accepted, but it does not identify the user.
            waitForIdentity();
          } else {
            rejectAuthentication("WS authentication challenge rejected",
              "Realtime authentication failed. Falling back to polling.");
          }
          return;
        }

        if (!authenticated) return;

        if (payload.event === "user_updated") {
          const user = parseUpdatedUser(payload.data);
          if (user) options.onUserUpdated?.(user);
        }
        if (isDisplayPreferenceEvent(payload.event, payload.data, options.userId, payload.broadcast?.user_id)) {
          options.onDisplayPreferenceChanged?.();
        }
        if (options.onSavedPostsChanged) {
          const changes = parseSavedPostPreferenceEvent(payload.event, payload.data, options.userId, payload.broadcast?.user_id);
          if (changes.length) options.onSavedPostsChanged(changes);
        }
        const posted = parsePostedEvent(payload, options.username, options.userId);
        const deletedPostId = getDeletedPostId(
          payload.event,
          payload.data?.post,
          payload.data?.post_id,
        );
        if (posted) {
          options.onPosted(posted);
        } else if (deletedPostId) {
          options.onPostDeleted?.(deletedPostId);
        } else if (isMentionMetadataEvent(
          payload.event,
          payload.data,
          options.userId,
          payload.broadcast?.user_id,
        )) {
          options.onMentionMetadataChanged?.();
        } else if (isUnreadStateEvent(payload.event)) {
          options.onUnreadChanged?.(
            parseUnreadStateChange(
              payload.event,
              payload.data,
              payload.broadcast,
            ),
          );
        }
      }, socketEventOptions);

      currentSocket.addEventListener("close", (event) => {
        if (socket !== currentSocket) return;
        log("warn", `WS closed code=${event.code}${event.reason ? ` reason=${event.reason}` : ""}`);
        socket = null;
        authenticated = false;
        clearConnectionTimeout();
        clearHeartbeat();
        clearSocketEvents();
        if (!disposed) {
          scheduleReconnect();
        }
      }, socketEventOptions);

      currentSocket.addEventListener("error", () => {
        if (socket !== currentSocket) return;
        updateStatus("error");
        log("error", "WS error event");
        retireSocket(currentSocket, "Socket transport error");
      }, socketEventOptions);
    } catch (error) {
      log("error", error instanceof Error ? `WS setup failed: ${error.message}` : "WS setup failed");
      scheduleReconnect();
    }
  };

  const handleOnline = () => {
    if (disposed) {
      return;
    }

    clearReconnectTimer();
    reconnectAttempt = Math.max(1, reconnectAttempt);
    void open();
  };

  const handleOffline = () => {
    if (disposed) return;
    clearReconnectTimer();
    clearConnectionTimeout();
    clearHeartbeat();
    clearSocketEvents();
    reconnectAttempt = Math.max(1, reconnectAttempt);
    authenticated = false;
    const currentSocket = socket;
    socket = null;
    currentSocket?.close();
    updateStatus("offline");
  };

  const handleVisibility = () => {
    if (!document.hidden && !socket && !disposed) {
      clearReconnectTimer();
      void open();
    }
  };

  window.addEventListener("online", handleOnline);
  window.addEventListener("offline", handleOffline);
  document.addEventListener("visibilitychange", handleVisibility);
  options.registerRetry?.(() => {
    // Only advance a pending retry. Do not replace a live or in-flight socket.
    if (disposed || connectionChanged() || !navigator.onLine || reconnectTimer === null) return;
    clearReconnectTimer();
    void open();
  });
  void open();

  return () => {
    disposed = true;
    clearReconnectTimer();
    clearConnectionTimeout();
    clearHeartbeat();
    clearSocketEvents();
    window.removeEventListener("online", handleOnline);
    window.removeEventListener("offline", handleOffline);
    document.removeEventListener("visibilitychange", handleVisibility);
    socket?.close();
    socket = null;
    updateStatus("idle");
  };
}
