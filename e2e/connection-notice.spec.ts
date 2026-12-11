import { chromium, expect, test } from "@playwright/test";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import type { Duplex } from "node:stream";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

for (const { realtime, clockBackwards } of [
  { realtime: false, clockBackwards: false },
  { realtime: true, clockBackwards: false },
  { realtime: false, clockBackwards: true },
]) {
  test(`connection notice keeps loaded posts with ${realtime ? "live updates" : "polling"}${clockBackwards ? " across a backward clock change" : ""}`, async ({}, info) => {
    const user = { id: "u".repeat(26), username: "aki", first_name: "Aki", notify_props: {} };
    const team = { id: "t".repeat(26), name: "work", display_name: "Header QA" };
    const channel = { id: "c".repeat(26), team_id: team.id, name: "town-square", display_name: "Town Square", type: "O" };
    const post = { user_id: user.id, channel_id: channel.id, id: "p".repeat(26), message: "次のリリースの確認ポイントをまとめました。", create_at: Date.now() };
    const posts = [post, ...["表示と操作を一通り確認しました。", "検索結果も確認できました。", "テスト用の投稿です。"].map((message, index) =>
      ({ ...post, id: "p".repeat(25) + index, message, create_at: post.create_at - (index + 1) * 300_000 }))];
    let accountGate: Promise<void> | undefined;
    let releaseAccount: (() => void) | undefined;
    let rejectAccount = false;
    let accountReads = 0;
    let allowWebSocket = true;
    let openedSockets = 0;
    const missed = { ...post, id: "m".repeat(26), message: "Received through REST catch-up after the socket outage.", create_at: post.create_at + 1 };
    const live = { ...post, id: "l".repeat(26), message: "Received from the reconnected Deck socket.", create_at: post.create_at + 2 };
    let catchUpResponses = 0;
    const writeSocketEvent = (socket: Duplex, message: unknown): void => {
      const payload = Buffer.from(JSON.stringify(message));
      const header = payload.length <= 125 ? Buffer.from([0x81, payload.length]) : Buffer.from([0x81, 126, payload.length >> 8, payload.length & 255]);
      socket.write(Buffer.concat([header, payload]));
    };
    const socketConnections = new Set<Duplex>();
    const server = createServer(async (req, res) => {
      const route = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
      if (!route.startsWith("/api/v4/")) {
        res.setHeader("content-type", "text/html; charset=utf-8");
        res.end('<!doctype html><html lang="ja"><head><style>:root{--center-channel-bg:#fff;--center-channel-color:#283244;--sidebar-bg:#162440;--sidebar-text:#fff;--button-bg:#1954d4;--button-color:#fff;} body{margin:0}</style></head><body class="app__body"><main id="root" class="app__content"><h1>Town Square</h1></main></body></html>');
        return;
      }
      res.setHeader("content-type", "application/json");
      let data: unknown = [];
      if (route === "/api/v4/users/me") {
        accountReads++;
        await accountGate;
        if (rejectAccount) {
          res.statusCode = 503;
          res.end(JSON.stringify({ status_code: 503 }));
          return;
        }
        data = user;
      } else if (route === "/api/v4/users/me/teams") data = [team];
      else if (route === "/api/v4/users/ids") data = [user];
      else if (route === "/api/v4/system/ping") data = { status: "OK" };
      else if (route === `/api/v4/channels/${channel.id}/posts`) {
        if (posts.some(candidate => candidate.id === missed.id)) catchUpResponses++;
        // The fresh live ID is never provided by REST.
        data = { order: posts.map(post => post.id), posts: Object.fromEntries(posts.map(post => [post.id, post])) };
      }
      else if (route.endsWith("/channels")) data = [channel];
      else if (route.includes("/channels/name/") || route === `/api/v4/channels/${channel.id}`) data = channel;
      else if (route.endsWith(`/members/${user.id}`)) data = { last_viewed_at: Date.now() };
      res.end(JSON.stringify(data));
    });
    server.on("upgrade", (request, socket) => {
      if (!allowWebSocket) {
        socket.end("HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n");
        return;
      }
      openedSockets++;
      socketConnections.add(socket);
      socket.on("close", () => socketConnections.delete(socket));
      const accept = createHash("sha1").update(String(request.headers["sec-websocket-key"]) + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
      socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + accept + "\r\n\r\n");
      writeSocketEvent(socket, { event: "hello", broadcast: { user_id: user.id } });
    });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const profile = await fs.mkdtemp(path.join(os.tmpdir(), "deck-connection-notice-"));
    const extension = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
    let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
    try {
      context = await chromium.launchPersistentContext(profile, {
        channel: "chromium", headless: true, viewport: { width: 1360, height: 520 },
        args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
      });
      const sw = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
      const welcome = await waitForInstalledOptions(context, sw);
      await sw.evaluate(({ origin, team, channel, realtime }) => chrome.storage.local.set({
        "mattermostDeck.serverUrl.v1": origin,
        "mattermostDeck.language.v1": "ja",
        "mattermostDeck.theme.v1": "mm-denim",
        "mattermostDeck.postDisplayStyle.v1": "mattermost",
        "mattermostDeck.railWidth.v1": 570,
        "mattermostDeck.pollingIntervalSeconds.v1": 15,
        "mattermostDeck.wsPat.v1": realtime ? "fixture-token" : "",
        "mattermostDeck.persistPat.v1": "true",
        "mattermostDeck.layout.v1": [{ id: "watch", type: "channelWatch", teamId: team.id, channelId: channel.id, width: 510 }],
      }), { origin, team, channel, realtime });
      const page = await context.newPage();
      await page.addInitScript(() => {
        window.addEventListener("mattermost-deck-ws-status", event => {
          document.documentElement.dataset.fixtureWebSocketStatus = (event as CustomEvent<string>).detail;
        });
      });
      await page.goto(`${origin}/work/channels/${channel.name}`);
      await page.bringToFront();
      await welcome.close();
      const read = (focusRetry = false) => sw.evaluate(async ({ origin, focusRetry }) => {
        const tab = (await chrome.tabs.query({})).find(tab => tab.url?.startsWith(origin + "/work/"));
        if (tab?.id === undefined) return null;
        const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, args: [focusRetry], func: focusRetry => {
          const host = document.getElementById("mattermost-deck-root");
          const root = host && chrome.dom.openOrClosedShadowRoot(host);
          const notice = root?.querySelector(".deck-connection-notice");
          const header = root?.querySelector(".deck-topbar");
          const shell = root?.querySelector(".deck-shell");
          const timeline = root?.querySelector(".deck-list-viewport");
          const retry = notice?.querySelector<HTMLButtonElement>(".deck-connection-notice-retry");
          if (focusRetry) retry?.focus();
          const visiblePosts = timeline ? Array.from(timeline.querySelectorAll(".deck-card--post")).filter(card => {
            const viewport = timeline.getBoundingClientRect();
            const row = card.getBoundingClientRect();
            return viewport.top < row.bottom && row.top < viewport.bottom && row.height > 0;
          }).length : 0;
          if (!notice || !header || !shell) return null;
          return {
            status: notice.getAttribute("data-status"), role: notice.querySelector(".deck-connection-notice-copy")?.getAttribute("role"),
            retry: retry ? { label: retry.textContent, disabled: retry.disabled, focused: root!.activeElement === retry } : null,
            badge: header.querySelector(".deck-status-badge")?.className,
            count: root!.querySelectorAll(".deck-connection-notice[data-status]").length,
            text: notice.textContent,
            headerGap: notice.getBoundingClientRect().top - header.getBoundingClientRect().bottom,
            box: shell.getBoundingClientRect().toJSON(),
            visiblePosts,
            posts: root!.querySelector(".deck-post-list")?.textContent,
            postIds: Array.from(timeline?.querySelectorAll<HTMLElement>("[data-deck-post-id]") ?? [], row => row.dataset.deckPostId),
          };
        } });
        return result ?? null;
      }, { origin, focusRetry });
      await expect.poll(read).toMatchObject({ count: 0, posts: expect.stringContaining(post.message) });
      const retryWithKeyboard = async () => {
        expect((await read(true))?.retry).toMatchObject({ label: "再接続", disabled: false, focused: true });
        await page.keyboard.press("Enter");
      };

      if (realtime) {
        await expect.poll(() => openedSockets).toBe(1);
        await expect(page.locator("html")).toHaveAttribute("data-fixture-web-socket-status", "connected");
        allowWebSocket = false;
        for (const socket of socketConnections) socket.destroy();
        await expect.poll(read).toMatchObject({ count: 1, status: "realtime-reconnecting", badge: expect.stringContaining("deck-status-badge--pending"), posts: expect.stringContaining(post.message) });
        // Publish a missed post in the REST timeline while the socket is down.
        // The extension's intentional refresh on reconnect should catch it up.
        posts.unshift(missed);
        allowWebSocket = true;
        await retryWithKeyboard();
        await expect.poll(() => openedSockets).toBeGreaterThan(1);
        await expect(page.locator("html")).toHaveAttribute("data-fixture-web-socket-status", "connected");
        await expect.poll(read, { timeout: 12_000 }).toMatchObject({
          count: 0, posts: expect.stringContaining(post.message), postIds: expect.arrayContaining([missed.id]),
        });
        await expect.poll(() => catchUpResponses).toBeGreaterThan(0);

        // Only the new socket, not any REST response, can deliver this ID.
        expect((await read())?.postIds).not.toContain(live.id);
        expect(socketConnections.size).toBe(1);
        for (const socket of socketConnections) writeSocketEvent(socket, { event: "posted",
          data: { post: JSON.stringify(live), team_id: team.id, channel_type: channel.type },
          broadcast: { channel_id: channel.id } });
        await expect.poll(async () => (await read())?.postIds).toContain(live.id);
        console.log("Deck WS: retained old IDs during outage, caught up with REST, then received a fresh socket-only ID");
      }

      await context.setOffline(true);
      await expect.poll(read).toMatchObject({ count: 1, status: "offline", role: "status", headerGap: 0,
        text: expect.stringContaining("オフラインのため、投稿を更新できません。"), retry: { label: "再接続", disabled: true },
        badge: expect.stringContaining("deck-status-badge--error"), posts: expect.stringContaining(post.message) });
      await expect.poll(async () => (await read())?.visiblePosts).toBeGreaterThan(0);
      const { box } = (await read())!;
      const screenshot = await page.screenshot({ path: info.outputPath("deck-offline.png"),
        clip: { x: Math.max(0, Math.ceil(box.x)), y: Math.ceil(box.y), width: Math.floor(Math.min(box.width, 1360 - box.x) - 1), height: 510 } });
      await info.attach("オフライン表示", { body: screenshot, contentType: "image/png" });

      accountGate = new Promise<void>(resolve => { releaseAccount = resolve; });
      rejectAccount = true;
      await context.setOffline(false);
      await expect.poll(read).toMatchObject({ count: 1, status: "reconnecting",
        retry: { disabled: true }, badge: expect.stringContaining("deck-status-badge--pending"), posts: expect.stringContaining(post.message) });
      releaseAccount!();
      await expect.poll(read).toMatchObject({ count: 1, status: "unreachable", posts: expect.stringContaining(post.message) });

      rejectAccount = false;
      accountGate = new Promise<void>(resolve => { releaseAccount = resolve; });
      const beforeManualRetry = accountReads;
      await retryWithKeyboard();
      await expect.poll(read).toMatchObject({ count: 1, status: "reconnecting", retry: { disabled: true }, posts: expect.stringContaining(post.message) });
      await expect.poll(() => accountReads).toBe(beforeManualRetry + 1);
      await page.keyboard.press("Enter");
      expect(accountReads).toBe(beforeManualRetry + 1);
      if (clockBackwards) {
        // Change only Date.now() in this synthetic tab's extension world.
        // The browser's timers and the native host clock keep advancing.
        const adjustment = await sw.evaluate(async origin => {
          const tab = (await chrome.tabs.query({})).find(tab => tab.url?.startsWith(origin + "/work/"));
          if (tab?.id === undefined) throw new Error("Missing synthetic fixture tab");
          const [{ result }] = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            func: () => {
              const original = Date.now.bind(Date);
              Date.now = () => original() - 25_000;
              return original() - Date.now();
            },
          });
          return result;
        }, origin);
        expect(adjustment).toBeGreaterThanOrEqual(24_999);
      }
      releaseAccount!();
      await expect.poll(read).toMatchObject({ count: 0, retry: null, posts: expect.stringContaining(post.message) });

      await context.setOffline(true);
      await expect.poll(read).toMatchObject({ count: 1, status: "offline" });
      await context.setOffline(false);
      await expect.poll(read).toMatchObject({ count: 0, posts: expect.stringContaining(post.message) });
    } finally {
      releaseAccount?.();
      await context?.close();
      for (const socket of socketConnections) socket.destroy();
      await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
      await fs.rm(profile, { recursive: true, force: true });
    }
  });
}
