import React, { useId, useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { PANE_ARRIVAL_MUTE_MINUTES, usePaneArrivalMute } from "./paneArrivalMute";
import { usePostClock } from "./postClock";

export function PaneArrivalMuteControls({ paneId }: { paneId: string }): React.JSX.Element | null {
  const mute = usePaneArrivalMute(paneId);
  const { t } = useTranslation();
  const { clock, today } = usePostClock();
  const id = useId();
  const firstDuration = useRef<HTMLButtonElement>(null);
  const releaseButton = useRef<HTMLButtonElement>(null);
  const focusAfterAction = useRef<"duration" | "release" | null>(null);
  useLayoutEffect(() => {
    if (focusAfterAction.current === "duration" && mute.until === null) {
      focusAfterAction.current = null;
      firstDuration.current?.focus({ preventScroll: true });
    } else if (focusAfterAction.current === "release" && mute.until !== null) {
      focusAfterAction.current = null;
      releaseButton.current?.focus({ preventScroll: true });
    }
  }, [mute.until]);

  if (!mute.eligible) return null;
  return <div role="group" aria-labelledby={id} aria-describedby={id + "-hint"} className="deck-pane-settings-group deck-arrival-mute"
    data-pane-settings-section="new-post-notices" data-pane-arrival-mute="">
    <h3 id={id} className="deck-pane-settings-group-title">{t("deck.paneArrivalMuteTitle")}</h3>
    <div className="deck-arrival-mute-actions">
      {mute.until === null ? PANE_ARRIVAL_MUTE_MINUTES.map((minutes, index) => <button type="button" key={minutes}
        ref={index === 0 ? firstDuration : undefined} className="deck-button deck-button--secondary" data-pane-arrival-mute-minutes={minutes}
        onClick={() => { focusAfterAction.current = "release"; mute.mute(minutes); }}>
        {t("deck.paneArrivalMuteMinutes", { minutes })}
      </button>) : <>
        <time id={id + "-until"} role="status" dateTime={new Date(mute.until).toISOString()} data-pane-arrival-muted-until="">
          {t("deck.paneArrivalMutedUntil", { time: clock.relative(mute.until, today) })}
        </time>
        <button type="button" ref={releaseButton} className="deck-button deck-button--secondary" data-pane-arrival-mute-release="" aria-describedby={id + "-until"}
          onClick={() => { focusAfterAction.current = "duration"; mute.release(); }}>{t("deck.paneArrivalMuteRelease")}</button>
      </>}
    </div>
    <p id={id + "-hint"} className="deck-arrival-mute-hint">{t("deck.paneArrivalMuteHint")}</p>
  </div>;
}
