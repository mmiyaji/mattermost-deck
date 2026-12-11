import React from "react";
import { useTranslation } from "react-i18next";
import { ApiRequestTimeoutError, MattermostTransportError, getMattermostApiErrorStatus } from "../mattermost/errors";

export type DeckConnectionNotice = "offline" | "reconnecting" | "unreachable" | "realtime-reconnecting";

/** Queue pressure and access errors are not evidence of a broken connection. */
export function syncConnectionFailed(error: unknown): boolean {
  if (error instanceof MattermostTransportError) return true;
  if (error instanceof ApiRequestTimeoutError) return error.stage === "network";
  const status = getMattermostApiErrorStatus(error);
  return status === 408 || (status !== null && status >= 500 && status < 600);
}

export const deckConnectionNoticeLabel = {
  offline: "deck.connectionNoticeOffline",
  reconnecting: "deck.connectionNoticeReconnecting",
  unreachable: "deck.connectionNoticeUnreachable",
  "realtime-reconnecting": "deck.connectionNoticeRealtime",
} as const;

export function canRetryDeckConnectionNotice(status: DeckConnectionNotice | null): boolean {
  return status === "unreachable" || status === "realtime-reconnecting";
}

export function ConnectionNotice({ status, onRetry }: { status: DeckConnectionNotice | null; onRetry: () => void }) {
  const { t } = useTranslation();
  // Keep the live region mounted, but do not reserve space when connected.
  return <div className="deck-connection-notice" data-status={status ?? undefined}>
    <div className="deck-connection-notice-copy" role="status" aria-atomic="true">
      {status ? <>
        <svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 1.8 14.6 13.6H1.4L8 1.8ZM8 6v3.1" />
          <circle cx="8" cy="11.4" r=".65" fill="currentColor" stroke="none" />
        </svg>
        <span>{t(deckConnectionNoticeLabel[status])}</span>
      </> : null}
    </div>
    {status && <button className="deck-connection-notice-retry" type="button"
      disabled={!canRetryDeckConnectionNotice(status)} onClick={onRetry}>{t("deck.connectionNoticeRetry")}</button>}
  </div>;
}
