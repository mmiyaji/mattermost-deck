import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

test("native edit and pin markers stay distinct in the regular, grouped, and compact Deck feed", async ({}, info) => {
  const owner = { id: "u".repeat(26), username: "tester", first_name: "Aki", last_name: "Sato" };
  const other = { id: "m".repeat(26), username: "mika", first_name: "Mika", last_name: "Tanaka" };
  const team = { id: "t".repeat(26), name: "testteam", display_name: "Header QA" };
  const channel = { id: "c".repeat(26), team_id: team.id, name: "town-square", display_name: "Off-Topic QA", type: "O" };
  const editAt = Date.now() - 30_000;
  const created = editAt - 8 * 60_000;
  const createPost = (digit: string, user_id: string, elapsed: number, message: string, edit = 0, pinned = false) => ({
    id: "p".repeat(25) + digit, channel_id: channel.id, user_id, create_at: created + elapsed, message,
    update_at: editAt, edit_at: edit, file_ids: [], is_pinned: pinned,
  });
  const existing = createPost("1", owner.id, 0, "確認リストを更新しました。", editAt);
  const initiallyUnedited = createPost("2", owner.id, 2_000, "この投稿はまだ編集していません。");
  const metadataOnly = createPost("3", other.id, 5_000, "ありがとう、午後に確認します。");
  const pinnedImportant = { ...existing, is_pinned: true, metadata: { priority: { priority: "important" } } };
  const unpinnedSaved = { ...metadataOnly, props: { is_pinned: true, is_marked: true } };
  const posts = [unpinnedSaved, initiallyUnedited, pinnedImportant];
  const postRefetches: string[] = [];
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const p = url.pathname;
    if (!p.startsWith("/api/v4/")) {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end('<!doctype html><html lang="ja"><body class="app__body"><main id="root" class="app__content"><h1>Mattermost fixture</h1></main></body></html>');
      return;
    }
    let result: unknown = [];
    if (p === "/api/v4/users/me") result = owner;
    else if (p === "/api/v4/users/ids") result = [owner, other];
    else if (p === "/api/v4/users/me/teams") result = [team];
    else if (p === "/api/v4/system/ping") result = { status: "OK" };
    else if (p === "/api/v4/channels/" + channel.id + "/posts" || p.endsWith("/posts/search")) {
      const rows = Number(url.searchParams.get("page") ?? 0) > 0 ? [] : posts;
      result = { order: rows.map(post => post.id), posts: Object.fromEntries(rows.map(post => [post.id, post])) };
    } else if (p.startsWith("/api/v4/posts/")) {
      if (posts.some(post => p === "/api/v4/posts/" + post.id)) postRefetches.push(p);
      result = posts.find(post => p === "/api/v4/posts/" + post.id) ?? [];
    }
    else if (p.endsWith("/channels/name/town-square") || p.endsWith("/channels/" + channel.id)) result = channel;
    else if (p.endsWith("/channels/ids") || p.endsWith("/channels")) result = [channel];
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(result));
  });
  const { wsServer: WebSocketServer } = createRequire(import.meta.url)("playwright-core/lib/utilsBundle");
  const sockets = new WebSocketServer({ server, path: "/api/v4/websocket" });
  let emitEdit: ((post: typeof existing) => void) | undefined;
  sockets.on("connection", (ws: any) => {
    ws.on("message", (raw: Buffer) => {
      const message = JSON.parse(String(raw));
      ws.send(JSON.stringify({ status: "OK", seq_reply: message.seq }));
      if (message.action === "authentication_challenge") {
        ws.send(JSON.stringify({ event: "hello", broadcast: { user_id: owner.id } }));
        emitEdit = post => ws.send(JSON.stringify({
          event: "post_edited", data: { post: JSON.stringify(post), channel_type: "O", team_id: team.id },
          broadcast: { channel_id: channel.id },
        }));
      }
    });
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const tmpRoot = path.resolve(os.tmpdir());
  const profile = await fs.mkdtemp(path.join(tmpRoot, "deck-edited-posts-"));
  const extension = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
  let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
  try {
    context = await chromium.launchPersistentContext(profile, {
      channel: "chromium", headless: true, viewport: { width: 1400, height: 900 },
      args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension],
    });
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    const options = await waitForInstalledOptions(context, worker);
    await worker.evaluate(({ origin, team, channel }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": origin, "mattermostDeck.language.v1": "ja",
      "mattermostDeck.postDisplayStyle.v1": "mattermost", "mattermostDeck.theme.v1": "light",
      "mattermostDeck.drawerOpen.v1": 1, "mattermostDeck.reversedPostOrder.v1": "true", "mattermostDeck.railWidth.v1": 950,
      "mattermostDeck.wsPat.v1": "fixture-pat", "mattermostDeck.persistPat.v1": "true",
      "mattermostDeck.pollingIntervalSeconds.v1": 3600,
      "mattermostDeck.layout.v1": [
        { id: "watch", type: "channelWatch", teamId: team.id, channelId: channel.id, width: 260 },
        { id: "merged", type: "mergedWatch", teamId: team.id, channelIds: [channel.id], width: 290 },
        { id: "search", type: "search", teamId: team.id, query: "fixture", width: 350 },
      ],
    }), { origin, team, channel });
    const page = await context.newPage();
    const errors: Error[] = [];
    page.on("pageerror", error => errors.push(error));
    await page.goto(origin + "/testteam/channels/town-square");
    await options.close();
    await page.bringToFront();
    const read = (paneId = "watch") => worker.evaluate(async ({ origin, paneId }) => {
      const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
      if (tab?.id === undefined) return null;
      const [script] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, args: [paneId], func: (id: string) => {
        const host = document.getElementById("mattermost-deck-root");
        const root = host && chrome.dom.openOrClosedShadowRoot(host);
        const pane = root?.querySelector<HTMLElement>(`[data-pane-id="${CSS.escape(id)}"]`);
        if (!pane) return null;
        const rows = Array.from(pane.querySelectorAll<HTMLElement>('[data-deck-post-rendered="true"]'));
        return {
          style: root?.querySelector(".deck-shell")?.getAttribute("data-post-style"),
          rows: rows.map(row => {
            const marker = row.querySelector<HTMLTimeElement>(".deck-post-edited");
            const pinned = row.querySelector<HTMLElement>("[data-deck-post-pinned]");
            return {
              id: row.dataset.deckPostId, text: marker?.textContent ?? null, date: marker?.dateTime,
              title: marker?.title, attachedToTime: !!marker?.closest(".deck-post-time-meta")?.querySelector("strong, time:not(.deck-post-edited), .deck-post-compact-time"),
              pinned: pinned ? {
                label: pinned.textContent, tooltip: pinned.dataset.deckTooltip, tag: pinned.tagName,
                clipped: Math.max(0, pinned.getBoundingClientRect().right - row.getBoundingClientRect().right),
                byline: !!pinned.closest(".deck-post-time-meta"),
              } : null,
              priority: row.querySelector<HTMLElement>("[data-deck-post-priority]")?.dataset.deckPostPriority ?? null,
              grouped: !!row.querySelector(".deck-card--post-grouped"),
              compact: !!row.querySelector(".deck-post-compact-line"),
              body: row.querySelector(".deck-post-disclosure-content, .deck-post-compact-body")?.textContent,
              clipped: marker ? Math.max(0, marker.getBoundingClientRect().right - row.getBoundingClientRect().right) : 0,
            };
          }),
        };
      } });
      return script.result;
    }, { origin, paneId });
    const all = [existing.id, initiallyUnedited.id, metadataOnly.id];
    const marked = { text: "編集済み", title: expect.stringMatching(/^最終編集：.+/), attachedToTime: true, clipped: 0 };
    const pinBadge = { label: "ピン留め", tooltip: "ピン留め", tag: "SPAN", clipped: 0, byline: true };
    await expect.poll(read).toMatchObject({ style: "mattermost", rows: [
      { id: all[0], ...marked, date: new Date(editAt).toISOString(), grouped: false, pinned: pinBadge, priority: "important" },
      { id: all[1], text: null, grouped: true, pinned: null },
      { id: all[2], text: null, pinned: null },
    ] });
    for (const pane of ["merged", "search"]) {
      await expect.poll(() => read(pane)).toMatchObject({ rows: expect.arrayContaining([
        { id: all[0], pinned: pinBadge, priority: "important" },
        { id: all[1], pinned: null },
        { id: all[2], pinned: null },
      ].map(row => expect.objectContaining(row))) });
    }
    await expect.poll(() => !!emitEdit).toBe(true);
    const initialRefetchCount = postRefetches.length;
    const pinnedOnly = { ...initiallyUnedited, is_pinned: true, update_at: editAt + 500 };
    emitEdit!(pinnedOnly);
    await expect.poll(read).toMatchObject({ rows: [
      { id: all[0], ...marked, pinned: pinBadge, priority: "important" },
      { id: all[1], text: null, pinned: pinBadge, grouped: true },
      { id: all[2], text: null, pinned: null },
    ] });
    await expect.poll(() => read("merged")).toMatchObject({ rows: expect.arrayContaining([
      expect.objectContaining({ id: all[1], pinned: pinBadge, text: null }),
    ]) });
    emitEdit!({ ...pinnedOnly, is_pinned: false, update_at: editAt + 750 });
    await expect.poll(read).toMatchObject({ rows: [
      { id: all[0], ...marked, pinned: pinBadge },
      { id: all[1], text: null, pinned: null, grouped: true },
      { id: all[2], text: null, pinned: null },
    ] });
    await expect.poll(() => read("merged")).toMatchObject({ rows: expect.arrayContaining([
      expect.objectContaining({ id: all[1], pinned: null, text: null }),
    ]) });
    const edited = { ...initiallyUnedited, message: "WebSocketで編集した投稿です。", edit_at: editAt + 1000, update_at: editAt + 1000 };
    emitEdit!(edited);
    await expect.poll(read).toMatchObject({ rows: [
      { id: all[0], ...marked, pinned: pinBadge }, { id: all[1], ...marked, body: edited.message, date: new Date(edited.edit_at).toISOString(), grouped: true, pinned: null },
      { id: all[2], text: null, pinned: null },
    ] });
    expect(postRefetches).toHaveLength(initialRefetchCount);
    posts[1] = edited;
    await worker.evaluate(() => chrome.storage.local.set({ "mattermostDeck.postDisplayStyle.v1": "compact" }));
    await expect.poll(read).toMatchObject({ style: "compact", rows: [
      { id: all[0], ...marked, compact: true, pinned: pinBadge, priority: "important" },
      { id: all[1], ...marked, compact: true, pinned: null },
      { id: all[2], text: null, pinned: null },
    ] });
    await page.reload();
    await expect.poll(read).toMatchObject({ style: "compact", rows: [
      { id: all[0], ...marked, pinned: pinBadge, priority: "important" },
      { id: all[1], ...marked, date: new Date(edited.edit_at).toISOString(), pinned: null },
      { id: all[2], text: null, pinned: null },
    ] });
    expect(errors.map(error => error.message)).toEqual([]);
    await info.attach("post-edit-and-pin-state", { body: JSON.stringify(await read(), null, 2), contentType: "application/json" });
  } finally {
    await context?.close();
    for (const client of sockets.clients) client.terminate();
    sockets.close();
    await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
    if (path.dirname(path.resolve(profile)) === tmpRoot && path.basename(profile).startsWith("deck-edited-posts-")) {
      await fs.rm(profile, { recursive: true, force: true });
    }
  }
});

