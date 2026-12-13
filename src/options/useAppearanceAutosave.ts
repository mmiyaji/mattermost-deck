import { useRef, useState } from "react";
import { DEFAULT_SETTINGS, saveDeckAppearance, type AppearancePatch, type DeckSettings } from "../ui/settings";
import { appearanceChanges } from "./settingsDraft";

type SaveState = "idle" | "saving" | "saved" | "error";

export function useAppearanceAutosave(
  applyDraft: (patch: AppearancePatch) => void,
  acceptSaved: (patch: AppearancePatch) => void,
  canStart: () => boolean,
) {
  const current = useRef({ profileId: "", saved: DEFAULT_SETTINGS, pending: {} as AppearancePatch,
    running: false, failed: false, undoing: false });
  const [state, setState] = useState<SaveState>("idle");
  const [undoPatch, setUndo] = useState<AppearancePatch | null>(null);

  const reset = (profileId: string, saved: DeckSettings) => {
    current.current = { profileId, saved, pending: {}, running: false, failed: false, undoing: false };
    setUndo(null);
    setState("idle");
  };

  const drain = async () => {
    const work = current.current;
    if (!work.profileId || work.running || !canStart()) return;
    work.running = true;
    work.failed = false;
    setState("saving");
    try {
      while (current.current === work && Object.keys(work.pending).length) {
        const attempted = work.pending;
        const undoing = work.undoing;
        work.pending = {};
        work.undoing = false;
        const next = { ...work.saved, ...attempted };
        const patch = appearanceChanges(next, work.saved);
        if (!Object.keys(patch).length) continue;
        const previous = appearanceChanges(work.saved, next);
        try {
          await saveDeckAppearance(work.profileId, patch);
        } catch {
          // Keep the unsaved values for Retry, preferring a newer edit of a field.
          if (current.current !== work) return;
          work.undoing = undoing && !Object.keys(work.pending).length;
          work.pending = { ...attempted, ...work.pending };
          work.failed = true;
          setState("error");
          return;
        }
        if (current.current !== work) return;
        work.saved = next;
        acceptSaved(patch);
        setUndo(undoing ? null : previous);
      }
      if (current.current === work) setState("saved");
    } finally {
      work.running = false;
    }
  };

  const commit = (patch: AppearancePatch, undoing = false) => {
    const work = current.current;
    if (!work.profileId || !canStart()) return;
    applyDraft(patch);
    work.pending = { ...work.pending, ...patch };
    work.undoing = undoing;
    void drain();
  };

  return {
    state, canUndo: undoPatch !== null,
    isBlocked: () => current.current.running || current.current.failed,
    reset, commit,
    undo: () => { if (undoPatch) commit(undoPatch, true); },
    retry: () => void drain(),
    discard: (draft: DeckSettings) => {
      const work = current.current;
      if (work.running) return;
      work.pending = {};
      work.failed = false;
      work.undoing = false;
      applyDraft(appearanceChanges(work.saved, draft));
      setState("idle");
    },
  };
}
