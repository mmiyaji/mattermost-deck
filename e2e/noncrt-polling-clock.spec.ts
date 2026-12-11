import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

test("polling finds an implicit root reply after a backward clock change", async () => {
  test.setTimeout(75_000);
  const user = { id: "u".repeat(26), username: "reader", notify_props: { comments: "root", mention_keys: "reader" } };
  const author = { id: "a".repeat(26), username: "author" };
  const team = { id: "t".repeat(26), name: "clock", display_name: "Clock tests" };
  const home = { id: "h".repeat(26), team_id: team.id, name: "town-square", display_name: "Town Square", type: "O", delete_at: 0 };
  const target = { id: "c".repeat(26), team_id: team.id, name: "root-replies", display_name: "Root replies", type: "O", delete_at: 0 };
  const channels = [home, target];
  const startAt = Date.now() - 120_000;
  const root = { id: "p".repeat(26), channel_id: target.id, user_id: user.id, message: "Root owned by the reader", create_at: startAt, update_at: startAt };
  const reply = { id: "r".repeat(26), channel_id: target.id, user_id: author.id, root_id: root.id, message: "Plain reply without an at-token", create_at: startAt + 2000, update_at: startAt + 2000 };
  let sent = false;
  let targetMembershipReads = 0;
  const postPayload = (posts: [typeof root] | [typeof reply, typeof root] | []) => ({
    order: posts.map(post => post.id), posts: Object.fromEntries(posts.map(post => [post.id, post])),
  });
  const server = createServer(async (req, res) => {
    const route = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
    if (!route.startsWith("/api/v4/")) {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end('<!doctype html><html lang="en"><body class="app__body"><main id="root" class="app__content"><h1>Town Square</h1></main></body></html>');
      return;
    }
    const api = route.slice("/api/v4".length);
    let data: unknown = [];
    if (api === "/system/ping") data = { status: "OK" };
    else if (api === "/users/me") data = user;
    else if (api === "/users/ids") data = [user, author];
    else if (api === "/users/me/teams") data = [team];
    else if (api === "/teams/ids") data = [team];
    else if (api.startsWith("/config/client")) data = { CollapsedThreads: "disabled" };
    else if (api.endsWith("/teams/unread")) data = [{ team_id: team.id, msg_count: +sent, mention_count: +sent }];
    else if (api.endsWith("/channels/members")) {
      if (sent) targetMembershipReads++;
      data = channels.map(channel => ({
        user_id: user.id, channel_id: channel.id, last_viewed_at: startAt + 1000,
        mention_count: channel.id === target.id ? +sent : 0,
        msg_count: channel.id === target.id ? 1 + Number(sent) : 0,
      }));
    } else if (api.endsWith("/posts/search")) data = postPayload([]);
    else if (api === `/channels/${target.id}/posts` || api === `/posts/${root.id}/thread`) data = postPayload(sent ? [reply, root] : [root]);
    else if (api.endsWith("/posts")) data = postPayload([]);
    else if (api === "/posts/ids") {
      let body = "";
      for await (const part of req) body += part;
      const ids: string[] = JSON.parse(body);
      data = [root, ...(sent ? [reply] : [])].filter(post => ids.includes(post.id));
    } else if (api === `/posts/${root.id}`) data = root;
    else if (api.endsWith("/name/town-square") || api === `/channels/${home.id}`) data = home;
    else if (api === `/channels/${target.id}`) data = target;
    else if (api.endsWith("/channels") || api === "/channels/ids") data = channels;
    else if (api === "/teams/name/clock") data = team;
    else if (api.includes("/threads")) data = { total: 0, total_unread_threads: 0, threads: [] };
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(data));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), "deck-root-reply-clock-"));
  const ext = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
  let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
  try {
    context = await chromium.launchPersistentContext(profile, {
      channel: "chromium", headless: true, viewport: { width: 1400, height: 820 },
      args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
    });
    const sw = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    const options = await waitForInstalledOptions(context, sw);
    await sw.evaluate(({ origin, teamId }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": origin,
      "mattermostDeck.pollingIntervalSeconds.v1": "15",
      "mattermostDeck.wsPat.v1": "",
      "mattermostDeck.layout.v1": [{ id: "mentions", type: "mentions", teamId, unreadOnly: true }],
    }), { origin, teamId: team.id });
    const page = await context.newPage();
    await page.addInitScript(() => localStorage.setItem("mattermostDeck.debugLogs", "1"));
    await page.goto(`${origin}/clock/channels/town-square`);
    await page.bringToFront();
    await options.close();
    const inspect = (shift = false) => sw.evaluate(async ({ url, shift, replyId }) => {
      const tab = (await chrome.tabs.query({})).find(entry => entry.url === url);
      if (tab?.id === undefined) return null;
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id }, args: [{ shift, replyId }], func: ({ shift, replyId }) => {
          const host = document.getElementById("mattermost-deck-root");
          const root = host && chrome.dom.openOrClosedShadowRoot(host);
          const pane = root?.querySelector('[data-deck-column-id="mentions"]');
          if (!pane) return null;
          let rollback: number | undefined;
          if (shift) {
            const actualNow = Date.now.bind(Date);
            Date.now = () => actualNow() - 26_000;
            rollback = actualNow() - Date.now();
          }
          const columnState = (window as typeof window & {
            __mattermostDeckDebugColumnState?: Record<string, {
              postStatus: string; mentionLoadActive: boolean; mentionCount: number;
            }>;
          }).__mattermostDeckDebugColumnState?.mentions;
          return {
            status: columnState?.postStatus,
            active: columnState?.mentionLoadActive,
            badge: columnState?.mentionCount,
            replyVisible: !!pane.querySelector('[data-deck-post-id="' + replyId + '"]'),
            rollback,
          };
        },
      });
      return result ?? null;
    }, { url: page.url(), shift, replyId: reply.id });
    await expect.poll(() => inspect(), { timeout: 15_000 }).toMatchObject({ status: "ready", active: false, badge: 0, replyVisible: false });
    expect((await inspect(true))?.rollback).toBeGreaterThanOrEqual(25_999);

    // Only polling can discover this reply; search deliberately returns no
    // rows, and there are no direct chats or incoming WebSocket messages.
    sent = true;
    await expect.poll(async () => ({ ...(await inspect()), membershipChecked: targetMembershipReads > 0 }), {
      timeout: 34_000,
    }).toMatchObject({ status: "ready", active: false, badge: 1, replyVisible: true, membershipChecked: true });
  } finally {
    await context?.close();
    await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
    await fs.rm(profile, { recursive: true, force: true });
  }
});
