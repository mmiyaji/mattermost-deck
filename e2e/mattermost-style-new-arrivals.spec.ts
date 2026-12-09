import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

const scenarios = [
  { pane: "channelWatch", via: "poll", behavior: "at-bottom", width: 400 },
  { pane: "channelWatch", via: "poll", behavior: "read-history", width: 320 },
  { pane: "channelWatch", via: "websocket", behavior: "at-bottom", width: 320 },
  { pane: "dmWatch", via: "websocket", behavior: "read-history", width: 400 },
  { pane: "dmWatch", via: "poll", behavior: "always-follow", width: 320 },
  { pane: "mentions", via: "websocket", behavior: "at-bottom", width: 400 },
  { pane: "channelWatch", via: "websocket", behavior: "at-bottom", width: 200 },
  { pane: "dmWatch", via: "websocket", behavior: "at-bottom", width: 240 },
] as const;

for (const { pane, via, behavior, width } of scenarios) {
  test([pane, via, behavior, width + " px", "new text, link and attachments in Mattermost-style"].join(" / "), async ({}, info) => {
    const user = { id: "u".repeat(26), username: "tester", notify_props: { mention_keys: "tester", channel: "true" } };
    const author = { id: "a".repeat(26), username: "author" };
    const team = { id: "t".repeat(26), name: "testteam", display_name: "Test workspace" };
    const channel = { id: "c".repeat(26), team_id: team.id, name: "town-square", display_name: "Town Square", type: "O" };
    const target = pane === "dmWatch" ? { ...channel, id: "d".repeat(26), team_id: "",
      name: [author.id, user.id].sort().join("__"), display_name: "", type: "D" } : channel;
    const image = { id: "f".repeat(26), name: "new-picture.svg", mime_type: "image/svg+xml", extension: "svg", size: 120, has_preview_image: true };
    const narrow = width <= 240;
    const documentFile = { id: "g".repeat(26), name: narrow ? "project-notes-and-attachment-".repeat(5) + ".pdf" : "new-notes.pdf",
      mime_type: "application/pdf", extension: "pdf", size: 456 };
    const longUrl = "https://example.invalid/docs/" + "a".repeat(130);
    const namedUrl = "https://example.invalid/reference";
    const now = Date.now() - 60_000;
    const makePost = (i: number, message: string, file_ids?: string[]) => ({
      id: "p" + String(i).padStart(25, "0"), channel_id: target.id, user_id: author.id,
      create_at: now + i * 1000, update_at: now + i * 1000,
      message: (pane === "mentions" ? "@tester " : "") + message,
      ...(file_ids ? { file_ids } : {}),
    });
    const history = Array.from({ length: 42 }, (_, i) => makePost(i, "Earlier message " + i + (i % 3 === 1 ? "\nA second line for variable row heights." : ""))).reverse();
    const received = [
      makePost(42, "New plain text"),
      makePost(43, "New link: [Reference](" + namedUrl + ")\n" + longUrl),
      makePost(44, "New link and attachments: " + namedUrl +
        (narrow ? " A long message about the current project.".repeat(24) + " UNABRIDGED_TAIL" : ""), [image.id, documentFile.id]),
    ];
    const latest = received.at(-1)!;
    let posts = history;
    let published = false;
    let newPollResponse = false;
    let attachmentRequested = false;
    let imageRequested = false;
    let releaseFiles = () => {};
    let releaseImage = () => {};
    const filesReady = new Promise<void>(resolve => { releaseFiles = resolve; });
    const imageReady = new Promise<void>(resolve => { releaseImage = resolve; });
    const server = createServer(async (req, res) => {
      const url = new URL(req.url ?? "/", "http://localhost");
      const p = url.pathname.replace(/^\/api\/v4/, "");
      if (!url.pathname.startsWith("/api/v4/")) {
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.end('<!doctype html><html lang="en"><body class="app__body"><main id="root" class="app__content"><h1 class="channel-header">Synthetic Mattermost workspace</h1></main></body></html>');
        return;
      }
      let data: unknown = [];
      if (p === "/users/me") data = user;
      else if (p === "/users/ids") data = [user, author];
      else if (p === "/users/me/teams") data = [team];
      else if (p === "/system/ping") data = { status: "OK" };
      else if (p.startsWith("/config/client")) data = { CollapsedThreads: "disabled" };
      else if (p.endsWith("/unread")) data = [{ team_id: team.id, msg_count: posts.length, mention_count: posts.length }];
      else if (p.includes("/threads")) data = { total: 0, threads: [] };
      else if (p.endsWith("/channels/members")) data = [{ user_id: user.id, channel_id: target.id, last_viewed_at: 0, mention_count: posts.length }];
      else if (p.endsWith("/members/" + user.id)) data = { user_id: user.id, channel_id: target.id, last_viewed_at: 0, mention_count: posts.length };
      else if (p === "/posts/" + latest.id + "/files/info") {
        attachmentRequested = true;
        await filesReady;
        data = [image, documentFile];
      } else if (p === "/files/" + image.id + "/preview" || p === "/files/" + image.id) {
        imageRequested = true;
        await imageReady;
        res.setHeader("Content-Type", "image/svg+xml");
        res.end('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="60"><rect width="80" height="60" fill="#198d99"/></svg>');
        return;
      } else if (p === "/channels/" + target.id + "/posts" || p.endsWith("/posts/search")) {
        const rows = Number(url.searchParams.get("page") ?? 0) > 0 ? [] : posts;
        newPollResponse ||= published && rows.some(post => post.id === latest.id);
        data = { order: rows.map(post => post.id), posts: Object.fromEntries(rows.map(post => [post.id, post])) };
      } else if (p === "/channels/" + target.id) data = target;
      else if (p.endsWith("/channels/name/town-square") || p === "/channels/" + channel.id) data = channel;
      else if (p.endsWith("/channels/ids") || p.endsWith("/channels")) data = [target];
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(data));
    });

    // Isolated-world Mattermost sockets do not go through Playwright's routeWebSocket.
    const { wsServer: WebSocketServer } = createRequire(import.meta.url)("playwright-core/lib/utilsBundle");
    const sockets = via === "websocket" ? new WebSocketServer({ server, path: "/api/v4/websocket" }) : null;
    let sendPosted: ((post: ReturnType<typeof makePost>) => void) | undefined;
    sockets?.on("connection", (ws: any) => {
      ws.on("message", (raw: Buffer) => {
        const message = JSON.parse(String(raw));
        ws.send(JSON.stringify({ status: "OK", seq_reply: message.seq }));
        if (message.action === "authentication_challenge") {
          ws.send(JSON.stringify({ event: "hello", broadcast: { user_id: user.id } }));
          sendPosted = post => ws.send(JSON.stringify({ event: "posted",
            data: { post: JSON.stringify(post), channel_type: target.type, team_id: target.team_id, mentions: JSON.stringify([user.id]) },
            broadcast: { channel_id: target.id } }));
        }
      });
    });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
    const profile = await fs.mkdtemp(path.join(os.tmpdir(), "deck-incoming-edge-"));
    const extension = path.resolve("dist");
    let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
    try {
      context = await chromium.launchPersistentContext(profile, { channel: "chromium", headless: true,
        // Exercise actual scrollbar layout for the narrow-pane regressions.
        ignoreDefaultArgs: narrow ? ["--hide-scrollbars"] : undefined,
        viewport: { width: 1500, height: 800 }, args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension] });
      const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
      const options = await waitForInstalledOptions(context, worker);
      await worker.evaluate(({origin, team, target, via, pane, behavior, width, narrow}) => chrome.storage.local.set({
        "mattermostDeck.serverUrl.v1": origin,
        "mattermostDeck.language.v1": "en",
        "mattermostDeck.postDisplayStyle.v1": "mattermost",
        "mattermostDeck.pollingIntervalSeconds.v1": via === "poll" ? "15" : "300",
        ...(narrow ? { "mattermostDeck.fontScalePercent.v1": width === 200 ? "140" : "120" } : {}),
        ...(via === "websocket" ? { "mattermostDeck.wsPat.v1": "fixture-pat", "mattermostDeck.persistPat.v1": "true" } : {}),
        ...(behavior === "always-follow" ? { "mattermostDeck.alwaysFollowNewPosts.v1": "true" } : {}),
        "mattermostDeck.layout.v1": [pane === "mentions" ? { id: "watch", type: pane, width } :
          { id: "watch", type: pane, teamId: team.id, channelId: target.id, width }],
      }), {origin, team, target, via, pane, behavior, width, narrow});
      const page = await context.newPage();
      await page.goto(origin + "/testteam/channels/town-square");
      await options.close();
      const read = (anchorId = "") => worker.evaluate(async ({ origin, latestId, anchorId }) => {
        const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
        if (tab?.id === undefined) return null;
        const [{ result }] = await chrome.scripting.executeScript({ target: {tabId: tab.id}, args: [latestId, anchorId], func: (latestId, anchorId) => {
          const host = document.getElementById("mattermost-deck-root");
          const root = host && chrome.dom.openOrClosedShadowRoot(host);
          const list = root?.querySelector<HTMLElement>('[data-pane-id="watch"] .deck-list-viewport');
          if (!list) return null;
          const box = list.getBoundingClientRect();
          const rows = Array.from(list.querySelectorAll<HTMLElement>("[data-deck-post-id]"));
          const anchor = rows.find(el => {
            if (anchorId) return el.dataset.deckPostId === anchorId;
            const rect = el.getBoundingClientRect();
            return rect.top >= box.top + 32 && rect.bottom <= box.bottom - 32;
          });
          const last = rows.at(-1);
          const newest = last?.dataset.deckPostId === latestId ? last : undefined;
          const thumb = newest?.querySelector<HTMLImageElement>(".deck-file-thumb");
          const files = newest?.querySelector(".deck-post-files");
          const filesRect = files?.getBoundingClientRect();
          const fileCard = files?.querySelector(".deck-file-card")?.getBoundingClientRect();
          const imageCard = files?.querySelector(".deck-file-thumb-wrap")?.getBoundingClientRect();
          const fileName = files?.querySelector<HTMLElement>(".deck-file-name");
          const paneRect = list.closest<HTMLElement>(".deck-column")?.getBoundingClientRect();
          const jump = list.parentElement?.querySelector<HTMLButtonElement>(".deck-new-posts-button");
          const jumpRect = jump?.getBoundingClientRect();
          return {
            gap: Math.abs(list.scrollHeight - list.clientHeight - list.scrollTop),
            horizontalOverflow: list.scrollWidth - list.clientWidth,
            scrollbarWidth: list.offsetWidth - list.clientWidth,
            paneRect: paneRect && { x: paneRect.x, y: paneRect.y, width: paneRect.width, height: paneRect.height },
            attachmentsOverflow: fileCard && imageCard && filesRect ? Math.max(fileCard.right, imageCard.right) - filesRect.right : null,
            fileNameShortened: !!fileName && fileName.scrollWidth > fileName.clientWidth,
            excerpt: newest?.querySelector("p")?.textContent,
            ids: rows.map(row => row.dataset.deckPostId),
            lastHeight: last?.getBoundingClientRect().height,
            lastClip: last ? Math.max(0, last.getBoundingClientRect().bottom - box.bottom) : null,
            anchor: anchor ? { id: anchor.dataset.deckPostId!, y: anchor.getBoundingClientRect().top - box.top } : null,
            pdf: newest?.querySelector(".deck-file-name")?.textContent,
            loaded: Boolean(thumb?.complete && thumb.naturalWidth),
            links: Array.from(list.querySelectorAll<HTMLAnchorElement>(".deck-card--post a[href]")).map(a => a.getAttribute("href")),
            jump: jumpRect && { x: jumpRect.left + jumpRect.width / 2, y: jumpRect.top + jumpRect.height / 2 },
            count: Number(jump?.dataset.newPostCount ?? 0),
            x: box.left + box.width / 2, y: box.top + box.height / 2,
          };
        }});
        return result;
      }, { origin, latestId: latest.id, anchorId });

      await expect.poll(async () => (await read())?.ids?.at(-1), { timeout: 12_000 }).toBe(history[0].id);
      if (via === "websocket") await expect.poll(() => Boolean(sendPosted)).toBe(true);
      await expect.poll(async () => (await read())?.gap ?? Infinity).toBeLessThan(1.1);
      if (behavior !== "at-bottom") {
        const point = (await read())!;
        await page.mouse.move(point.x, point.y);
        await page.mouse.wheel(0, -550);
        await expect.poll(async () => (await read())?.gap ?? 0).toBeGreaterThan(300);
      }
      const before = (await read())!;
      // Publish only after proving the timeline opened with older messages and
      // the reading position was deliberately set. Never reload the test page.
      if (via === "poll") posts = [...received].reverse().concat(history);
      published = true;
      if (via === "websocket") received.forEach(p => sendPosted!(p));

      if (behavior === "read-history") {
        await expect.poll(async () => (await read())?.count, { timeout: 23_000 }).toBe(3);
        expect(before.anchor).not.toBeNull();
        await expect.poll(async () => {
          const anchor = (await read(before.anchor!.id))?.anchor;
          return anchor ? Math.abs(before.anchor!.y - anchor.y) : Infinity;
        }).toBeLessThan(5);
        expect((await read())!.gap).toBeGreaterThan(300);
        const button = (await read())!.jump!;
        await page.mouse.click(button.x, button.y);
      }

      await expect.poll(async () => (await read())?.ids?.at(-1), { timeout: 23_000 }).toBe(latest.id);
      await expect.poll(async () => (await read())?.gap ?? Infinity).toBeLessThan(1.1);
      const withoutFiles = (await read())!;
      expect(withoutFiles.ids.filter(id => received.some(post => post.id === id))).toEqual(received.map(post => post.id));
      expect(withoutFiles.links).toEqual(expect.arrayContaining([namedUrl, longUrl]));
      expect(withoutFiles.count).toBe(0);
      expect(withoutFiles.loaded).toBe(false);
      if (narrow) {
        expect(withoutFiles.paneRect?.width).toBeCloseTo(width, 0);
        expect(withoutFiles.horizontalOverflow).toBe(0);
        expect(withoutFiles.excerpt).toMatch(/\.\.\.$/);
        expect(withoutFiles.excerpt).not.toContain("UNABRIDGED_TAIL");
      }
      await expect.poll(() => attachmentRequested).toBe(true);
      releaseFiles();
      await expect.poll(async () => (await read())?.pdf).toBe(documentFile.name);
      await expect.poll(async () => (await read())?.lastHeight ?? 0).toBeGreaterThan((withoutFiles.lastHeight ?? 0) + 50);
      await expect.poll(() => imageRequested).toBe(true);
      expect((await read())?.loaded).toBe(false);
      releaseImage();
      await expect.poll(async () => (await read())?.loaded).toBe(true);
      await expect.poll(async () => (await read())?.gap ?? Infinity).toBeLessThan(1.1);
      const final = (await read())!;
      expect(final.lastClip ?? Infinity).toBeLessThan(1.1);
      expect(final.count).toBe(0);
      expect(newPollResponse).toBe(via === "poll");
      await page.screenshot({ path: info.outputPath("new-post-with-links-and-attachments.png"), clip: narrow ? final.paneRect : undefined });
      if (narrow) {
        console.log(JSON.stringify({ width, verticalBottomGap: final.gap, scrollbarWidth: final.scrollbarWidth,
          horizontalOverflow: final.horizontalOverflow, attachmentsOverflow: final.attachmentsOverflow }));
        expect(final.attachmentsOverflow ?? Infinity).toBeLessThan(1);
        expect(final.horizontalOverflow).toBe(0);
        expect(final.fileNameShortened).toBe(true);
        // The native scrollbar can show a down-arrow below its thumb even at
        // the real bottom. A further real wheel movement must have no room.
        await page.mouse.move(final.x, final.y);
        await page.mouse.wheel(0, 600);
        await expect.poll(async () => (await read())?.gap ?? Infinity).toBeLessThan(1.1);
        expect((await read())?.lastClip ?? Infinity).toBeLessThan(1.1);
      }
    } finally {
      releaseFiles();
      releaseImage();
      await context?.close();
      sockets?.close();
      await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
      await fs.rm(profile, { recursive: true, force: true });
    }
  });
}
