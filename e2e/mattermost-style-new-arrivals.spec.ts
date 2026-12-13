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
  { pane: "channelWatch", via: "websocket", behavior: "read-history", width: 200, images: 3 },
  { pane: "dmWatch", via: "websocket", behavior: "at-bottom", width: 240, images: 5 },
  { pane: "channelWatch", via: "poll", behavior: "always-follow", width: 400, images: 5 },
] as const;

for (const scenario of scenarios) {
  const { pane, via, behavior, width } = scenario;
  const imageCount = "images" in scenario ? scenario.images : 1;
  test([pane, via, behavior, width + " px", imageCount + " images", "incoming attachments in Mattermost-style"].join(" / "), async ({}, info) => {
    const user = { id: "u".repeat(26), username: "tester", notify_props: { mention_keys: "tester", channel: "true" } };
    const author = { id: "a".repeat(26), username: "author" };
    const team = { id: "t".repeat(26), name: "testteam", display_name: "Test workspace" };
    const channel = { id: "c".repeat(26), team_id: team.id, name: "town-square", display_name: "Town Square", type: "O" };
    const target = pane === "dmWatch" ? { ...channel, id: "d".repeat(26), team_id: "",
      name: [author.id, user.id].sort().join("__"), display_name: "", type: "D" } : channel;
    const images = Array.from({ length: imageCount }, (_, i) => {
      const width = i % 2 === 0 ? 120 : 55;
      const height = i % 2 === 0 ? 55 : 120;
      const color = ["#198d99", "#6c58a9", "#d57a21", "#4882bb", "#259854"][i];
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height +
        '"><rect width="100%" height="100%" fill="' + color + '"/></svg>';
      return { info: { id: "f".repeat(25) + i, name: "new-picture-" + i + ".svg", mime_type: "image/svg+xml",
        extension: "svg", size: svg.length, has_preview_image: true,
        ...(i === 0 && imageCount > 1 ? { mini_preview: Buffer.from(svg).toString("base64") } : {}) }, svg };
    });
    const narrow = width <= 240;
    const checkScrollControls = pane === "channelWatch" && via === "poll" && behavior === "at-bottom";
    const documentFile = { id: "g".repeat(26), name: narrow ? "project-notes-and-attachment-".repeat(5) + ".pdf" : "new-notes.pdf",
      mime_type: "application/pdf", extension: "pdf", size: 456 };
    const fileInfo = [...images.map(image => image.info), ...(imageCount < 5 ? [documentFile] : [])];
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
      // The initial preview is capped in visual lines. Put each link at the
      // start of its post so both remain reachable before opening long text.
      makePost(43, longUrl + "\n[Reference](" + namedUrl + ")"),
      makePost(44, namedUrl + "\nNew link and attachments." +
        (narrow ? " A long message about the current project.".repeat(24) + " UNABRIDGED_TAIL" : ""), fileInfo.map(file => file.id)),
    ];
    const latest = received.at(-1)!;
    let posts = history;
    let published = false;
    let newPollResponse = false;
    let failTailRefresh = false;
    let failedRefreshes = 0;
    let lastTailResponseAt = 0;
    let attachmentRequested = false;
    let releaseFiles = () => {};
    const filesReady = new Promise<void>(resolve => { releaseFiles = resolve; });
    const previews = new Map(images.map(({ info, svg }) => {
      let release = () => {};
      const ready = new Promise<void>(resolve => { release = resolve; });
      return [info.id, { svg, ready, release, requested: false }];
    }));
    const server = createServer(async (req, res) => {
      const url = new URL(req.url ?? "/", "http://localhost");
      const p = url.pathname.replace(/^\/api\/v4/, "");
      const preview = previews.get(p.match(/^\/files\/([^/]+)(?:\/preview)?$/)?.[1] ?? "");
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
        data = fileInfo;
      } else if (preview) {
        preview.requested = true;
        await preview.ready;
        res.setHeader("Content-Type", "image/svg+xml");
        res.end(preview.svg);
        return;
      } else if (p === "/channels/" + target.id + "/posts" || p.endsWith("/posts/search")) {
        if (failTailRefresh) {
          failedRefreshes++;
          res.writeHead(503, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ id: "test.refresh_unavailable", message: "Synthetic transient refresh failure" }));
          return;
        }
        lastTailResponseAt = performance.now();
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
      await worker.evaluate(({origin, team, target, via, pane, behavior, width, narrow, checkScrollControls}) => chrome.storage.local.set({
        "mattermostDeck.serverUrl.v1": origin,
        "mattermostDeck.language.v1": checkScrollControls ? "ja" : "en",
        "mattermostDeck.theme.v1": narrow ? "dark" : "light",
        "mattermostDeck.postFoldLines.v1": "3",
        "mattermostDeck.postDisplayStyle.v1": "mattermost",
        "mattermostDeck.pollingIntervalSeconds.v1": via === "poll" ? "15" : "300",
        ...(narrow ? { "mattermostDeck.fontScalePercent.v1": width === 200 ? "140" : "120" } : {}),
        ...(via === "websocket" ? { "mattermostDeck.wsPat.v1": "fixture-pat", "mattermostDeck.persistPat.v1": "true" } : {}),
        ...(behavior === "always-follow" ? { "mattermostDeck.alwaysFollowNewPosts.v1": "true" } : {}),
        "mattermostDeck.layout.v1": [pane === "mentions" ? { id: "watch", type: pane, width } :
          { id: "watch", type: pane, teamId: team.id, channelId: target.id, width }],
      }), {origin, team, target, via, pane, behavior, width, narrow, checkScrollControls});
      const page = await context.newPage();
      await page.goto(origin + "/testteam/channels/town-square");
      await options.close();
      await page.bringToFront();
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
          const thumbs = Array.from(newest?.querySelectorAll<HTMLImageElement>(".deck-file-thumb") ?? []);
          const files = newest?.querySelector(".deck-post-files");
          const filesRect = files?.getBoundingClientRect();
          const cards = Array.from(files?.children ?? [], card => card.getBoundingClientRect());
          const fileName = files?.querySelector<HTMLElement>(".deck-file-name");
          const column = list.closest<HTMLElement>(".deck-column");
          const paneRect = column?.getBoundingClientRect();
          const jump = list.parentElement?.querySelector<HTMLButtonElement>(".deck-new-posts-button");
          const jumpRect = jump?.getBoundingClientRect();
          const search = column?.querySelector(".deck-pane-search-toggle")?.getBoundingClientRect();
          return {
            gap: Math.abs(list.scrollHeight - list.clientHeight - list.scrollTop),
            scrollable: list.scrollHeight - list.clientHeight > 1,
            horizontalOverflow: list.scrollWidth - list.clientWidth,
            scrollbarWidth: list.offsetWidth - list.clientWidth,
            paneRect: paneRect && { x: paneRect.x, y: paneRect.y, width: paneRect.width, height: paneRect.height },
            attachmentsOverflow: cards.length && filesRect ? Math.max(...cards.map(card => card.right)) - filesRect.right : null,
            attachmentRows: new Set(cards.map(card => Math.round(card.top))).size,
            thumbnailNames: thumbs.map(thumb => thumb.alt),
            fileNameShortened: !!fileName && fileName.scrollWidth > fileName.clientWidth,
            excerpt: newest?.querySelector(".deck-post-disclosure-content")?.textContent,
            excerptClipped: Boolean(newest?.querySelector("[data-deck-preview-clipped]")),
            disclosure: newest?.querySelector(".deck-post-disclosure-toggle")?.getAttribute("aria-label"),
            disclosureExpanded: newest?.querySelector(".deck-post-disclosure-toggle")?.getAttribute("aria-expanded"),
            ids: rows.map(row => row.dataset.deckPostId),
            lastHeight: last?.getBoundingClientRect().height,
            lastClip: last ? Math.max(0, last.getBoundingClientRect().bottom - box.bottom) : null,
            lastEndDistance: last ? Math.abs(box.bottom - last.getBoundingClientRect().bottom) : null,
            anchor: anchor ? { id: anchor.dataset.deckPostId!, y: anchor.getBoundingClientRect().top - box.top } : null,
            pdf: newest?.querySelector(".deck-file-name")?.textContent,
            loadedPreviews: thumbs.filter(thumb => thumb.complete && thumb.naturalWidth && thumb.currentSrc.includes("/api/v4/files/")).map(thumb => thumb.alt),
            links: Array.from(list.querySelectorAll<HTMLAnchorElement>(".deck-card--post a[href]")).map(a => a.getAttribute("href")),
            jump: jumpRect && { x: jumpRect.left + jumpRect.width / 2, y: jumpRect.top + jumpRect.height / 2 },
            count: Number(jump?.dataset.newPostCount ?? 0),
            idleMarker: Boolean(root?.querySelector(".deck-latest-edge")),
            jumpLabel: jump?.getAttribute("aria-label"),
            refreshing: column?.querySelector('[data-pane-control="refresh"]')?.hasAttribute("disabled"),
            periodic: column?.querySelector('[data-pane-control="pause"]')?.getAttribute("aria-checked"),
            splitLayout: Boolean(column?.closest(".deck-columns--two-rows")),
            style: list.closest(".deck-shell")?.getAttribute("data-post-style"),
            search: search && { x: search.left + search.width / 2, y: search.top + search.height / 2 },
            activeSearch: column?.querySelector<HTMLInputElement>(".deck-pane-search input")?.value,
            x: box.left + box.width / 2, y: box.top + box.height / 2,
          };
        }});
        return result;
      }, { origin, latestId: latest.id, anchorId });

      await expect.poll(async () => (await read())?.ids?.at(-1), { timeout: 12_000 }).toBe(history[0].id);
      if (via === "websocket") await expect.poll(() => Boolean(sendPosted)).toBe(true);
      await expect.poll(async () => (await read())?.gap ?? Infinity).toBeLessThan(1.1);
      const assertQuietLatest = async () => {
        await expect.poll(async () => {
          const state = await read();
          return state && { atBottom: state.gap < 1.1, noPhantomScroll: !state.scrollable || (state.lastEndDistance ?? Infinity) < 2,
            idleMarker: state.idleMarker, hasJump: Boolean(state.jump), count: state.count };
        }).toEqual({ atBottom: true, noPhantomScroll: true, idleMarker: false, hasJump: false, count: 0 });
      };
      await assertQuietLatest();
      if (checkScrollControls) {
        await expect.poll(async () => (await read())?.scrollable).toBe(true);
        const atBottom = (await read())!;
        await page.mouse.move(atBottom.x, atBottom.y);
        await expect.poll(async () => {
          const gap = (await read())?.gap ?? 0;
          if (gap <= 1) await page.mouse.wheel(0, -12);
          return gap;
        }).toBeGreaterThan(1);
        const nearBottom = (await read())!;
        expect(nearBottom.gap).toBeLessThan(24);
        expect(nearBottom.jump).toBeUndefined();
        expect(nearBottom.idleMarker).toBe(false);
        await page.mouse.wheel(0, -350);
        await expect.poll(async () => (await read())?.jumpLabel).toBe("最新へ");
        const jump = (await read())!.jump!;
        await page.mouse.click(jump.x, jump.y);
        await assertQuietLatest();
      }
      if (behavior !== "at-bottom") {
        const point = (await read())!;
        await page.mouse.move(point.x, point.y);
        await page.mouse.wheel(0, -550);
        // Earlier, unmeasured rows can shorten while the wheel reaches them.
        // Ensure a real reader is still far from the bottom after that sizing.
        await expect.poll(async () => {
          const gap = (await read())?.gap ?? 0;
          if (gap <= 300) await page.mouse.wheel(0, -300);
          return gap;
        }).toBeGreaterThan(300);
      }
      const before = (await read())!;
      if (behavior !== "at-bottom") expect(before.idleMarker).toBe(false);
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
        expect((await read())!.idleMarker).toBe(false);
        const button = (await read())!.jump!;
        await page.mouse.click(button.x, button.y);
      }

      await expect.poll(async () => (await read())?.ids?.at(-1), { timeout: 23_000 }).toBe(latest.id);
      await expect.poll(async () => (await read())?.gap ?? Infinity).toBeLessThan(1.1);
      // scrollHeight alone also reported "bottom" when a visually hidden
      // keyboard action left blank space after the last rendered post.
      await expect.poll(async () => (await read())?.lastEndDistance ?? Infinity).toBeLessThan(2);
      await assertQuietLatest();
      const withoutFiles = (await read())!;
      expect(withoutFiles.ids.filter(id => received.some(post => post.id === id))).toEqual(received.map(post => post.id));
      expect(withoutFiles.links).toEqual(expect.arrayContaining([namedUrl, longUrl]));
      expect(withoutFiles.count).toBe(0);
      expect(withoutFiles.loadedPreviews).toEqual([]);
      if (narrow) {
        expect(withoutFiles.paneRect?.width).toBeCloseTo(width, 0);
        expect(withoutFiles.horizontalOverflow).toBe(0);
        expect(withoutFiles.disclosure).toBe("Show more");
        expect(withoutFiles.disclosureExpanded).toBe("false");
        expect(withoutFiles.excerpt).toBeTruthy();
        expect(withoutFiles.excerptClipped).toBe(true);
      }
      await expect.poll(() => attachmentRequested).toBe(true);
      releaseFiles();
      if (imageCount < 5) await expect.poll(async () => (await read())?.pdf).toBe(documentFile.name);
      await expect.poll(async () => (await read())?.thumbnailNames).toEqual(images.map(image => image.info.name));
      await expect.poll(async () => (await read())?.lastHeight ?? 0).toBeGreaterThan((withoutFiles.lastHeight ?? 0) + 50);
      await expect.poll(async () => (await read())?.gap ?? Infinity).toBeLessThan(1.1);
      const completed: string[] = [];
      // Complete the image responses in reverse order, proving each finished
      // separately while the others were still network-blocked.
      for (const { info: image } of [...images].reverse()) {
        const preview = previews.get(image.id)!;
        await expect.poll(() => preview.requested).toBe(true);
        expect([...(await read())!.loadedPreviews].sort()).toEqual([...completed].sort());
        preview.release();
        completed.push(image.name);
        await expect.poll(async () => [...(await read())?.loadedPreviews ?? []].sort()).toEqual([...completed].sort());
        await expect.poll(async () => (await read())?.gap ?? Infinity).toBeLessThan(1.1);
        expect((await read())?.horizontalOverflow).toBe(0);
        await assertQuietLatest();
      }
      await expect.poll(async () => (await read())?.gap ?? Infinity).toBeLessThan(1.1);
      const final = (await read())!;
      expect(final.lastClip ?? Infinity).toBeLessThan(1.1);
      expect(final.lastEndDistance ?? Infinity).toBeLessThan(2);
      expect(final.count).toBe(0);
      expect(newPollResponse).toBe(via === "poll");
      if (imageCount > 1) {
        expect(final.attachmentsOverflow ?? Infinity).toBeLessThan(1);
        expect(final.attachmentRows).toBeGreaterThan(1);
      }
      await page.screenshot({ path: info.outputPath("new-post-with-links-and-attachments.png"), clip: narrow || checkScrollControls ? final.paneRect : undefined });
      if (narrow) {
        console.log(JSON.stringify({ width, verticalBottomGap: final.gap, scrollbarWidth: final.scrollbarWidth,
          horizontalOverflow: final.horizontalOverflow, attachmentsOverflow: final.attachmentsOverflow }));
        expect(final.attachmentsOverflow ?? Infinity).toBeLessThan(1);
        expect(final.horizontalOverflow).toBe(0);
        if (imageCount < 5) expect(final.fileNameShortened).toBe(true);
        // The native scrollbar can show a down-arrow below its thumb even at
        // the real bottom. A further real wheel movement must have no room.
        await page.mouse.move(final.x, final.y);
        await page.mouse.wheel(0, 600);
        await expect.poll(async () => (await read())?.gap ?? Infinity).toBeLessThan(1.1);
        expect((await read())?.lastClip ?? Infinity).toBeLessThan(1.1);
      }
      if (checkScrollControls) {
        await page.mouse.move(final.x, final.y);
        await page.mouse.click(final.search!.x, final.search!.y);
        await page.keyboard.insertText("New plain text");
        await expect.poll(async () => (await read())?.activeSearch).toBe("New plain text");
        await expect.poll(async () => (await read())?.ids).toEqual([received[0].id]);
        expect((await read())?.idleMarker).toBe(false);
        await page.keyboard.press("Escape");
        await assertQuietLatest();

        const clickControl = async (selector: string, activateInShadow = false) => {
          const spot = await worker.evaluate(async ({ origin, selector, activateInShadow }) => {
            const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
            if (tab?.id === undefined) return null;
            const [{ result }] = await chrome.scripting.executeScript({
              target: { tabId: tab.id }, args: [{ selector, activateInShadow }], func: ({ selector, activateInShadow }) => {
                const host = document.getElementById("mattermost-deck-root");
                const root = host && chrome.dom.openOrClosedShadowRoot(host);
                const button = root?.querySelector<HTMLButtonElement>(selector);
                if (activateInShadow && button && !button.disabled) {
                  button.click();
                  return { activated: true, x: 0, y: 0 };
                }
                const box = button?.getBoundingClientRect();
                return box && { activated: false, x: box.x + box.width / 2, y: box.y + box.height / 2 };
              },
            });
            return result;
          }, { origin, selector, activateInShadow });
          expect(spot).toBeTruthy();
          if (activateInShadow) expect(spot?.activated).toBe(true);
          else await page.mouse.click(spot!.x, spot!.y);
        };
        const settings = '[data-pane-id="watch"] .deck-column-header button[aria-haspopup="dialog"]';
        const refresh = '[data-pane-id="watch"] [data-pane-control="refresh"]';
        const pause = '[data-pane-id="watch"] [data-pane-control="pause"]';
        const settleRefresh = () => expect.poll(async () => (await read())?.refreshing).toBe(false);
        // A manual refresh within the one-second GET burst guard can reuse a
        // successful response without contacting the fixture server.
        const waitForFreshRequest = () => expect.poll(() => performance.now() - lastTailResponseAt).toBeGreaterThan(1100);
        await clickControl(settings);
        failTailRefresh = true;
        await waitForFreshRequest();
        await clickControl(refresh, true);
        await expect.poll(() => failedRefreshes).toBeGreaterThan(0);
        await settleRefresh();
        const cached = (await read())!;
        expect(cached.ids.at(-1)).toBe(latest.id);
        expect(cached.gap).toBeLessThan(1.1);
        expect(cached.idleMarker).toBe(false);
        await clickControl(pause, true);
        await expect.poll(async () => (await read())?.periodic).toBe("false");
        expect((await read())?.idleMarker).toBe(false);
        failTailRefresh = false;
        // Run the single-wheel gate under renderer pressure on request. Other
        // scenarios still isolate refresh stability from setup wheel distance.
        const nearBottomPressure = process.env.DECK_TEST_FIRST_WHEEL === "1" && width === 400 && imageCount === 1;
        const wheelCdp = nearBottomPressure ? await context.newCDPSession(page) : undefined;
        await wheelCdp?.send("Emulation.setCPUThrottlingRate", { rate: 3 });
        const recoveredPost = makePost(45, "Newly received after reconnect");
        posts = [recoveredPost, ...posts];
        await clickControl(pause, true);
        await expect.poll(async () => (await read())?.ids.at(-1)).toBe(recoveredPost.id);
        await assertQuietLatest();

        await clickControl(settings);
        const recovered = (await read())!;
        const historyWheel = async () => {
          await page.mouse.move(recovered.x, recovered.y);
          await page.mouse.wheel(0, -550);
        };
        await historyWheel();
        await expect.poll(async () => (await read())?.gap ?? 0).toBeGreaterThan(24);
        await clickControl(settings);
        await wheelCdp?.send("Emulation.setCPUThrottlingRate", { rate: 1 });
        const beforeFailures = failedRefreshes;
        failTailRefresh = true;
        await waitForFreshRequest();
        // Above the latest edge, replacing estimated row heights may consume
        // part of the first wheel. Only during reader setup, allow one more
        // real wheel if we settled short. Never retry a refresh or a drift check.
        let previousPosition = "";
        let stationarySince = 0;
        let repeatedWheel = false;
        let prior: Awaited<ReturnType<typeof read>> = null;
        await expect.poll(async () => {
          const candidate = await read();
          const position = candidate?.anchor && candidate.gap > 24 ? JSON.stringify([candidate.anchor, candidate.gap, candidate.ids]) : "";
          if (!position || position !== previousPosition) {
            previousPosition = position;
            stationarySince = performance.now();
            return false;
          }
          if (performance.now() - stationarySince < 100) return false;
          if (candidate && candidate.gap <= 150 && !repeatedWheel && !nearBottomPressure) {
            console.log("short first history wheel", { gap: candidate.gap, anchor: candidate.anchor });
            repeatedWheel = true;
            await clickControl(settings);
            await historyWheel();
            await clickControl(settings);
            previousPosition = "";
            return false;
          }
          if (!candidate || candidate.gap <= 150) return false;
          prior = candidate;
          return true;
        }, { intervals: [40, 60, 80], message: "stationary reading position before refreshing" }).toBe(true);
        expect((prior as Awaited<ReturnType<typeof read>>)?.gap ?? 0).toBeGreaterThan(nearBottomPressure ? 450 : 150);
        const anchor = (prior as Awaited<ReturnType<typeof read>>)?.anchor;
        expect(anchor).toBeTruthy();
        await clickControl(refresh, true);
        await expect.poll(() => failedRefreshes).toBeGreaterThan(beforeFailures);
        await settleRefresh();
        const afterFailure = (await read(anchor!.id))!;
        expect(afterFailure.gap).toBeGreaterThan(150);
        expect(Math.abs((afterFailure.anchor?.y ?? Infinity) - anchor!.y)).toBeLessThan(5);
        failTailRefresh = false;
        const nextPost = makePost(46, "New to the historical reader");
        posts = [nextPost, ...posts];
        await clickControl(refresh, true);
        await expect.poll(async () => (await read())?.count).toBe(1);
        const historical = (await read(anchor!.id))!;
        expect(historical.gap).toBeGreaterThan(150);
        expect(historical.idleMarker).toBe(false);
        expect(historical.jumpLabel).toBe("新着 1 件");
        expect(Math.abs(historical.anchor!.y - anchor!.y)).toBeLessThan(5);
        await clickControl(settings);
        const jump = (await read())!.jump!;
        await page.mouse.click(jump.x, jump.y);
        await expect.poll(async () => (await read())?.ids.at(-1)).toBe(nextPost.id);
        await assertQuietLatest();

        await clickControl('button[aria-controls="mattermost-deck-views-menu"]');
        await clickControl(".deck-layout-mode button:nth-child(2)");
        await expect.poll(async () => (await read())?.splitLayout).toBe(true);
        await assertQuietLatest();

        await worker.evaluate(() => chrome.storage.local.set({ "mattermostDeck.postDisplayStyle.v1": "standard" }));
        await expect.poll(async () => (await read())?.style).toBe("standard");
        expect((await read())?.idleMarker).toBe(false);

        posts = [received[0]];
        await worker.evaluate(() => chrome.storage.local.set({ "mattermostDeck.postDisplayStyle.v1": "mattermost" }));
        await page.reload();
        await expect.poll(async () => (await read())?.ids).toEqual([received[0].id]);
        await expect.poll(async () => (await read())?.scrollable).toBe(false);
        await assertQuietLatest();
      }
    } finally {
      releaseFiles();
      for (const preview of previews.values()) preview.release();
      await context?.close();
      sockets?.close();
      await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
      await fs.rm(profile, { recursive: true, force: true });
    }
  });
}
