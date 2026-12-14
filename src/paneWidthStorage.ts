import { AUTO_WIDTH_FEATURE_NOTICE, featureNoticeDismissalKey } from "./featureUpdateNotices";
import { STORAGE_KEY, normaliseAutoWidthGeneration } from "./ui/layout";

export const PANE_WIDTH_SETTINGS_MESSAGE = "mattermost-deck:pane-width-settings";
const LEGACY_MODE_KEY = "mattermostDeck.autoFitPaneWidths.v1";
const dismissal = featureNoticeDismissalKey(AUTO_WIDTH_FEATURE_NOTICE.id);

export function paneWidthPreferenceKeys(layoutKey: string) {
  const mode = layoutKey === STORAGE_KEY ? LEGACY_MODE_KEY : `${layoutKey}:autoFitPaneWidths`;
  return { mode, generation: `${mode}:lockGeneration` };
}

export type PaneWidthPreferenceChange =
  | { operation: "set"; automatic: boolean; locks: "keep" | "reset" }
  | { operation: "accept"; generation?: string }
  | { operation: "dismiss" };

type ChangeRequest = { layoutKey: string } & PaneWidthPreferenceChange;
type WidthStorage = Pick<typeof chrome.storage.local, "get" | "set">;

/** All tabs serialize width-mode transitions in the extension worker. */
export function createPaneWidthPreferenceWriter(storage: WidthStorage, nextGeneration: () => string) {
  let queue: Promise<unknown> = Promise.resolve();
  return (request: ChangeRequest): Promise<boolean> => {
    const task = queue.then(async () => {
      const { layoutKey, operation } = request;
      const validLayout = typeof layoutKey === "string" &&
        (layoutKey === STORAGE_KEY || /^mattermostDeck\.firstUse\.v1:[^:]+:[^:]+:layout$/.test(layoutKey));
      if (!validLayout || (operation !== "accept" && operation !== "set" && operation !== "dismiss")) {
        throw new Error("Invalid pane width settings request");
      }
      const keys = paneWidthPreferenceKeys(layoutKey);
      if (operation === "dismiss") {
        await storage.set({ [dismissal]: true });
        return true;
      }
      if (operation === "accept") {
        const current = await storage.get([keys.mode, keys.generation, dismissal]);
        if (current[dismissal] === true || current[keys.mode] === true ||
            normaliseAutoWidthGeneration(current[keys.generation]) !== request.generation) return false;
        await storage.set({ [keys.mode]: true, [keys.generation]: nextGeneration(), [dismissal]: true });
        return true;
      }
      if (typeof request.automatic !== "boolean" || (request.locks !== "keep" && request.locks !== "reset")) {
        throw new Error("Invalid pane width mode");
      }
      await storage.set({ [keys.mode]: request.automatic,
        ...(request.locks === "reset" ? { [keys.generation]: nextGeneration() } : {}) });
      return true;
    });
    queue = task.catch(() => undefined);
    return task;
  };
}
