import { describe, expect, it } from "vitest";
import { getDiagnosticConnectionStatus, getRecentDiagnosticFailure, isDiagnosticTimestamp } from "./diagnosticPresentation";
import type { SyncLogEntry } from "./syncLogs";

const ready = {
  apiHealth: { status: "healthy", checkedAt: 10 } as const,
  wsStatus: "connected" as const,
  realtimeEnabled: true,
  realtimeAuthFailed: false,
};

describe("diagnostic connection presentation", () => {
  it("uses the header's offline state rather than a stale healthy API result", () => {
    expect(getDiagnosticConnectionStatus({ ...ready, connectionNotice: "offline", periodicPostRefreshAvailable: true }))
      .toMatchObject({ state: "error", title: "deck.diagnosticsPostsPaused", detail: "deck.connectionNoticeOffline" });
    expect(getDiagnosticConnectionStatus({ ...ready, connectionNotice: "unreachable" }))
      .toMatchObject({ state: "error", detail: "deck.connectionNoticeUnreachable" });
    expect(getDiagnosticConnectionStatus({ ...ready, connectionNotice: "reconnecting" }))
      .toMatchObject({ state: "pending", detail: "deck.connectionNoticeReconnecting" });
  });

  it("distinguishes realtime-only loss from a full interruption without overstating fallback", () => {
    const state = { ...ready, wsStatus: "reconnecting" as const, connectionNotice: "realtime-reconnecting" as const };
    expect(getDiagnosticConnectionStatus({ ...state, periodicPostRefreshAvailable: true }))
      .toMatchObject({ state: "degraded", title: "deck.diagnosticsRealtimeReconnecting", detail: "deck.connectionNoticeRealtime" });
    expect(getDiagnosticConnectionStatus({ ...state, periodicPostRefreshAvailable: false }).detail)
      .toBe("deck.diagnosticsRefreshFallbackUnavailable");
    expect(getDiagnosticConnectionStatus(state).detail).toBe("deck.diagnosticsRefreshFallbackConditional");
    expect(getDiagnosticConnectionStatus({ ...state, periodicPostRefreshAvailable: true, apiHealth: { status: "error", checkedAt: 5 } }).detail)
      .toBe("deck.diagnosticsPostsChecking");
  });

  it("separates verification, normal polling, and realtime authentication failures", () => {
    const polling = { ...ready, wsStatus: "idle" as const, realtimeEnabled: false };
    expect(getDiagnosticConnectionStatus(polling)).toMatchObject({ state: "healthy", detail: "deck.diagnosticsPolling" });
    expect(getDiagnosticConnectionStatus({ ...polling, periodicPostRefreshAvailable: false }))
      .toMatchObject({ state: "healthy", title: "deck.connectionHealthy", detail: "deck.diagnosticsRefreshFallbackUnavailable" });
    expect(getDiagnosticConnectionStatus({ ...polling, apiHealth: { status: "healthy", checkedAt: null } }).state).toBe("pending");
    expect(getDiagnosticConnectionStatus({ ...polling, realtimeAuthFailed: true, periodicPostRefreshAvailable: true }))
      .toMatchObject({ state: "degraded", title: "deck.diagnosticsWsAuthFailed", detail: "deck.diagnosticsRefreshFallbackActive" });
  });

  it("accepts only positive timestamps a Date can represent", () => {
    expect([undefined, null, 0, -1, NaN, Infinity, 8.64e15 + 1].every(value => !isDiagnosticTimestamp(value))).toBe(true);
    expect(isDiagnosticTimestamp(100)).toBe(true);
  });
});

describe("safe recent diagnostic failure", () => {
  const log = (message: string, timestamp: number, level: SyncLogEntry["level"] = "error") => ({ message, timestamp, level });

  it("surfaces a real problem even behind recent successful activity without exposing identifiers", () => {
    const endpoint = "/channels/private-channel/posts?query=private";
    const result = getRecentDiagnosticFailure([
      ...Array.from({ length: 6 }, (_, n) => log("Joined teams | GET 200 11ms /users/me/teams", 20 - n, "info")),
      log("Recent channel posts | GET 503 25ms " + endpoint, 10),
      log("WS closed code=1000 reason=private benign detail", 9, "warn"),
      log("Other API request | GET 404 50ms " + endpoint, 8, "warn"),
      log("Recent channel posts | GET 503 55ms " + endpoint, 7),
      log("WS error event", 6),
      log("Recent channel posts | GET 503 55ms " + endpoint, 5),
    ]);
    expect(result).toEqual({ timestamp: 10, count: 2, status: 503 });
  });

  it("drops normal socket closes and compatibility probes, and strips an abnormal close reason", () => {
    expect(getRecentDiagnosticFailure([log("WS closed code=1000 reason=private", 9, "warn"), log("Other API request | DELETE 404 1ms /private", 8, "warn")])).toBeNull();
    expect(getRecentDiagnosticFailure([log("WS closed code=1006 reason=private", 9, "warn")]))
      .toEqual({ timestamp: 9, count: 1, status: null });
  });
});
