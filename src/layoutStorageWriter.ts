import { STORAGE_KEY, type DeckColumn } from "./ui/layout";

export const DECK_LAYOUT_WRITE_MESSAGE = "mattermost-deck:write-layout";
export type DeckLayoutMode = "row" | "twoRows";
export function deckLayoutModeKey(layoutKey: string): string {
  return layoutKey === STORAGE_KEY ? "mattermostDeck.layoutMode.v1" : `${layoutKey}:mode`;
}

export type DeckLayoutChange = { layoutKey: string } & (
  | { operation: "replace" | "initialise"; columns: DeckColumn[] }
  | { operation: "mode"; mode: DeckLayoutMode }
  | { operation: "undo"; expected: DeckColumn[]; columns: DeckColumn[]; mode: DeckLayoutMode }
);
export type DeckLayoutWriteResult = "saved" | "exists" | "restored" | "changed";
type LayoutStorage = Pick<typeof chrome.storage.local, "get" | "set">;

function isValidLayoutKey(value: unknown): value is string {
  return typeof value === "string" && (value === STORAGE_KEY ||
    /^mattermostDeck\.firstUse\.v1:[^:]+:[^:]+:layout$/.test(value));
}

/** All production writers of a pane layout or its mode share one worker
 * lane. Undo's read/check/write cannot interleave with another tab's edit. */
export function createDeckLayoutWriter(storage: LayoutStorage,
  normalise: (value: unknown) => DeckColumn[] | null) {
  let queue: Promise<unknown> = Promise.resolve();
  return (request: DeckLayoutChange): Promise<DeckLayoutWriteResult> => {
    const task = queue.then(async (): Promise<DeckLayoutWriteResult> => {
      const { layoutKey, operation } = request;
      if (!isValidLayoutKey(layoutKey)) throw new Error("Invalid layout key");
      const modeKey = deckLayoutModeKey(layoutKey);
      if (operation === "mode") {
        if (request.mode !== "row" && request.mode !== "twoRows") throw new Error("Invalid layout mode");
        await storage.set({ [modeKey]: request.mode });
        return "saved";
      }
      if (operation !== "replace" && operation !== "initialise" && operation !== "undo") {
        throw new Error("Invalid layout operation");
      }
      if (!Array.isArray(request.columns) || (request.columns.length > 0 && !normalise(request.columns))) throw new Error("Invalid layout");
      if (operation === "initialise") {
        if (layoutKey === STORAGE_KEY) throw new Error("Cannot initialise the legacy layout");
        const stored = await storage.get(layoutKey);
        if (stored[layoutKey] !== undefined) return "exists";
      } else if (operation === "undo") {
        const expected = Array.isArray(request.expected) && normalise(request.expected);
        if (!expected || (request.mode !== "row" && request.mode !== "twoRows")) throw new Error("Invalid Undo layout");
        const stored = await storage.get([layoutKey, modeKey]);
        const latest = normalise(stored[layoutKey]);
        const mode = stored[modeKey] === "twoRows" ? "twoRows" : "row";
        if (!latest || mode !== request.mode || JSON.stringify(latest) !== JSON.stringify(expected)) return "changed";
      }
      await storage.set({ [layoutKey]: request.columns });
      return operation === "undo" ? "restored" : "saved";
    });
    queue = task.catch(() => undefined);
    return task;
  };
}
