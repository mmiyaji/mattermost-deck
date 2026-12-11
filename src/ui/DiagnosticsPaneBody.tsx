import React from "react";
import { useTranslation } from "react-i18next";
import type { getDeckDiagnosticsSnapshot } from "../diagnostics";
import type { getApiPerformanceSnapshot } from "../mattermost/api";
import type { WebSocketStatus } from "../mattermost/websocket";
import { useAppText } from "./appText";
import type { ApiHealth } from "./ConnectionBadge";
import type { DeckConnectionNotice } from "./ConnectionNotice";
import { getDiagnosticConnectionStatus, getRecentDiagnosticFailure, isDiagnosticTimestamp } from "./diagnosticPresentation";
import type { SyncLogEntry } from "./syncLogs";
import { usePostClock } from "./postClock";
import type { DeckLanguage } from "./settings";

interface DiagnosticsPaneBodyProps {
  apiHealth: ApiHealth;
  wsStatus: WebSocketStatus;
  realtimeEnabled: boolean;
  realtimeAuthFailed: boolean;
  connectionNotice?: DeckConnectionNotice | null;
  canRetryConnection?: boolean;
  onRetryConnection?: () => void;
  lastPostSyncSuccessAt?: number | null;
  periodicPostRefreshAvailable?: boolean;
  recentFailureLogs?: ReadonlyArray<SyncLogEntry>;
  runtimeMetrics: {
    api: ReturnType<typeof getApiPerformanceSnapshot>;
    diagnostics: ReturnType<typeof getDeckDiagnosticsSnapshot>;
  };
  logs: ReadonlyArray<{
    timestamp: number;
    message: string;
    summary: string;
    count: number;
    level: "info" | "warn" | "error";
  }>;
  language: DeckLanguage;
  onPerformanceToggle?: (open: boolean) => void;
}

const adaptationReasonJa: Record<string, string> = {
  configured: "設定を適用", initial: "初期値", probing: "応答を計測中",
  "healthy-load": "応答が安定・並列数を増加", "at-ceiling": "設定上限内で実行",
  congestion: "混雑・並列数を削減", "latency-inflation": "応答遅延・並列数を削減",
  cooldown: "減速後の回復を確認中", "under-utilized": "処理量に余裕あり", "latency-pressure": "応答の悪化を監視",
};

function StatusIcon({ state }: { state: ReturnType<typeof getDiagnosticConnectionStatus>["state"] }) {
  return <span className="deck-diagnostics-status-icon">
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {state === "healthy" ? <path d="m4.4 10 3.7 3.8 7.6-7.7" /> :
        state === "degraded" ? <><path d="M10 3.4 17.6 16H2.4L10 3.4Z" /><path d="M10 8v3m0 2.4v.1" /></> :
        state === "error" ? <path d="m5.5 5.5 9 9m0-9-9 9" /> :
        <path d="M5 10h.1m4.9 0h.1m4.9 0h.1" />}
    </svg>
  </span>;
}

function DetailIcon() {
  return <svg className="deck-diagnostics-disclosure-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m4.5 6.3 3.5 3.5 3.5-3.5" />
  </svg>;
}

function Metric({ title, value, children }: React.PropsWithChildren<{ title: string; value: React.ReactNode }>) {
  return <div className="deck-diagnostics-metric">
    <dt>{title}</dt>
    <dd>
      <strong className="deck-diagnostics-metric-value">{value}</strong>
      {children && <div className="deck-diagnostics-metric-detail">{children}</div>}
    </dd>
  </div>;
}

const latency = (value: number) => `${Math.round(value)} ms`;

export function DiagnosticsPaneBody({
  apiHealth, wsStatus, realtimeEnabled, realtimeAuthFailed, connectionNotice, canRetryConnection, onRetryConnection,
  lastPostSyncSuccessAt, periodicPostRefreshAvailable, runtimeMetrics, logs, recentFailureLogs, language, onPerformanceToggle,
}: DiagnosticsPaneBodyProps): React.JSX.Element {
  const { t } = useTranslation();
  const { clock, today } = usePostClock();
  const text = useAppText();
  const { api, diagnostics } = runtimeMetrics;
  const status = getDiagnosticConnectionStatus({
    apiHealth, wsStatus, realtimeEnabled, realtimeAuthFailed, connectionNotice, periodicPostRefreshAvailable,
  });
  const recentFailure = React.useMemo(() => getRecentDiagnosticFailure(recentFailureLogs ?? logs), [recentFailureLogs, logs]);
  const detail = t(status.detail);
  const lastSuccess = isDiagnosticTimestamp(lastPostSyncSuccessAt) ? lastPostSyncSuccessAt : null;
  const showRetry = Boolean(connectionNotice && onRetryConnection);
  return (
    <div className="deck-stack deck-diagnostics-body">
      <div className="deck-diagnostics-status" data-state={status.state} data-connection-notice={connectionNotice ?? undefined}>
        <div className="deck-diagnostics-status-main">
          <StatusIcon state={status.state} />
          <div className="deck-diagnostics-status-copy" role="status" aria-atomic="true">
            <strong>{t(status.title)}</strong>
            <span>{status.liveMode ? t("deck.realtime") + " · " + detail : detail}</span>
          </div>
        </div>
        {(lastSuccess !== null || showRetry) && <div className="deck-diagnostics-status-content">
          {lastSuccess !== null && <time dateTime={new Date(lastSuccess).toISOString()} data-diagnostics-post-success="">
            {t("deck.diagnosticsLastPostSyncSuccess", { time: clock.relative(lastSuccess, today) })}
          </time>}
          {showRetry && <button type="button" className={"deck-button deck-diagnostics-status-retry " + (connectionNotice === "unreachable" ? "deck-button--primary" : "deck-button--secondary")}
            disabled={!canRetryConnection || connectionNotice === "offline" || connectionNotice === "reconnecting"} onClick={onRetryConnection}>
            {t("deck.connectionNoticeRetry")}
          </button>}
        </div>}
      </div>
      {recentFailure && <div className="deck-diagnostics-recent-failure" data-diagnostics-recent-failure="">
        <strong className="deck-diagnostics-recent-failure-label">{t("deck.diagnosticsRecentFailure")}</strong>
        <div className="deck-diagnostics-recent-failure-meta">
          <time dateTime={new Date(recentFailure.timestamp).toISOString()}>{clock.relative(recentFailure.timestamp, today)}</time>
          <span>{recentFailure.status === null ? t("deck.diagnosticsRecentFailureReason") : t("deck.diagnosticsRecentFailureHttp", { status: recentFailure.status })}</span>
          {recentFailure.count > 1 && <span className="deck-log-count">×{recentFailure.count}</span>}
        </div>
      </div>}
      <div className="deck-diagnostics-disclosures">
        <details className="deck-diagnostics-disclosure">
          <summary>
            <span>{text.diagnosticsRecentSyncLog}</span>
            <DetailIcon />
          </summary>
          {logs.length ? (
            <ul className="deck-log-list">
              {logs.map((entry, index) => (
                <li key={`${entry.timestamp}-${entry.message}-${index}`} className={`deck-log-entry deck-log-entry--${entry.level}`}>
                  <span className="deck-log-time">{clock.relative(entry.timestamp, today)}</span>
                  <span className="deck-log-text" data-deck-tooltip={entry.message} tabIndex={0}>{entry.summary}</span>
                  {entry.count > 1 && <span className="deck-log-count">×{entry.count}</span>}
                </li>
              ))}
            </ul>
          ) : <p className="deck-diagnostics-empty">{text.noRecentEvents}</p>}
        </details>
        <details className="deck-diagnostics-disclosure" onToggle={event => onPerformanceToggle?.(event.currentTarget.open)}>
          <summary>
            <span>{t("options.performanceTitle")}</span>
            <DetailIcon />
          </summary>
          <dl className="deck-diagnostics-metrics">
            <Metric title={text.diagnosticsApiTps} value={api.recentTps.toFixed(1)} />
            <Metric title={text.diagnosticsAvgLatency} value={latency(api.averageLatencyMs)} />
            <Metric title={text.diagnosticsErrorRate} value={`${Math.round(api.recentErrorRate * 100)}%`}>
              <span>{api.recentFailedRequestsPerMinute} / {api.recentRequestsPerMinute} {text.diagnosticsRecentSuffix}</span>
            </Metric>
            <Metric title={text.diagnosticsActiveSlots} value={api.activeRequestSlots}>
              <span>{language === "ja" ? "自動並列数 / 設定上限" : "Adaptive concurrency / ceiling"}: {api.adaptiveConcurrency} / {api.configuredConcurrency}</span>
              <span>{language === "ja" ? adaptationReasonJa[api.adaptationReason] ?? api.adaptationReason : api.adaptationReason}</span>
              <span>{text.diagnosticsInFlight}: {api.inFlightRequests}</span>
              <span>{api.totalGetRequests} GET / {api.totalPostRequests} POST / {api.totalFailedRequests} {text.diagnosticsFailedSuffix}</span>
            </Metric>
            <Metric title={text.diagnosticsQueuedRequests} value={api.queuedRequests}>
              <span>{language === "ja" ? "最古の待機" : "Oldest queued"}: {latency(api.oldestQueuedMs)}</span>
              <span>{language === "ja" ? "レート待ち / 実行枠待ち（重複あり）" : "Rate / concurrency blocked (may overlap)"}: {api.waitingForRate} / {api.waitingForConcurrency}</span>
              <span>{language === "ja" ? "開始間隔待ち / サーバー指定待機" : "Start spacing / server backoff"}: {latency(api.startGapWaitMs)} / {latency(api.serverBackoffMs)}</span>
              <span>{language === "ja" ? "重複取得を集約" : "Coalesced requests"}: {api.coalescedRequests}</span>
              <span>{text.diagnosticsAvgQueueWait}: {latency(api.averageQueueWaitMs)}</span>
            </Metric>
            <Metric title={text.diagnosticsWsReconnects} value={diagnostics.websocket.reconnectCount.toLocaleString()}>
              <span>{diagnostics.websocket.lastReconnectAt ? clock.relative(diagnostics.websocket.lastReconnectAt, today) : text.diagnosticsNotAvailable}</span>
            </Metric>
            <Metric title={text.diagnosticsRender} value={latency(diagnostics.render.p95CommitMs)}>
              <span>{text.diagnosticsAverageShort} {latency(diagnostics.render.averageCommitMs)} / {text.diagnosticsLastShort} {latency(diagnostics.render.lastCommitMs)}</span>
            </Metric>
          </dl>
          <p className="deck-diagnostics-performance-note">{text.diagnosticsPerformanceHint}</p>
        </details>
      </div>
    </div>
  );
}
