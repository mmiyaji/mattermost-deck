import type { WebSocketStatus } from "../mattermost/websocket";
import type { ApiHealth } from "./ConnectionBadge";
import { deckConnectionNoticeLabel, type DeckConnectionNotice } from "./ConnectionNotice";
import type { SyncLogEntry } from "./syncLogs";

type DiagnosticState = "pending" | "healthy" | "degraded" | "error";

const wsLabel = {
  idle: "deck.diagnosticsWsIdle",
  connecting: "deck.diagnosticsWsConnecting",
  connected: "deck.diagnosticsWsConnected",
  reconnecting: "deck.diagnosticsWsReconnecting",
  offline: "deck.diagnosticsWsOffline",
  auth_failed: "deck.diagnosticsWsAuthFailed",
  error: "deck.diagnosticsWsError",
} as const satisfies Record<WebSocketStatus, string>;

type StatusMessage = {
  state: DiagnosticState;
  title: string;
  detail: string;
  liveMode?: true;
};

export function getDiagnosticConnectionStatus({
  apiHealth, wsStatus, realtimeEnabled, realtimeAuthFailed, connectionNotice, periodicPostRefreshAvailable,
}: {
  apiHealth: ApiHealth;
  wsStatus: WebSocketStatus;
  realtimeEnabled: boolean;
  realtimeAuthFailed: boolean;
  connectionNotice?: DeckConnectionNotice | null;
  periodicPostRefreshAvailable?: boolean;
}): StatusMessage {
  // The header's shared notice takes precedence over the last health sample.
  if (connectionNotice === "offline" || connectionNotice === "unreachable") {
    return { state: "error", title: "deck.diagnosticsPostsPaused", detail: deckConnectionNoticeLabel[connectionNotice] };
  }
  if (connectionNotice === "reconnecting") {
    return { state: "pending", title: "deck.diagnosticsPostsChecking", detail: deckConnectionNoticeLabel.reconnecting };
  }

  const fallback = periodicPostRefreshAvailable === false ? "deck.diagnosticsRefreshFallbackUnavailable"
    : apiHealth.status === "healthy" && apiHealth.checkedAt !== null
      ? periodicPostRefreshAvailable === true ? "deck.diagnosticsRefreshFallbackActive" : "deck.diagnosticsRefreshFallbackConditional"
      : null;
  if (connectionNotice === "realtime-reconnecting") {
    return {
      state: "degraded",
      title: "deck.diagnosticsRealtimeReconnecting",
      detail: fallback === "deck.diagnosticsRefreshFallbackActive" ? deckConnectionNoticeLabel[connectionNotice]
        : fallback ?? "deck.diagnosticsPostsChecking",
    };
  }

  const realtimeStatus = realtimeAuthFailed ? wsLabel.auth_failed : wsLabel[wsStatus];
  const mode = realtimeEnabled ? realtimeStatus : "deck.diagnosticsPolling";
  if (apiHealth.status !== "healthy") {
    return {
      state: apiHealth.status, title: apiHealth.status === "error" ? "deck.connectionError" : "deck.connectionDegraded",
      detail: mode, liveMode: realtimeEnabled ? true : undefined,
    };
  }
  if (realtimeAuthFailed || (realtimeEnabled && (
    wsStatus === "offline" || wsStatus === "reconnecting" || wsStatus === "auth_failed" || wsStatus === "error"
  ))) return { state: "degraded", title: realtimeStatus, detail: fallback ?? "deck.diagnosticsPostsChecking" };
  if (apiHealth.checkedAt === null || (realtimeEnabled && (wsStatus === "connecting" || wsStatus === "idle"))) {
    return { state: "pending", title: "deck.diagnosticsPostsChecking", detail: mode, liveMode: realtimeEnabled ? true : undefined };
  }
  return {
    state: "healthy",
    title: !realtimeEnabled && periodicPostRefreshAvailable === false ? "deck.connectionHealthy" : "deck.diagnosticsPostsUpdating",
    detail: !realtimeEnabled && periodicPostRefreshAvailable === false ? "deck.diagnosticsRefreshFallbackUnavailable" : mode,
    liveMode: realtimeEnabled ? true : undefined,
  };
}

type FailureLog = SyncLogEntry & { count?: number };
type DiagnosticFailure = { timestamp: number; count: number; status: number | null };

/** A small, safe summary; never expose log payloads, paths or socket reasons here. */
export function getRecentDiagnosticFailure(logs: ReadonlyArray<FailureLog>): DiagnosticFailure | null {
  let recent: DiagnosticFailure | null = null;
  let recentKind: "http" | "api" | "ws" | null = null;
  for (const log of logs) {
    if (log.level === "info" || !isDiagnosticTimestamp(log.timestamp)) continue;
    // Successful compatibility probes and ordinary socket closes are not a failure worth surfacing.
    const http = / \| (?:GET|POST|DELETE) (\d{3}) \d+ms /.exec(log.message);
    const status = http ? Number(http[1]) : null;
    const kind = status !== null
      ? (status === 401 || status === 403 || status === 408 || status === 429 || (status >= 500 && status < 600) ? "http" : null)
      : / \| (?:GET|POST|DELETE) failed \d+ms /.test(log.message) ? "api"
        : /^(?:WS (?:error event|setup failed(?::|$)|account (?:confirmation timed out|identity was not confirmed)|authentication (?:failed|rejected))|Heartbeat timeout|Connection\/authentication timeout|WS closed code=1006(?: |$))/.test(log.message) ? "ws"
          : null;
    if (!kind) continue;
    const count = typeof log.count === "number" && Number.isSafeInteger(log.count) && log.count > 0 ? log.count : 1;
    if (!recent) {
      recent = { timestamp: log.timestamp, count, status };
      recentKind = kind;
    } else if (recentKind === kind && recent.status === status) {
      recent.count += count;
    } else {
      break;
    }
  }
  return recent;
}

export function isDiagnosticTimestamp(value: number | null | undefined): value is number {
  return typeof value === "number" && value > 0 && value <= 8.64e15;
}
