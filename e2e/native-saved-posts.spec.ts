import { chromium, expect, test } from "@playwright/test";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import type { Duplex } from "node:stream";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

for (const realtime of [false, true]) test(`native private Save interop with ${realtime ? "WebSocket" : "polling"}`, async () => {
  const user = { id: "u".repeat(26), username: "reader", notify_props: {} };
  const team = { id: "t".repeat(26), name: "deckqa", display_name: "Deck QA" };
  const channel = { id: "c".repeat(26), name: "town-square", display_name: "Town Square", type: "O", team_id: team.id };
  const root = { id: "r".repeat(26), user_id: user.id, channel_id: channel.id, create_at: Date.now() - 5000, message: "Parent" };
  const reply = { ...root, id: "p".repeat(26), root_id: root.id, create_at: root.create_at + 1000, message: "Exact reply" };
  const older = { ...root, id: "o".repeat(26), create_at: root.create_at - 1000, message: "Already saved beyond the loaded Saved page" };
  const pageOf = (posts: typeof root[]) => ({ order: posts.map(p => p.id), posts: Object.fromEntries(posts.map(p => [p.id, p])) });
  const savedPosts = new Set([older.id]);
  let categoryReads = 0;
  let savedPageReads = 0;
  let rejectWrite = true;
  let wrong404 = false;
  const deckWrites: { method: string; body: unknown; csrf?: string }[] = [];
  const sockets = new Set<Duplex>();
  const prefs = (name: string) => ({ user_id: user.id, category: "flagged_post", name, value: "true" });
  const send = (socket: Duplex, event: string, data: object, target = user.id) => {
    const payload = Buffer.from(JSON.stringify({ event, data, broadcast: { user_id: target } }));
    const header = payload.length <= 125 ? Buffer.from([0x81, payload.length]) : Buffer.from([0x81, 126, payload.length >> 8, payload.length & 255]);
    socket.write(Buffer.concat([header, payload]));
  };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const p = url.pathname;
    if (!p.startsWith("/api/v4/")) {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Set-Cookie", "MMCSRF=fixture-csrf; Path=/; SameSite=Lax");
      res.end('<!doctype html><html><body class="app__body"><main id="root" class="app__content">Synthetic Mattermost Saved interoperability fixture</main></body></html>');
      return;
    }
    let result: unknown = [];
    const prefix = req.headers["x-requested-with"] === "XMLHttpRequest" ? "/api/v4/users/me/preferences" : "/api/v4/users/" + user.id + "/preferences";
    if (p === prefix + "/flagged_post") {
      categoryReads++;
      if (wrong404 || !savedPosts.size) {
        res.statusCode = 404;
        result = { id: wrong404 ? "api.context.404.app_error" : "api.preference.preferences_category.get.app_error" };
      } else result = [...savedPosts].map(prefs);
    } else if (req.method === "PUT" && p === prefix || req.method === "POST" && p === prefix + "/delete") {
      let raw = "";
      for await (const chunk of req) raw += chunk;
      const body = JSON.parse(raw);
      const deck = req.headers["x-requested-with"] === "XMLHttpRequest";
      if (deck) deckWrites.push({ method: req.method, body, csrf: req.headers["x-csrf-token"] as string | undefined });
      if (deck && rejectWrite) { res.statusCode = 403; result = { id: "fixture.denied" }; }
      else {
        const change = body[0] as { name: string };
        const add = req.method === "PUT";
        if (add) savedPosts.add(change.name); else savedPosts.delete(change.name);
        result = { status: "OK" };
        for (const socket of sockets) send(socket, add ? "preferences_changed" : "preferences_deleted", { preferences: JSON.stringify(body) });
      }
    } else if (p === "/api/v4/users/me/posts/flagged") {
      savedPageReads++;
      // Model an older saved post outside the bounded feed window. Its absence
      // must never be used to guess the Save action for it.
      result = pageOf([reply, root].filter(post => savedPosts.has(post.id)));
    } else if (p === "/api/v4/users/me") result = user;
    else if (p === "/api/v4/users/ids") result = [user];
    else if (p === "/api/v4/users/me/teams") result = [team];
    else if (p === "/api/v4/system/ping") result = { status: "OK" };
    else if (p === `/api/v4/channels/${channel.id}/posts`) result = pageOf([reply, root, older]);
    else if (p.endsWith("/channels")) result = [channel];
    else if (p.includes("/channels/name/") || p === `/api/v4/channels/${channel.id}`) result = channel;
    else if (p.endsWith(`/members/${user.id}`)) result = { last_viewed_at: 0 };
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(result));
  });
  server.on("upgrade", (req, socket) => {
    const accept = createHash("sha1").update(String(req.headers["sec-websocket-key"]) + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
    socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + accept + "\r\n\r\n");
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    send(socket, "hello", { user_id: user.id });
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), "deck-native-saved-test-"));
  let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
  try {
    const extension = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
    context = await chromium.launchPersistentContext(profile, { channel: "chromium", headless: true, viewport: { width: 1440, height: 800 },
      args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension] });
    const sw = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    const welcome = await waitForInstalledOptions(context, sw);
    await sw.evaluate(({ origin, team, channel, realtime }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": origin, "mattermostDeck.language.v1": "en", "mattermostDeck.theme.v1": "mm-denim",
      "mattermostDeck.drawerOpen.v1": 1, "mattermostDeck.railWidth.v1": 820, "mattermostDeck.pollingIntervalSeconds.v1": 15,
      "mattermostDeck.wsPat.v1": realtime ? "fixture-token" : "", "mattermostDeck.persistPat.v1": "true",
      "mattermostDeck.layout.v1": [
        { id: "watch", type: "channelWatch", teamId: team.id, channelId: channel.id, width: 350 },
        { id: "saved", type: "saved", width: 300 },
      ],
    }), { origin, team, channel, realtime });
    const page = await context.newPage();
    const pageErrors: string[] = [];
    page.on("pageerror", e => pageErrors.push(e.message));
    await page.goto(origin + "/deckqa/channels/town-square");
    await page.bringToFront();
    await welcome.close();
    const view = (selector: string, click = false) => sw.evaluate(async ({ origin, selector, click }) => {
      const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin + "/deckqa/"));
      if (tab?.id === undefined) return null;
      const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, args: [{ selector, click }], func: ({ selector, click }) => {
        const host = document.getElementById("mattermost-deck-root");
        const root = host && chrome.dom.openOrClosedShadowRoot(host);
        const node = root?.querySelector<HTMLElement>(selector);
        if (!root || !node) return null;
        if (click) { node.focus({ preventScroll: true }); node.click(); }
        return { status: node.getAttribute("data-deck-native-save-status"), disabled: node.getAttribute("aria-disabled"),
          text: node.textContent, focused: root.activeElement === node };
      } });
      return result ?? null;
    }, { origin, selector, click });
    const savedPane = '[data-pane-id="saved"]';
    const watch = '[data-pane-id="watch"]';
    const menu = (pane: string, id: string) => `${pane} [data-deck-post-menu="${id}"]`;
    const action = (pane: string, id: string) => `${pane} [data-deck-native-save="${id}"]`;
    const savedRow = (id: string) => `${savedPane} [data-deck-post-id="${id}"]`;
    await expect.poll(() => view(menu(watch, reply.id)), { timeout: 15_000 }).not.toBeNull();
    await expect.poll(() => savedPageReads).toBeGreaterThan(0);
    if (realtime) await expect.poll(() => sockets.size).toBe(1);
    expect(categoryReads).toBe(0);
    expect(await view(savedRow(older.id))).toBeNull();
    await view(menu(watch, older.id), true);
    await expect.poll(() => view(action(watch, older.id))).toMatchObject({ status: "saved", text: "Remove from Saved" });
    await page.keyboard.press("Escape");

    wrong404 = true;
    await view(menu(watch, reply.id), true);
    await expect.poll(() => view(action(watch, reply.id))).toMatchObject({ status: "retry" });
    expect(deckWrites).toEqual([]);
    wrong404 = false;
    await view(action(watch, reply.id), true);
    await expect.poll(() => view(action(watch, reply.id))).toMatchObject({ status: "unsaved", text: "Save in Mattermost" });
    await view(action(watch, reply.id), true);
    await expect.poll(() => view(action(watch, reply.id))).toMatchObject({ status: "retry" });
    expect(deckWrites).toHaveLength(1);
    expect(savedPosts.has(reply.id)).toBe(false);
    rejectWrite = false;
    await view(action(watch, reply.id), true); // Recheck, not a silent retry.
    await expect.poll(() => view(action(watch, reply.id))).toMatchObject({ status: "unsaved" });
    expect(deckWrites).toHaveLength(1);
    const readsBeforeDeckSave = savedPageReads;
    await view(action(watch, reply.id), true);
    await expect.poll(() => view(action(watch, reply.id))).toMatchObject({ status: "saved" });
    await expect.poll(() => view(savedRow(reply.id))).not.toBeNull();
    expect(savedPageReads).toBe(readsBeforeDeckSave + 1);
    expect(deckWrites[1]).toEqual({ method: "PUT", body: [prefs(reply.id)], csrf: "fixture-csrf" });
    const preferencesPath = `${origin}/api/v4/users/${user.id}/preferences`;
    const fromNative = await page.request.get(preferencesPath + "/flagged_post");
    expect(await fromNative.json()).toContainEqual(prefs(reply.id));

    // Native unsave emits the Mattermost preference event; in polling mode
    // shorten just the next already-existing two-minute Saved timer.
    expect((await page.request.post(preferencesPath + "/delete", { data: [{ user_id: user.id, category: "flagged_post", name: reply.id }] })).ok()).toBe(true);
    if (!realtime) {
      const resized = await sw.evaluate(async origin => {
        const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin + "/deckqa/"));
        if (tab?.id === undefined) return false;
        const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => {
          const nativeTimer = window.setTimeout;
          let changed = false;
          window.setTimeout = ((handler: TimerHandler, timeout?: number, ...args: unknown[]) => {
            // Do not advance into the REST burst-cache window (1s).
            if (timeout === 120_000) { changed = true; timeout = 1250; }
            return nativeTimer(handler, timeout, ...args);
          }) as typeof window.setTimeout;
          try { document.dispatchEvent(new Event("visibilitychange")); } finally { window.setTimeout = nativeTimer; }
          return changed;
        } });
        return result;
      }, origin);
      expect(resized).toBe(true);
    }
    await expect.poll(() => view(savedRow(reply.id))).toBeNull();
    // In polling mode reopening the menu revalidates beyond the loaded page.
    if (!realtime) {
      if (await view(action(watch, reply.id))) await view(menu(watch, reply.id), true);
      await expect.poll(() => view(action(watch, reply.id))).toBeNull();
      await view(menu(watch, reply.id), true);
    }
    await expect.poll(() => view(action(watch, reply.id))).toMatchObject({ status: "unsaved" });

    await view(action(watch, reply.id), true);
    await expect.poll(() => view(savedRow(reply.id))).not.toBeNull();
    await page.keyboard.press("Escape");
    await view(menu(savedPane, reply.id), true);
    await expect.poll(() => view(action(savedPane, reply.id))).toMatchObject({ status: "saved" });
    await view(action(savedPane, reply.id), true);
    await expect.poll(() => view(savedRow(reply.id))).toBeNull();
    await expect.poll(() => view(savedPane + " [data-pane-settings-toggle]")).toMatchObject({ focused: true });
    expect(deckWrites.at(-1)).toEqual({ method: "POST", body: [{ user_id: user.id, category: "flagged_post", name: reply.id }], csrf: "fixture-csrf" });
    expect([...savedPosts]).toEqual([older.id]);
    expect(pageErrors).toEqual([]);
  } finally {
    await context?.close();
    for (const socket of sockets) socket.destroy();
    await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
    if (path.dirname(path.resolve(profile)) === path.resolve(os.tmpdir()) && path.basename(profile).startsWith("deck-native-saved-test-")) {
      await fs.rm(profile, { recursive: true, force: true });
    }
  }
});
