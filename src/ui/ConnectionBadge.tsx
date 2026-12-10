import React, { useId, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { readHealthyIconColor } from "./connectionContrast";
import { deckConnectionNoticeLabel, type DeckConnectionNotice } from "./ConnectionNotice";
import { usePostClock } from "./postClock";

export type ApiHealthStatus = "healthy" | "degraded" | "error";
export type ApiHealth = { status: ApiHealthStatus; checkedAt: number | null };
type BadgeStatus = ApiHealthStatus | "pending";

const labels = {
  healthy: "deck.connectionHealthy",
  degraded: "deck.connectionDegraded",
  error: "deck.connectionError",
  pending: "deck.connectionPending",
} as const;

function HealthIcon({ status }: { status: BadgeStatus }) {
  return <svg className={`deck-health-status-icon deck-health-status-icon--${status}`} viewBox="0 0 16 16" aria-hidden="true">
    {status === "degraded" ? <>
      <path d="M8 1.8 14.6 13.6H1.4L8 1.8Z" /><path d="M8 6v3.1" />
      <circle cx="8" cy="11.4" r=".65" fill="currentColor" stroke="none" />
    </> : status === "healthy" ? <path d="m2.6 7.8 3.8 3.7 7-7" /> :
      status === "error" ? <path d="m3.8 3.8 8.4 8.4m0-8.4-8.4 8.4" /> :
        <path d="M4 8h.2m3.7 0h.2m3.7 0h.2" />}
  </svg>;
}

export function ConnectionBadge({
  health, notice, modeLabel, compact, themeStyle, themeMode,
}: { health: ApiHealth; notice?: DeckConnectionNotice | null; modeLabel: string; compact: boolean; themeStyle?: object; themeMode?: string }) {
  const { t } = useTranslation();
  const { clock } = usePostClock();
  const detailId = useId();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const status = notice === "offline" || notice === "unreachable" ? "error"
    : notice || (health.checkedAt === null && health.status === "healthy") ? "pending" : health.status;
  const buttonRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const button = buttonRef.current;
    if (!button || status !== "healthy") return;
    const color = readHealthyIconColor(button);
    if (color) button.style.setProperty("--deck-health-icon-readable", color);
    return () => { button.style.removeProperty("--deck-health-icon-readable"); };
  }, [status, themeStyle, themeMode]);
  const label = t(notice ? deckConnectionNoticeLabel[notice] : labels[status]);
  const visible = !dismissed && (hovered || focused || pinned);
  const time = health.checkedAt === null ? null : clock.time(health.checkedAt);
  return <div className="deck-connection"
    onPointerEnter={event => { if (event.pointerType !== "touch") { setHovered(true); setDismissed(false); } }}
    onPointerLeave={() => setHovered(false)}>
    <button type="button" ref={buttonRef} className={`deck-status-badge deck-status-badge--${status}${compact ? " deck-status-badge--compact" : ""}`}
      aria-label={label} aria-describedby={visible ? detailId : undefined}
      onFocus={() => { setFocused(true); setDismissed(false); }}
      onBlur={() => { setFocused(false); setPinned(false); }}
      onClick={() => { setDismissed(pinned); setPinned(!pinned); }}
      onKeyDown={event => {
        if (event.key === "Escape" && visible) {
          event.stopPropagation();
          setDismissed(true);
          setPinned(false);
        }
      }}>
      <HealthIcon status={status} />
      {!notice && (status === "degraded" || status === "error") ? <span className="deck-status-badge-copy">{label}</span> : null}
    </button>
    <span className="deck-sr-only" role="status">{notice ? "" : label}</span>
    {visible && <div id={detailId} className="deck-connection-tooltip deck-tooltip-surface" role="tooltip">
      <strong aria-hidden="true">{label}</strong>
      <span>{modeLabel}</span>
      {time && <span>{t("deck.connectionCheckedAt", { time })}</span>}
    </div>}
  </div>;
}
