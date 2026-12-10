import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

test("panel reorder mode previews, discards and saves without bright Denim separators", async () => {
  const user = { id: "u".repeat(26), username: "qauser", notify_props: {} };
  const partner = { id: "p".repeat(26), username: "partner" };
  const team = { id: "t".repeat(26), name: "deckqa", display_name: "Deck QA" };
  const channel = { id: "a".repeat(26), name: "town-square", display_name: "Town Square", team_id: team.id, type: "O" };
  const dm = { id: "d".repeat(26), name: [user.id, partner.id].sort().join("__"), display_name: "Partner", type: "D", team_id: "" };
  const start = [
    { id: "mentions", type: "mentions", width: 200, row: 0 },
    { id: "channel", type: "channelWatch", teamId: team.id, channelId: channel.id, width: 200, row: 0 },
    { id: "favorites", type: "favorites", width: 200, row: 0 },
    { id: "search", type: "search", teamId: team.id, query: "release scheduling", width: 200, row: 1 },
    { id: "diagnostics", type: "diagnostics", width: 200, row: 1 },
  ];
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (!url.pathname.startsWith("/api/v4/")) {
      res.setHeader("Content-Type", "text/html;charset=utf-8");
      res.end('<!doctype html><body class="app__body"><main id="root" class="app__content">Synthetic Deck test</main>');
      return;
    }
    const p = url.pathname.slice(7);
    let result: unknown = [];
    if (p === "/system/ping") result = { status: "OK" };
    else if (p === "/users/me") result = user;
    else if (p === "/users/ids") result = [user, partner];
    else if (p === "/users/me/teams") result = [team];
    else if (p === "/users/me/channels") result = [dm];
    else if (p === "/channels/stats/member_count") result = { [channel.id]: 3 };
    else if (p === "/channels/" + channel.id || p.includes("/channels/name/")) result = channel;
    else if (p === "/channels/" + dm.id) result = dm;
    else if (p === "/channels/ids" || p.endsWith("/channels")) result = [channel];
    else if (p.includes("/posts")) result = { order: [], posts: {} };
    else if (p.includes("/threads")) result = { total: 0, threads: [] };
    else if (p.startsWith("/config/client")) result = { CollapsedThreads: "disabled" };
    else if (p.endsWith("/members/" + user.id)) result = { user_id: user.id, channel_id: channel.id, last_viewed_at: 0 };
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(result));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), "deck-reorder-mode-"));
  const ext = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
  const context = await chromium.launchPersistentContext(profile, {
    channel: "chromium", headless: true, viewport: { width: 1730, height: 980 },
    args: ["--disable-extensions-except=" + ext, "--load-extension=" + ext],
  });
  try {
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    await (await waitForInstalledOptions(context, worker)).close();
    await worker.evaluate(({ origin, start }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": origin, "mattermostDeck.language.v1": "en", "mattermostDeck.theme.v1": "mm-denim",
      "mattermostDeck.drawerOpen.v1": 1, "mattermostDeck.railWidth.v1": 1180, "mattermostDeck.layoutMode.v1": "twoRows",
      "mattermostDeck.layout.v1": start, "mattermostDeck.pollingIntervalSeconds.v1": 3600,
    }), { origin, start });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(origin + "/deckqa/channels/town-square");

    const inspect = (selector = "") => worker.evaluate(async ({ origin, selector }) => {
      const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin + "/deckqa/"));
      if (!tab?.id) return null;
      const [script] = await chrome.scripting.executeScript({
        target: { tabId: tab.id }, args: [selector], func: selector => {
          const host = document.getElementById("mattermost-deck-root");
          const root = host && chrome.dom.openOrClosedShadowRoot(host);
          const rail = root?.querySelector(".deck-shell");
          const top = root?.querySelector(".deck-topbar");
          if (!root || !rail || !top) return null;
          const rows = [...root.querySelectorAll(".deck-row-scroll")].map(row =>
            [...row.querySelectorAll<HTMLElement>(":scope > .deck-pane-frame")].map(frame => frame.dataset.paneId));
          const element = selector ? root.querySelector(selector) : null;
          const box = element?.getBoundingClientRect();
          const canvas = document.createElement("canvas").getContext("2d")!;
          canvas.fillStyle = getComputedStyle(top).borderBottomColor;
          canvas.fillRect(0, 0, 1, 1);
          const pixel = [...canvas.getImageData(0, 0, 1, 1).data];
          return { rows, gripCount: root.querySelectorAll("[data-pane-order-grip]").length,
            mode: root.querySelector(".deck-columns")?.hasAttribute("data-pane-reordering"),
            dividerMatches: getComputedStyle(rail).borderLeftColor === getComputedStyle(top).borderBottomColor,
            divider: pixel, focused: !!element && root.activeElement === element,
            target: box && { x: box.x, y: box.y, w: box.width, h: box.height } };
        },
      });
      return script.result ?? null;
    }, { origin, selector });
    const original = [["mentions", "channel", "favorites"], ["search", "diagnostics"]];
    const reordered = [["channel", "mentions", "favorites"], ["search", "diagnostics"]];
    const title = '[data-pane-id="mentions"] [data-pane-settings-toggle]';
    const entry = '[data-pane-id="mentions"] [data-pane-control="reorder"]';
    const grip = '[data-pane-id="mentions"] [data-pane-order-grip]';
    const pos = async (selector: string) => {
      await expect.poll(async () => (await inspect(selector))?.target?.w ?? 0).toBeGreaterThan(0);
      return (await inspect(selector))!.target!;
    };
    const click = async (selector: string) => {
      const b = await pos(selector);
      await page.mouse.click(b.x + b.w / 2, b.y + b.h / 2);
    };
    const enter = async () => {
      await click(title);
      await click(entry);
      await expect.poll(() => inspect(grip)).toMatchObject({ mode: true, gripCount: 5, focused: true });
    };
    await expect.poll(() => inspect()).toMatchObject({ rows: original, dividerMatches: true });
    const rgb = (await inspect())!.divider;
    expect(Math.max(...rgb.slice(0, 3))).toBeLessThan(125);
    const readOrder = async () => (await inspect())?.rows;
    await enter();
    await page.keyboard.press("ArrowRight");
    await expect.poll(readOrder).toEqual(reordered);
    await page.keyboard.press("Escape");
    await expect.poll(() => inspect(title)).toMatchObject({ rows: original, mode: false, focused: true });
    await enter();
    const a = await pos(grip);
    const b = await pos('[data-pane-id="channel"]');
    await page.mouse.move(a.x + a.w / 2, a.y + a.h / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.w * 0.8, b.y + 20, { steps: 18 });
    await expect.poll(async () => Boolean((await inspect(".deck-drop-placeholder"))?.target?.w)).toBe(true);
    await page.mouse.up();
    await expect.poll(readOrder).toEqual(reordered);
    await click("[data-pane-order-done]");
    await expect.poll(() => inspect()).toMatchObject({ rows: reordered, mode: false });
    await page.reload();
    await expect.poll(readOrder).toEqual(reordered);
    await enter();
    await page.keyboard.press("ArrowDown");
    await expect.poll(readOrder).toEqual([["channel", "favorites"], ["search", "mentions", "diagnostics"]]);
    await click("[data-pane-order-cancel]");
    await expect.poll(readOrder).toEqual(reordered);
    expect(errors).toEqual([]);
  } finally {
    await context.close();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await fs.rm(profile, { recursive: true, force: true }).catch(() => {});
  }
});
