import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

for (const style of ["mattermost", "compact"] as const) test("thread actions show the thread inside the same pane in " + style, async ({}, info) => {
  const viewer = { id: "u".repeat(26), username: "aki", collapsed_reply_threads: true };
  const partner = { id: "m".repeat(26), username: "mika" };
  const team = { id: "t".repeat(26), name: "qa", display_name: "Header QA" };
  const channel = { id: "c".repeat(26), name: "about", display_name: "検証", type: "O", team_id: team.id };
  const now = Date.now() - 180_000;
  const root = { id: "a".repeat(26), channel_id: channel.id, user_id: viewer.id, create_at: now, message: "**修正版**の確認をお願いします。通常表示とダークテーマも確認してください。", reply_count: 3 };
  const reply = { ...root, id: "r".repeat(26), user_id: partner.id, create_at: now + 5000, root_id: root.id, reply_count: undefined, message: "確認しました。チェックはすべてOKです。" };
  const plain = { ...root, id: "p".repeat(26), create_at: now + 10000, reply_count: 0, message: "別の話題です。" };
  const rows = [plain, reply, root];
  let searchReads = 0;
  let rootDetailReads = 0;
  const threadReads: string[] = [];
  const mutations: string[] = [];
  const secondReply = { ...reply, id: "s".repeat(26), create_at: now + 8000, message: "追加の返信です。" };
  const foreignReply = { ...reply, id: "f".repeat(26), channel_id: "f".repeat(26), message: "他チャンネルの投稿" };
  const deletedReply = { ...reply, id: "d".repeat(26), delete_at: now, message: "削除済みの投稿" };
  let failThread = false;
  let threadDelay = 0;
  const hostHtml = '<!doctype html><body class="app__body"><main id="root" class="app__content"><div>Header QA</div></main>';
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const p = url.pathname;
    if (!p.startsWith("/api/v4/")) {
      res.setHeader("content-type", "text/html; charset=utf-8");
      res.end(hostHtml);
      return;
    }
    if (req.method !== "GET" && !p.endsWith("/posts/search") && !p.endsWith("/users/ids")) mutations.push(p);
    let data: unknown = [];
    if (p === "/api/v4/users/me") data = viewer;
    else if (p === "/api/v4/users/ids") data = [viewer, partner];
    else if (p === "/api/v4/users/me/teams") data = [team];
    else if (p === "/api/v4/teams/" + team.id) data = team;
    else if (p === "/api/v4/system/ping") data = { status: "OK" };
    else if (p.endsWith("/posts/search")) {
      searchReads++; data = { order: rows.map(post => post.id), posts: Object.fromEntries(rows.map(post => [post.id, post])) };
    } else if (p === "/api/v4/posts/" + root.id + "/thread") {
      threadReads.push(url.search);
      if (threadDelay) await new Promise(resolve => setTimeout(resolve, threadDelay));
      if (failThread) { res.statusCode = 403; data = { message: "Forbidden" }; }
      else {
        const visible = url.searchParams.has("fromPost") ? [secondReply] : [foreignReply, deletedReply, reply, root];
        // Use older create_at for the deleted reply so the visible reply is the cursor.
        const posts = visible.map(post => post.id === deletedReply.id ? { ...post, create_at: now + 1000 } : post);
        data = { order: posts.map(post => post.id), posts: Object.fromEntries(posts.map(post => [post.id, post])), has_next: !url.searchParams.has("fromPost") };
      }
    } else if (p === "/api/v4/posts/" + root.id) { rootDetailReads++; data = root; }
    else if (p.endsWith("/channels") || p.endsWith("/channels/ids")) data = [channel];
    else if (p.includes("/channels/name/") || p === "/api/v4/channels/" + channel.id) data = channel;
    else if ([viewer, partner].some(user => p === "/api/v4/users/" + user.id + "/image")) {
      res.setHeader("content-type", "image/svg+xml");
      const [letter, color] = p.includes(partner.id) ? ["M", "#ca6011"] : ["A", "#b2282d"];
      res.end(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="20" fill="${color}"/><text x="20" y="26" fill="white" text-anchor="middle" font-size="19" font-family="sans-serif">${letter}</text></svg>`);
      return;
    }
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(data));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const tmp = path.resolve(os.tmpdir());
  const profile = await fs.mkdtemp(path.join(tmp, "deck-thread-action-e2e-"));
  const ext = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
  let browser: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
  try {
    browser = await chromium.launchPersistentContext(profile, {
      channel: "chromium", headless: true, viewport: { width: 1440, height: 780 },
      args: ["--disable-extensions-except=" + ext, "--load-extension=" + ext],
    });
    const sw = browser.serviceWorkers()[0] ?? await browser.waitForEvent("serviceworker");
    const options = await waitForInstalledOptions(browser, sw);
    await sw.evaluate(({ origin, teamId, style }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": origin, "mattermostDeck.language.v1": "ja", "mattermostDeck.theme.v1": "mm-denim",
      "mattermostDeck.postDisplayStyle.v1": style, "mattermostDeck.postClickAction.v1": "none",
      "mattermostDeck.drawerOpen.v1": 1, "mattermostDeck.railWidth.v1": 620,
      "mattermostDeck.pollingIntervalSeconds.v1": 3600,
      "mattermostDeck.layout.v1": [{ id: "query", type: "search", teamId, query: "確認", width: 355 }],
    }), { origin, teamId: team.id, style });
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(origin + "/qa/channels/about");
    await options.close();
    await page.bringToFront();
    const read = (act = "") => sw.evaluate(async ({ origin, act, ids }) => {
      const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
      if (tab?.id === undefined) return null;
      const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, args: [{ act, ids }], func: ({ act, ids }) => {
        const d = document.getElementById("mattermost-deck-root");
        const ui = d && chrome.dom.openOrClosedShadowRoot(d);
        const pane = ui?.querySelector<HTMLElement>('[data-pane-id="query"]');
        if (!pane) return null;
        const row = (id: string) => pane.querySelector('[data-deck-post-id="' + id + '"]');
        const overlay = (id: string) => row(id)?.querySelector<HTMLButtonElement>("[data-deck-post-thread-overlay]");
        if (act) {
          const button = (act.startsWith("[data-deck-post-open-") ? ui : pane)?.querySelector<HTMLElement>(act);
          if (!button) return null;
          button.focus({ preventScroll: true });
          if (!act.includes("thread-overlay")) button.click();
        }
        const button = overlay(ids[0]);
        const wrap = button?.closest<HTMLElement>(".deck-mention-actions");
        const menu = ids.map(id => !!row(id)?.querySelector("[data-deck-post-thread-action]"));
        const list = pane.querySelector<HTMLElement>(".deck-list-viewport");
        const preview = pane.querySelector<HTMLElement>("[data-deck-post-thread-preview]");
        const visiblePosts = Array.from(preview?.querySelectorAll<HTMLElement>("[data-deck-post-id]") ?? []);
        const back = preview?.querySelector("[data-deck-post-thread-back]");
        const box = pane.getBoundingClientRect();
        const ask = ui?.querySelector<HTMLDialogElement>(".deck-post-open-dialog[open]");
        const askBounds = ask?.getBoundingClientRect();
        const actionStyle = (el?: HTMLElement | null) => {
          if (!el) return null;
          const a = el.getBoundingClientRect();
          return { x: a.left + a.width / 2, y: a.top + a.height / 2, height: a.height,
            color: getComputedStyle(el).backgroundColor, over: el.matches(":hover") };
        };
        const replyCard = row(ids[1])?.querySelector<HTMLElement>(".deck-card");
        const normalCard = row(ids[2])?.querySelector<HTMLElement>(".deck-card");
        const tooltip = ui?.querySelector(".deck-pointer-tooltip")?.getBoundingClientRect();
        const geometry = (id: string, container = pane) => {
          const card = container?.querySelector<HTMLElement>(`[data-deck-post-id="${id}"] .deck-card--post`);
          if (!card) return null;
          const pseudo = getComputedStyle(card, "::after");
          const avatar = card.querySelector(".deck-card-avatar");
          const body = card.querySelector(".deck-post-disclosure-body:not([aria-hidden]), p");
          const arrow = card.querySelector("[data-deck-post-reply-indicator]");
          const excerpt = card.querySelector<HTMLElement>("[data-deck-post-reply-source]");
          const time = card.querySelector(".deck-post-time-meta--reply > :is(strong, .deck-post-compact-time)");
          const markBox = arrow?.getBoundingClientRect();
          const timeBox = time?.getBoundingClientRect();
          const excerptBox = excerpt?.getBoundingClientRect();
          return { marked: card.hasAttribute("data-deck-feed-reply"),
            background: getComputedStyle(card).backgroundColor,
            arrow: arrow?.getAttribute("aria-label") ?? null,
            arrowAlignment: markBox && timeBox ? Math.abs(markBox.top + markBox.height / 2 - timeBox.top - timeBox.height / 2) : null,
            source: excerpt?.textContent ?? null, truncated: !!excerpt && excerpt.scrollWidth > excerpt.clientWidth,
            sourceAfterIcon: !!excerptBox && !!markBox && excerptBox.left >= markBox.right - 0.5,
            oneLine: !!excerpt && getComputedStyle(excerpt).whiteSpace === "nowrap" && getComputedStyle(excerpt).textOverflow === "ellipsis",
            edge: pseudo.content !== "none" ? { left: pseudo.left, width: pseudo.width, events: pseudo.pointerEvents } : null,
            avatarX: avatar?.getBoundingClientRect().left ?? null, textX: body?.getBoundingClientRect().left ?? null };
        };
        return {
          rows: ids.map(id => !!row(id)), overlays: ids.map(id => !!overlay(id)), menu,
          replyActionPaint: {
            thread: actionStyle(overlay(ids[1])),
            star: actionStyle(replyCard?.querySelector(".deck-favorite-button")),
            menu: actionStyle(replyCard?.querySelector("[data-deck-post-menu]")),
          },
          canChoose: replyCard?.classList.contains("deck-card--clickable"),
          sourcePaint: actionStyle(replyCard?.querySelector("[data-deck-post-reply-source]")),
          sourceUnderline: replyCard?.querySelector("[data-deck-post-reply-source]")
            ? getComputedStyle(replyCard.querySelector("[data-deck-post-reply-source]")!).textDecorationLine : null,
          inlineFocused: ui?.activeElement?.getAttribute("data-deck-post-reply-open") ?? null,
          inlineButton: !!replyCard?.querySelector("button[data-deck-post-reply-open]"),
          replyCard: actionStyle(replyCard), normalCard: actionStyle(normalCard),
          ask: askBounds ? { x: askBounds.left, y: askBounds.top, w: askBounds.width, h: askBounds.height,
            inDeck: !!ask?.querySelector("[data-deck-post-open-in-deck]"), native: !!ask?.querySelector("[data-deck-post-open-native]"),
            cancel: !!ask?.querySelector("[data-deck-post-open-cancel]") } : null,
          labels: ids.map(id => overlay(id)?.getAttribute("aria-label") ?? null),
          noVisibleCount: !button?.textContent?.trim(),
          opacity: wrap ? getComputedStyle(wrap).opacity : null,
          focused: button === ui?.activeElement,
          threadMenuFocused: ui?.activeElement?.getAttribute("data-deck-post-thread-action") ?? null,
          box: { x: box.x, y: box.y, w: box.width, h: box.height },
          tooltip: tooltip ? { left: tooltip.left, right: tooltip.right } : null,
          viewportWidth: window.innerWidth,
          thread: Boolean(preview),
          threadPosts: visiblePosts.map(post => post.dataset.deckPostId),
          selected: visiblePosts.find(post => post.hasAttribute("data-deck-post-thread-selected"))?.dataset.deckPostId,
          heading: preview?.querySelector("h3")?.textContent,
          backFocused: !!back && ui?.activeElement === back,
          threadError: !!preview?.querySelector("[data-deck-post-thread-retry]"),
          retryPoint: actionStyle(preview?.querySelector("[data-deck-post-thread-retry]")),
          more: !!preview?.querySelector("[data-deck-post-thread-more]"),
          menuRestored: ui?.activeElement?.getAttribute("data-deck-post-menu") ?? null,
          scrollTop: list?.scrollTop,
          listHidden: pane.querySelector(".deck-post-surrounding-base")?.hasAttribute("inert"),
          feedGeometry: ids.map(id => geometry(id)),
          threadReplyHeadings: preview?.querySelectorAll("[data-deck-thread-replies-heading]").length ?? 0,
          threadGeometry: ids.slice(0,2).map(id => preview ? geometry(id, preview) : null),
        };
      } });
      return result;
    }, { origin, act, ids: [root.id, reply.id, plain.id] });
    await expect.poll(() => read(), { timeout: 15_000 }).toMatchObject({
      rows: [true, true, true],
      ...(style === "compact" ? { overlays: [false, false, false] } : {
        overlays: [true, true, false], labels: [expect.stringContaining("3件"), "スレッドを開く", null],
        noVisibleCount: true, opacity: "0",
      }),
    });
    expect(threadReads).toHaveLength(0);
    expect(rootDetailReads).toBe(0);
    const feed = (await read())!;
    const [parentPaint, replyPaint, plainPaint] = feed.feedGeometry;
    expect(parentPaint).toMatchObject({ marked: false, arrow: null, edge: null });
    expect(plainPaint).toMatchObject({ marked: false, arrow: null, edge: null });
    expect(replyPaint).toMatchObject({ marked: true, arrow: "返信", edge: { left: "0px", width: "2px", events: "none" } });
    expect(replyPaint).toMatchObject({ source: "修正版の確認をお願いします。通常表示とダークテーマも確認してください。",
      sourceAfterIcon: true, oneLine: true, truncated: true });
    expect(replyPaint!.arrowAlignment).toBeLessThanOrEqual(1);
    expect(replyPaint?.background).toBe(parentPaint?.background);
    expect(replyPaint?.textX).toBeCloseTo(parentPaint!.textX!, 0);
    if (style === "mattermost") {
      expect(replyPaint?.avatarX).toBeCloseTo(parentPaint!.avatarX!, 0);
    }
    const feedX = Math.ceil(feed.box.x), feedY = Math.ceil(feed.box.y);
    const feedShot = info.outputPath("Deck-返信の目印-" + style + ".png");
    await page.screenshot({ path: feedShot, clip: { x: feedX, y: feedY, width: Math.floor(feed.box.w - 1), height: Math.min(290, Math.floor(feed.box.h - 2), 780 - feedY) } });
    await info.attach("reply-edge-and-arrow-" + style, { path: feedShot, contentType: "image/png" });
    const startingScroll = (await read())?.scrollTop;
    const parentSelector = '[data-deck-post-thread-overlay="' + root.id + '"]';
    const replyMenu = '[data-deck-post-menu="' + reply.id + '"]';
    const selectedId = style === "compact" ? reply.id : root.id;
    const open = async () => {
      if (style === "mattermost") {
        // Enter keyboard modality before asserting the focus-visible overlay,
        // even when the previous interaction was a physical Retry click.
        await page.keyboard.press("Tab");
        await expect.poll(() => read(parentSelector)).toMatchObject({ focused: true, opacity: "1" });
      } else {
        // A click toggles the menu; wait for state without clicking it again.
        await expect.poll(() => read(replyMenu)).not.toBeNull();
        await expect.poll(() => read()).toMatchObject({ menu: [false, true, false], threadMenuFocused: reply.id });
      }
      await page.keyboard.press("Enter");
    };
    await open();
    await expect.poll(() => read()).toMatchObject({
      thread: true, threadPosts: [root.id, reply.id], selected: selectedId, backFocused: true,
      heading: "スレッド", threadReplyHeadings: 1, more: true, listHidden: true,
    });
    const [threadParent, threadReply] = (await read())!.threadGeometry;
    for (const card of [threadParent, threadReply]) expect(card).toMatchObject({ marked: false, arrow: null, edge: null, source: null });
    expect(threadReply?.textX).toBeCloseTo(threadParent!.textX!, 0);
    expect(threadReads).toHaveLength(1);
    expect(new URLSearchParams(threadReads[0]).get("perPage")).toBe("40");
    expect(page.url()).toBe(origin + "/qa/channels/about");
    const { box } = (await read())!;
    const x = Math.ceil(box.x), y = Math.ceil(box.y);
    const shot = info.outputPath("Deck-thread-" + style + ".png");
    await page.screenshot({ path: shot, clip: { x, y, width: Math.floor(box.w - 1), height: Math.min(300, Math.floor(box.h - 2), 780 - y) } });
    await info.attach("thread-inside-deck-" + style, { path: shot, contentType: "image/png" });
    await read("[data-deck-post-thread-more]");
    await expect.poll(() => read()).toMatchObject({ threadPosts: [root.id, reply.id, secondReply.id], more: false });
    expect(threadReads).toHaveLength(2);
    expect(new URLSearchParams(threadReads[1]).get("fromPost")).toBe(reply.id);
    await page.keyboard.press("Escape");
    await expect.poll(() => read()).toMatchObject({
      thread: false, listHidden: false, scrollTop: startingScroll,
      ...(style === "mattermost" ? { focused: true } : { menuRestored: reply.id }),
    });

    threadDelay = 300;
    failThread = true;
    await open();
    await expect.poll(() => read()).toMatchObject({ thread: true, threadError: true, threadPosts: [] });
    failThread = false;
    threadDelay = 0;
    const retryStart = threadReads.length;
    const retryPoint = (await read())!.retryPoint!;
    await page.mouse.click(retryPoint.x, retryPoint.y);
    await expect.poll(() => threadReads.length, { message: "manual retry must send one fresh request after 403" }).toBe(retryStart + 1);
    await expect.poll(() => read()).toMatchObject({ threadPosts: [root.id, reply.id], threadError: false });

    // Late results must not replace the restored feed after closing.
    await read("[data-deck-post-thread-back]");
    await expect.poll(() => read()).toMatchObject({ thread: false });
    threadDelay = 400;
    await open();
    await expect.poll(() => read()).toMatchObject({ thread: true, threadPosts: [] });
    await read("[data-deck-post-thread-back]");
    await page.waitForTimeout(450);
    await expect.poll(() => read()).toMatchObject({ thread: false, rows: [true, true, true] });
    expect(page.url()).toBe(origin + "/qa/channels/about");

    if (style === "mattermost") {
      const r = (await read())!.replyCard!;
      await page.mouse.move(r.x - 60, r.y);
      type Action = "thread" | "star" | "menu";
      const hover = async (action: Action) => {
        const target = (await read())!.replyActionPaint[action]!;
        await page.mouse.move(target.x, target.y);
        await expect.poll(async () => (await read())?.replyActionPaint[action]?.over).toBe(true);
        return (await read())!.replyActionPaint[action]!;
      };
      const threadStyle = await hover("thread");
      const starStyle = await hover("star");
      const menuStyle = await hover("menu");
      expect(threadStyle.color).toBe(starStyle.color);
      expect(threadStyle.color).toBe(menuStyle.color);
      expect(threadStyle.height).toBeCloseTo(starStyle.height, 0);
      expect(threadStyle.height).toBeCloseTo(menuStyle.height, 0);
      await page.mouse.move(0, 0);
    }

    await sw.evaluate(() => chrome.storage.local.set({ "mattermostDeck.postClickAction.v1": "ask" }));
    await expect.poll(() => read()).toMatchObject({ canChoose: true });
    const clickPost = async (which: "normalCard" | "replyCard") => {
      const r = (await read())![which]!;
      await page.mouse.click(r.x - 46, r.y + 4);
    };
    const beforeChoice = threadReads.length;
    await clickPost("normalCard");
    await expect.poll(() => read()).toMatchObject({ ask: { inDeck: false, native: true, cancel: true } });
    await read("[data-deck-post-open-cancel]");
    await expect.poll(() => read()).toMatchObject({ ask: null });
    await clickPost("replyCard");
    await expect.poll(() => read()).toMatchObject({ ask: { inDeck: true, native: true, cancel: true } });
    expect(threadReads).toHaveLength(beforeChoice);
    const a = (await read())!.ask!;
    const photo = info.outputPath("Deck-thread-choice-" + style + ".png");
    await page.screenshot({ path: photo, clip: { x: Math.floor(a.x) - 7, y: Math.floor(a.y) - 7,
      width: Math.ceil(a.w) + 14, height: Math.ceil(a.h) + 14 } });
    await info.attach("choose-where-to-read-" + style, { path: photo, contentType: "image/png" });
    await read("[data-deck-post-open-in-deck]");
    await expect.poll(() => read()).toMatchObject({ ask: null, thread: true, selected: reply.id,
      threadPosts: [root.id, reply.id] });
    expect(threadReads).toHaveLength(beforeChoice + 1);
    expect(page.url()).toBe(origin + "/qa/channels/about");
    await read("[data-deck-post-thread-back]");
    await expect.poll(() => read()).toMatchObject({ thread: false, rows: [true, true, true] });

    await page.mouse.move(0, 0);
    await expect.poll(() => read()).toMatchObject({ inlineButton: true, sourceUnderline: "none" });
    const inline = (await read())!.sourcePaint!;
    await page.mouse.move(inline.x, inline.y);
    await expect.poll(() => read()).toMatchObject({ sourceUnderline: "underline" });
    const requestsBeforeInline = threadReads.length;
    await page.mouse.click(inline.x, inline.y);
    await expect.poll(() => read()).toMatchObject({ ask: null, thread: true, selected: reply.id,
      threadPosts: [root.id, reply.id] });
    expect(threadReads).toHaveLength(requestsBeforeInline + 1);
    await read("[data-deck-post-thread-back]");
    await expect.poll(() => read()).toMatchObject({ thread: false, inlineFocused: reply.id });
    expect(page.url()).toBe(origin + "/qa/channels/about");
    expect(mutations).toEqual([]);
    expect(searchReads).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  } finally {
    await browser?.close();
    await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
    if (path.dirname(path.resolve(profile)) === tmp && path.basename(profile).startsWith("deck-thread-action-e2e-")) {
      await fs.rm(profile, { recursive: true, force: true });
    }
  }
});
