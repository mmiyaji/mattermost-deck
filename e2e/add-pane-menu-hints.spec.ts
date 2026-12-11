import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

test("all Add pane launchers explain their choices and emphasize the current channel shortcut", async () => {
  const viewer = { id: "u".repeat(26), username: "tester", notify_props: {} };
  const team = { id: "t".repeat(26), name: "hint-qa", display_name: "Hint QA" };
  const channel = { id: "c".repeat(26), team_id: team.id, name: "town-square", display_name: "Town Square", type: "O" };
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (!url.pathname.startsWith("/api/v4/")) {
      res.setHeader("Content-Type", "text/html;charset=utf-8");
      res.end('<!doctype html><html lang="ja"><body class="app__body"><main id="root" class="app__content">Mattermost fixture</main></body></html>');
      return;
    }
    const action = url.pathname.slice(7);
    let data: unknown = [];
    if (action === "/system/ping") data = { status: "OK" };
    else if (action === "/users/me") data = viewer;
    else if (action === "/users/ids") data = [viewer];
    else if (action === "/users/me/teams") data = [team];
    else if (action.startsWith("/config/client")) data = { CollapsedThreads: "disabled" };
    else if (action.includes("/channels/name/") || action === "/channels/" + channel.id) data = channel;
    else if (action === "/channels/ids" || action.endsWith("/channels")) data = [channel];
    else if (action.endsWith("/posts")) data = { order: [], posts: {} };
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(data));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), "deck-add-pane-hints-"));
  const ext = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
  let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
  try {
    context = await chromium.launchPersistentContext(profile, {
      channel: "chromium", headless: true, viewport: { width: 1650, height: 950 },
      args: ["--disable-extensions-except=" + ext, "--load-extension=" + ext],
    });
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    await (await waitForInstalledOptions(context, worker)).close();
    await worker.evaluate(({ origin, team, channel }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": origin,
      "mattermostDeck.language.v1": "ja",
      "mattermostDeck.theme.v1": "mm-denim",
      "mattermostDeck.drawerOpen.v1": 1,
      "mattermostDeck.railWidth.v1": 940,
      "mattermostDeck.pollingIntervalSeconds.v1": 3600,
      "mattermostDeck.layout.v1": [
        { id: "mentions", type: "mentions", width: 230 },
        { id: "channel", type: "channelWatch", channelId: channel.id, teamId: team.id, width: 230 },
      ],
    }), { origin, team, channel });
    const page = await context.newPage();
    await page.goto(origin + "/hint-qa/channels/town-square");

    const ids = {
      header: "mattermost-deck-add-menu",
      rail: "mattermost-deck-rail-add-menu",
      compact: "mattermost-deck-actions-menu",
    };
    const snapshot = (selector: string, focus = false) => worker.evaluate(async ({ origin, selector, focus }) => {
      const tab = (await chrome.tabs.query({})).find(tab => tab.url?.startsWith(origin + "/hint-qa/"));
      if (!tab?.id) return null;
      const [response] = await chrome.scripting.executeScript({
        target: { tabId: tab.id }, args: [{ selector, focus }], func: ({ selector, focus }) => {
          const host = document.getElementById("mattermost-deck-root");
          const root = host && chrome.dom.openOrClosedShadowRoot(host);
          const node = root?.querySelector<HTMLElement>(selector);
          if (!root || !node) return null;
          if (focus) node.focus();
          const box = node.getBoundingClientRect();
          return { x: box.x, y: box.y, w: box.width, h: box.height, disabled: node.matches(":disabled"), text: node.textContent?.trim(),
            tooltip: root.querySelector(".deck-pointer-tooltip")?.textContent?.trim(),
            rows: [...node.querySelectorAll<HTMLElement>("[data-pane-add-kind]")].map(row => {
              const b = row.getBoundingClientRect();
              const label = row.querySelector(".deck-menu-label > span:last-child")!.getBoundingClientRect();
              const style = getComputedStyle(row);
              return { type: row.dataset.paneAddKind, text: row.textContent?.trim(),
                hint: row.getAttribute("aria-description"), tooltip: row.dataset.deckTooltip,
                labelStart: label.x - b.x, height: b.height, bg: style.backgroundColor, radius: style.borderRadius,
                currentIcon: !!row.querySelector(".deck-current-channel-icon") };
            }),
          };
        },
      });
      return response.result ?? null;
    }, { origin, selector, focus });
    const click = async (selector: string) => {
      await expect.poll(async () => {
        const target = await snapshot(selector);
        return target && !target.disabled ? target.w : 0;
      }, { message: selector }).toBeGreaterThan(0);
      const box = (await snapshot(selector))!;
      await page.mouse.click(box.x + box.w / 2, box.y + box.h / 2);
    };
    const groupedTypes = ["currentChannel", "mentions", "channelWatch", "mergedWatch", "dmWatch", "search", "favorites", "saved", "diagnostics"];
    const railTypes = ["mentions", "channelWatch", "mergedWatch", "currentChannel", "dmWatch", "search", "favorites", "saved", "diagnostics"];
    const verifyMenu = async (id: string, expectedTypes = groupedTypes) => {
      await expect.poll(async () => (await snapshot("#" + id))?.rows.map(row => row.type)).toEqual(expectedTypes);
      const rows = (await snapshot("#" + id))!.rows;
      rows.forEach(row => {
        expect(row.hint).toBeTruthy();
        expect(row.tooltip).toBe(row.hint);
        expect(row.tooltip).not.toBe(row.text);
      });
      expect(rows.map(row => row.hint)).toEqual([...new Set(rows.map(row => row.hint))]);
      const channel = rows.find(row => row.type === "channelWatch")!;
      const current = rows.find(row => row.type === "currentChannel")!;
      expect(current.text).toBe("\u73fe\u5728\u306e\u30c1\u30e3\u30f3\u30cd\u30eb\u3092\u76e3\u8996");
      expect(current.currentIcon).toBe(true);
      expect(current.bg).not.toBe(channel.bg);
      expect(current.labelStart).toBe(channel.labelStart);
      expect(current.height).toBe(channel.height);
      expect(current.radius).toBe(channel.radius);
      return rows;
    };
    await click('[aria-controls="' + ids.header + '"]');
    const headerRows = await verifyMenu(ids.header);
    const favoritesSelector = "#" + ids.header + ' [data-pane-add-kind="favorites"]';
    const favorites = (await snapshot(favoritesSelector))!;
    await page.mouse.move(favorites.x + favorites.w / 2, favorites.y + favorites.h / 2);
    await expect.poll(async () => (await snapshot(favoritesSelector))?.tooltip).toBe(headerRows.find(row => row.type === "favorites")!.hint);
    await page.keyboard.press("Escape");
    await expect.poll(() => snapshot("#" + ids.header)).toBeNull();
    expect((await snapshot(".deck-shell"))?.tooltip).toBeUndefined();

    await click('.deck-column-tail > button[aria-controls="' + ids.rail + '"]');
    const railRows = await verifyMenu(ids.rail, railTypes);
    const hintsByType = (rows: typeof headerRows) => Object.fromEntries(rows.map(row => [row.type!, row.hint]));
    expect(hintsByType(railRows)).toEqual(hintsByType(headerRows));
    await page.keyboard.press("Tab");
    const railShortcut = "#" + ids.rail + ' [data-pane-add-kind="currentChannel"]';
    await snapshot(railShortcut, true);
    await expect.poll(async () => (await snapshot(railShortcut))?.tooltip).toBe(railRows.find(row => row.type === "currentChannel")!.hint);
    await page.keyboard.press("Enter");
    await expect.poll(() => snapshot("#" + ids.rail)).toBeNull();
    await expect.poll(() => worker.evaluate(async ({ channelId }) => {
      const value = (await chrome.storage.local.get("mattermostDeck.layout.v1"))["mattermostDeck.layout.v1"] as { type: string; channelId?: string }[];
      return value.filter(pane => pane.type === "channelWatch" && pane.channelId === channelId).length;
    }, { channelId: channel.id })).toBe(2);

    await worker.evaluate(() => chrome.storage.local.set({ "mattermostDeck.railWidth.v1": 510 }));
    await page.reload();
    await expect.poll(() => snapshot(".deck-topbar--collapsed")).not.toBeNull();
    await click('[aria-controls="' + ids.compact + '"]');
    const compactRows = await verifyMenu(ids.compact);
    expect(compactRows.map(row => row.hint)).toEqual(headerRows.map(row => row.hint));
  } finally {
    await context?.close();
    await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
    const resolved = path.resolve(profile);
    if (path.dirname(resolved) === path.resolve(os.tmpdir()) && path.basename(resolved).startsWith("deck-add-pane-hints-")) {
      await fs.rm(resolved, { recursive: true, force: true }).catch(() => {});
    }
  }
});
