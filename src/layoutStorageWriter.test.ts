import { expect, test, vi } from "vitest";
import { createDeckLayoutWriter, deckLayoutModeKey } from "./layoutStorageWriter";
import { STORAGE_KEY, type DeckColumn } from "./ui/layout";
import { firstUseKeys } from "./ui/firstUse";
import { normaliseColumnsOrNull } from "./ui/storage";

const after: DeckColumn[] = [{ id: "merged", type: "mergedWatch", teamId: "t", channelIds: ["a", "b"] }];
const before: DeckColumn[] = [{ id: "a", type: "channelWatch", channelId: "a" }, { id: "b", type: "channelWatch", channelId: "b" }];
const tabB: DeckColumn[] = [...after, { id: "mentions", type: "mentions" }];
const scoped = "mattermostDeck.firstUse.v1:https%3A%2F%2Fexample.com:user:layout";

function deferred() {
  let resolve!: () => void;
  const wait = new Promise<void>(done => { resolve = done; });
  return { wait, resolve };
}

function testStore(initial: Record<string, unknown> = { [STORAGE_KEY]: after }) {
  const values = { ...initial };
  const storage = {
    get: vi.fn(async (keys: string | string[]) => Object.fromEntries([keys].flat().map(key => [key, values[key]]))),
    set: vi.fn(async (patch: Record<string, unknown>) => { Object.assign(values, patch); }),
  };
  const write = createDeckLayoutWriter(storage as unknown as Pick<typeof chrome.storage.local, "get" | "set">, normaliseColumnsOrNull);
  return { values, storage, write };
}

test("B's write waits behind a started Undo and the most recent edit wins", async () => {
  const { values, storage, write } = testStore();
  const read = deferred();
  const entered = deferred();
  storage.get.mockImplementationOnce(async () => {
    const snapshot = { ...values };
    entered.resolve();
    await read.wait;
    return snapshot;
  });
  const undo = write({ layoutKey: STORAGE_KEY, operation: "undo", expected: after, columns: before, mode: "row" });
  await entered.wait;
  const newer = write({ layoutKey: STORAGE_KEY, operation: "replace", columns: tabB });
  expect(storage.set).not.toHaveBeenCalled();
  read.resolve();
  const outcomes = await Promise.all([undo, newer]);
  expect(outcomes).toEqual(["restored", "saved"]);
  expect(values[STORAGE_KEY]).toEqual(tabB);
});

test("Undo queued behind an in-flight B edit sees that edit and refuses to overwrite", async () => {
  const { values, storage, write } = testStore();
  const inFlight = deferred();
  const entered = deferred();
  storage.set.mockImplementationOnce(async patch => {
    entered.resolve();
    await inFlight.wait;
    Object.assign(values, patch);
  });
  const newer = write({ layoutKey: STORAGE_KEY, operation: "replace", columns: tabB });
  await entered.wait;
  const undo = write({ layoutKey: STORAGE_KEY, operation: "undo", expected: after, columns: before, mode: "row" });
  expect(storage.get).not.toHaveBeenCalled();
  inFlight.resolve();
  expect(await Promise.all([newer, undo])).toEqual(["saved", "changed"]);
  expect(values[STORAGE_KEY]).toEqual(tabB);
  expect(storage.set).toHaveBeenCalledTimes(1);
});

test("first-use initialization keeps the first result and never falls back to a legacy layout", async () => {
  const { values, write } = testStore();
  expect(await write({ layoutKey: scoped, operation: "undo", expected: after, columns: before, mode: "row" })).toBe("changed");
  const outputs = await Promise.all([
    write({ layoutKey: scoped, operation: "initialise", columns: before }),
    write({ layoutKey: scoped, operation: "initialise", columns: after }),
  ]);
  expect(outputs).toEqual(["saved", "exists"]);
  expect(values[scoped]).toEqual(before);
  expect(values[STORAGE_KEY]).toEqual(after);
});

test.each(["https://mm.example.test:8065/subpath/", "http://[::1]:8065/"])(
  "accepts all worker writes for the production first-use key on %s", async server => {
    const { layout: layoutKey } = firstUseKeys(server, "account:id");
    const { values, write } = testStore();
    expect(await write({ layoutKey, operation: "initialise", columns: before })).toBe("saved");
    expect(await write({ layoutKey, operation: "mode", mode: "twoRows" })).toBe("saved");
    expect(values[deckLayoutModeKey(layoutKey)]).toBe("twoRows");
    expect(await write({ layoutKey, operation: "replace", columns: after })).toBe("saved");
    expect(await write({ layoutKey, operation: "undo", expected: after, columns: before, mode: "twoRows" })).toBe("restored");
    expect(values[layoutKey]).toEqual(before);
    expect(values[STORAGE_KEY]).toEqual(after);
  });

test("a mode write in same lane invalidates stale Undo, while unchanged stacked mode works", async () => {
  const { values, write } = testStore({ [scoped]: after });
  expect(await Promise.all([
    write({ layoutKey: scoped, operation: "mode", mode: "twoRows" }),
    write({ layoutKey: scoped, operation: "undo", expected: after, columns: before, mode: "row" }),
  ])).toEqual(["saved", "changed"]);
  expect(await write({ layoutKey: scoped, operation: "undo", expected: after, columns: before, mode: "twoRows" })).toBe("restored");
  expect(values[deckLayoutModeKey(scoped)]).toBe("twoRows");
  expect(values[scoped]).toEqual(before);
});
