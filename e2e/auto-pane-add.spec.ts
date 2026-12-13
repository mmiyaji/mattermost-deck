import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

const HEADER_ADD = "[data-auto-pane-add] > button";
const HEADER_MENU = "#mattermost-deck-add-menu";
const RAIL_MENU = "#mattermost-deck-rail-add-menu";
const REORDER_ADD = '[data-deck-add-context="reorder"]';
const VIEWS = '[aria-controls="mattermost-deck-views-menu"]';
const kind = (menu: string, type: string) => menu + ' [data-pane-add-kind="' + type + '"]';
const rowButton = (row: number) => HEADER_MENU + ' [data-add-target-row="' + row + '"]';
const overlayButton = (row: number) => REORDER_ADD + '[data-add-row="' + row + '"]';

type Pane = { id: string; type: string; row?: number; width?: number; autoWidthLock?: number; fullHeight?: boolean };
type BrowserContext = Awaited<ReturnType<typeof chromium.launchPersistentContext>>;
type View = {
  selectedRow: string | null;
  previewRows: string[];
  chipGeometry: { lines: number; overflow: boolean; labels: string[] } | null;
  tails: number;
  overlayRows: string[];
  rows: (string | undefined)[][];
  addedPaneCues: { id: string; outline: string; offset: string }[];
  capturedCue: { id: string; outline: string } | null;
  widths: number[][];
  compact: boolean;
  reordering: boolean;
  focused: boolean;
  isHeaderMenu: boolean;
  isRailMenu: boolean;
  target: { x: number; y: number; width: number; hit: boolean } | null;
};

async function withDeck(
  layoutMode: "row" | "twoRows",
  start: Pane[],
  run: (deck: {
    inspect: (selector?: string, scroll?: boolean) => Promise<View | null>;
    click: (selector: string) => Promise<void>;
    hover: (selector: string) => Promise<void>;
    captureNextCue: () => Promise<void>;
    stored: () => Promise<{ panes: Pane[]; mode: string }>;
    narrow: () => Promise<void>;
    manual: () => Promise<void>;
    escape: () => Promise<void>;
    press: (key: string) => Promise<void>;
    dragBefore: (from: string, to: string) => Promise<void>;
    reload: () => Promise<void>;
  }) => Promise<void>,
) {
  const viewer = { id: "u".repeat(26), username: "tester", notify_props: {} };
  const team = { id: "t".repeat(26), name: "add-qa", display_name: "Add QA" };
  const channel = { id: "c".repeat(26), team_id: team.id, name: "town-square", display_name: "Town Square", type: "O" };
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (!url.pathname.startsWith("/api/v4/")) {
      res.setHeader("Content-Type", "text/html;charset=utf-8");
      res.end('<!doctype html><html lang="en"><body class="app__body"><main id="root" class="app__content">Local Mattermost fixture</main></body></html>');
      return;
    }
    const p = url.pathname.slice(7);
    let data: unknown = [];
    if (p === "/system/ping") data = { status: "OK" };
    else if (p === "/users/me") data = viewer;
    else if (p === "/users/ids") data = [viewer];
    else if (p === "/users/me/teams") data = [team];
    else if (p.startsWith("/config/client")) data = { CollapsedThreads: "disabled" };
    else if (p.includes("/channels/name/") || p === "/channels/" + channel.id) data = channel;
    else if (p === "/channels/ids" || p.endsWith("/channels")) data = [channel];
    else if (p.includes("/posts")) data = { order: [], posts: {} };
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(data));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const url = origin + "/add-qa/channels/town-square";
  const tmp = path.resolve(os.tmpdir());
  let context: BrowserContext | undefined;
  let profile: string | undefined;
  try {
    profile = await fs.mkdtemp(path.join(tmp, "deck-auto-pane-add-"));
    const ext = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
    context = await chromium.launchPersistentContext(profile, {
      channel: "chromium", headless: true, viewport: { width: 1730, height: 900 },
      args: ["--disable-extensions-except=" + ext, "--load-extension=" + ext],
    });
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    await (await waitForInstalledOptions(context, worker)).close();
    await worker.evaluate(({ origin, start, layoutMode }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": origin,
      "mattermostDeck.language.v1": "en",
      "mattermostDeck.theme.v1": "mm-denim",
      "mattermostDeck.drawerOpen.v1": 1,
      "mattermostDeck.railWidth.v1": 900,
      "mattermostDeck.preferredRailWidth.v1": "900",
      "mattermostDeck.autoFitPaneWidths.v1": true,
      "mattermostDeck.layoutMode.v1": layoutMode,
      "mattermostDeck.layout.v1": start,
      "mattermostDeck.pollingIntervalSeconds.v1": 3600,
    }), { origin, start, layoutMode });
    const page = await context.newPage();
    await page.goto(url);
    const inspect = (selector = "", scroll = false): Promise<View | null> => worker.evaluate(async ({ url, selector, scroll }) => {
      const tab = (await chrome.tabs.query({})).find(t => t.url === url);
      if (!tab?.id) return null;
      const [response] = await chrome.scripting.executeScript({
        target: { tabId: tab.id }, args: [{ selector, scroll }], func: ({ selector, scroll }) => {
          const host = document.getElementById("mattermost-deck-root");
          const shadow = host && chrome.dom.openOrClosedShadowRoot(host);
          if (!shadow?.querySelector(".deck-topbar")) return null;
          const target = selector ? shadow.querySelector<HTMLElement>(selector) : null;
          if (target && scroll) target.scrollIntoView({ block: "nearest", inline: "nearest" });
          const box = target?.getBoundingClientRect();
          const x = box ? box.left + box.width / 2 : 0;
          const y = box ? box.top + box.height / 2 : 0;
          const hit = !!target && !!box?.width && !!box?.height && !target.matches(":disabled")
            && target.contains(shadow.elementFromPoint(x, y));
          const frames = [...shadow.querySelectorAll(".deck-row-scroll")].map(row =>
            [...row.querySelectorAll<HTMLElement>(":scope > .deck-pane-frame")]);
          const chips = shadow.querySelector<HTMLElement>(".deck-add-placement-chips");
          const chipButtons = [...chips?.querySelectorAll("button") ?? []];
          return {
            previewRows: [...shadow.querySelectorAll<HTMLElement>("[data-deck-add-preview-row]")]
              .filter(row => getComputedStyle(row.querySelector(":scope > .deck-pane-frame > .deck-column") ?? row).outlineStyle === "solid")
              .map(row => row.dataset.deckAddPreviewRow ?? ""),
            chipGeometry: chips ? { lines: new Set(chipButtons.map(button => button.getBoundingClientRect().top)).size,
              overflow: chips.scrollWidth > chips.clientWidth,
              labels: chipButtons.map(button => button.textContent?.trim() ?? "") } : null,
            selectedRow: shadow.querySelector('[data-add-target-row][aria-pressed="true"]')?.getAttribute("data-add-target-row") ?? null,
            tails: shadow.querySelectorAll(".deck-column-tail").length,
            overlayRows: [...shadow.querySelectorAll('[data-deck-add-context="reorder"]')].map(button => button.getAttribute("data-add-row") ?? ""),
            rows: frames.map(row => row.map(frame => frame.dataset.paneId)),
            addedPaneCues: [...shadow.querySelectorAll<HTMLElement>(".deck-pane-frame[data-deck-pane-added]")].map(frame => {
              const style = getComputedStyle(frame.querySelector(".deck-column")!);
              return { id: frame.dataset.paneId ?? "", outline: style.outlineStyle, offset: style.outlineOffset };
            }),
            capturedCue: host?.hasAttribute("data-qa-captured-cue") ? JSON.parse(host.getAttribute("data-qa-captured-cue")!) : null,
            widths: frames.map(row => row.map(frame => frame.getBoundingClientRect().width)),
            compact: !!shadow.querySelector(".deck-topbar--collapsed"),
            reordering: !!shadow.querySelector(".deck-pane-reorder-toolbar"),
            focused: !!target && shadow.activeElement === target,
            isHeaderMenu: !!shadow.querySelector("#mattermost-deck-add-menu"),
            isRailMenu: !!shadow.querySelector("#mattermost-deck-rail-add-menu"),
            target: target && { x, y, width: box?.width ?? 0, hit },
          };
        },
      });
      return response.result ?? null;
    }, { url, selector, scroll });
    const pointFor = async (selector: string) => {
      await expect.poll(async () => (await inspect(selector, true))?.target?.hit,
        { message: "clickable in the closed shadow root: " + selector }).toBe(true);
      return (await inspect(selector))!.target!;
    };
    const click = async (selector: string) => { const { x, y } = await pointFor(selector); await page.mouse.click(x, y); };
    const hover = async (selector: string) => { const { x, y } = await pointFor(selector); await page.mouse.move(x, y); };
    const captureNextCue = () => worker.evaluate(async (url) => {
      const tab = (await chrome.tabs.query({})).find(t => t.url === url);
      if (tab?.id == null) throw new Error("Test tab unavailable");
      await chrome.scripting.executeScript({
        target: { tabId: tab.id }, func: () => {
          const host = document.getElementById("mattermost-deck-root");
          const root = host && chrome.dom.openOrClosedShadowRoot(host);
          if (!host || !root) throw new Error("Deck unavailable");
          host.removeAttribute("data-qa-captured-cue");
          // Observe the short paint cue instead of racing it over separate CDP calls.
          const observer = new MutationObserver(records => {
            for (const { target } of records) {
              if (!(target instanceof HTMLElement) || !target.hasAttribute("data-deck-pane-added")) continue;
              const pane = target.querySelector(".deck-column");
              if (!pane) continue;
              host.setAttribute("data-qa-captured-cue", JSON.stringify({
                id: target.dataset.paneId, outline: getComputedStyle(pane).outlineStyle,
              }));
              observer.disconnect();
              break;
            }
          });
          observer.observe(root, { subtree: true, attributes: true, attributeFilter: ["data-deck-pane-added"] });
        },
      });
    }, url);
    const stored = () => worker.evaluate(async () => {
      const value = await chrome.storage.local.get(["mattermostDeck.layout.v1", "mattermostDeck.layoutMode.v1"]);
      return { panes: value["mattermostDeck.layout.v1"] as Pane[], mode: value["mattermostDeck.layoutMode.v1"] as string };
    });
    const narrow = () => page.setViewportSize({ width: 1020, height: 900 });
    const waitForDeck = () => expect.poll(() => inspect(), { timeout: 16000, message: "fresh tab has an injected Deck" }).not.toBeNull();
    const manual = async () => {
      await worker.evaluate(() => chrome.storage.local.set({ "mattermostDeck.autoFitPaneWidths.v1": false }));
      await page.reload();
      await waitForDeck();
    };
    const dragBefore = async (from: string, to: string) => {
      await expect.poll(async () => (await inspect(from, true))?.target?.hit).toBe(true);
      const a = (await inspect(from))!.target!;
      const b = (await inspect(to))!.target!;
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      await page.mouse.move(b.x - b.width / 4, b.y, { steps: 12 });
      await page.mouse.up();
    };
    const reload = async () => { await page.reload(); await waitForDeck(); };
    await waitForDeck();
    await run({ inspect, click, hover, captureNextCue, stored, narrow, manual, escape: () => page.keyboard.press("Escape"), press: key => page.keyboard.press(key), dragBefore, reload });
  } finally {
    await context?.close();
    await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
    if (profile && path.dirname(profile) === tmp && path.basename(profile).startsWith("deck-auto-pane-add-")) {
      await fs.rm(profile, { recursive: true, force: true });
    }
  }
}

const twoRows: Pane[] = [
  { id: "mentions", type: "mentions", row: 0, width: 210 },
  { id: "diagnostics", type: "diagnostics", row: 1, width: 210 },
];

test("auto width keeps Add in the header on wide and narrow rails, and remembers a successful add destination", async () => {
  await withDeck("twoRows", twoRows, async ({ inspect, click, hover, stored, narrow, escape, press }) => {
    await expect.poll(() => inspect(HEADER_ADD)).toMatchObject({
      compact: false, tails: 0, overlayRows: [], target: { hit: true },
      rows: [["mentions"], ["diagnostics"]], addedPaneCues: [],
    });
    await click(HEADER_ADD);
    await expect.poll(() => inspect()).toMatchObject({
      isHeaderMenu: true, selectedRow: "1", previewRows: ["1"],
      chipGeometry: { lines: 1, overflow: false, labels: ["Row 1", "Row 2", "New row"] },
    });
    await hover(rowButton(0));
    await expect.poll(() => inspect()).toMatchObject({ selectedRow: "1", previewRows: ["0"] });
    expect((await stored()).panes).toEqual(twoRows);
    await click(rowButton(0));
    await expect.poll(() => inspect()).toMatchObject({ selectedRow: "0", previewRows: ["0"] });
    await hover(HEADER_ADD);
    await press("Tab");
    await expect.poll(() => inspect(rowButton(1))).toMatchObject({
      selectedRow: "0", previewRows: ["1"], focused: true,
    });
    await click(kind(HEADER_MENU, "favorites"));
    await expect.poll(async () => {
      const view = await inspect();
      return { added: view?.rows[0][1] !== undefined, cues: view?.addedPaneCues.map(cue => ({
        target: cue.id === view.rows[0][1], outline: cue.outline, offset: cue.offset,
      })) };
    }).toEqual({ added: true, cues: [{ target: true, outline: "solid", offset: "-2px" }] });
    await expect.poll(async () => (await stored()).panes.find(pane => pane.type === "favorites")?.row).toBe(0);
    await expect.poll(() => inspect()).toMatchObject({ isHeaderMenu: false, addedPaneCues: [] });

    await narrow();
    await expect.poll(() => inspect(HEADER_ADD)).toMatchObject({ compact: true, tails: 0, overlayRows: [], target: { hit: true } });
    await click(HEADER_ADD);
    await expect.poll(() => inspect()).toMatchObject({ isHeaderMenu: true, selectedRow: "0", previewRows: ["0"] });
    await hover(rowButton(1));
    await expect.poll(() => inspect()).toMatchObject({ selectedRow: "0", previewRows: ["1"] });
    await click(rowButton(1));
    await expect.poll(() => inspect()).toMatchObject({ selectedRow: "1", previewRows: ["1"] });
    // Selecting a destination without adding a pane must not change the remembered choice.
    await escape();
    await expect.poll(() => inspect(HEADER_ADD)).toMatchObject({ isHeaderMenu: false, focused: true, previewRows: [] });
    await click(HEADER_ADD);
    await expect.poll(() => inspect()).toMatchObject({ isHeaderMenu: true, selectedRow: "0" });
    await click(kind(HEADER_MENU, "saved"));
    await expect.poll(async () => (await stored()).panes.find(pane => pane.type === "saved")?.row).toBe(0);
  });
});

test("the header can create a second row and manual width retains the old tail add buttons", async () => {
  await withDeck("row", [{ id: "mentions", type: "mentions", width: 210 }], async ({ inspect, click, captureNextCue, stored, manual, reload }) => {
    await expect.poll(() => inspect(HEADER_ADD)).toMatchObject({ tails: 0, rows: [["mentions"]], target: { hit: true } });
    await click(HEADER_ADD);
    await expect.poll(inspect).toMatchObject({ chipGeometry: { lines: 1, overflow: false, labels: ["Right end", "New row"] } });
    await click(HEADER_MENU + " .deck-add-placement-new-row");
    await click(kind(HEADER_MENU, "diagnostics"));
    await expect.poll(async () => {
      const result = await stored();
      return { mode: result.mode, rows: result.panes.map(pane => [pane.type, pane.row]) };
    }).toEqual({ mode: "twoRows", rows: [["mentions", 0], ["diagnostics", 1]] });

    await manual();
    await expect.poll(() => inspect(HEADER_ADD)).toMatchObject({ tails: 2, target: null, overlayRows: [] });
    await click('.deck-column-tail > button[data-add-row="1"]');
    await expect.poll(() => inspect()).toMatchObject({ isRailMenu: true });
    await captureNextCue();
    await click(kind(RAIL_MENU, "saved"));
    await expect.poll(async () => (await stored()).panes.find(pane => pane.type === "saved")?.row).toBe(1);
    const newPaneId = (await stored()).panes.find(pane => pane.type === "saved")?.id;
    await expect.poll(inspect).toMatchObject({ capturedCue: { id: newPaneId, outline: "solid" } });
    await reload();
    await expect.poll(inspect).toMatchObject({ rows: [["mentions"], [expect.any(String), newPaneId]], addedPaneCues: [] });
  });
});

test("reorder Add keeps width and puts keyboard focus on its draft pane for cancel or confirm", async () => {
  await withDeck("twoRows", twoRows, async ({ inspect, click, stored, escape, press }) => {
    await expect.poll(() => inspect()).toMatchObject({ tails: 0, overlayRows: [], rows: [["mentions"], ["diagnostics"]] });
    const widths = (await inspect())!.widths;
    const reorder = async () => {
      await click(VIEWS);
      await click("[data-view-pane-reorder]");
      await expect.poll(() => inspect()).toMatchObject({ reordering: true, tails: 0, overlayRows: ["0", "1"], widths });
    };
    await reorder();
    await click(overlayButton(1));
    await expect.poll(() => inspect()).toMatchObject({ isRailMenu: true, reordering: true });
    await escape();
    await expect.poll(() => inspect(overlayButton(1))).toMatchObject({ isRailMenu: false, reordering: true, focused: true });

    await click(overlayButton(1));
    await click(kind(RAIL_MENU, "favorites"));
    await expect.poll(async () => (await inspect())?.rows.map(row => row.length)).toEqual([1, 2]);
    expect((await stored()).panes.map(pane => pane.id)).toEqual(["mentions", "diagnostics"]);
    const newGrip = (id: string | undefined) => '[data-pane-id="' + id + '"] [data-pane-order-grip]';
    const draftFavorite = (await inspect())!.rows[1].find(id => id !== "diagnostics");
    expect(draftFavorite).toBeTruthy();
    await expect.poll(() => inspect(newGrip(draftFavorite))).toMatchObject({ isRailMenu: false, focused: true, addedPaneCues: [{ id: draftFavorite }] });
    await escape();
    await expect.poll(() => inspect()).toMatchObject({ reordering: false, overlayRows: [], rows: [["mentions"], ["diagnostics"]], addedPaneCues: [] });
    expect((await stored()).panes.map(pane => pane.id)).toEqual(["mentions", "diagnostics"]);

    await reorder();
    await click(overlayButton(0));
    await click(kind(RAIL_MENU, "saved"));
    await expect.poll(async () => (await inspect())?.rows.map(row => row.length)).toEqual([2, 1]);
    expect((await stored()).panes.map(pane => pane.id)).toEqual(["mentions", "diagnostics"]);
    const draftSaved = (await inspect())!.rows[0].find(id => id !== "mentions");
    expect(draftSaved).toBeTruthy();
    await expect.poll(() => inspect(newGrip(draftSaved))).toMatchObject({ isRailMenu: false, focused: true, addedPaneCues: [{ id: draftSaved }] });
    await expect.poll(inspect).toMatchObject({ addedPaneCues: [] });
    await press("Enter");
    await expect.poll(() => inspect()).toMatchObject({ reordering: false, overlayRows: [], tails: 0 });
    await expect.poll(async () => (await stored()).panes.map(pane => [pane.type, pane.row])).toEqual([
      ["mentions", 0], ["saved", 0], ["diagnostics", 1],
    ]);
    expect((await inspect())?.addedPaneCues).toEqual([]);
  });
});


test("reserved and new rows stay selectable and four compact chips fit inside the menu", async () => {
  await withDeck("twoRows", [twoRows[0]], async ({ inspect, click, hover, stored, narrow }) => {
    const newRow = HEADER_MENU + " .deck-add-placement-new-row";
    await expect.poll(inspect).toMatchObject({ rows: [["mentions"], []], previewRows: [] });
    await click(HEADER_ADD);
    await expect.poll(inspect).toMatchObject({ selectedRow: "0", previewRows: ["0"] });
    await hover(rowButton(1));
    await expect.poll(inspect).toMatchObject({ selectedRow: "0", previewRows: ["1"] });
    await click(newRow);
    await expect.poll(inspect).toMatchObject({ selectedRow: null, previewRows: [] });
    await click(kind(HEADER_MENU, "diagnostics"));
    // The existing New row action uses the first unused address, including a reserved row.
    await expect.poll(async () => (await stored()).panes.find(pane => pane.type === "diagnostics")?.row).toBe(1);
    await expect.poll(inspect).toMatchObject({ rows: [["mentions"], [expect.any(String)]], previewRows: [] });
    await narrow();
    await click(HEADER_ADD);
    await click(newRow);
    await click(kind(HEADER_MENU, "favorites"));
    await expect.poll(async () => (await stored()).panes.find(pane => pane.type === "favorites")?.row).toBe(2);
    await click(HEADER_ADD);
    await expect.poll(inspect).toMatchObject({ chipGeometry: {
      overflow: false, labels: ["Row 1", "Row 2", "Row 3", "New row"],
    } });
    await click(newRow);
    await click(kind(HEADER_MENU, "saved"));
    await expect.poll(async () => (await stored()).panes.find(pane => pane.type === "saved")?.row).toBe(3);
    await click(HEADER_ADD);
    await expect.poll(inspect).toMatchObject({ chipGeometry: {
      overflow: false, labels: ["Row 1", "Row 2", "Row 3", "Row 4", "New row"],
    } });
    await expect.poll(() => inspect(newRow)).toMatchObject({ target: { hit: false } });
  });
});


test("an empty reserved row in auto width offers a contextual Add without restoring the right edge", async () => {
  await withDeck("twoRows", [twoRows[0]], async ({ inspect, click, stored }) => {
    const empty = '[data-deck-add-context="empty"][data-add-row="1"]';
    await expect.poll(() => inspect(empty)).toMatchObject({
      rows: [["mentions"], []], overlayRows: [], tails: 0, target: { hit: true },
    });
    await click(empty);
    await expect.poll(() => inspect()).toMatchObject({ isRailMenu: true });
    await click(kind(RAIL_MENU, "diagnostics"));
    await expect.poll(async () => (await stored()).panes.find(pane => pane.type === "diagnostics")?.row).toBe(1);
    await expect.poll(() => inspect(empty)).toMatchObject({ target: null, tails: 0 });
  });
});


test("a tall-only middle row keeps its address through pointer and keyboard reorder", async () => {
  const layout: Pane[] = [
    { id: "a", type: "diagnostics", row: 0, width: 246 },
    { id: "b", type: "favorites", row: 0, width: 270 },
    { id: "tall", type: "saved", row: 1, width: 242, fullHeight: true },
    { id: "c", type: "diagnostics", row: 2, width: 280 },
  ];
  const pane = (id: string) => '[data-pane-id="' + id + '"]';
  await withDeck("twoRows", layout, async ({ inspect, click, stored, press, dragBefore, reload }) => {
    const rowOf = async (id: string) => (await stored()).panes.find(p => p.id === id)?.row;
    await expect.poll(inspect).toMatchObject({ rows: [["a", "b"], [], ["c"]] });
    await dragBefore(pane("b") + " [data-pane-reorder-trigger]", pane("a"));
    await expect.poll(inspect).toMatchObject({ rows: [["b", "a"], [], ["c"]], reordering: false });
    expect(await rowOf("c")).toBe(2);

    await click(VIEWS);
    await click("[data-view-pane-reorder]");
    await click(pane("b") + " [data-pane-order-grip]");
    await press("ArrowRight");
    await expect.poll(inspect).toMatchObject({ rows: [["a", "b"], [], ["c"]], reordering: true });
    expect(await rowOf("c")).toBe(2);
    await press("Enter");
    await expect.poll(inspect).toMatchObject({ rows: [["a", "b"], [], ["c"]], reordering: false });
    await reload();
    await expect.poll(inspect).toMatchObject({ rows: [["a", "b"], [], ["c"]] });
    await click(pane("tall") + " [data-pane-settings-toggle]");
    await click("[data-pane-full-height-toggle]");
    await expect.poll(inspect).toMatchObject({ rows: [["a", "b"], ["tall"], ["c"]] });
    expect(await rowOf("c")).toBe(2);
  });
});


test("with a tall pane, moving the last ordinary pane out of a middle row closes the real gap", async () => {
  const layout: Pane[] = [
    { id: "a", type: "diagnostics", row: 0, width: 246 },
    { id: "tall", type: "saved", row: 0, width: 242, fullHeight: true },
    { id: "b", type: "favorites", row: 1, width: 270 },
    { id: "c", type: "diagnostics", row: 2, width: 280 },
  ];
  const pane = (id: string) => '[data-pane-id="' + id + '"]';
  await withDeck("twoRows", layout, async ({ inspect, dragBefore, stored, reload }) => {
    await expect.poll(inspect).toMatchObject({ rows: [["a"], ["b"], ["c"]] });
    await dragBefore(pane("b") + " [data-pane-reorder-trigger]", pane("a"));
    await expect.poll(inspect).toMatchObject({ rows: [["b", "a"], ["c"]], reordering: false });
    await expect.poll(async () => (await stored()).panes.find(pane => pane.id === "c")?.row).toBe(1);
    expect((await stored()).panes.find(pane => pane.id === "tall")).toMatchObject({ row: 0, fullHeight: true });
    await reload();
    await expect.poll(inspect).toMatchObject({ rows: [["b", "a"], ["c"]] });
  });
});


test("moving into a reserved empty row while tall doesn't jump an extra row", async () => {
  const layout: Pane[] = [
    { id: "tall", type: "saved", row: 0, width: 242, fullHeight: true },
    { id: "a", type: "diagnostics", row: 0, width: 246 },
    { id: "c", type: "favorites", row: 3, width: 270 },
  ];
  await withDeck("twoRows", layout, async ({ inspect, click, stored, press, reload }) => {
    await expect.poll(inspect).toMatchObject({ rows: [["a"], [], [], ["c"]] });
    await click(VIEWS);
    await click("[data-view-pane-reorder]");
    await click('[data-pane-id="c"] [data-pane-order-grip]');
    await press("ArrowUp");
    await expect.poll(inspect).toMatchObject({ rows: [["a"], [], ["c"]], reordering: true });
    await expect.poll(() => inspect('[data-pane-id="c"] [data-pane-order-grip]')).toMatchObject({ focused: true });
    expect((await stored()).panes.find(pane => pane.id === "c")?.row).toBe(3);
    await press("Enter");
    await expect.poll(async () => (await stored()).panes.find(pane => pane.id === "c")?.row).toBe(2);
    await reload();
    await expect.poll(inspect).toMatchObject({ rows: [["a"], [], ["c"]], reordering: false });
  });
});

test("one-row reorder Add appends after the draft order, ignoring parked row addresses", async () => {
  await withDeck("twoRows", twoRows, async ({ inspect, click, stored, press, reload }) => {
    await expect.poll(inspect).toMatchObject({ rows: [["mentions"], ["diagnostics"]] });
    await click(VIEWS);
    await click(".deck-views-wrap .deck-layout-mode > button:first-child");
    await expect.poll(inspect).toMatchObject({ rows: [["mentions", "diagnostics"]] });
    await expect.poll(async () => (await stored()).mode).toBe("row");
    await click("[data-view-pane-reorder]");
    const grip = '[data-pane-id="mentions"] [data-pane-order-grip]';
    await expect.poll(() => inspect(grip)).toMatchObject({ focused: true });
    await press("ArrowRight");
    await expect.poll(inspect).toMatchObject({ rows: [["diagnostics", "mentions"]] });
    await click(overlayButton(0));
    await click(kind(RAIL_MENU, "favorites"));
    const order = [["diagnostics", "mentions", expect.stringMatching(/^favorites-/)]];
    await expect.poll(inspect).toMatchObject({ rows: order, reordering: true });
    expect((await stored()).panes).toEqual(twoRows);
    await click("[data-pane-order-done]");
    await expect.poll(async () => (await stored()).panes.map(p => [p.type, p.row])).toEqual([
      ["diagnostics", 1], ["mentions", 0], ["favorites", 0],
    ]);
    await reload();
    await expect.poll(inspect).toMatchObject({ rows: order, reordering: false });
  });
});

test("duplicating tall Mentions creates an ordinary review pane that can swap into full height", async () => {
  const start = [{ ...twoRows[0], fullHeight: true }, twoRows[1]];
  await withDeck("twoRows", start, async ({ inspect, click, stored, dragBefore, reload }) => {
    const tall = '[data-pane-id="mentions"][data-pane-full-height]';
    await expect.poll(inspect).toMatchObject({ rows: [[], ["diagnostics"]] });
    await click(tall + " [data-pane-settings-toggle]");
    await click(tall + " .deck-review-mode-disclosure > summary");
    await click(tall + " [data-deck-create-review]");
    await expect.poll(async () => (await stored()).panes.length).toBe(3);
    const copy = (await stored()).panes[1];
    expect(copy).toMatchObject({ type: "mentions", mentionReview: true, row: 0, width: 210 });
    const tallIds = async () => (await stored()).panes.filter(p => p.fullHeight).map(p => p.id);
    expect(await tallIds()).toEqual(["mentions"]);
    await expect.poll(inspect).toMatchObject({ rows: [[copy.id], ["diagnostics"]] });
    // Reproduce the swap before a reload can normalize a second full-height flag.
    const source = '[data-pane-id="' + copy.id + '"]';
    await dragBefore(source + " [data-pane-reorder-trigger]", tall);
    await expect.poll(tallIds).toEqual([copy.id]);
    await expect.poll(inspect).toMatchObject({ rows: [["mentions"], ["diagnostics"]] });
    await reload();
    await expect.poll(() => inspect(source + "[data-pane-full-height]")).toMatchObject({
      target: { hit: true }, rows: [["mentions"], ["diagnostics"]],
    });
  });
});

test("Auto-fit settings can unlock a last pane without clearing another lock or manual widths", async () => {
  const first = { id: "mentions", type: "mentions", width: 279, autoWidthLock: 245 };
  const last = { id: "diagnostics", type: "diagnostics", width: 325, autoWidthLock: 213 };
  await withDeck("row", [first, last], async ({ inspect, click, stored, reload, manual }) => {
    const frame = '[data-pane-id="diagnostics"]';
    const toggle = frame + " [data-pane-settings-toggle]";
    const unlock = frame + ' [data-pane-settings-section="management"] [data-pane-control="unlock-width"]';
    await expect.poll(inspect).toMatchObject({ widths: [[245, 213]] });
    expect((await inspect(frame + " .deck-column-resize"))?.target).toBeNull();
    await click(toggle);
    await click(unlock);
    await expect.poll(async () => (await stored()).panes).toEqual([first, { id: last.id, type: last.type, width: last.width }]);
    await expect.poll(async () => (await inspect())?.widths[0]?.[1]).toBeGreaterThan(last.autoWidthLock);
    await reload();
    await expect.poll(async () => (await inspect())?.widths[0]?.[0]).toBe(first.autoWidthLock);
    await click(toggle);
    await expect.poll(() => inspect(frame + ' [data-pane-settings-section="management"]')).toMatchObject({ target: { width: expect.any(Number) } });
    expect((await inspect(unlock))?.target).toBeNull();
    await manual();
    await expect.poll(inspect).toMatchObject({ widths: [[first.width, last.width]] });
    await click('[data-pane-id="mentions"] [data-pane-settings-toggle]');
    await expect.poll(() => inspect('[data-pane-settings-section="management"]')).toMatchObject({ target: { width: expect.any(Number) } });
    expect((await inspect('[data-pane-control="unlock-width"]'))?.target).toBeNull();
  });
});

test("an only pane on a narrow rail can be unlocked from settings with the keyboard", async () => {
  const pane = { id: "mentions", type: "mentions", width: 330 };
  await withDeck("row", [{ ...pane, autoWidthLock: 205 }], async ({ inspect, click, press, stored, narrow }) => {
    await narrow();
    await expect.poll(inspect).toMatchObject({ compact: true, widths: [[205]] });
    expect((await inspect(".deck-column-resize"))?.target).toBeNull();
    const toggle = "[data-pane-settings-toggle]";
    const unlock = '[data-pane-control="unlock-width"]';
    await click(toggle);
    await expect.poll(() => inspect(unlock)).toMatchObject({ target: { width: expect.any(Number) } });
    for (let i = 0; i < 24 && !(await inspect(unlock))?.focused; ++i) await press("Tab");
    await expect.poll(() => inspect(unlock)).toMatchObject({ focused: true, target: { hit: true } });
    await press("Enter");
    await expect.poll(async () => (await stored()).panes).toEqual([pane]);
    await expect.poll(() => inspect(toggle)).toMatchObject({ focused: true, tails: 0 });
    await expect.poll(async () => (await inspect())?.widths[0]?.[0]).toBeGreaterThan(205);
    expect((await inspect(".deck-column-resize"))?.target).toBeNull();
  });
});
