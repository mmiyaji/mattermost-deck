import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import type { createNativeSavedPosts } from "./nativeSavedPosts";

export function NativeSaveMenuAction({ postId, store, dismiss }: {
  postId: string;
  store: ReturnType<typeof createNativeSavedPosts>;
  dismiss: () => void;
}) {
  const { t } = useTranslation();
  const readState = useCallback(() => store.status(postId), [store, postId]);
  const status = useSyncExternalStore(store.subscribe, readState);
  const [checked, setChecked] = useState(false);
  const [feedback, setFeedback] = useState<"saved" | "removed" | "failed" | null>(null);
  const action = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    let mounted = true;
    void store.revalidate().then(() => { if (mounted) setChecked(true); });
    return () => { mounted = false; };
  }, [store, postId]);

  const label = !checked || status === "unknown" || status === "reading" ? t("deck.nativeSaveChecking") :
    status === "retry" ? t("deck.nativeSaveCheckAgain") : status === "pending" ? t("deck.nativeSaveUpdating") :
    status === "saved" ? t("deck.nativeSaveRemove") : t("deck.nativeSaveAdd");
  const unavailable = !checked || status === "unknown" || status === "pending" || status === "reading";

  return <>
    <button type="button" ref={action} className="deck-native-save-action" data-deck-native-save={postId}
      data-deck-native-save-status={checked ? status : "reading"} aria-disabled={unavailable || undefined}
      onClick={() => {
        if (unavailable) return;
        setFeedback(null);
        if (status === "retry") { void store.revalidate(); return; }
        if (status !== "saved" && status !== "unsaved") return;
        const previouslySaved = status === "saved";
        const button = action.current;
        const savedPane = previouslySaved ? button?.closest(".deck-column--saved") : null;
        const restoreBeforeRemoval = () => {
          if (!button?.isConnected || !savedPane) return;
          // The Saved list (or an early WS echo) may remove this row as soon
          // as we refresh. Restore focus to the stable title before then.
          const root = button.getRootNode() as ShadowRoot;
          if (button.closest(".deck-mention-post-menu")?.contains(root.activeElement)) {
            savedPane.querySelector<HTMLElement>("[data-pane-settings-toggle]")?.focus({ preventScroll: true });
          }
          dismiss();
        };
        void store.toggle(postId, previouslySaved, restoreBeforeRemoval).then(result => {
          if (!button?.isConnected || result === "ignored") return;
          if (result === "failed") { setFeedback("failed"); return; }
          if (!savedPane) setFeedback(previouslySaved ? "removed" : "saved");
        });
      }}>
      <svg className="deck-type-icon" viewBox="0 0 16 16" fill={status === "saved" ? "currentColor" : "none"}
        stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M4 2.5h8v11L8 11l-4 2.5z" strokeLinejoin="round" /></svg>
      {label}
    </button>
    {feedback === "failed" && <span className="deck-native-save-error" role="alert">{t("deck.nativeSaveFailed")}</span>}
    {feedback === "saved" && <span className="deck-sr-only" role="status">{t("deck.nativeSaveDone")}</span>}
    {feedback === "removed" && <span className="deck-sr-only" role="status">{t("deck.nativeSaveRemoved")}</span>}
  </>;
}
