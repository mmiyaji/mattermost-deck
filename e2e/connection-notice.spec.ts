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
    const yui = { id: "y".repeat(26), username: "yui", first_name: "Yui" };
    const ken = { id: "k".repeat(26), username: "ken", first_name: "Ken" };
    const team = { id: "t".repeat(26), name: "work", display_name: "Header QA" };
    const channel = { id: "c".repeat(26), team_id: team.id, name: "town-square", display_name: "Town Square", type: "O" };
    const post = { user_id: user.id, channel_id: channel.id, id: "p".repeat(26), message: "次のリリースの確認ポイントをまとめました。", create_at: Date.now() };
    const posts = [post, ...["表示と操作を一通り確認しました。", "検索結果も確認できました。", "テスト用の投稿です。"].map((message, index) =>
      ({ ...post, id: "p".repeat(25) + index, message, create_at: post.create_at - (index + 1) * 300_000 }))];
    const joinPost = { ...post, id: "j".repeat(26), user_id: yui.id, type: "system_join_channel", message: "Yui Ito がチャンネルに参加しました。", create_at: post.create_at - 5 * 60_000 };
    const leavePost = { ...post, id: "q".repeat(26), user_id: ken.id, type: "system_leave_channel", message: "Ken Mori がチャンネルから退出しました。", create_at: post.create_at - 6 * 60_000 };
    posts.push(joinPost, leavePost);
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
      const imageUser = [user, yui, ken].find(candidate => route === "/api/v4/users/" + candidate.id + "/image");
      if (imageUser) {
        res.setHeader("content-type", "image/svg+xml");
        res.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="20" fill="#29558a"/><text x="20" y="26" fill="white" text-anchor="middle" font-size="19" font-family="sans-serif">' + imageUser.first_name[0] + '</text></svg>');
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
      else if (route === "/api/v4/users/ids") data = [user, yui, ken];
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
        "mattermostDeck.railWidth.v1": 830,
        "mattermostDeck.pollingIntervalSeconds.v1": 15,
        "mattermostDeck.wsPat.v1": realtime ? "fixture-token" : "",
        "mattermostDeck.persistPat.v1": "true",
        "mattermostDeck.layout.v1": [
          { id: "watch", type: "channelWatch", teamId: team.id, channelId: channel.id, width: 340 },
          { id: "diagnostics", type: "diagnostics", width: 300 },
        ],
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
      const read = (focusRetry: false | "header" | "diagnostics" = false) => sw.evaluate(async ({ origin, focusRetry }) => {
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
          const diagnosticPane = root?.querySelector(".deck-column--diagnostics");
          const diagnosticStatus = diagnosticPane?.querySelector(".deck-diagnostics-status");
          const diagnosticRetry = diagnosticStatus?.querySelector<HTMLButtonElement>(".deck-diagnostics-status-retry");
          const diagnosticSuccess = diagnosticStatus?.querySelector<HTMLTimeElement>("[data-diagnostics-post-success]");
          if (focusRetry) (focusRetry === "diagnostics" ? diagnosticRetry : retry)?.focus();
          const visiblePosts = timeline ? Array.from(timeline.querySelectorAll(".deck-card--post")).filter(card => {
            const viewport = timeline.getBoundingClientRect();
            const row = card.getBoundingClientRect();
            return viewport.top < row.bottom && row.top < viewport.bottom && row.height > 0;
          }).length : 0;
          if (!notice || !header || !shell) return null;
          return {
            status: notice.getAttribute("data-status"), role: notice.querySelector(".deck-connection-notice-copy")?.getAttribute("role"),
            retry: retry ? { label: retry.textContent, disabled: retry.disabled, focused: root!.activeElement === retry } : null,
            diagnostic: diagnosticStatus ? {
              notice: diagnosticStatus.getAttribute("data-connection-notice"),
              state: diagnosticStatus.getAttribute("data-state"),
              text: diagnosticStatus.querySelector("[role=status]")?.textContent,
              lastSuccess: diagnosticSuccess?.dateTime ?? null,
              retry: diagnosticRetry ? { disabled: diagnosticRetry.disabled, focused: root!.activeElement === diagnosticRetry } : null,
              recent: diagnosticPane?.querySelector("[data-diagnostics-recent-failure]")?.textContent ?? null,
              box: diagnosticPane?.getBoundingClientRect().toJSON(),
            } : null,
            badge: header.querySelector(".deck-status-badge")?.className,
            count: root!.querySelectorAll(".deck-connection-notice[data-status]").length,
            text: notice.textContent,
            headerGap: notice.getBoundingClientRect().top - header.getBoundingClientRect().bottom,
            box: shell.getBoundingClientRect().toJSON(),
            watchBox: root?.querySelector('[data-pane-id="watch"] .deck-column')?.getBoundingClientRect().toJSON(),
            visiblePosts,
            posts: root!.querySelector(".deck-post-list")?.textContent,
            postIds: Array.from(timeline?.querySelectorAll<HTMLElement>("[data-deck-post-id]") ?? [], row => row.dataset.deckPostId),
            systemRows: Array.from(timeline?.querySelectorAll<HTMLElement>("[data-deck-join-leave-notice]") ?? [], row => {
              const label = row.querySelector(".deck-card-author-label, .deck-post-compact-author");
              const badge = row.querySelector(".deck-card-avatar--system");
              const icon = badge?.querySelector("svg");
              const labelBox = label?.getBoundingClientRect();
              const badgeBox = badge?.getBoundingClientRect();
              const authorAvatar = timeline?.querySelector(".deck-card-avatar:not(.deck-card-avatar--system)");
              const authorAvatarBox = authorAvatar?.getBoundingClientRect();
              const authorBox = authorAvatar?.parentElement?.querySelector(".deck-card-author-label")?.getBoundingClientRect();
              return {
                id: row.dataset.deckPostId,
                label: label?.textContent,
                userAvatar: !!row.querySelector("img.deck-card-avatar"),
                grouped: !!row.querySelector(".deck-card--post-grouped"),
                plainInfoIcon: badge?.getAttribute("aria-hidden") === "true" && !!icon?.querySelector("circle") && !icon?.querySelector("image,use"),
                badgeSize: Math.round(badgeBox?.width ?? 0),
                badgeGrowth: badgeBox && authorAvatarBox ? Math.round(badgeBox.width - authorAvatarBox.width) : null,
                badgeCenterShift: badgeBox && authorAvatarBox
                  ? (badgeBox.left + badgeBox.right - authorAvatarBox.left - authorAvatarBox.right) / 2 : null,
                badgeGap: labelBox && badgeBox ? Math.round(labelBox.left - badgeBox.right) : 0,
                bylineShift: labelBox && authorBox ? Math.round(labelBox.left - authorBox.left) : null,
              };
            }),
          };
        } });
        return result ?? null;
      }, { origin, focusRetry });
      await expect.poll(read).toMatchObject({ count: 0, posts: expect.stringContaining(post.message),
        diagnostic: { notice: null, lastSuccess: expect.stringMatching(/^\d{4}-.*Z$/) } });
      const captureDiagnostic = async (name: string) => {
        const box = (await read())?.diagnostic?.box;
        if (!box) throw new Error("Missing diagnostics pane");
        const x = Math.max(0, Math.ceil(box.x));
        const y = Math.max(0, Math.ceil(box.y));
        const clip = { x, y, width: Math.floor(Math.min(box.width - 2, 1360 - x)), height: Math.floor(Math.min(365, box.height - 2, 520 - y)) };
        expect(clip.width, "diagnostics preview must not clip the pane").toBeGreaterThanOrEqual(Math.floor(box.width - 3));
        const file = info.outputPath(name);
        await page.screenshot({ path: file, clip });
        await info.attach(name, { path: file, contentType: "image/png" });
      };
      await expect.poll(read).toMatchObject({
        posts: expect.stringContaining(joinPost.message),
        postIds: expect.arrayContaining([joinPost.id, leavePost.id]),
        systemRows: [joinPost, leavePost].map(post => ({ id: post.id, label: "システム", userAvatar: false, grouped: false,
          plainInfoIcon: true, badgeGrowth: 3, badgeGap: 5, badgeCenterShift: 0, bylineShift: 0 })).reverse(),
      });
      expect((await read())?.posts).toContain(leavePost.message);
      if (!realtime && !clockBackwards) {
        const box = (await read())?.watchBox;
        if (!box) throw new Error("Missing channel watch pane");
        const x = Math.ceil(box.x), y = Math.ceil(box.y);
        const file = info.outputPath("Deck-チャンネル監視-入退室.png");
        await page.screenshot({ path: file, clip: { x, y, width: Math.floor(box.width - 2), height: Math.floor(Math.min(box.height - 2, 520 - y)) } });
        await info.attach("joined-and-left", { path: file, contentType: "image/png" });
      }
      const retryWithKeyboard = async () => {
        expect((await read("header"))?.retry).toMatchObject({ label: "再接続", disabled: false, focused: true });
        await page.keyboard.press("Enter");
      };

      if (realtime) {
        await expect.poll(() => openedSockets).toBe(1);
        await expect(page.locator("html")).toHaveAttribute("data-fixture-web-socket-status", "connected");
        allowWebSocket = false;
        for (const socket of socketConnections) socket.destroy();
        await expect.poll(read).toMatchObject({ count: 1, status: "realtime-reconnecting", badge: expect.stringContaining("deck-status-badge--pending"), posts: expect.stringContaining(post.message) });
        await expect.poll(read).toMatchObject({ diagnostic: { notice: "realtime-reconnecting", state: "degraded",
          text: expect.stringContaining("定期更新がオンのペイン"), retry: { disabled: false } } });
        await captureDiagnostic("Deck-診断-WebSocket再接続.png");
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

      const previouslySucceeded = (await read())?.diagnostic?.lastSuccess;
      expect(previouslySucceeded).toMatch(/^\d{4}-.*Z$/);
      await context.setOffline(true);
      await expect.poll(read).toMatchObject({ count: 1, status: "offline", role: "status", headerGap: 0,
        diagnostic: { notice: "offline", state: "error", lastSuccess: previouslySucceeded, retry: { disabled: true } },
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
      await expect.poll(read).toMatchObject({ count: 1, status: "unreachable", posts: expect.stringContaining(post.message),
        diagnostic: { notice: "unreachable", state: "error", lastSuccess: previouslySucceeded,
          recent: expect.stringContaining("HTTP 503"), retry: { disabled: false } } });
      if (!realtime && !clockBackwards) await captureDiagnostic("Deck-診断-サーバーに接続できない.png");

      rejectAccount = false;
      accountGate = new Promise<void>(resolve => { releaseAccount = resolve; });
      const beforeManualRetry = accountReads;
      expect((await read("diagnostics"))?.diagnostic?.retry).toMatchObject({ focused: true, disabled: false });
      await page.keyboard.press("Enter");
      await expect.poll(read).toMatchObject({ count: 1, status: "reconnecting", retry: { disabled: true }, posts: expect.stringContaining(post.message),
        diagnostic: { notice: "reconnecting", state: "pending", retry: { disabled: true } } });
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
      await expect.poll(read).toMatchObject({ count: 0, retry: null, posts: expect.stringContaining(post.message),
        diagnostic: { notice: null, retry: null } });

      await context.setOffline(true);
      await expect.poll(read).toMatchObject({ count: 1, status: "offline" });
      await context.setOffline(false);
      await expect.poll(read).toMatchObject({ count: 0, posts: expect.stringContaining(post.message) });
      if (!realtime && !clockBackwards) {
        await sw.evaluate(() => chrome.storage.local.set({ "mattermostDeck.postDisplayStyle.v1": "standard" }));
        await expect.poll(read).toMatchObject({ systemRows: expect.arrayContaining([joinPost, leavePost].map(post => expect.objectContaining({
          id: post.id, userAvatar: false, grouped: false, plainInfoIcon: true, badgeSize: 20, badgeGap: 8,
        }))) });
        await sw.evaluate(() => chrome.storage.local.set({ "mattermostDeck.postDisplayStyle.v1": "compact" }));
        await expect.poll(read).toMatchObject({ systemRows: [joinPost, leavePost].map(post => ({ id: post.id, label: "システム:", userAvatar: false, grouped: false, plainInfoIcon: false, badgeSize: 0 })) });
      }
    } finally {
      releaseAccount?.();
      await context?.close();
      for (const socket of socketConnections) socket.destroy();
      await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
      await fs.rm(profile, { recursive: true, force: true });
    }
  });
}
