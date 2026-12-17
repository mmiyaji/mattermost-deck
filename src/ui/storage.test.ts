import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  hasStoredValue,
  saveDeckLayout, loadStoredNumber, saveStoredNumber, loadStoredJson, saveStoredJson, saveStoredStrings,
  loadDeckLayout,
  loadStoredString,
  normaliseColumns,
  restoreUnchangedDeckLayout,
  saveStoredString,
} from "./storage";
import type { DeckColumn } from "./layout";

const layout: DeckColumn[] = [
  { id: "mentions", type: "mentions" },
  { id: "search-1", type: "search", teamId: "team-1", query: "release" },
];

function createLocalStorage(initial: Record<string, string> = {}): Storage {
  const values = new Map(Object.entries(initial));
  return {
    get length() {
      return values.size;
    },
    clear: vi.fn(() => values.clear()),
    getItem: vi.fn((key: string) => values.get(key) ?? null),
    key: vi.fn((index: number) => Array.from(values.keys())[index] ?? null),
    removeItem: vi.fn((key: string) => {
      values.delete(key);
    }),
    setItem: vi.fn((key: string, value: string) => {
      values.set(key, value);
    }),
  };
}

describe("normaliseColumns", () => {
  it("preserves review mode and source conditions in layout exports and restores", () => {
    const review = { id: "review", type: "mentions", teamId: "team", unreadOnly: true, mentionReview: true, row: 1 };
    expect(normaliseColumns(JSON.parse(JSON.stringify([review])))).toEqual([review]);
    expect(normaliseColumns([{ id: "ordinary", type: "search", mentionReview: true }])[0]).not.toHaveProperty("mentionReview");
  });
  it("retains valid individual widths, clamps bounds, and ignores invalid widths without dropping panes", () => {
    const widths = [360, 100, 9999, NaN, "400", undefined];
    const result = normaliseColumns(widths.map((width, index) => ({ id: String(index), type: "favorites", width })));
    expect(result).toHaveLength(6);
    expect(result.map(column => column.width)).toEqual([360, 200, 800, undefined, undefined, undefined]);
  });

  it("preserves Auto-fit locks separately from manual widths", () => {
    const columns = normaliseColumns([
      { id: "channel", type: "channelWatch", width: 220, autoWidthLock: 351.7 },
      { id: "mentions", type: "mentions", width: 250, autoWidthLock: 900 },
      { id: "favorites", type: "favorites", width: 260, autoWidthLock: "400" },
      { id: "search", type: "search", autoWidthLock: -10 },
    ]);
    expect(columns.map(column => column.autoWidthLock)).toEqual([352, 900, undefined, undefined]);
    expect(columns.map(column => column.width)).toEqual([220, 250, 260, undefined]);
    expect(normaliseColumns(JSON.parse(JSON.stringify(columns)))).toEqual(columns);
  });

  it("round-trips only one valid full-height pane while preserving its prior row", () => {
    const input = { columns: [
      { id: "legacy", type: "mentions", row: 0 },
      { id: "tall", type: "search", row: 2, width: 344, fullHeight: true },
      { id: "extra", type: "saved", row: 1, width: 240, fullHeight: true },
      { id: "invalid", type: "favorites", fullHeight: "true" },
    ] };
    const result = normaliseColumns(input);
    expect(result.map(pane => pane.fullHeight)).toEqual([undefined, true, undefined, undefined]);
    expect(result[1]).toMatchObject({ row: 2, width: 344 });
    expect(normaliseColumns(JSON.parse(JSON.stringify(result)))).toEqual(result);
  });

  it("accepts legacy layout payload objects", () => {
    expect(normaliseColumns({ columns: layout })).toEqual(layout);
  });
});

describe("guarded pane edit Undo", () => {
  beforeEach(() => vi.unstubAllGlobals());
  const key = "active-scope";
  const modeKey = key + ":mode";
  const showStorage = (snapshot: Record<string, unknown>) => {
    const set = vi.fn(async () => undefined);
    const get = vi.fn(async () => snapshot);
    vi.stubGlobal("chrome", { storage: { local: { get, set } } });
    return { get, set };
  };
  it("accepts unchanged canonical columns and a native stacked mode", async () => {
    const after = [...layout].reverse();
    const { set, get } = showStorage({ [key]: normaliseColumns(after), [modeKey]: "twoRows" });
    expect(await restoreUnchangedDeckLayout(key, modeKey, "twoRows", after, layout, () => true)).toBe("restored");
    expect(get).toHaveBeenCalledWith([key, modeKey]);
    expect(set).toHaveBeenCalledExactlyOnceWith({ [key]: layout });
  });
  it("refuses another tab's column changes or mode drift, and never consults a different scope", async () => {
    for (const snapshot of [
      { [key]: [...layout, { id: "other", type: "mentions" }] },
      { [key]: layout, [modeKey]: "twoRows" },
      { "mattermostDeck.layout.v1": layout },
    ]) {
      const { set } = showStorage(snapshot);
      expect(await restoreUnchangedDeckLayout(key, modeKey, "row", layout, [], () => true)).toBe("changed");
      expect(set).not.toHaveBeenCalled();
    }
  });
  it("does not save when the account/layout scope changed during the read", async () => {
    const { set } = showStorage({ [key]: layout });
    expect(await restoreUnchangedDeckLayout(key, modeKey, "row", layout, [], () => false)).toBe("cancelled");
    expect(set).not.toHaveBeenCalled();
  });
});

describe("loadDeckLayout", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it("does not read page storage when extension storage has no layout", async () => {
    vi.stubGlobal("window", {
      localStorage: createLocalStorage({
        "mattermostDeck.layout.v1": JSON.stringify({ columns: layout }),
      }),
    });
    vi.stubGlobal("chrome", {
      storage: {
        local: {
          get: vi.fn(async () => ({})),
        },
      },
    });

    expect(await loadDeckLayout("mattermostDeck.layout.v1")).not.toEqual(layout);
  });
});

describe("session-only storage", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it("never reads a session secret from persistent localStorage when session storage fails", async () => {
    const localStorage = createLocalStorage({ secret: "persistent-secret" });
    vi.stubGlobal("window", { localStorage });
    vi.stubGlobal("chrome", {
      storage: {
        session: {
          get: vi.fn(async () => {
            throw new Error("session unavailable");
          }),
        },
      },
    });

    await expect(loadStoredString("secret", "session")).resolves.toBeNull();
    await expect(hasStoredValue("secret", "session")).resolves.toBe(false);
    expect(localStorage.getItem).not.toHaveBeenCalled();
  });

  it("fails closed instead of persisting a session secret to localStorage", async () => {
    const localStorage = createLocalStorage();
    vi.stubGlobal("window", { localStorage });
    vi.stubGlobal("chrome", {
      storage: {
        session: {
          set: vi.fn(async () => {
            throw new Error("session quota exceeded");
          }),
          remove: vi.fn(async () => undefined),
        },
      },
    });

    await expect(saveStoredString("secret", "encrypted", "session"))
      .rejects.toThrow("session quota exceeded");
    expect(localStorage.setItem).not.toHaveBeenCalled();
  });
});

it("retains valid pane rows and ignores invalid imported row assignments", () => {
  const result = normaliseColumns([
    {id:'top',type:'favorites',row:0}, {id:'bottom',type:'saved',row:1},
    {id:'third',type:'search',row:2}, {id:'fourth',type:'saved',row:3},
    {id:'invalid',type:'search',row:4}, {id:'fractional',type:'search',row:1.5}, {id:'legacy',type:'mentions'},
  ]);
  expect(result.map(column => column.row)).toEqual([0,1,2,3,undefined,undefined,undefined]);
});


describe("pane aliases in imported and saved layouts", () => {
  it("preserves aliases for all pane types and normalizes only the optional title", () => {
    const types = ["mentions", "channelWatch", "dmWatch", "search", "keywordWatch", "favorites", "saved", "diagnostics"];
    const columns = types.map((type, index) => ({ id: String(index), type, customTitle: "  Team\n  notes  " }));
    expect(normaliseColumns({ columns }).map(column => column.customTitle)).toEqual(types.map(() => "Team notes"));
    expect(normaliseColumns([{ id: "a", type: "favorites", customTitle: 123 }])).toHaveLength(1);
    expect(normaliseColumns([{ id: "a", type: "favorites", customTitle: "   " }])[0].customTitle).toBeUndefined();
    expect(normaliseColumns([{ id: "a", type: "favorites", customTitle: "x".repeat(120) }])[0].customTitle).toHaveLength(100);
  });
});


describe("extension storage failures", () => {
  beforeEach(() => vi.unstubAllGlobals());
  it("rejects failed writes and keeps the previous authoritative values", async () => {
    const page = createLocalStorage();
    const stored = { setting: { enabled: false }, layout, text: "old", number: 2 };
    const local = { get: vi.fn(async () => stored), set: vi.fn(async () => { throw new Error("quota"); }),
      remove: vi.fn(async () => { throw new Error("quota"); }) };
    vi.stubGlobal("window", { localStorage: page });
    vi.stubGlobal("chrome", { storage: { local } });
    for (const write of [() => saveStoredJson("setting", { enabled: true }),
      () => saveDeckLayout("layout", [{ id: "new", type: "favorites" }]),
      () => saveStoredString("text", "new"), () => saveStoredString("text", ""),
      () => saveStoredStrings({ text: "new" }), () => saveStoredNumber("number", 3)]) {
      await expect(write()).rejects.toThrow("quota");
    }
    expect(await loadStoredJson("setting", {})).toEqual({ enabled: false });
    expect(await loadDeckLayout("layout")).toEqual(layout);
    expect(await loadStoredString("text")).toBe("old");
    expect(await loadStoredNumber("number")).toBe(2);
    expect(page.setItem).not.toHaveBeenCalled();
    expect(page.removeItem).not.toHaveBeenCalled();
    expect(page.getItem).not.toHaveBeenCalled();
  });
  it("surfaces genuine read failures without consulting page storage", async () => {
    const page = createLocalStorage({ key: "page" });
    vi.stubGlobal("window", { localStorage: page });
    vi.stubGlobal("chrome", { storage: { local: { get: vi.fn(async () => { throw new Error("context invalidated"); }) } } });
    for (const read of [() => loadStoredString("key"), () => loadStoredJson("key", {}),
      () => loadDeckLayout("key"), () => loadStoredNumber("key"), () => hasStoredValue("key")]) {
      await expect(read()).rejects.toThrow("context invalidated");
    }
    expect(page.getItem).not.toHaveBeenCalled();
  });
  it("does not use page storage when an extension context has lost its storage API", async () => {
    const page = createLocalStorage();
    vi.stubGlobal("window", { localStorage: page });
    vi.stubGlobal("chrome", { runtime: { id: "extension-context", sendMessage: vi.fn() } });
    await expect(saveStoredJson("setting", { enabled: true })).rejects.toThrow("Extension storage is unavailable");
    await expect(loadDeckLayout("layout")).rejects.toThrow("Extension storage is unavailable");
    expect(page.setItem).not.toHaveBeenCalled();
    expect(page.getItem).not.toHaveBeenCalled();
  });
  it("uses the page adapter only when the extension storage API is absent", async () => {
    const page = createLocalStorage();
    vi.stubGlobal("window", { localStorage: page });
    vi.stubGlobal("chrome", {});
    await saveStoredJson("setting", { enabled: true });
    await saveDeckLayout("layout", layout);
    await saveStoredString("text", "new");
    await saveStoredNumber("number", 3);
    expect(await loadStoredJson("setting", {})).toEqual({ enabled: true });
    expect(await loadDeckLayout("layout")).toEqual(layout);
    expect(await loadStoredString("text")).toBe("new");
    expect(await loadStoredNumber("number")).toBe(3);
  });
});
