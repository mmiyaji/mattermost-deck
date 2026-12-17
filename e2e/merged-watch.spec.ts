import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

for (const realtime of [false, true]) test("merged channel watch " + (realtime ? "receives WebSocket posts" : "shares a REST refresh and removes forbidden content"), async ({}, info) => {
  const user = { id: "u".repeat(26), username: "aki", first_name: "Aki" };
  const team = { id: "t".repeat(26), name: "testteam", display_name: "Header QA" };
  const channels = [
    { id: "c".repeat(26), name: "incidents", display_name: "障害連絡", team_id: team.id, type: "O" },
    { id: "r".repeat(26), name: "releases", display_name: "リリース", team_id: team.id, type: "O" },
    { id: "h".repeat(26), name: "handover", display_name: "当番引き継ぎ", team_id: team.id, type: "P" },
  ];
  // Test grouping within a calendar day without aging the mocked live post.
  // Around UTC midnight move the browser's date boundary away from the fixture.
  const now = Date.now();
  const timezoneId = new Date(now).getUTCHours() === 0 ? "Asia/Tokyo" : "UTC";
  const make = (id: string, channel: number, seconds: number, message: string) => ({
    id: id.repeat(26), channel_id: channels[channel].id, user_id: user.id, create_at: now + seconds * 1000, message,
  });
  const initial = [make("a", 0, -90, "決済のタイムアウトは解消しました。"), make("b", 1, -120, "更新の確認リストを共有しました。"), make("d", 2, -180, "朝の当番へ。残っている確認は1件です。")];
  const later = make("e", 1, 0, "確認リストを更新しました。");
  const records = new Map(initial.map(post => [post.channel_id, [post]]));
  const requestReads = new Map<string, number>();
  let forbidden = false;
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const p = url.pathname;
    if (!p.startsWith("/api/v4/")) {
      res.setHeader("content-type", "text/html; charset=utf-8");
      res.end('<!doctype html><html lang="ja"><body class="app__body"><main id="root" class="app__content"><h1>Mattermost fixture</h1></main></body></html>');
      return;
    }
    if (p === "/api/v4/users/" + user.id + "/image") {
      res.setHeader("content-type", "image/svg+xml");
      res.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="20" fill="#ba262c"/><text x="20" y="26" fill="white" text-anchor="middle" font-size="19" font-family="sans-serif">A</text></svg>');
      return;
    }
    let data: unknown = [];
    const feed = channels.find(channel => p === "/api/v4/channels/" + channel.id + "/posts");
    if (p === "/api/v4/users/me") data = user;
    else if (p === "/api/v4/users/ids") data = [user];
    else if (p === "/api/v4/users/me/teams") data = [team];
    else if (p === "/api/v4/system/ping") data = { status: "OK" };
    else if (p.endsWith("/channels") || p.endsWith("/channels/ids")) data = channels;
    else if (p.endsWith("/members/me") || p.endsWith("/members/" + user.id)) data = { last_viewed_at: now - 100000 };
    else if (p.includes("/channels/name/")) data = channels[0];
    else if (feed) {
      requestReads.set(feed.id, (requestReads.get(feed.id) ?? 0) + 1);
      if (forbidden && feed.id === channels[0].id) {
        res.statusCode = 403;
        data = { id: "api.context.permissions", status_code: 403, message: "Access denied" };
      } else {
        const rows = url.searchParams.get("page") === "1" ? [] : records.get(feed.id) ?? [];
        data = { order: rows.map(post => post.id), posts: Object.fromEntries(rows.map(post => [post.id, post])) };
      }
    } else data = channels.find(channel => p === "/api/v4/channels/" + channel.id) ?? [];
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(data));
  });
  const { wsServer: WebSocketServer } = createRequire(import.meta.url)("playwright-core/lib/utilsBundle");
  const sockets = realtime ? new WebSocketServer({ server, path: "/api/v4/websocket" }) : null;
  let emit: ((post: typeof later) => void) | undefined;
  sockets?.on("connection", (ws: any) => {
    ws.on("message", (raw: Buffer) => {
      const message = JSON.parse(String(raw));
      ws.send(JSON.stringify({ status: "OK", seq_reply: message.seq }));
      if (message.action === "authentication_challenge") {
        ws.send(JSON.stringify({ event: "hello", broadcast: { user_id: user.id } }));
        emit = post => ws.send(JSON.stringify({
          event: "posted", data: { post: JSON.stringify(post), team_id: team.id, channel_type: "O" },
          broadcast: { channel_id: post.channel_id },
        }));
      }
    });
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const tmp = path.resolve(os.tmpdir());
  const profile = await fs.mkdtemp(path.join(tmp, "deck-merged-watch-e2e-"));
  const extension = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
  let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
  try {
    context = await chromium.launchPersistentContext(profile, { channel: "chromium", headless: true,
      viewport: { width: 1500, height: 820 }, timezoneId, args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension] });
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    const options = await waitForInstalledOptions(context, worker);
    await worker.evaluate(({ origin, team, channels, realtime }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": origin, "mattermostDeck.language.v1": "ja", "mattermostDeck.theme.v1": "mm-denim",
      "mattermostDeck.postDisplayStyle.v1": "mattermost", "mattermostDeck.drawerOpen.v1": 1,
      "mattermostDeck.railWidth.v1": 690, "mattermostDeck.pollingIntervalSeconds.v1": 3600,
      "mattermostDeck.wsPat.v1": realtime ? "fixture-pat" : "", "mattermostDeck.persistPat.v1": "true",
      "mattermostDeck.layout.v1": [
        { id: "single", type: "channelWatch", teamId: team.id, channelId: channels[0].id, width: 270 },
        { id: "merged", type: "mergedWatch", teamId: team.id, channelIds: [channels[0].id, channels[1].id], width: realtime ? 220 : 330 },
      ],
    }), { origin, team, channels, realtime });
    const page = await context.newPage();
    const receivedLivePostIds = new Set<string>();
    page.on("websocket", socket => {
      if (socket.url() !== origin.replace(/^http/, "ws") + "/api/v4/websocket") return;
      socket.on("framereceived", ({ payload }) => {
        const event = JSON.parse(String(payload)) as { event?: string; data?: { post?: string } };
        if (event.event === "posted" && event.data?.post) {
          const post = JSON.parse(event.data.post) as { id: string };
          receivedLivePostIds.add(post.id);
        }
      });
    });
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(origin + "/testteam/channels/incidents");
    await options.close();
    await page.bringToFront();
    const inspect = (action?: { selector: string; text?: string; scope?: "root" | "last"; method?: "focus" }) => worker.evaluate(async ({ origin, action }) => {
      const tab = (await chrome.tabs.query({})).find(item => item.url?.startsWith(origin));
      if (tab?.id === undefined) return null;
      const [result] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, args: [action ?? null], func: action => {
        const host = document.getElementById("mattermost-deck-root");
        const root = host && chrome.dom.openOrClosedShadowRoot(host);
        const panes = Array.from(root?.querySelectorAll<HTMLElement>("[data-deck-merged-watch]") ?? []);
        const pane = panes[0];
        if (!pane) return null;
        if (action) {
          const searchRoot = action.scope === "root" ? root : action.scope === "last" ? panes.at(-1) : pane;
          const el = [...searchRoot?.querySelectorAll<HTMLElement>(action.selector) ?? []].find(el => (!action.text || el.textContent?.includes(action.text)));
          if (!el || (el as HTMLButtonElement).disabled) return null;
          if (action.method === "focus") el.focus();
          else el.click();
        }
        const b = pane.getBoundingClientRect();
        const filterButtons = [...pane.querySelectorAll<HTMLButtonElement>("button[data-merged-watch-filter]")];
        return {
          chips: [...pane.querySelectorAll<HTMLElement>("[data-merged-watch-channel-id]")].map(el => el.dataset.mergedWatchChannelId),
          activeFilter: filterButtons.find(button => button.getAttribute("aria-pressed") === "true")?.dataset.mergedWatchFilter,
          disabledFilters: filterButtons.filter(button => button.disabled).map(button => button.dataset.mergedWatchFilter),
          filterColors: filterButtons.filter(button => !button.disabled).map(button => getComputedStyle(button).backgroundColor),
          filterRows: new Set(filterButtons.map(button => Math.round(button.getBoundingClientRect().top))).size,
          searchCount: pane.querySelector(".deck-pane-search-count")?.textContent,
          paneOverflow: pane.scrollWidth - pane.clientWidth,
          rows: Array.from(pane.querySelectorAll<HTMLElement>('[data-deck-post-rendered="true"]'), el => ({
            id: el.dataset.deckPostId,
            source: el.querySelector<HTMLElement>("[data-merged-watch-source]")?.dataset.mergedWatchSource,
            compact: !!el.querySelector(".deck-post-compact-line"),
          })),
          settings: !!pane.querySelector(".deck-pane-settings:popover-open"),
          count: panes.length,
          secondRows: panes[1] ? [...panes[1].querySelectorAll<HTMLElement>("[data-deck-post-id]")].map(row => row.dataset.deckPostId) : null,
          box: { x: b.x, y: b.y, w: b.width, h: b.height },
        };
      } });
      return result?.result ?? null;
    }, { origin, action });
    async function action(selector: string, text?: string, scope?: "root" | "last") {
      // Openers toggle state; only retry the click when the control is not present yet.
      await expect.poll(() => inspect({ selector, text, scope })).not.toBeNull();
    }
    const readyRows = initial.map(post => ({ id: post.id, source: post.channel_id, compact: false }));
    const bottomLatest = [...readyRows].reverse();
    await expect.poll(() => inspect(), { timeout: 15_000, message: "Mattermost style initially has newest at the bottom" })
      .toMatchObject({ rows: bottomLatest.slice(1), chips: channels.slice(0, 2).map(channel => channel.id) });
    expect(requestReads.get(channels[0].id)).toBe(1);
    expect(requestReads.get(channels[1].id)).toBe(1);
    const toggle = "[data-pane-settings-toggle]";
    const openSetup = async () => {
      if (!(await inspect())?.settings) await action(toggle);
      await expect.poll(() => inspect()).toMatchObject({ settings: true });
    };
    await openSetup();
    await action("[data-merged-watch-add-channel] button");
    await action('[role="option"]', channels[2].display_name);
    await expect.poll(() => inspect()).toMatchObject({ chips: channels.map(channel => channel.id), rows: bottomLatest });
    await action(toggle);
    await expect.poll(() => inspect()).toMatchObject({ settings: false });
    const allFilter = '[data-merged-watch-filter="all"]';
    const channelFilter = (n: number) => '[data-merged-watch-filter="' + channels[n].id + '"]';
    const readBaseline = [...requestReads.entries()];
    await expect.poll(() => inspect()).toMatchObject({ activeFilter: "all", filterRows: 1 });
    await expect.poll(() => inspect({ selector: channelFilter(0), method: "focus" })).not.toBeNull();
    await page.keyboard.press("Space");
    await expect.poll(() => inspect()).toMatchObject({ activeFilter: channels[0].id, rows: [readyRows[0]], filterRows: 1 });
    const beforeSearch = (await inspect())!;
    expect(beforeSearch.paneOverflow).toBeLessThanOrEqual(2);
    expect(beforeSearch.filterColors[0]).not.toBe(beforeSearch.filterColors[1]);

    await action(".deck-pane-search-toggle");
    await expect.poll(() => inspect({ selector: ".deck-pane-search input", method: "focus" })).not.toBeNull();
    await page.keyboard.insertText("確認");
    await expect.poll(() => inspect()).toMatchObject({ activeFilter: channels[0].id, searchCount: "0 / 1", rows: [] });
    await expect.poll(() => inspect({ selector: allFilter, method: "focus" })).not.toBeNull();
    await page.keyboard.press("Enter");
    await expect.poll(() => inspect()).toMatchObject({ activeFilter: "all", searchCount: "2 / 3",
      rows: [{ id: initial[2].id }, { id: initial[1].id }] });
    await expect.poll(() => inspect({ selector: ".deck-pane-search input", method: "focus" })).not.toBeNull();
    await page.keyboard.press("Escape");
    await expect.poll(() => inspect()).toMatchObject({ activeFilter: "all", rows: bottomLatest });
    expect([...requestReads.entries()]).toEqual(readBaseline);

    if (!realtime) {
      const box = (await inspect())!.box;
      const x = Math.ceil(box.x), y = Math.ceil(box.y);
      expect(box.x + box.w).toBeLessThanOrEqual(1500);
      const filename = info.outputPath("Deck-まとめ監視.png");
      await page.screenshot({ path: filename, clip: { x, y, width: Math.floor(box.w - 2), height: Math.floor(Math.min(box.h - 2, 400)) } });
      await info.attach("merged-watch", { path: filename, contentType: "image/png" });
    }
    await worker.evaluate(() => chrome.storage.local.set({ "mattermostDeck.postDisplayStyle.v1": "standard" }));
    await expect.poll(() => inspect()).toMatchObject({ rows: readyRows });
    await worker.evaluate(() => chrome.storage.local.set({ "mattermostDeck.postDisplayStyle.v1": "compact" }));
    await expect.poll(() => inspect()).toMatchObject({ rows: readyRows.map(row => ({ ...row, compact: true })) });
    await action(channelFilter(0));
    await expect.poll(() => inspect()).toMatchObject({ activeFilter: channels[0].id, filterRows: 1,
      rows: [{ id: initial[0].id, source: channels[0].id, compact: true }] });
    if (realtime) {
      const box = (await inspect())!.box;
      const filename = info.outputPath("deck-merged-watch-filtered-compact.png");
      await page.screenshot({ path: filename, clip: { x: Math.ceil(box.x), y: Math.ceil(box.y), width: Math.floor(box.w - 2),
        height: Math.floor(Math.min(box.h - 2, 300)) } });
      await info.attach("merged-watch-filtered-compact", { path: filename, contentType: "image/png" });
      await expect.poll(() => !!emit).toBe(true);
      const baselineReads = [...requestReads.entries()];
      // The real server stores the post before broadcasting; a later layout
      // reconfiguration also reads this same revision from REST.
      later.create_at = Date.now();
      records.get(later.channel_id)!.unshift(later);
      emit!(later);
      await expect.poll(() => receivedLivePostIds.has(later.id)).toBe(true);
      await expect.poll(() => inspect()).toMatchObject({ activeFilter: channels[0].id, rows: [{ id: initial[0].id }] });
      await action(allFilter);
      await expect.poll(async () => (await inspect())?.rows[0]).toMatchObject({ id: later.id, source: later.channel_id, compact: true });
      const interleaved = (await inspect())!.rows;
      expect(interleaved.slice(0, 3).map(row => row.source)).toEqual([later.channel_id, initial[0].channel_id, initial[1].channel_id]);
      expect([...requestReads.entries()]).toEqual(baselineReads);
      await worker.evaluate(() => chrome.storage.local.set({ "mattermostDeck.postDisplayStyle.v1": "mattermost" }));
      await expect.poll(async () => (await inspect())?.rows.map(row => row.id))
        .toEqual([initial[2].id, initial[1].id, initial[0].id, later.id]);
      expect([...requestReads.entries()]).toEqual(baselineReads);
      await worker.evaluate(() => chrome.storage.local.set({ "mattermostDeck.postDisplayStyle.v1": "compact" }));
      await expect.poll(async () => (await inspect())?.rows[0]).toMatchObject({ id: later.id, compact: true });
      // Even the chip beyond the small pane's visible width remains keyboard reachable.
      await expect.poll(() => inspect({ selector: channelFilter(2), method: "focus" })).not.toBeNull();
      await page.keyboard.press("Space");
      await expect.poll(() => inspect()).toMatchObject({ activeFilter: channels[2].id, rows: [{ id: initial[2].id }] });
      // Updating the configured source list also re-reads posts. Let the old
      // REST burst cache expire, so that read can include the persisted WS post.
      await page.waitForTimeout(1100);
      // Removing the selected source in setup restores the read filter to All.
      await openSetup();
      await action(`[data-merged-watch-source-menu="${channels[2].id}"]`);
      await action(`[data-merged-watch-remove="${channels[2].id}"]`);
      await expect.poll(() => inspect()).toMatchObject({ activeFilter: "all", chips: channels.slice(0, 2).map(channel => channel.id),
        rows: [{ id: later.id }, { id: initial[0].id }, { id: initial[1].id }] });
    } else {
      await openSetup();
      const a = requestReads.get(channels[0].id) ?? 0;
      const b = requestReads.get(channels[1].id) ?? 0;
      forbidden = true;
      records.get(channels[1].id)!.unshift(later);
      // Distinguish manual sync from the client's one-second transport burst cache.
      await page.waitForTimeout(1100);
      await action('[data-pane-control="refresh"]');
      await expect.poll(async () => (await inspect())?.rows?.map(row => row.id)).toEqual([later.id, initial[1].id, initial[2].id]);
      await expect.poll(() => inspect()).toMatchObject({ activeFilter: "all", disabledFilters: [channels[0].id] });
      await expect.poll(async () => (await inspect())?.rows.map(row => row.source ?? null))
        .toEqual([channels[1].id, null, channels[2].id]);
      await worker.evaluate(() => chrome.storage.local.set({ "mattermostDeck.postDisplayStyle.v1": "mattermost" }));
      await expect.poll(async () => (await inspect())?.rows.map(row => ({ compact: row.compact, source: row.source ?? null })))
        .toEqual([{ compact: false, source: channels[2].id }, { compact: false, source: channels[1].id }, { compact: false, source: null }]);
      expect(requestReads.get(channels[0].id)).toBe(a + 1);
      expect(requestReads.get(channels[1].id)).toBe(b + 1);
      expect((await inspect())?.rows).not.toEqual(expect.arrayContaining([expect.objectContaining({ source: channels[0].id })]));

      // A second, later-mounted merged pane must reuse the first pane’s
      // fresh subscription, not rely on the one-second HTTP burst cache.
      await action(toggle);
      await page.waitForTimeout(1100);
      const beforeDuplicate = requestReads.get(channels[1].id);
      await action('button[data-add-new-row="true"]', undefined, "root");
      await action('[data-pane-add-kind="mergedWatch"]', undefined, "root");
      await expect.poll(() => inspect()).toMatchObject({ count: 2 });
      await action('[data-pane-settings-section="source"] .deck-field:first-child [role="combobox"]', undefined, "last");
      await action('[role="option"]', team.display_name, "last");
      await action("[data-merged-watch-add-channel] button", undefined, "last");
      await action('[role="option"]', channels[1].display_name, "last");
      await expect.poll(() => inspect()).toMatchObject({ secondRows: [initial[1].id, later.id] });
      expect(requestReads.get(channels[1].id)).toBe(beforeDuplicate);
    }
    expect(errors).toEqual([]);
  } finally {
    await context?.close();
    for (const ws of sockets?.clients ?? []) ws.terminate();
    sockets?.close();
    await new Promise<void>(done => { server.close(() => done()); server.closeAllConnections(); });
    if (path.dirname(path.resolve(profile)) === tmp && path.basename(profile).startsWith("deck-merged-watch-e2e-")) {
      await fs.rm(profile, { recursive: true, force: true });
    }
  }
});

