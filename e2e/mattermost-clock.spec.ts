import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

test("Deck follows or overrides Mattermost names, clocks and date boundaries without per-post preference requests", async () => {
  const user = { id: "u".repeat(26), username: "tester", nickname: "Night Owl", first_name: "Ada", last_name: "Tester", timezone: {
    useAutomaticTimezone: "false", manualTimezone: "Asia/Tokyo",
  } };
  const team = { id: "t".repeat(26), name: "testteam", display_name: "Test Team" };
  const channel = { id: "c".repeat(26), team_id: team.id, name: "town-square", display_name: "Town Square", type: "O" };
  const tokyoDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit" }).format(Date.now());
  const midnight = Date.parse(tokyoDate + "T00:00:00+09:00");
  const posts = [5, -5].map((offset, i) => ({ id: "p".repeat(25) + i, user_id: user.id, channel_id: channel.id,
    message: "@tester, fixture " + i + " @tester.other tester@example.test", create_at: midnight + offset * 60_000 }));
  let hour24: string | null = "false";
  let preferenceReads = 0;
  let preferenceWrites = 0;
  let nameFormat = "nickname_full_name";
  const namePreference = () => ({ user_id: user.id, category: "display_settings", name: "name_format", value: nameFormat });
  const preference = (value: string) => ({ user_id: user.id, category: "display_settings", name: "use_military_time", value });
  const server = createServer((req, res) => {
    const pathname = new URL(req.url ?? "/", "http://localhost").pathname;
    if (!pathname.startsWith("/api/v4/")) {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end('<!doctype html><html lang="en"><body class="app__body"><main id="root" class="app__content"><h1>Mattermost fixture</h1></main></body></html>');
      return;
    }
    let result: unknown = [];
    if (pathname === "/api/v4/users/me") result = user;
    else if (pathname === "/api/v4/users/ids") result = [user];
    else if (pathname === "/api/v4/users/me/teams") result = [team];
    else if (pathname === "/api/v4/system/ping") result = { status: "OK" };
    else if (pathname === `/api/v4/users/${user.id}/preferences`) {
      preferenceReads++;
      if (req.method !== "GET") preferenceWrites++;
      result = [namePreference(), ...(hour24 === null ? [] : [preference(hour24)])];
    } else if (pathname === `/api/v4/channels/${channel.id}/posts`) {
      result = { order: posts.map(post => post.id), posts: Object.fromEntries(posts.map(post => [post.id, post])) };
    } else if (pathname.endsWith("/channels/name/town-square") || pathname.endsWith(`/channels/${channel.id}`)) result = channel;
    else if (pathname.endsWith("/channels") || pathname.endsWith("/channels/ids")) result = [channel];
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(result));
  });
  const { wsServer: WebSocketServer } = createRequire(import.meta.url)("playwright-core/lib/utilsBundle");
  const sockets = new WebSocketServer({ server, path: "/api/v4/websocket" });
  let emit: ((event: string, data: unknown) => void) | undefined;
  sockets.on("connection", (ws: any) => {
    ws.on("message", (raw: Buffer) => {
      const message = JSON.parse(String(raw));
      ws.send(JSON.stringify({ status: "OK", seq_reply: message.seq }));
      if (message.action === "authentication_challenge") {
        ws.send(JSON.stringify({ event: "hello", broadcast: { user_id: user.id } }));
        emit = (event, data) => ws.send(JSON.stringify({ event, data, broadcast: { user_id: user.id } }));
      }
    });
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), "deck-clock-fixture-"));
  const extension = path.resolve("dist");
  let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
  try {
    context = await chromium.launchPersistentContext(profile, { channel: "chromium", headless: true,
      timezoneId: "UTC", viewport: { width: 1500, height: 850 },
      args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension] });
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    const options = await waitForInstalledOptions(context, worker);
    await worker.evaluate(({ origin, team, channel }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": origin,
      "mattermostDeck.language.v1": "en",
      "mattermostDeck.postDisplayStyle.v1": "mattermost",
      "mattermostDeck.wsPat.v1": "fixture-pat",
      "mattermostDeck.persistPat.v1": "true",
      "mattermostDeck.pollingIntervalSeconds.v1": "300",
      "mattermostDeck.layout.v1": [{ id: "clock", type: "channelWatch", teamId: team.id, channelId: channel.id, width: 400 }],
    }), { origin, team, channel });
    const page = await context.newPage();
    await page.goto(origin + "/testteam/channels/town-square");

    await page.bringToFront();
    const read = () => worker.evaluate(async ({ origin, ids }) => {
      const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
      if (tab?.id === undefined) return null;
      const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, args: [ids], func: ids => {
        const host = document.getElementById("mattermost-deck-root");
        const root = host && chrome.dom.openOrClosedShadowRoot(host);
        const pane = root?.querySelector('[data-pane-id="clock"]');
        if (!pane) return null;
        const times = ids.map(id => pane.querySelector(`[data-deck-post-id="${id}"] .deck-card-header > strong`)?.textContent?.replace(/\s+/g," "));
        const separators = Array.from(pane.querySelectorAll(".deck-list-separator:not(.deck-list-separator--unread)"), node => node.textContent?.trim());
        const mentions = ids.map(id => pane.querySelector(`[data-deck-post-id="${id}"] .deck-post-disclosure-content mark`)?.textContent?.trim());
        const bodies = ids.map(id => pane.querySelector(`[data-deck-post-id="${id}"] .deck-post-disclosure-content`)?.textContent?.trim());
        return { times, separators, mentions, bodies, names: ids.map(id => pane.querySelector(`[data-deck-post-id="${id}"] .deck-card-author-label`)?.textContent?.trim()) };
      } });
      return result;
    }, { origin, ids: posts.map(post => post.id) });
    await expect.poll(() => Boolean(emit)).toBe(true);
    await expect.poll(read).toMatchObject({ times: ["12:05 AM", expect.stringMatching(/^\d{2}\/\d{2}.*11:55 PM/)], separators: ["Today"], names: ["Night Owl", "Night Owl"], mentions: ["@Night Owl", "@Night Owl"],
      bodies: ["@Night Owl, fixture 0 @tester.other tester@example.test", "@Night Owl, fixture 1 @tester.other tester@example.test"] });
    const count = preferenceReads;
    hour24 = null;
    emit!("preferences_deleted", { preferences: JSON.stringify([preference("false")]) });
    await expect.poll(read).toMatchObject({ times: ["00:05", expect.stringMatching(/^\d{2}\/\d{2}.*23:55/)], separators: ["Today"] });
    expect(preferenceReads).toBe(count + 1);
    user.timezone.manualTimezone = "UTC";
    emit!("user_updated", { user: JSON.stringify(user) });
    await expect.poll(read).toMatchObject({ times: [expect.stringMatching(/15:05$/), expect.stringMatching(/14:55$/)], separators: [] });
    nameFormat = "username";
    emit!("preference_changed", { preference: JSON.stringify(namePreference()) });
    await expect.poll(read).toMatchObject({ names: ["tester", "tester"], mentions: ["@tester", "@tester"] });

    await options.bringToFront();
    await options.reload();
    await options.getByTestId("options-nav-appearance").click();
    const details = options.getByTestId("appearance-post-details").locator("summary");
    const appearanceFooter = options.getByTestId("options-save-footer");
    await details.click();
    const control = (key: string) => options.locator(`button[aria-labelledby="${key}-label"]`);
    const select = async (key: string, label: string, query?: string) => {
      await control(key).click();
      const list = options.locator(`[role="listbox"][aria-labelledby="${key}-label"]`);
      if (query) await options.getByRole("searchbox", { name: /filter/i }).fill(query, { timeout: 8_000 });
      await list.getByRole("option", { name: label, exact: true }).click();
    };
    const keys = ["teammate-name-display", "clock-display", "timezone-display"];
    for (const key of keys) await expect(control(key)).toContainText("Follow Mattermost");
    await select(keys[0], "First and last name");
    await select(keys[1], "12-hour (4:00 PM)");
    await select(keys[2], "(UTC+09:00) Asia/Tokyo", "UTC+09:00");
    await expect(appearanceFooter).toHaveAttribute("data-state", "saved");
    await page.bringToFront();
    await expect.poll(read).toMatchObject({ times: ["12:05 AM", expect.stringMatching(/11:55 PM$/)],
      separators: ["Today"], names: ["Ada Tester", "Ada Tester"], mentions: ["@Ada Tester", "@Ada Tester"] });

    nameFormat = "nickname_full_name";
    const fixedReadCount = preferenceReads;
    emit!("preferences_changed", { preferences: JSON.stringify([namePreference()]) });
    await expect.poll(() => preferenceReads).toBe(fixedReadCount + 1);
    await expect.poll(read).toMatchObject({ names: ["Ada Tester", "Ada Tester"] });
    await page.reload();
    await expect.poll(read).toMatchObject({ times: ["12:05 AM", expect.stringMatching(/11:55 PM$/)],
      separators: ["Today"], names: ["Ada Tester", "Ada Tester"] });

    await options.bringToFront();
    await options.reload();
    await options.getByTestId("options-nav-appearance").click();
    await details.click();
    await expect(control(keys[2])).toContainText("(UTC+09:00) Asia/Tokyo");
    for (const key of keys) await select(key, "Follow Mattermost");
    await expect(appearanceFooter).toHaveAttribute("data-state", "saved");
    await page.bringToFront();
    await expect.poll(read).toMatchObject({ times: [expect.stringMatching(/15:05$/), expect.stringMatching(/14:55$/)],
      separators: [], names: ["Night Owl", "Night Owl"], mentions: ["@Night Owl", "@Night Owl"] });
    expect(preferenceWrites).toBe(0);
  } finally {
    await context?.close();
    for (const client of sockets.clients) client.terminate();
    sockets.close();
    await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
    await fs.rm(profile, { recursive: true, force: true });
  }
});
