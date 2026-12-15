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
    const installedOptions = await waitForInstalledOptions(context, worker);
    const optionsUrl = installedOptions.url();
    await installedOptions.close();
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
        if (!root || !native || !viewport || !menu || rows.length !== 2 || panes.length !== 6) return null;
        const nativeBottom = native.getBoundingClientRect().bottom;
        const deckBottom = Math.max(...panes.map(pane => pane.getBoundingClientRect().bottom));
        const deckRight = Math.max(...panes.map(pane => pane.getBoundingClientRect().right));
        const rowsBounds = rows.map(row => row.getBoundingClientRect());
        const columnGaps = rows.flatMap(row => {
          const bounds = [...row.querySelectorAll(":scope > .deck-pane-frame")].map(frame => frame.getBoundingClientRect());
          return bounds.slice(1).map((box, index) => Math.round(box.left - bounds[index].right));
        });
        const columnHandle = root.querySelector(".deck-column-resize");
        const rowHandle = root.querySelector(".deck-row-resize");
        return {
          columnGaps, rowGap: Math.round(rowsBounds[1].top - rowsBounds[0].bottom),
          columnHitWidth: columnHandle?.getBoundingClientRect().width,
          rowHitHeight: rowHandle?.getBoundingClientRect().height,
          rowEndPadding: rows.map(row => parseFloat(getComputedStyle(row).paddingInlineEnd)),
          topGap: Math.round(Math.min(...panes.map(pane => pane.getBoundingClientRect().top)) - viewport.getBoundingClientRect().top),
          bottomGap: Math.round(viewport.getBoundingClientRect().bottom - deckBottom),
          headerInset: Math.round(viewport.getBoundingClientRect().top - menu.getBoundingClientRect().bottom),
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

    const spacing = (gap: number) => ({
      padding: gap, rightPadding: gap, leftGap: gap, topGap: gap, bottomGap: gap, headerInset: 8, scroll: false,
      columnGaps: [gap, gap, gap, gap], rowGap: gap, rowEndPadding: [0, 0], columnHitWidth: 20, rowHitHeight: 12,
    });
    const aligned = spacing(6);
    const autoAligned = { ...aligned, rightGap: 6 };
    await expect.poll(read, { timeout: 15_000 }).toEqual({ ...autoAligned, delta: -1 });
    const control = (selector: string) => worker.evaluate(async ({ origin, selector }) => {
      const tab = (await chrome.tabs.query({})).find(x => x.url?.startsWith(origin));
      if (tab?.id === undefined) return null;
      const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, args: [selector], func: selector => {
        const host = document.getElementById("mattermost-deck-root");
        const root = host && chrome.dom.openOrClosedShadowRoot(host);
        const node = root?.querySelector(selector);
        const rect = node?.getBoundingClientRect();
        if (!root || !node || !rect?.width || !rect.height) return null;
        const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
        return { x, y, expanded: node.getAttribute("aria-expanded"), hit: node.contains(root.elementFromPoint(x, y)) };
      } });
      return result ?? null;
    }, { origin, selector });
    const clickDeckControl = async (selector: string) => {
      await expect.poll(() => control(selector)).not.toBeNull();
      const point = (await control(selector))!;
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
    await clickDeckControl(views);
    const nearTitle = '[data-pane-id="test-1"] [data-pane-settings-toggle]';
    const nearIcon = `${nearTitle} .deck-title-type-glyph`;
    await expect.poll(() => control(nearIcon)).toMatchObject({ hit: true });
    await clickDeckControl(nearIcon);
    await expect.poll(() => control(nearTitle)).toMatchObject({ expanded: "true" });
    await page.keyboard.press("Escape");
    await expect.poll(() => control(nearTitle)).toMatchObject({ expanded: "false" });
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
    const touch = await context.newCDPSession(page);
    await touch.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
    await expect.poll(() => control(nearIcon)).toMatchObject({ hit: true });
    const { x, y } = (await control(nearIcon))!;
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect.poll(() => control(nearTitle)).toMatchObject({ expanded: "true" });
    await page.keyboard.press("Escape");
    await touch.send("Emulation.setTouchEmulationEnabled", { enabled: false });
    await touch.detach();
    await setRowWidth(false);
    await expect.poll(read).toEqual({ ...autoAligned, delta: -1 });
    await page.locator("#app-content").evaluate(node => { node.style.height = "calc(100vh - 9px)"; });
    await expect.poll(read).toEqual({ ...autoAligned, delta: 3 });

    // The preview and the open Deck must agree after each appearance autosave.
    const options = await context.newPage();
    await options.goto(optionsUrl);
    const openAppearance = () => options.getByTestId("options-nav-appearance").click();
    const picker = options.getByTestId("pane-gap");
    await openAppearance();
    await expect(picker).toHaveValue("6");
    await expect(picker).toHaveAttribute("min", "2");
    await expect(picker).toHaveAttribute("max", "15");
    await expect(picker).toHaveAttribute("step", "1");
    for (const gap of [2, 3, 4, 7, 6, 8, 12, 13, 14, 15]) {
      if (gap === 2 || gap === 15) await picker.press(gap === 2 ? "Home" : "End");
      else await picker.fill(String(gap));
      await expect(picker).toHaveValue(String(gap));
      await expect(options.getByTestId("appearance-preview-deck")).toHaveCSS("gap", `${gap}px`);
      await expect(options.getByTestId("appearance-preview-deck")).toHaveCSS("padding", `${gap}px`);
      await expect(options.getByTestId("options-save-footer")).toHaveAttribute("data-state", "saved");
      await expect.poll(read).toEqual({ ...spacing(gap), rightGap: gap, delta: 9 - gap });
      if (gap === 2) await expect.poll(() => control(nearIcon)).toMatchObject({ hit: true });
    }
    await options.reload();
    await openAppearance();
    await expect(picker).toHaveValue("15");
    await page.reload();
    await expect.poll(read, { timeout: 15_000 }).toEqual({ ...spacing(15), rightGap: 15, delta: 5 - 15 });
    await page.bringToFront();
    await clickDeckControl(views);
    await clickDeckControl('[data-pane-width-mode="manual"]');
    // At 15px, the three 220px manual widths and their 44px Add control no
    // longer fit in the 755px workspace. Keep the insets and the Add target.
    await expect.poll(read).toMatchObject({ padding: 15, rightPadding: 15, leftGap: 15, topGap: 15, rowGap: 15, scroll: true });
    await page.keyboard.press("Escape");
    // The body contains its own scroll; wheel over the header to move the row.
    const header = (await control('[data-pane-id="test-0"] .deck-column-header'))!;
    await page.mouse.move(header.x, header.y);
    await page.mouse.wheel(200, 0);
    const add = '.deck-column-add-button[data-add-row="0"]';
    await expect.poll(() => control(add)).toMatchObject({ hit: true });
    await clickDeckControl(add);
    await expect.poll(() => control(add)).toMatchObject({ expanded: "true" });
  } finally {
    await context?.close();
    await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
    if (path.dirname(path.resolve(profile)) === tmp && path.basename(profile).startsWith("deck-pane-bottom-")) {
      await fs.rm(profile, { recursive: true, force: true });
    }
  }
});
