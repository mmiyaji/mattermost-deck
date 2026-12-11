import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import { performance } from "node:perf_hooks";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

for (const backwardsMs of [0, 26_000]) {
  test(`manual refresh resumes after a normal response with a ${backwardsMs}ms wall-clock adjustment`, async () => {
    test.setTimeout(30_000);
    const user = { id: "u".repeat(26), username: "alice", notify_props: {} };
    const team = { id: "t".repeat(26), name: "work", display_name: "Fixture Team" };
    const channel = { id: "c".repeat(26), team_id: team.id, name: "town-square", display_name: "Town Square", type: "O" };
    const post = { user_id: user.id, channel_id: channel.id, id: "p".repeat(26), message: "Original fixture post", create_at: Date.now() - 5000 };
    const update = { ...post, id: "q".repeat(26), message: "Updated fixture post", create_at: post.create_at + 1000 };
    let gate: Promise<void> | undefined;
    let release: (() => void) | undefined;
    let heldReads = 0;

    const server = createServer(async (req, res) => {
      const route = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
      if (!route.startsWith("/api/v4/")) {
        res.setHeader("content-type", "text/html; charset=utf-8");
        res.end('<!doctype html><html lang="en"><body class="app__body"><main id="root" class="app__content"><h1>Town Square</h1></main></body></html>');
        return;
      }
      res.setHeader("content-type", "application/json");
      let data: unknown = [];
      if (route === "/api/v4/users/me") data = user;
      else if (route === "/api/v4/users/me/teams") data = [team];
      else if (route === "/api/v4/users/ids") data = [user];
      else if (route === "/api/v4/system/ping") data = { status: "OK" };
      else if (route === `/api/v4/channels/${channel.id}/posts`) {
        const active = gate;
        if (active) { heldReads++; await active; }
        const posts = active ? [update, post] : [post];
        data = { order: posts.map(p => p.id), posts: Object.fromEntries(posts.map(p => [p.id, p])) };
      } else if (route.endsWith("/channels")) { if (gate && route.includes("/users/me/teams/")) await gate; data = [channel]; }
      else if (route.includes("/channels/name/") || route === `/api/v4/channels/${channel.id}`) data = channel;
      else if (route.endsWith(`/members/${user.id}`)) data = { last_viewed_at: 0 };
      res.end(JSON.stringify(data));
    });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const profile = await fs.mkdtemp(path.join(os.tmpdir(), "deck-manual-refresh-clock-"));
    const extension = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
    let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
    try {
      context = await chromium.launchPersistentContext(profile, {
        channel: "chromium", headless: true, viewport: { width: 1360, height: 600 },
        args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
      });
      const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
      const welcome = await waitForInstalledOptions(context, worker);
      await worker.evaluate(({ origin, team, channel }) => chrome.storage.local.set({
        "mattermostDeck.serverUrl.v1": origin,
        "mattermostDeck.language.v1": "en",
        "mattermostDeck.postDisplayStyle.v1": "mattermost",
        "mattermostDeck.railWidth.v1": 570,
        "mattermostDeck.pollingIntervalSeconds.v1": 3600,
        "mattermostDeck.wsPat.v1": "",
        "mattermostDeck.layout.v1": [{ id: "watch", type: "channelWatch", teamId: team.id, channelId: channel.id, width: 510 }],
      }), { origin, team, channel });
      const page = await context.newPage();
      await page.goto(`${origin}/work/channels/${channel.name}`);
      await page.bringToFront();
      await welcome.close();

      const read = async (action: "read" | "title" | "refresh" | "adjust" = "read") => worker.evaluate(async ({ origin, action, backwardsMs }) => {
        const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin + "/work/"));
        if (tab?.id === undefined) return null;
        const [{ result }] = await chrome.scripting.executeScript({
          target: { tabId: tab.id }, args: [{ action, backwardsMs }], func: ({ action, backwardsMs }) => {
            const host = document.getElementById("mattermost-deck-root");
            const root = host && chrome.dom.openOrClosedShadowRoot(host);
            const pane = root?.querySelector('[data-pane-id="watch"]');
            const title = pane?.querySelector<HTMLButtonElement>("[data-pane-settings-toggle]");
            const refresh = pane?.querySelector<HTMLButtonElement>('.deck-pane-settings:popover-open button[data-pane-control="refresh"]');
            let adjustedBy: number | null = null;
            if (action === "title") title?.focus();
            if (action === "refresh") refresh?.focus();
            if (action === "adjust") {
              const now = Date.now.bind(Date);
              Date.now = () => now() - backwardsMs;
              adjustedBy = now() - Date.now();
            }
            return { titleFocused: root?.activeElement === title && Boolean(title),
              refreshFocused: root?.activeElement === refresh && Boolean(refresh), disabled: refresh?.disabled ?? null,
              text: pane?.querySelector(".deck-post-list")?.textContent ?? "", adjustedBy };
          },
        });
        return result ?? null;
      }, { origin, action, backwardsMs });

      await expect.poll(read).toMatchObject({ text: expect.stringContaining(post.message) });
      // The client coalesces duplicate GETs within one second of the initial load.
      await new Promise(resolve => setTimeout(resolve, 1250));
      expect(await read("title")).toMatchObject({ titleFocused: true });
      await page.keyboard.press("Enter");
      await expect.poll(read).toMatchObject({ disabled: false });
      expect(await read("refresh")).toMatchObject({ refreshFocused: true, disabled: false });
      gate = new Promise<void>(resolve => { release = resolve; });
      await page.keyboard.press("Enter");
      await expect.poll(() => heldReads).toBeGreaterThan(0);
      expect(await read()).toMatchObject({ disabled: true });
      const { adjustedBy } = (await read("adjust"))!;
      expect(adjustedBy).toBeGreaterThanOrEqual(backwardsMs - 1);
      expect(adjustedBy).toBeLessThanOrEqual(backwardsMs + 1);
      const started = performance.now();
      release!();
      await expect.poll(read, { timeout: 4000 }).toMatchObject({ text: expect.stringContaining(update.message) });
      console.log(JSON.stringify({ backwardsMs, heldReads, responseElapsedMs: Math.round(performance.now() - started), afterResponse: await read() }));
      await expect.poll(async () => (await read())?.disabled, { timeout: 5000 }).toBe(false);
    } finally {
      release?.();
      await context?.close();
      await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
      await fs.rm(profile, { recursive: true, force: true });
    }
  });
}
