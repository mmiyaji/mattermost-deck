import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

for (const realtime of [false, true]) for (const style of ["mattermost", "standard"] as const) test("merged live tail / " + style + " / " + (realtime ? "WS" : "poll"), async ({}, info) => {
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

  const history = Array.from({ length: 56 }, (_, i) => ({
    ...make("j", i % 2, -10 - i * 95, "Existing message " + i + " in the older part of the combined feed."),
    id: "history" + String(i).padStart(19, "0"),
  }));
  const records = new Map(channels.map(channel => [channel.id, history.filter(post => post.channel_id === channel.id)]));
  const requestReads = new Map<string, number>();
  const lastReadAt = new Map<string, number>();
  const pollingIntervalSeconds = 15;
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
      lastReadAt.set(feed.id, performance.now());
      const rows = url.searchParams.get("page") === "1" ? [] : records.get(feed.id) ?? [];
      data = { order: rows.map(post => post.id), posts: Object.fromEntries(rows.map(post => [post.id, post])) };
    } else data = channels.find(channel => p === "/api/v4/channels/" + channel.id) ?? [];
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(data));
  });
  const { wsServer: WebSocketServer } = createRequire(import.meta.url)("playwright-core/lib/utilsBundle");
  const sockets = realtime ? new WebSocketServer({ server, path: "/api/v4/websocket" }) : null;
  let emit: ((post: ReturnType<typeof make>) => void) | undefined;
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
    await worker.evaluate(({ origin, team, channels, realtime, pollingIntervalSeconds }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": origin, "mattermostDeck.language.v1": "ja", "mattermostDeck.theme.v1": "mm-denim",
      "mattermostDeck.postDisplayStyle.v1": "mattermost", "mattermostDeck.reversedPostOrder.v1": "false", "mattermostDeck.drawerOpen.v1": 1,
      "mattermostDeck.railWidth.v1": 690, "mattermostDeck.pollingIntervalSeconds.v1": String(pollingIntervalSeconds),
      "mattermostDeck.wsPat.v1": realtime ? "fixture-pat" : "", "mattermostDeck.persistPat.v1": "true",
      "mattermostDeck.layout.v1": [
        { id: "single", type: "channelWatch", teamId: team.id, channelId: channels[1].id, width: 270 },
        { id: "merged", type: "mergedWatch", teamId: team.id, channelIds: [channels[0].id, channels[1].id], width: realtime ? 220 : 330 },
      ],
    }), { origin, team, channels, realtime, pollingIntervalSeconds });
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
        const activeFilter = pane.querySelector<HTMLButtonElement>("[data-merged-watch-filter][aria-pressed=true]")?.dataset.mergedWatchFilter;
        const viewport = pane.querySelector<HTMLElement>(".deck-list-viewport");
        const rect = viewport?.getBoundingClientRect();
        const control = root?.querySelector<HTMLElement>('[data-pane-id="single"] .deck-list-viewport');
        const controlBounds = control?.getBoundingClientRect();
        const controlInView = [...control?.querySelectorAll<HTMLElement>("[data-deck-post-id]") ?? []].filter(post => {
          const box = post.getBoundingClientRect();
          return !!controlBounds && box.top < controlBounds.bottom && box.bottom > controlBounds.top;
        }).map(post => post.dataset.deckPostId);
        const jump = pane.querySelector<HTMLElement>(".deck-new-posts-button");
        const n = jump?.getBoundingClientRect();
        const measured = Array.from(pane.querySelectorAll<HTMLElement>('[data-deck-post-rendered="true"]')).map(row => {
          const box = row.getBoundingClientRect();
          return { id: row.dataset.deckPostId!, y: box.top - (rect?.top ?? 0), end: box.bottom - (rect?.top ?? 0) };
        });
        return {
          style: pane.closest(".deck-shell")?.getAttribute("data-post-style"), point: rect && { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 },
          jump: n && { x: n.x + n.width / 2, y: n.y + n.height / 2 },
          banner: !!jump?.closest(".deck-list-floating-action--notice"),
          newCount: Number(jump?.getAttribute("data-new-post-count") ?? 0),
          control: control && { top: control.scrollTop, range: control.scrollHeight - control.clientHeight, ids: controlInView,
            count: Number(control.closest(".deck-post-list")?.querySelector("[data-new-post-count]")?.getAttribute("data-new-post-count") ?? 0) },
          range: viewport ? viewport.scrollHeight - viewport.clientHeight : 0,
          top: viewport?.scrollTop ?? 0,
          measured,
          activeFilter, allLabel: pane.querySelector('[data-merged-watch-filter="all"]')?.textContent,
          rows: measured.map(row => row.id),
          height: rect?.height ?? 0,
        };
      } });
      return result?.result ?? null;
    }, { origin, action });
    async function action(selector: string, text?: string, scope?: "root" | "last") {
      // Openers toggle state; only retry the click when the control is not present yet.
      await expect.poll(() => inspect({ selector, text, scope })).not.toBeNull();
    }
    const edge = (v: { range: number; top: number }) =>
      style === "mattermost" ? Math.abs(v.range - v.top) : Math.abs(v.top);
    const latest = async (id: string) => expect.poll(async () => {
      const a = await inspect();
      return a && { near: edge(a) < 24, contains: a.measured.some(row => row.id === id && row.end > 0 && row.y < a.height), count: a.newCount };
    }, { timeout: 25000, message: "Expected latest to contain " + id }).toEqual({ near: true, contains: true, count: 0 });
    await expect.poll(async () => (await inspect())?.rows.includes(history[0].id)).toBe(true);
    // A new profile adopts the default Mattermost style on first use. Change
    // the setting after that bootstrap, then verify the style actually applied.
    if (style === "standard") await worker.evaluate(() =>
      chrome.storage.local.set({ "mattermostDeck.postDisplayStyle.v1": "standard" }));
    await expect.poll(async () => (await inspect())?.style).toBe(style);
    if (style === "standard") {
      const point = (await inspect())!.point!;
      await page.mouse.move(point.x, point.y);
      await page.mouse.wheel(0, -3000);
      // Let Virtuoso settle its position for the test's history fixture.
      await expect.poll(async () => {
        const before = await inspect();
        if (before && edge(before) >= 24) await page.mouse.wheel(0, -240);
        return before ? edge(before) : Infinity;
      }, { timeout: 4500 }).toBeLessThan(24);
    }
    await latest(history[0].id);
    await expect.poll(async () => (await inspect())?.range ?? 0).toBeGreaterThan(600);
    if (realtime) await expect.poll(() => !!emit).toBe(true);
    const send = (n: number) => {
      const post = { ...make("i", 1, 0, "New incoming post " + n), id: "incoming" + String(n).padStart(18, "0"), create_at: Date.now() };
      records.get(post.channel_id)!.unshift(post);
      if (realtime) emit!(post);
      return post;
    };
    const followed = send(1);
    await latest(followed.id);
    const point = (await inspect())!.point!;
    await page.mouse.move(point.x, point.y);
    const d = style === "mattermost" ? -480 : 480;
    await page.mouse.wheel(0, d);
    await expect.poll(async () => {
      const a = await inspect();
      if (a && edge(a) <= 190) await page.mouse.wheel(0, d);
      return a ? edge(a) : 0;
    }).toBeGreaterThan(190);
    // No more user input. An idle reader must not be mistaken for someone who
    // is following latest, even after the old idle threshold expires.
    await page.waitForTimeout(9000);
    const before = (await inspect())!;
    expect(edge(before)).toBeGreaterThan(190);
    const anchor = before.measured.find(row => row.y >= 0 && row.end <= before.height);
    expect(anchor).toBeTruthy();
    const held = send(2);
    // Collect real transport evidence in the same probe.
    if (realtime) await expect.poll(() => receivedLivePostIds.has(held.id)).toBe(true);
    else {
      const baseline = requestReads.get(held.channel_id) ?? 0;
      await expect.poll(() => requestReads.get(held.channel_id) ?? 0, { timeout: 22000 }).toBeGreaterThan(baseline);
    }
    await expect.poll(async () => {
      const a = await inspect();
      const same = a?.measured.find(row => row.id === anchor!.id);
      return a && { retained: !!same && Math.abs(same.y - anchor!.y) < 5, atLatest: edge(a) < 24, banner: a.banner, count: a.newCount };
    }, { timeout: 6000 }).toEqual({ retained: true, atLatest: false, banner: true, count: 1 });
    await expect.poll(async () => {
      const a = (await inspect())?.control;
      return a && { near: edge(a) < 24, visible: a.ids.includes(held.id), count: a.count };
    }).toEqual({ near: true, visible: true, count: 0 });
    if (!realtime) {
      // The merged-only channel and the shared channel poll on separate
      // schedules. Start the strict no-refetch probe only after both last
      // polls, leaving at least half an interval before either can poll again.
      await expect.poll(() => {
        const now = performance.now();
        return channels.slice(0, 2).every(channel =>
          now - (lastReadAt.get(channel.id) ?? -Infinity) < pollingIntervalSeconds * 500);
      }, { timeout: (pollingIntervalSeconds + 2) * 1000 }).toBe(true);
    }
    const { control: independent, jump } = (await inspect())!;
    const readsBeforeClick = [...requestReads.entries()];
    await page.mouse.click(jump!.x, jump!.y);
    await latest(held.id);
    expect((await inspect())!.control).toEqual(independent);
    expect([...requestReads.entries()]).toEqual(readsBeforeClick);
    const returned = send(3);
    await latest(returned.id);
    if (realtime) {
      await page.mouse.move(point.x, point.y);
      await page.mouse.wheel(0, d);
      await expect.poll(async () => edge((await inspect())!)).toBeGreaterThan(170);
      const pending = send(4);
      await expect.poll(async () => (await inspect())?.newCount).toBe(1);
      await action('[data-merged-watch-filter="' + channels[0].id + '"]');
      await expect.poll(async () => (await inspect())?.activeFilter).toBe(channels[0].id);
      await latest(history[0].id);
      await action('[data-merged-watch-filter="all"]');
      await expect.poll(async () => (await inspect())?.activeFilter).toBe("all");
      await latest(pending.id);

      // The translated chip acknowledges the asynchronous settings
      // update in the content script before the next WebSocket arrival.
      await worker.evaluate(() => chrome.storage.local.set({
        "mattermostDeck.alwaysFollowNewPosts.v1": "true",
        "mattermostDeck.language.v1": "en",
      }));
      await expect.poll(async () => (await inspect())?.allLabel).toBe("All");
      await page.mouse.move(point.x, point.y);
      await page.mouse.wheel(0, d);
      await expect.poll(async () => edge((await inspect())!)).toBeGreaterThan(170);
      const force = send(5);
      await latest(force.id);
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