import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

test("the Deck keeps even outer spacing whether or not a row scrolls", async () => {
  const team = { id: "t".repeat(26), name: "testteam", display_name: "Test team" };
  const viewer = { id: "u".repeat(26), username: "deckqa", notify_props: {} };
  const channel = { id: "c".repeat(26), name: "town-square", type: "O", team_id: team.id, display_name: "Town Square" };
  const server = createServer((request, response) => {
    const p = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
    if (!p.startsWith("/api/")) {
      response.setHeader("Content-Type", "text/html; charset=utf-8");
      response.end('<!doctype html><body class="app__body" style="margin:0"><div id="root"><main id="app-content" class="app__content" style="height:calc(100vh - 5px)">Native panel</main></div>');
      return;
    }
    let data: unknown = [];
    if (p.endsWith("/system/ping")) data = { status: "OK" };
    else if (p.endsWith("/users/me")) data = viewer;
    else if (p.endsWith("/users/me/teams")) data = [team];
    else if (p.includes("/channels/name/")) data = channel;
    else if (p.endsWith("/channels")) data = [channel];
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify(data));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const tmp = path.resolve(os.tmpdir());
  const profile = await fs.mkdtemp(path.join(tmp, "deck-pane-bottom-"));
  const extension = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
  let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
  try {
    context = await chromium.launchPersistentContext(profile, { channel: "chromium", headless: true,
      viewport: { width: 1530, height: 760 }, args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension] });
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    await (await waitForInstalledOptions(context, worker)).close();
    await worker.evaluate(origin => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": origin,
      "mattermostDeck.drawerOpen.v1": 1,
      "mattermostDeck.railWidth.v1": 755,
      "mattermostDeck.preferredRailWidth.v1": "755",
      "mattermostDeck.layoutMode.v1": "twoRows",
      "mattermostDeck.autoFitPaneWidths.v1": true,
      "mattermostDeck.layout.v1": [0, 1, 2, 3, 4, 5].map(i => ({
        id: "test-" + i, type: "diagnostics", width: 220, row: Math.floor(i / 3),
      })),
    }), origin);
    const page = await context.newPage();
    await page.goto(origin + "/testteam/channels/town-square");
    const read = () => worker.evaluate(async origin => {
      const tab = (await chrome.tabs.query({})).find(x => x.url?.startsWith(origin));
      if (tab?.id === undefined) return null;
      const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => {
        const shadowHost = document.getElementById("mattermost-deck-root");
        const root = shadowHost && chrome.dom.openOrClosedShadowRoot(shadowHost);
        const native = document.getElementById("app-content");
        const viewport = root?.querySelector(".deck-scroll-wrap");
        const rows = [...viewport?.querySelectorAll(".deck-row-scroll") ?? []];
        const panes = [...viewport?.querySelectorAll(".deck-column") ?? []];
        const menu = root?.querySelector(".deck-topbar .deck-actions-button");
        if (!native || !viewport || !menu || rows.length !== 2 || panes.length !== 6) return null;
        const nativeBottom = native.getBoundingClientRect().bottom;
        const deckBottom = Math.max(...panes.map(pane => pane.getBoundingClientRect().bottom));
        const deckRight = Math.max(...panes.map(pane => pane.getBoundingClientRect().right));
        const rowsBounds = rows.map(row => row.getBoundingClientRect());
        const columnGaps = rows.flatMap(row => {
          const bounds = [...row.querySelectorAll(":scope > .deck-pane-frame")].map(frame => frame.getBoundingClientRect());
          return bounds.slice(1).map((box, index) => Math.round(box.left - bounds[index].right));
        });
        return {
          columnGaps, rowGap: Math.round(rowsBounds[1].top - rowsBounds[0].bottom),
          rowEndPadding: rows.map(row => parseFloat(getComputedStyle(row).paddingInlineEnd)),
          topGap: Math.round(Math.min(...panes.map(pane => pane.getBoundingClientRect().top)) - menu.getBoundingClientRect().bottom),
          rightGap: Math.round(viewport.getBoundingClientRect().right - deckRight),
          leftGap: Math.round(Math.min(...panes.map(pane => pane.getBoundingClientRect().left)) - viewport.getBoundingClientRect().left),
          delta: Math.round(deckBottom - nativeBottom),
          padding: parseFloat(getComputedStyle(viewport).paddingBottom),
          rightPadding: parseFloat(getComputedStyle(viewport).paddingRight),
          scroll: [viewport, ...rows].some(row => row.scrollWidth - row.clientWidth > 1),
        };
      } });
      return result ?? null;
    }, origin);

    const aligned = { padding: 6, rightPadding: 6, leftGap: 6, topGap: 7, scroll: false,
      columnGaps: [8, 8, 8, 8], rowGap: 8, rowEndPadding: [0, 0] };
    const autoAligned = { ...aligned, rightGap: 6 };
    await expect.poll(read, { timeout: 15_000 }).toEqual({ ...autoAligned, delta: -1 });
    const clickDeckControl = async (selector: string) => {
      const locate = () => worker.evaluate(async ({ origin, selector }) => {
        const tab = (await chrome.tabs.query({})).find(x => x.url?.startsWith(origin));
        if (tab?.id === undefined) return null;
        const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, args: [selector], func: selector => {
          const host = document.getElementById("mattermost-deck-root");
          const node = host && chrome.dom.openOrClosedShadowRoot(host)?.querySelector(selector);
          const rect = node?.getBoundingClientRect();
          return rect?.width && rect.height ? { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 } : null;
        } });
        return result ?? null;
      }, { origin, selector });
      await expect.poll(locate).not.toBeNull();
      const point = (await locate())!;
      await page.mouse.click(point.x, point.y);
    };
    const views = ".deck-views-wrap > button";
    await clickDeckControl(views);
    await clickDeckControl('[data-pane-width-mode="manual"]');
    // Fixed pane widths and the per-row add controls may leave unused room on
    // the right; the workspace's own padding must still match auto-fit.
    await expect.poll(read).toMatchObject({ ...aligned, delta: -1 });
    await clickDeckControl('[data-pane-width-mode="auto"]');
    await expect.poll(read).toEqual({ ...autoAligned, delta: -1 });
    // Constrain just one row so the fixture exercises nested overflow even
    // when it does not model Mattermost's host-width breakpoints.
    const setRowWidth = (narrow: boolean) => worker.evaluate(async ({ origin, narrow }) => {
      const tab = (await chrome.tabs.query({})).find(x => x.url?.startsWith(origin));
      if (tab?.id === undefined) throw new Error("Fixture tab missing");
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, args: [narrow], func: narrow => {
        const node = document.getElementById("mattermost-deck-root");
        const row = node && chrome.dom.openOrClosedShadowRoot(node)?.querySelector<HTMLElement>(".deck-row-scroll");
        if (!row) throw new Error("Deck row missing");
        if (narrow) { row.style.width = "330px"; row.style.flex = "0 0 330px"; }
        else { row.style.removeProperty("width"); row.style.removeProperty("flex"); }
      } });
    }, { origin, narrow });
    await setRowWidth(true);
    await expect.poll(read).toMatchObject({ padding: 6, rightPadding: 6, scroll: true });
    await setRowWidth(false);
    await expect.poll(read).toEqual({ ...autoAligned, delta: -1 });
    await page.locator("#app-content").evaluate(node => { node.style.height = "calc(100vh - 9px)"; });
    await expect.poll(read).toEqual({ ...autoAligned, delta: 3 });
  } finally {
    await context?.close();
    await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
    if (path.dirname(path.resolve(profile)) === tmp && path.basename(profile).startsWith("deck-pane-bottom-")) {
      await fs.rm(profile, { recursive: true, force: true });
    }
  }
});
