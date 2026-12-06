import React, { useId, useState } from "react";
import { useTranslation } from "react-i18next";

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
    </> : <>
      <circle cx="8" cy="8" r="6" />
      {status === "healthy" && <path d="m5 8 2 2 4-4.2" />}
      {status === "error" && <path d="m5.5 5.5 5 5m0-5-5 5" />}
      {status === "pending" && <path d="M5 8h.2m2.7 0h.2m2.7 0h.2" />}
    </>}
  </svg>;
}

export function ConnectionBadge({
  health, modeLabel, compact,
}: { health: ApiHealth; modeLabel: string; compact: boolean }) {
  const { t, i18n } = useTranslation();
  const detailId = useId();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const status = health.checkedAt === null && health.status === "healthy" ? "pending" : health.status;
  const label = t(labels[status]);
  const visible = !dismissed && (hovered || focused || pinned);
  const time = health.checkedAt === null ? null : new Intl.DateTimeFormat(i18n.resolvedLanguage || i18n.language, {
    hour: "2-digit", minute: "2-digit",
  }).format(health.checkedAt);
  return <div className="deck-connection"
    onPointerEnter={event => { if (event.pointerType !== "touch") { setHovered(true); setDismissed(false); } }}
    onPointerLeave={() => setHovered(false)}>
    <button type="button" className={`deck-status-badge deck-status-badge--${status}${compact ? " deck-status-badge--compact" : ""}`}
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
      {status === "degraded" || status === "error" ? <span className="deck-status-badge-copy">{label}</span> : null}
    </button>
    <span className="deck-sr-only" role="status">{label}</span>
    {visible && <div id={detailId} className="deck-connection-tooltip" role="tooltip">
      <strong aria-hidden="true">{label}</strong>
      <span>{modeLabel}</span>
      {time && <span>{t("deck.connectionCheckedAt", { time })}</span>}
    </div>}
  </div>;
}
