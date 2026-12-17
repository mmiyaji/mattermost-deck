import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

test("the settings title works the same in all pane types without channel controls leaking", async ({}, info) => {
  const user = { id: "u".repeat(26), username: "qauser", notify_props: {} };
  const partner = { id: "p".repeat(26), username: "partner" };
  const team = { id: "t".repeat(26), name: "deckqa", display_name: "Deck QA" };
  const otherTeam = { id: "z".repeat(26), name: "cached", display_name: "Cached Team" };
  const channel = { id: "a".repeat(26), name: "town-square", display_name: "Town Square", team_id: team.id, type: "O" };
  const dm = { id: "d".repeat(26), name: [user.id, partner.id].sort().join("__"), display_name: "Partner", type: "D", team_id: "" };
  const start = [
    { id: "mentions", type: "mentions", width: 200, row: 0 },
    { id: "review", type: "mentions", mentionReview: true, width: 200, row: 0 },
    { id: "channel", type: "channelWatch", teamId: team.id, channelId: channel.id, channelLabel: channel.display_name, width: 200, row: 0 },
    { id: "direct", type: "dmWatch", channelId: dm.id, width: 200, row: 0 },
    { id: "search", type: "search", teamId: team.id, query: "release scheduling", width: 200, row: 0 },
    { id: "keyword", type: "keywordWatch", teamId: team.id, query: "legacy", width: 200, row: 1 },
    { id: "favorites", type: "favorites", width: 200, row: 1 },
    { id: "saved", type: "saved", width: 200, row: 1 },
    { id: "diagnostics", type: "diagnostics", width: 200, row: 1 },
    // This channel is not returned by the server: preserve the cached identity while resolving it.
    { id: "cached-channel", type: "channelWatch", teamId: otherTeam.id, teamLabel: otherTeam.display_name,
      channelId: "b".repeat(26), channelLabel: channel.display_name, width: 200, row: 1 },
  ];
  let rosters = 0;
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
    else if (p === "/users" && url.searchParams.has("in_channel")) rosters++;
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
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), "deck-shared-title-"));
  const ext = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
  const context = await chromium.launchPersistentContext(profile, {
    channel: "chromium", headless: true, viewport: { width: 1730, height: 980 },
    args: ["--disable-extensions-except=" + ext, "--load-extension=" + ext],
  });
  try {
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    await (await waitForInstalledOptions(context, worker)).close();
    await worker.evaluate(({ origin, start }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": origin, "mattermostDeck.language.v1": "en", "mattermostDeck.theme.v1": "mm-onyx",
      "mattermostDeck.drawerOpen.v1": 1, "mattermostDeck.railWidth.v1": 1180, "mattermostDeck.layoutMode.v1": "twoRows",
      "mattermostDeck.layout.v1": start, "mattermostDeck.pollingIntervalSeconds.v1": 3600,
    }), { origin, start });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(origin + "/deckqa/channels/town-square");
    const inspect = (paneId: string, target = "") => worker.evaluate(async ({ origin, paneId, target }) => {
      const tab = (await chrome.tabs.query({})).find(tab => tab.url?.startsWith(origin + "/deckqa/"));
      if (!tab?.id) return null;
      const [script] = await chrome.scripting.executeScript({
        target: { tabId: tab.id }, args: [paneId, target], func: (id, selector) => {
          const host = document.getElementById("mattermost-deck-root");
          const root = host && chrome.dom.openOrClosedShadowRoot(host);
          const pane = root?.querySelector<HTMLElement>('[data-pane-id="' + id + '"]');
          const header = pane?.querySelector<HTMLElement>(".deck-column-header");
          const heading = header?.querySelector(".deck-column-heading h2");
          const title = header?.querySelector<HTMLButtonElement>("[data-pane-settings-toggle]");
          if (!root || !pane || !title || !header || !heading) return null;
          const rect = (node: Element | null | undefined) => {
            const r = node?.getBoundingClientRect();
            return r && { x: r.x, y: r.y, w: r.width, h: r.height, bottom: r.bottom, right: r.right };
          };
          const menu = pane.querySelector(".deck-pane-settings:popover-open:not(.deck-pane-members)");
          return {
            asTitle: heading.contains(title), title: title.querySelector(".deck-title-with-icon > span:last-child")?.textContent?.trim(), position: rect(title), expanded: title.getAttribute("aria-expanded"),
            subtitle: header.querySelector("[data-pane-channel-subtitle]")?.textContent?.trim(),
            description: title.getAttribute("aria-description"),
            controlCount: header.querySelectorAll("[data-pane-settings-toggle]").length, overflow: header.scrollWidth - header.clientWidth,
            memberButton: !!header.querySelector("[data-pane-members-toggle]"), width: rect(pane)?.w, header: rect(header), focused: root.activeElement === title,
            rename: !!pane.querySelector(".deck-pane-rename-action"), popover: rect(menu), openPopovers: root.querySelectorAll(".deck-pane-settings:popover-open").length,
            pencil: rect(pane.querySelector(".deck-pane-rename-action > svg[aria-hidden=true]")),
            reorderIcon: rect(pane.querySelector(".deck-pane-reorder-entry > svg")),
            target: selector ? rect(pane.querySelector(selector)) : null,
            shell: rect(root.querySelector(".deck-shell")),
          };
        },
      });
      return script.result;
    }, { origin, paneId, target });
    await expect.poll(async () => (await inspect("channel"))?.asTitle, { timeout: 15_000 }).toBe(true);
    await expect.poll(() => inspect("channel")).toMatchObject({ title: channel.display_name,
      subtitle: team.display_name, description: expect.stringContaining(team.display_name) });
    await expect.poll(() => inspect("cached-channel")).toMatchObject({ title: channel.display_name,
      subtitle: otherTeam.display_name, description: expect.stringContaining(otherTeam.display_name) });
    for (const { id } of start) {
      await test.step(id, async () => {
        await expect.poll(async () => (await inspect(id))?.asTitle).toBe(true);
        const a = (await inspect(id))!;
        expect(a.controlCount).toBe(1);
        expect(a.expanded).toBe("false");
        expect(a.memberButton).toBe(false);
        expect(a.overflow).toBeLessThanOrEqual(1);
        expect(Math.round(a.width!)).toBe(200);
        expect(a.position!.bottom).toBeLessThanOrEqual(a.header!.bottom + 1);
        expect(a.position!.x).toBeGreaterThanOrEqual(0);
        expect(a.position!.right).toBeLessThanOrEqual(1730);
        await page.mouse.click(a.position!.x + a.position!.w / 2, a.position!.y + a.position!.h / 2);
        await expect.poll(() => inspect(id)).toMatchObject({ expanded: "true", openPopovers: 1, rename: true });
        const popover = (await inspect(id))!.popover!;
        // Grouping makes some settings taller. Above the trigger is valid
        // when the lower part of Deck has less room; the popup may not overlap it.
        expect(popover.y).toBeGreaterThanOrEqual(7);
        expect(popover.bottom).toBeLessThanOrEqual(973);
        expect(popover.x).toBeGreaterThanOrEqual(a.shell!.x);
        expect(popover.right).toBeLessThanOrEqual(Math.min(1730, a.shell!.right));
        expect(popover.y >= a.header!.bottom - 1 || popover.bottom <= a.position!.y + 1).toBe(true);
        await page.keyboard.press("Escape");
        await expect.poll(() => inspect(id)).toMatchObject({ expanded: "false", openPopovers: 0, focused: true });
      });
    }
    const m = (await inspect("mentions"))!;
    await page.mouse.click(m.position!.x + m.position!.w / 2, m.position!.y + m.position!.h / 2);
    await expect.poll(() => inspect("mentions")).toMatchObject({ expanded: "true", openPopovers: 1 });
    await page.keyboard.press("Escape");
    await expect.poll(() => inspect("mentions")).toMatchObject({ expanded: "false", openPopovers: 0, focused: true });
    await page.keyboard.press("Space");
    await expect.poll(() => inspect("mentions")).toMatchObject({ expanded: "true", openPopovers: 1 });
    const beforeRename = (await inspect("mentions", ".deck-pane-rename-action"))!;
    const nameBtn = beforeRename.target!;
    expect(beforeRename.pencil).toMatchObject({ w: 16, h: 16 });
    expect(beforeRename.pencil!.x).toBeCloseTo(beforeRename.reorderIcon!.x, 0);
    const pop = beforeRename.popover!;
    const pencilImage = info.outputPath("pane-alias-pencil.png");
    const pngX = Math.floor(pop.x), pngY = Math.floor(pop.y);
    await page.screenshot({ path: pencilImage, clip: { x: pngX, y: pngY,
      width: Math.ceil(pop.right) - pngX, height: Math.ceil(pop.bottom) - pngY } });
    await info.attach("pane-alias-pencil", { path: pencilImage, contentType: "image/png" });
    await page.mouse.click(nameBtn.x + nameBtn.w / 2, nameBtn.y + nameBtn.h / 2);
    await expect.poll(async () => !!(await inspect("mentions", ".deck-rename-dialog[open] input"))?.target).toBe(true);
    async function aliasPosition() {
      const result = await inspect("mentions", ".deck-rename-dialog[open]");
      const b = result?.target, shell = result?.shell;
      if (!b || !shell) return null;
      return {
        centered: Math.abs(b.x + b.w / 2 - (shell.x + shell.w / 2)) < 1 && Math.abs(b.y + b.h / 2 - (shell.y + shell.h / 2)) < 1,
        contained: b.x >= shell.x + 11 && b.right <= shell.right - 11,
      };
    }
    await expect.poll(aliasPosition).toEqual({ centered: true, contained: true });
    await page.setViewportSize({ width: 1040, height: 460 });
    await expect.poll(aliasPosition).toEqual({ centered: true, contained: true });
    await page.setViewportSize({ width: 1730, height: 980 });
    await expect.poll(aliasPosition).toEqual({ centered: true, contained: true });
    await page.keyboard.insertText("Review inbox");
    await page.keyboard.press("Enter");
    await expect.poll(() => inspect("mentions")).toMatchObject({ title: "Review inbox", expanded: "false", focused: true });
    expect(rosters).toBe(0);
    expect(errors).toEqual([]);
    await page.screenshot({ path: info.outputPath("all-pane-titles.png") });
  } finally {
    await context.close();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await fs.rm(profile, { recursive: true, force: true }).catch(() => {});
  }
});
