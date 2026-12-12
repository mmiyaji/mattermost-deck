import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";
import { dispatchMouseBack } from "./dispatch-mouse-back";

for (const style of ["mattermost", "standard", "compact"] as const) test("post context in " + style + " only reads on demand and keeps the search position", async ({}, info) => {
  const user = { id: "u".repeat(26), username: "aki", first_name: "Aki" };
  const peer = { id: "m".repeat(26), username: "mika", first_name: "Mika" };
  const neighbor = { id: "n".repeat(26), username: "ken", first_name: "Ken", last_name: "Mori" };
  const team = { id: "t".repeat(26), name: "qa", display_name: "Header QA" };
  const channel = { id: "c".repeat(26), name: "release", display_name: "リリース", type: "O", team_id: team.id };
  const other = { ...channel, id: "d".repeat(26), name: "other", display_name: "別チャンネル" };
  const anchorId = "a".repeat(26), parentId = "r".repeat(26);
  const at = Date.now() - 300_000;
  const anchor = { id: anchorId, root_id: parentId, channel_id: channel.id, user_id: peer.id,
    create_at: at, message: "QA: この返信が検索で見つかります。" };
  const before = { ...anchor, id: "b".repeat(26), root_id: "", user_id: neighbor.id, create_at: at - 1000, message: "QA: 対象の前の投稿" };
  const after = { ...anchor, id: "e".repeat(26), root_id: "", user_id: neighbor.id, create_at: at + 1000, message: "QA: 対象の後の投稿" };
  const foreign = { ...before, id: "x".repeat(26), channel_id: other.id, message: "別チャンネルの本文を出さない" };
  const unrelatedReply = { ...before, id: "y".repeat(26), root_id: "s".repeat(26), message: "別スレッドの返信を前後だと扱わない" };
  const history = [anchor, ...Array.from({ length: 26 }, (_, i) => ({
    id: "z" + String(i).padStart(25, "0"), channel_id: channel.id, user_id: i % 2 ? user.id : peer.id,
    root_id: "", create_at: at - (i + 1) * 20_000, message: "QA: リリースの検索結果 " + i + "\nこの投稿は動作検証用です。",
  }))];
  const requests: string[] = [];
  let readMarks = 0, scans = 0;
  const authorBatches: string[][] = [];
  const pack = (posts: typeof history) => ({ order: posts.map(post => post.id), posts: Object.fromEntries(posts.map(post => [post.id, post])) });
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const p = url.pathname;
    if (!p.startsWith("/api/v4/")) {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end('<!doctype html><html lang="ja"><body class="app__body"><main id="root" class="app__content"><h1>Fixture</h1></main></body></html>');
      return;
    }
    if ([user, peer, neighbor].some(author => p === "/api/v4/users/" + author.id + "/image")) {
      const isViewer = p.includes(user.id);
      res.setHeader("Content-Type", "image/svg+xml");
      res.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="20" fill="' + (isViewer ? "#b62730" : "#a75309") + '"/><text x="20" y="26" fill="white" text-anchor="middle" font-size="19" font-family="sans-serif">' + (isViewer ? "A" : "M") + '</text></svg>');
      return;
    }
    let result: unknown = [];
    if (p === "/api/v4/users/me") result = user;
    else if (p === "/api/v4/users/ids") {
      let raw = "";
      for await (const chunk of req) raw += chunk.toString();
      const ids: string[] = raw ? JSON.parse(raw) : [];
      authorBatches.push(ids);
      result = [user, peer, neighbor].filter(author => ids.includes(author.id));
    }
    else if (p === "/api/v4/users/me/teams") result = [team];
    else if (p === "/api/v4/system/ping") result = { status: "OK" };
    else if (p.endsWith("/posts/search")) { scans++; result = pack(history); }
    else if (p === "/api/v4/posts/" + anchorId) { requests.push("anchor"); result = anchor; }
    else if (p === "/api/v4/posts/ids") { requests.push("lookup"); result = [anchor]; }
    else if (p.endsWith("/thread")) { requests.push("thread"); result = pack([]); }
    else if (p === "/api/v4/channels/" + channel.id + "/posts") {
      if (url.searchParams.get("before") === anchorId) { requests.push("before"); result = pack([before, foreign, unrelatedReply]); }
      else if (url.searchParams.get("after") === anchorId) { requests.push("after"); result = pack([after]); }
      else { requests.push("unexpected-channel-list"); result = pack([]); }
    } else if (p.endsWith("/channels/members/me/view")) readMarks++;
    else if (p.endsWith("/channels") || p.endsWith("/channels/ids")) result = [channel, other];
    else if (p.includes("/channels/name/") || p === "/api/v4/channels/" + channel.id) result = channel;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(result));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const tmp = path.resolve(os.tmpdir());
  const profile = await fs.mkdtemp(path.join(tmp, "deck-context-e2e-"));
  let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
  const extension = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
  try {
    context = await chromium.launchPersistentContext(profile, {
      channel: "chromium", headless: true, viewport: { width: 1440, height: 720 },
      args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension],
    });
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    const options = await waitForInstalledOptions(context, worker);
    await worker.evaluate(({ origin, teamId, style }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": origin, "mattermostDeck.language.v1": "ja",
      "mattermostDeck.postDisplayStyle.v1": style, "mattermostDeck.reversedPostOrder.v1": "true", "mattermostDeck.theme.v1": "mm-denim",
      "mattermostDeck.drawerOpen.v1": 1, "mattermostDeck.railWidth.v1": 600,
      "mattermostDeck.pollingIntervalSeconds.v1": 3600,
      "mattermostDeck.layout.v1": [{ id: "query", type: "search", teamId, query: "QA",
        width: style === "mattermost" ? 350 : 200 }],
    }), { origin, teamId: team.id, style });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(origin + "/qa/channels/release");
    await options.close();
    await page.bringToFront();
    const read = (action?: "filter" | "menu" | "open") => worker.evaluate(async ({ origin, anchorId, action }) => {
      const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
      if (tab?.id === undefined) return null;
      const [script] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, args: [anchorId, action ?? null], func: (anchorId, action) => {
        const host = document.getElementById("mattermost-deck-root");
        const root = host && chrome.dom.openOrClosedShadowRoot(host);
        const pane = root?.querySelector<HTMLElement>('[data-pane-id="query"]');
        if (!root || !pane) return null;
        const viewport = pane.querySelector<HTMLElement>(".deck-list-viewport");
        const menuSelector = '[data-deck-post-menu="' + anchorId + '"]';
        const selector = action === "filter" ? ".deck-pane-search-toggle" : action === "menu" ? menuSelector
          : action === "open" ? '[data-deck-post-id="' + anchorId + '"] [data-deck-post-surrounding-action]' : null;
        if (selector) {
          const button = pane.querySelector<HTMLButtonElement>(selector);
          if (!button || button.disabled) return null;
          button.focus({ preventScroll: true });
          button.click();
        }
        const preview = pane.querySelector("[data-deck-post-surrounding]");
        const selected = preview?.querySelector("[data-deck-post-surrounding-selected]");
        const box = pane.getBoundingClientRect();
        const menu = pane.querySelector("[data-deck-post-actions-popup]");
        const menuBox = menu?.getBoundingClientRect();
        const actionButton = menu?.querySelector("[data-deck-post-surrounding-action]");
        const actionBox = actionButton?.getBoundingClientRect();
        const canHitAction = actionBox && actionButton?.contains(root.elementFromPoint(
          actionBox.x + actionBox.width / 2, actionBox.y + actionBox.height / 2));
        const avatars = Array.from(preview?.querySelectorAll(".deck-card-avatar") ?? []);
        const back = preview?.querySelector("[data-deck-post-surrounding-back]")?.getBoundingClientRect();
        const avatarsAligned = avatars.every(avatar => {
          const row = avatar.closest(".deck-post-surrounding-item")?.getBoundingClientRect();
          const a = avatar.getBoundingClientRect();
          return !!row && a.height > 0 && a.top >= row.top && a.bottom <= row.bottom + 1 && (!back || a.top >= back.bottom);
        });
        return {
          avatarCount: avatars.length, avatarsAligned,
          menuInsideWindow: Boolean(menuBox && menuBox.left >= 0 && menuBox.right <= innerWidth &&
            menuBox.top >= 0 && menuBox.bottom <= innerHeight),
          menuEscapesPane: Boolean(menuBox && menuBox.width > box.width && menu?.matches(":popover-open")),
          menuOwnsFocus: Boolean(menu?.contains(root.activeElement)),
          menuClickPoint: actionBox && canHitAction ? { x: actionBox.x + actionBox.width / 2,
            y: actionBox.y + actionBox.height / 2 } : null,
          oldScrollTop: viewport?.scrollTop ?? null,
          targetVisible: Boolean(pane.querySelector(menuSelector)),
          menuFocused: root.activeElement?.matches(menuSelector) ?? false,
          focusReturnedInsidePane: Boolean(root.activeElement &&
            (root.activeElement.matches(menuSelector + ", .deck-pane-search input") || root.activeElement === viewport)),
          preview: preview?.textContent ?? null, selected: selected?.textContent ?? null,
          backPoint: back ? { x: back.x + back.width / 2, y: back.y + back.height / 2 } : null,
          nativeHref: preview?.querySelector<HTMLAnchorElement>("[data-deck-native-post-jump]")?.href ?? null,
          query: pane.querySelector<HTMLInputElement>(".deck-pane-search input")?.value ?? null,
          box: { x: box.x, y: box.y, w: box.width, h: box.height },
        };
      } });
      return script.result ?? null;
    }, { origin, anchorId, action });
    await expect.poll(() => read(), { timeout: 15_000 }).toMatchObject({ targetVisible: true, preview: null });
    await expect.poll(() => read("filter")).not.toBeNull();
    await page.keyboard.insertText("QA");
    await expect.poll(() => read()).toMatchObject({ query: "QA", targetVisible: true });
    await expect.poll(async () => (await read())?.oldScrollTop ?? 0).toBeGreaterThan(0);
    const initial = (await read())!;
    const initialScans = scans;
    expect(requests).toEqual([]);
    expect(authorBatches.flat()).not.toContain(neighbor.id);
    const url = page.url();
    const historyLength = await page.evaluate(() => {
      window.history.replaceState({ testBack: "previous" }, "");
      window.history.pushState({ testBack: "current" }, "");
      return window.history.length;
    });
    await expect.poll(() => read("menu")).not.toBeNull();
    expect(requests).toEqual([]);
    await expect.poll(() => read()).toMatchObject({ menuInsideWindow: true, menuEscapesPane: style !== "mattermost", menuClickPoint: expect.any(Object) });
    if (style !== "mattermost") expect(initial.box.w).toBeLessThanOrEqual(202);
    await expect.poll(() => read()).toMatchObject({ menuOwnsFocus: true });
    await page.keyboard.press("Escape");
    await expect.poll(() => read()).toMatchObject({ menuClickPoint: null, focusReturnedInsidePane: true });
    await expect.poll(() => read("menu")).not.toBeNull();
    await expect.poll(() => read()).toMatchObject({ menuInsideWindow: true, menuEscapesPane: style !== "mattermost", menuClickPoint: expect.any(Object) });
    const menuPoint = (await read())!.menuClickPoint!;
    await page.mouse.click(menuPoint.x, menuPoint.y);
    await expect.poll(() => read()).toMatchObject({
      preview: expect.stringContaining(after.message), selected: expect.stringContaining(anchor.message),
      avatarCount: style === "compact" ? 0 : 3, avatarsAligned: true, nativeHref: origin + "/_redirect/pl/" + anchorId,
    });
    const previewState = (await read())!;
    const inContext = previewState.preview!;
    expect(inContext).toContain(before.message);
    await expect.poll(async () => (await read())?.preview).toContain("ken");
    expect(authorBatches.filter(ids => ids.includes(neighbor.id))).toEqual([[neighbor.id]]);
    expect(inContext).not.toContain(foreign.message);
    expect(inContext).not.toContain(unrelatedReply.message);
    expect(inContext.indexOf(before.message)).toBeLessThan(inContext.indexOf(anchor.message));
    expect(inContext.indexOf(anchor.message)).toBeLessThan(inContext.indexOf(after.message));
    expect(requests.filter(request => request === "before" || request === "after").sort()).toEqual(["after", "before"]);
    expect(requests).not.toContain("thread");
    expect(page.url()).toBe(url);
    expect(readMarks).toBe(0);
    if (style === "mattermost") {
      const box = previewState.box, x = Math.ceil(box.x), y = Math.ceil(box.y);
      const file = info.outputPath("Deck-投稿の前後.png");
      await page.screenshot({ path: file, clip: { x, y, width: Math.floor(box.w - 2), height: Math.min(470, Math.floor(box.h - 2), 720 - y) } });
      await info.attach("post-surrounding", { path: file, contentType: "image/png" });
    }
    const point = previewState.backPoint!;
    await dispatchMouseBack(page, point.x, point.y);
    await expect.poll(() => read()).toMatchObject({ preview: null, menuFocused: true, query: "QA" });
    expect(page.url()).toBe(url);
    expect(await page.evaluate(() => [window.history.state.testBack, window.history.length])).toEqual(["current", historyLength]);
    expect(Math.abs((await read())!.oldScrollTop! - initial.oldScrollTop!)).toBeLessThanOrEqual(2);
    expect(scans).toBe(initialScans);
    if (style === "mattermost") {
      // Explicit native navigation must keep this Deck view alive without a document reload.
      await page.evaluate(() => { document.documentElement.dataset.nativeJumpTest = "same-document"; });
      await expect.poll(() => read("menu")).not.toBeNull();
      await expect.poll(() => read("open")).not.toBeNull();
      await expect.poll(() => read()).toMatchObject({ nativeHref: origin + "/_redirect/pl/" + anchorId });
      await worker.evaluate(async origin => {
        const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
        if (tab?.id === undefined) throw new Error("Missing fixture tab");
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => {
          const host = document.getElementById("mattermost-deck-root");
          const jump = host && chrome.dom.openOrClosedShadowRoot(host)?.querySelector<HTMLAnchorElement>("[data-deck-native-post-jump]");
          if (!jump) throw new Error("Missing native jump");
          jump.click();
        } });
      }, origin);
      await expect.poll(() => page.url()).toBe(origin + "/_redirect/pl/" + anchorId);
      await expect(page.locator("html")).toHaveAttribute("data-native-jump-test", "same-document");
      await expect.poll(() => read()).toMatchObject({ query: "QA", selected: expect.stringContaining(anchor.message) });
      expect(readMarks).toBe(0);
    }
    expect(errors).toEqual([]);
  } finally {
    await context?.close();
    await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
    if (path.dirname(path.resolve(profile)) === tmp && path.basename(profile).startsWith("deck-context-e2e-")) {
      await fs.rm(profile, { recursive: true, force: true });
    }
  }
});

