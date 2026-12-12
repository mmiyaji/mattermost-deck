import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

test("Merged Watch settings stay anchored when opening and filtering the channel picker", async () => {
  const user = { id: "u".repeat(26), username: "deckqa", notify_props: {} };
  const team = { id: "t".repeat(26), name: "testteam", display_name: "Test team" };
  const channels = Array.from({ length: 9 }, (_, i) => ({
    id: String(i).repeat(26), name: "qa-" + i, display_name: "QA channel " + i,
    team_id: team.id, type: "O",
  }));
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const p = url.pathname;
    if (!p.startsWith("/api/v4/")) {
      res.setHeader("Content-Type", "text/html;charset=utf-8");
      res.end('<!doctype html><html lang="en"><body class="app__body"><main id="root" class="app__content">Mattermost fixture</main></body></html>');
      return;
    }
    let result: unknown = [];
    if (p.endsWith("/system/ping")) result = { status: "OK" };
    else if (p.endsWith("/users/me")) result = user;
    else if (p.endsWith("/users/ids")) result = [user];
    else if (p.endsWith("/users/me/teams")) result = [team];
    else if (p.includes("/channels/name/")) result = channels[0];
    else if (p.endsWith("/channels") || p.endsWith("/channels/ids")) result = channels;
    else if (p.includes("/posts")) result = { order: [], posts: {} };
    else if (p.includes("/config/client")) result = { CollapsedThreads: "disabled" };
    else result = channels.find(channel => p.endsWith("/channels/" + channel.id)) ?? [];
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(result));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const tmp = path.resolve(os.tmpdir());
  const profile = await fs.mkdtemp(path.join(tmp, "deck-merged-picker-"));
  const ext = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
  let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
  try {
    context = await chromium.launchPersistentContext(profile, { channel: "chromium", headless: true,
      viewport: { width: 1100, height: 690 }, args: ["--disable-extensions-except=" + ext, "--load-extension=" + ext] });
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    const options = await waitForInstalledOptions(context, worker);
    await worker.evaluate(({ origin, team, channels }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": origin, "mattermostDeck.language.v1": "en", "mattermostDeck.theme.v1": "mm-denim",
      "mattermostDeck.drawerOpen.v1": 1, "mattermostDeck.postDisplayStyle.v1": "mattermost", "mattermostDeck.railWidth.v1": 410,
      "mattermostDeck.preferredRailWidth.v1": "410", "mattermostDeck.layoutMode.v1": "twoRows", "mattermostDeck.rowSplit.v1": 70,
      "mattermostDeck.layout.v1": [
        { id: "sample", type: "channelWatch", teamId: team.id, channelId: channels[0].id, width: 240, row: 0 },
        { id: "merged", type: "mergedWatch", teamId: team.id, channelIds: [channels[0].id], width: 260, row: 1 },
      ],
    }), { origin, team, channels });
    const page = await context.newPage();
    await page.goto(origin + "/testteam/channels/qa-0");
    await page.bringToFront();
    await options.close();
    const read = (afterPaint = false) => worker.evaluate(async ({ origin, afterPaint }) => {
      const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
      if (tab?.id == null) return null;
      return (await chrome.scripting.executeScript({
        target: { tabId: tab.id }, args: [afterPaint], func: async afterPaint => {
          if (afterPaint) await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
          const host = document.getElementById("mattermost-deck-root");
          const root = host && chrome.dom.openOrClosedShadowRoot(host);
          const pane = root?.querySelector('[data-pane-id="merged"] .deck-column');
          if (!pane) return null;
          const panel = pane.querySelector<HTMLElement>(".deck-pane-settings:popover-open");
          const picker = panel?.querySelector("[data-merged-watch-add-channel]");
          const select = picker?.querySelector<HTMLButtonElement>(".mm-custom-select-button");
          const rect = (el?: Element | null) => el?.getBoundingClientRect().toJSON() as
            { x: number; y: number; width: number; height: number; bottom: number } | undefined;
          return {
            anchor: rect(pane.querySelector("[data-pane-settings-toggle]")), panel: rect(panel), select: rect(select),
            ready: Boolean(select && !select.disabled), filterFocused: root?.activeElement?.matches(".mm-custom-select-search-input") ?? false,
            selectFocused: root?.activeElement === select, optionNames: [...picker?.querySelectorAll("[role=option]") ?? []]
              .map(item => item.textContent?.trim() ?? ""),
            chips: [...panel?.querySelectorAll(".deck-merged-watch-chip--remove") ?? []].map(item => item.textContent?.trim() ?? ""),
          };
        },
      }))[0]?.result ?? null;
    }, { origin, afterPaint });
    const click = (rect: { x: number; y: number; width: number; height: number }) =>
      page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2);
    await expect.poll(async () => (await read())?.anchor?.height ?? 0, { timeout: 15_000 }).toBeGreaterThan(10);
    await click((await read())!.anchor!);
    await expect.poll(async () => (await read())?.ready, { timeout: 15_000 }).toBe(true);
    const before = (await read(true))!;
    expect(before.panel!.bottom).toBeLessThanOrEqual(before.anchor!.y);
    const sameOrigin = (current: { x: number; y: number }) => {
      expect(Math.abs(current.x - before.panel!.x), "Settings must retain its horizontal anchor").toBeLessThanOrEqual(1);
      expect(Math.abs(current.y - before.panel!.y), "Settings must not jump when nested content changes").toBeLessThanOrEqual(1);
    };
    await click(before.select!);
    await expect.poll(async () => (await read())?.optionNames.length).toBe(8);
    const opened = (await read(true))!;
    sameOrigin(opened.panel!);
    expect(opened.filterFocused).toBe(true);
    await page.keyboard.type("QA channel 8");
    await expect.poll(async () => (await read())?.optionNames).toEqual(["QA channel 8"]);
    sameOrigin((await read(true))!.panel!);
    await page.keyboard.press("Escape");
    await expect.poll(async () => {
      const state = await read();
      return Boolean(state?.panel && state.selectFocused && !state.optionNames.length);
    }).toBe(true);
    sameOrigin((await read(true))!.panel!);
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await read())?.filterFocused).toBe(true);
    await page.keyboard.type("QA channel 8");
    await expect.poll(async () => (await read())?.optionNames).toEqual(["QA channel 8"]);
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await read())?.chips.some(chip => chip.includes("QA channel 8"))).toBe(true);
    await page.keyboard.press("Escape");
    await expect.poll(async () => (await read())?.panel).toBeUndefined();
  } finally {
    await context?.close();
    await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
    if (path.dirname(path.resolve(profile)) === tmp && path.basename(profile).startsWith("deck-merged-picker-")) {
      await fs.rm(profile, { recursive: true, force: true });
    }
  }
});
