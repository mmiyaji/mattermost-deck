import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

test("native Mentions keeps cold loading and empty states legible without a framed card", async ({}, info) => {
  test.setTimeout(60_000);
  const user = { id: "u".repeat(26), username: "reviewuser", notify_props: { mention_keys: "reviewuser" } };
  const team = { id: "t".repeat(26), name: "testteam", display_name: "Test team" };
  const otherTeam = { id: "v".repeat(26), name: "otherteam", display_name: "Other team" };
  const channel = { id: "c".repeat(26), name: "town-square", display_name: "Town Square", team_id: team.id, type: "O" };
  const pendingTeams = new Set<string>();
  const heldSearches = new Map<string, (() => void)[]>();
  let failSearch = false;
  const releaseTeam = (id: string) => {
    pendingTeams.delete(id);
    for (const respond of heldSearches.get(id) ?? []) respond();
    heldSearches.delete(id);
  };
  const server = createServer((req, res) => {
    const p = new URL(req.url ?? "/", "http://localhost").pathname;
    if (!p.startsWith("/api/")) {
      res.setHeader("Content-Type", "text/html");
      res.end('<html lang="en"><body class="app__body"><div id="root"><div id="SidebarContainer">Test team</div><main class="app__content">Town Square</main></div></body></html>');
      return;
    }
    let data: unknown = [];
    if (p.endsWith("/system/ping")) data = { status: "OK" };
    else if (p.endsWith("/users/me")) data = user;
    else if (p.endsWith("/users/ids")) data = [user];
    else if (p.endsWith("/users/me/teams")) data = [team, otherTeam];
    else if (p.endsWith("/teams/unread")) data = [team, otherTeam].map(entry => ({ team_id: entry.id, msg_count: 0, mention_count: 0 }));
    else if (p.endsWith("/channels") || p.endsWith("/channels/ids")) data = [channel];
    else if (p.includes("/channels/name/") || p.endsWith("/channels/" + channel.id)) data = channel;
    else if (p.includes("/posts")) data = { order: [], posts: {} };
    else if (p.includes("/config/client")) data = { CollapsedThreads: "disabled" };
    const respond = () => {
      if (res.destroyed) return;
      res.setHeader("Content-Type", "application/json");
      if (failSearch && p.endsWith("/posts/search")) res.writeHead(400).end(JSON.stringify({ message: "Search refused" }));
      else res.end(JSON.stringify(data));
    };
    const searchTeam = p.match(/\/teams\/([^/]+)\/posts\/search$/)?.[1];
    if (searchTeam && pendingTeams.has(searchTeam)) heldSearches.set(searchTeam, [...(heldSearches.get(searchTeam) ?? []), respond]);
    else respond();
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), "deck-mention-empty-"));
  const ext = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
  let ctx: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
  try {
    ctx = await chromium.launchPersistentContext(profile, {
      channel: "chromium", headless: true, viewport: { width: 1510, height: 780 },
      args: ["--disable-extensions-except=" + ext, "--load-extension=" + ext],
    });
    const worker = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
    await (await waitForInstalledOptions(ctx, worker)).close();
    const page = await ctx.newPage();
    const readLoading = () => worker.evaluate(async origin => {
      const tab = (await chrome.tabs.query({})).find(x => x.url?.startsWith(origin));
      if (tab?.id == null) return null;
      return (await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => {
        const host = document.getElementById("mattermost-deck-root");
        const root = host && chrome.dom.openOrClosedShadowRoot(host);
        return [...root?.querySelectorAll<HTMLElement>(".deck-mention-loading") ?? []].map(node => {
          const pane = node.closest<HTMLElement>(".deck-column")!;
          const titleNode = node.querySelector<HTMLElement>(".deck-mention-loading-title")!;
          const title = titleNode.getBoundingClientRect();
          const spinner = node.querySelector<HTMLElement>(".deck-loading-spinner")!;
          const paneBox = pane.getBoundingClientRect();
          const header = pane.querySelector(".deck-column-header")!.getBoundingClientRect();
          const style = getComputedStyle(node);
          return { x: paneBox.x, y: paneBox.y, id: pane.dataset.deckColumnId, width: paneBox.width,
            title: titleNode.textContent?.trim(), detail: node.querySelector("p")?.textContent ?? null,
            subtitle: pane.querySelector(".deck-mention-subtitle p")?.textContent?.trim(),
            gap: title.top - header.bottom - parseFloat(getComputedStyle(pane).rowGap) / 2,
            centerDelta: Math.abs((title.left + title.right - paneBox.left - paneBox.right) / 2),
            plain: style.backgroundColor === "rgba(0, 0, 0, 0)" && style.borderBlockStartWidth === "0px",
            fits: node.scrollWidth <= node.clientWidth + 1 && node.scrollHeight <= node.clientHeight + 1,
            spinnerSize: parseFloat(getComputedStyle(spinner).width), motion: getComputedStyle(spinner).animationName,
            decorative: spinner.getAttribute("aria-hidden"), status: node.getAttribute("role"), live: node.getAttribute("aria-live"),
            duplicate: Boolean(pane.querySelector(".deck-column-loading-status, .deck-loading-state--column")),
            count: pane.querySelectorAll(".deck-loading-spinner").length };
        });
      } }))[0]?.result ?? null;
    }, origin);
    const readError = () => worker.evaluate(async origin => {
      const tab = (await chrome.tabs.query({})).find(x => x.url?.startsWith(origin));
      if (tab?.id == null) return null;
      return (await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => {
        const host = document.getElementById("mattermost-deck-root");
        const root = host && chrome.dom.openOrClosedShadowRoot(host);
        const pane = root?.querySelector('[data-pane-id="regular"]');
        return { message: pane?.querySelector('[role="alert"] strong')?.textContent,
          loading: Boolean(pane?.querySelector(".deck-mention-loading")), empty: Boolean(pane?.querySelector(".deck-mention-empty")) };
      } }))[0]?.result ?? null;
    }, origin);
    for (const [theme, fontSize] of [["mm-denim", "95"], ["mm-onyx", "140"]] as const) {
      pendingTeams.add(team.id);
      pendingTeams.add(otherTeam.id);
      await worker.evaluate(({ origin, team, theme, fontSize }) => chrome.storage.local.set({
        "mattermostDeck.serverUrl.v1": origin, "mattermostDeck.language.v1": "en", "mattermostDeck.theme.v1": theme,
        "mattermostDeck.postDisplayStyle.v1": "mattermost",
        "mattermostDeck.drawerOpen.v1": 1, "mattermostDeck.railWidth.v1": 540, "mattermostDeck.layoutMode.v1": "twoRows",
        "mattermostDeck.fontScalePercent.v1": fontSize,
        "mattermostDeck.layout.v1": [
          { id: "regular", type: "mentions", width: 220, row: 0 },
          { id: "unread", type: "mentions", teamId: team.id, unreadOnly: true, width: 200, row: 1 },
        ],
      }), { origin, team, theme, fontSize });
      await page.emulateMedia({ reducedMotion: theme === "mm-onyx" ? "reduce" : "no-preference" });
      await page.goto(origin + "/testteam/channels/town-square");
      await expect.poll(() => heldSearches.size, { timeout: 12_000 }).toBe(2);
      await expect.poll(async () => (await readLoading())?.length).toBe(2);
      const cold = (await readLoading())!;
      expect(cold.map(state => state.subtitle).sort()).toEqual(["All teams", "Test team"]);
      for (const state of cold) {
        expect(state).toMatchObject({ title: "Loading mentions...", detail: null, plain: true, fits: true,
          decorative: "true", status: "status", live: "polite", duplicate: false, count: 1 });
        expect(state.centerDelta).toBeLessThan(1);
        expect(state.gap).toBeGreaterThanOrEqual(20);
        expect(state.gap).toBeLessThanOrEqual(28);
        expect(state.spinnerSize).toBeCloseTo(12 * Number(fontSize) / 100, 1);
        expect(state.motion).toBe(theme === "mm-onyx" ? "none" : "deck-spin");
      }
      await page.screenshot({ path: info.outputPath(`${theme}-cold.png`),
        clip: { x: Math.ceil(cold[0].x), y: Math.ceil(cold[0].y), width: Math.floor(cold[0].width) - 1, height: 142 },
        animations: "disabled", scale: "css" });
      releaseTeam(team.id);
      await expect.poll(async () => (await readLoading())?.find(state => state.id === "regular")?.detail).toBe("Checking teams: 1 of 2");
      releaseTeam(otherTeam.id);
      const read = () => worker.evaluate(async origin => {
        const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
        if (tab?.id == null) return null;
        return (await chrome.scripting.executeScript({
          target: { tabId: tab.id }, func: () => {
            const host = document.getElementById("mattermost-deck-root");
            const root = host && chrome.dom.openOrClosedShadowRoot(host);
            return [...root?.querySelectorAll<HTMLElement>(".deck-mention-empty") ?? []].map(node => {
              const pane = node.closest<HTMLElement>(".deck-column")!;
              const titleNode = node.querySelector<HTMLElement>(".deck-mention-empty-title")!;
              const title = titleNode.getBoundingClientRect();
              const paneBox = pane.getBoundingClientRect();
              const header = pane.querySelector(".deck-column-header")!.getBoundingClientRect();
              const style = getComputedStyle(node);
              return { x: paneBox.x, y: paneBox.y, title: titleNode.querySelector("strong")?.textContent, detail: node.querySelector("p")?.textContent,
                width: paneBox.width, gap: title.top - header.bottom - parseFloat(getComputedStyle(pane).rowGap) / 2,
                centerDelta: Math.abs((title.left + title.right - paneBox.left - paneBox.right) / 2),
                soft: style.backgroundColor === "rgba(0, 0, 0, 0)" && style.borderBlockStartWidth === "0px",
                fits: node.scrollWidth <= node.clientWidth + 1 && node.scrollHeight <= node.clientHeight + 1,
                glyphDecorative: node.querySelector(".deck-type-glyph")?.getAttribute("aria-hidden"),
                buttons: node.querySelectorAll("a, button").length };
            });
          },
        }))[0]?.result ?? null;
      }, origin);
      await expect.poll(async () => (await read())?.length, { timeout: 20_000 }).toBe(2);
      const states = (await read())!;
      expect(states.map(state => state.detail).sort()).toEqual(["Mentions will appear here.", "No unread mentions are currently available."]);
      for (const [i, state] of states.entries()) {
        expect(state).toMatchObject({ title: "No mentions", soft: true, fits: true, glyphDecorative: "true", buttons: 0 });
        expect(state.width).toBeLessThanOrEqual(220);
        expect(state.gap).toBeGreaterThanOrEqual(20);
        expect(state.gap).toBeLessThanOrEqual(28);
        expect(state.centerDelta).toBeLessThan(1);
        await page.screenshot({ path: info.outputPath(theme + "-" + i + ".png"),
          clip: { x: Math.ceil(state.x), y: Math.ceil(state.y), width: Math.floor(state.width) - 1, height: 185 },
          animations: "disabled", scale: "css" });
      }
    }
    failSearch = true;
    await page.reload();
    await expect.poll(readError, { timeout: 12_000 }).toEqual({ message: "Failed to load mentions", loading: false, empty: false });
  } finally {
    releaseTeam(team.id);
    releaseTeam(otherTeam.id);
    await ctx?.close();
    await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
    const tmp = path.resolve(os.tmpdir());
    if (path.dirname(path.resolve(profile)) === tmp && path.basename(profile).startsWith("deck-mention-empty-")) {
      await fs.rm(profile, { recursive: true, force: true });
    }
  }
});
