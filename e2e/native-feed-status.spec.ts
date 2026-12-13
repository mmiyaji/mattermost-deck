import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

test("native feed status is flat without changing setup, failures, or other display styles", async ({}, info) => {
  const user = { id: "u".repeat(26), username: "aki" };
  const team = { id: "t".repeat(26), name: "testteam", display_name: "Product team" };
  const makeChannel = (n: string, name: string, type = "O") =>
    ({ id: n.repeat(26), name, display_name: name, type, team_id: type === "D" ? "" : team.id });
  const channel = makeChannel("c", "Release");
  const forbidden = makeChannel("f", "Access denied");
  const dm = makeChannel("d", "Direct", "D");
  const forbiddenMerged = makeChannel("g", "Unavailable");
  const empty = { order: [], posts: {} };
  const layout = [
    { id: "channel", type: "channelWatch", channelId: channel.id, teamId: team.id, width: 218, row: 0 },
    { id: "search", type: "search", teamId: team.id, query: "nothing", width: 218, row: 0 },
    { id: "saved", type: "saved", width: 218, row: 0 },
    { id: "forbidden", type: "channelWatch", channelId: forbidden.id, teamId: team.id, width: 218, row: 0 },
    { id: "merged", type: "mergedWatch", channelIds: [channel.id], teamId: team.id, width: 218, row: 1 },
    { id: "favorites", type: "favorites", width: 218, row: 1 },
    { id: "merged-unavailable", type: "mergedWatch", channelIds: [forbiddenMerged.id], teamId: team.id, width: 218, row: 1 },
    { id: "setup", type: "search", width: 218, row: 1 },
    { id: "dm", type: "dmWatch", channelId: dm.id, width: 218, row: 2 },
    { id: "keyword", type: "keywordWatch", teamId: team.id, query: "nothing", width: 218, row: 2 },
  ];
  let release = () => {};
  const responseGate = new Promise<void>(resolve => { release = resolve; });
  const server = createServer(async (req, res) => {
    const p = new URL(req.url ?? "/", "http://localhost").pathname;
    if (!p.startsWith("/api/v4/")) {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end('<!doctype html><html lang="en"><body class="app__body"><main id="root" class="app__content"><h1>Mattermost fixture</h1></main></body></html>');
      return;
    }
    let json: unknown = [];
    if (p === "/api/v4/users/me") json = user;
    else if (p === "/api/v4/users/me/teams") json = [team];
    else if (p === "/api/v4/system/ping") json = { status: "OK" };
    else if (p === "/api/v4/channels/" + forbidden.id + "/posts") {
      res.statusCode = 403;
      json = { id: "api.context.permissions", status_code: 403, message: "Access denied" };
    } else if (p === "/api/v4/channels/" + channel.id + "/posts" ||
      p === "/api/v4/channels/" + dm.id + "/posts" || p.endsWith("/posts/search") || p.endsWith("/posts/flagged")) {
      await responseGate;
      json = empty;
    } else if (p.endsWith("/channels") || p.endsWith("/channels/ids")) json = [channel, forbidden, dm];
    else if (p.endsWith("/channels/name/release")) json = channel;
    else {
      json = [channel, forbidden, dm].find(c => p === "/api/v4/channels/" + c.id) ?? [];
    }
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(json));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const temporaryRoot = path.resolve(os.tmpdir());
  const profile = await fs.mkdtemp(path.join(temporaryRoot, "deck-native-feed-state-"));
  const extension = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
  let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
  try {
    context = await chromium.launchPersistentContext(profile, { channel: "chromium", headless: true,
      viewport: { width: 1560, height: 1000 },
      args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension] });
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    const options = await waitForInstalledOptions(context, worker);
    await worker.evaluate(({ origin, layout }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": origin, "mattermostDeck.language.v1": "en",
      "mattermostDeck.postDisplayStyle.v1": "mattermost", "mattermostDeck.theme.v1": "mm-denim",
      "mattermostDeck.drawerOpen.v1": 1, "mattermostDeck.railWidth.v1": 980, "mattermostDeck.pollingIntervalSeconds.v1": 3600,
      "mattermostDeck.layoutMode.v1": "twoRows", "mattermostDeck.layout.v1": layout,
    }), { origin, layout });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(origin + "/testteam/channels/release");
    await options.close();
    await page.bringToFront();

    const read = () => worker.evaluate(async ({ origin, ids }) => {
      const tab = (await chrome.tabs.query({})).find(item => item.url?.startsWith(origin));
      if (tab?.id === undefined) return null;
      const [result] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, args: [ids], func: paneIds => {
        const host = document.getElementById("mattermost-deck-root");
        const root = host && chrome.dom.openOrClosedShadowRoot(host);
        const shell = root?.querySelector<HTMLElement>(".deck-shell");
        if (!shell) return null;
        const shellRect = shell.getBoundingClientRect();
        return {
          style: shell.dataset.postStyle,
          theme: getComputedStyle(shell).colorScheme,
          screenshot: { x: Math.ceil(shellRect.left + 1), y: Math.ceil(shellRect.top + 1),
            width: Math.floor(shellRect.width - 2), height: Math.floor(shellRect.height - 2) },
          panes: Object.fromEntries(paneIds.map((id: string) => {
            const pane = root?.querySelector<HTMLElement>('[data-pane-id="' + id + '"]');
            const state = pane?.querySelector<HTMLElement>("[data-deck-feed-state], .deck-card");
            const spinner = state?.querySelector(".deck-loading-spinner");
            const css = state ? getComputedStyle(state) : null;
            const rect = state?.getBoundingClientRect();
            const headerRect = pane?.querySelector(".deck-column-header")?.getBoundingClientRect();
            return [id, {
              state: state?.dataset.deckFeedState ?? null,
              role: state?.getAttribute("role") ?? null,
              text: state?.textContent ?? null,
              border: css?.borderTopWidth ?? null,
              background: css?.backgroundColor ?? null,
              align: css?.textAlign ?? null,
              setup: !!pane?.querySelector(".deck-pane-setup-empty > button"),
              retry: !!state?.querySelector("button"),
              spinnerWidth: spinner ? Math.round(Number.parseFloat(getComputedStyle(spinner).inlineSize) /
                Number.parseFloat(getComputedStyle(spinner).getPropertyValue("--deck-font-scale"))) : null,
              headerGap: rect && headerRect ? Math.round(rect.top - headerRect.bottom) : null,
              horizontalOverflow: Math.max(0, (state?.scrollWidth ?? 0) - (state?.clientWidth ?? 0)),
            }];
          })),
        };
      } });
      return result.result;
    }, { origin, ids: layout.map(pane => pane.id) });

    const screenshot = async (name: string) => {
      const data = await read();
      if (!data?.screenshot) throw new Error("Deck bounds not found");
      const output = info.outputPath(name + ".png");
      await page.screenshot({ path: output, clip: data.screenshot, animations: "disabled" });
      await info.attach(name, { path: output, contentType: "image/png" });
    };
    const flat = { border: "0px", background: "rgba(0, 0, 0, 0)", align: "center", horizontalOverflow: 0 };
    const loading = { ...flat, state: "loading", role: "status", spinnerWidth: 12 };
    const error = { state: null, role: "alert", retry: true, border: "1px", align: "start" };
    const noResults = { ...flat, state: "empty", text: expect.stringContaining("No results") };
    await expect.poll(read).toMatchObject({ style: "mattermost", panes: {
      channel: loading, search: loading, saved: loading, merged: loading, dm: loading, keyword: loading,
      setup: { setup: true, state: null },
    } });
    expect((await read())?.panes.channel?.headerGap).toBeLessThan(20);
    await screenshot("denim-native-loading");
    release();
    await expect.poll(read).toMatchObject({ style: "mattermost", panes: {
      channel: { ...flat, state: "empty" }, search: noResults, keyword: noResults,
      dm: { ...flat, state: "empty" },
      saved: { ...flat, state: "empty" }, merged: { ...flat, state: "empty" }, favorites: { ...flat, state: "empty" },
      forbidden: error, "merged-unavailable": { state: null, border: "1px" }, setup: { setup: true, state: null },
    } });
    await screenshot("denim-native-empty");
    await worker.evaluate(() => chrome.storage.local.set({ "mattermostDeck.theme.v1": "mm-onyx" }));
    await expect.poll(read).toMatchObject({ theme: "dark", panes: { search: noResults, forbidden: error } });
    await screenshot("onyx-native-empty");
    for (const style of ["standard", "compact"]) {
      await worker.evaluate(value => chrome.storage.local.set({ "mattermostDeck.postDisplayStyle.v1": value }), style);
      await expect.poll(read).toMatchObject({ style, panes: {
        channel: { state: "empty", border: "1px", align: "start" },
        search: { state: "empty", border: "1px", align: "start" },
        saved: { state: "empty", border: "1px", align: "start" },
        favorites: { state: "empty", border: "1px", align: "start" },
        "merged-unavailable": { state: null, border: "1px" }, forbidden: error,
      } });
    }
    expect(errors).toEqual([]);
  } finally {
    release();
    await context?.close();
    await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
    if (path.dirname(path.resolve(profile)) === temporaryRoot && path.basename(profile).startsWith("deck-native-feed-state-")) {
      await fs.rm(profile, { recursive: true, force: true });
    }
  }
});
