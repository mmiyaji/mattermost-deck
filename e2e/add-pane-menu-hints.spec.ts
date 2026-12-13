import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

test("all Add pane launchers explain their choices and emphasize the current channel shortcut", async () => {
  const viewer = { id: "u".repeat(26), username: "tester", notify_props: {} };
  const team = { id: "t".repeat(26), name: "hint-qa", display_name: "Hint QA" };
  const channel = { id: "c".repeat(26), team_id: team.id, name: "town-square",
    display_name: "Town Square – فريق التصميم / " + "Working notes ".repeat(9).trim(), type: "O" };
  const group = { id: "g".repeat(26), name: "known-group", display_name: "Akira, Mina", type: "G" };
  const opaque = { id: "o".repeat(26), team_id: team.id, name: "opaque", display_name: "o".repeat(26), type: "P" };
  const namedRouteLookups: string[] = [];
  const genericCurrentLabel = "\u73fe\u5728\u306e\u30c1\u30e3\u30f3\u30cd\u30eb\u3092\u76e3\u8996";
  const fullCurrentLabel = "#" + channel.display_name + " \u3092\u76e3\u8996";
  const normalized = (value: string | null | undefined) => value?.replace(/[\u2066-\u2069]/g, "");
  let releaseSavedResponse!: () => void;
  const savedResponseGate = new Promise<void>(resolve => { releaseSavedResponse = resolve; });
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (!url.pathname.startsWith("/api/v4/")) {
      res.setHeader("Content-Type", "text/html;charset=utf-8");
      res.end('<!doctype html><html lang="ja"><body class="app__body"><main id="root" class="app__content">Mattermost fixture</main></body></html>');
      return;
    }
    const action = url.pathname.slice(7);
    if (action === "/users/me/posts/flagged") {
      void savedResponseGate.then(() => {
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ order: [], posts: {} }));
      });
      return;
    }
    let data: unknown = [];
    if (action === "/system/ping") data = { status: "OK" };
    else if (action === "/users/me") data = viewer;
    else if (action === "/users/ids") data = [viewer];
    else if (action === "/users/me/teams") data = [team];
    else if (action.startsWith("/config/client")) data = { CollapsedThreads: "disabled" };
    else if (action.includes("/channels/name/")) {
      const name = action.split("/").at(-1) ?? "";
      namedRouteLookups.push(name);
      data = [channel, group, opaque].find(candidate => candidate.name === name);
      if (!data) { res.statusCode = 404; data = {}; }
    }
    else if (action === "/channels/" + channel.id) data = channel;
    else if (action === "/channels/" + group.id) data = group;
    else if (action === "/channels/" + opaque.id) data = opaque;
    else if (action === "/users/me/channels") data = [group];
    else if (action === "/channels/ids" || action.endsWith("/channels")) data = [channel, opaque];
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
            ariaLabel: node.getAttribute("aria-label"),
            tooltip: root.querySelector(".deck-pointer-tooltip")?.textContent?.trim(),
            positionLabel: node.querySelector(".deck-add-location-title")?.textContent?.trim(),
            groups: [...node.querySelectorAll<HTMLElement>("[data-deck-menu-section]")].map(section => section.dataset.deckMenuSection),
            settings: !!node.querySelector('[data-deck-menu-action="settings"]'),
            fitsWindow: box.top >= 0 && box.bottom <= innerHeight,
            scrollable: node.scrollHeight > node.clientHeight,
            rows: [...node.querySelectorAll<HTMLElement>("[data-pane-add-kind]")].map(row => {
              const b = row.getBoundingClientRect();
              const name = row.querySelector<HTMLElement>(".deck-menu-label > span:last-child")!;
              const label = name.getBoundingClientRect();
              const style = getComputedStyle(row);
              return { type: row.dataset.paneAddKind, text: row.textContent?.trim(), ariaLabel: row.getAttribute("aria-label"),
                hint: row.getAttribute("aria-description"), tooltip: row.dataset.deckTooltip,
                ellipsized: name.scrollWidth > name.clientWidth && getComputedStyle(name).textOverflow === "ellipsis",
                labelInsideButton: label.right <= b.right,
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
    const verifyMenu = async (id: string) => {
      await expect.poll(async () => (await snapshot("#" + id))?.rows.map(row => row.type)).toEqual(groupedTypes);
      const menu = (await snapshot("#" + id))!;
      expect(menu.groups.filter(group => ["quick", "receive", "browse", "tools"].includes(group!)))
        .toEqual(["quick", "receive", "browse", "tools"]);
      const rows = menu.rows;
      expect(rows.find(row => row.type === "favorites")).toMatchObject({
        text: "お気に入り（Deck）", labelInsideButton: true,
      });
      expect(rows.find(row => row.type === "saved")).toMatchObject({
        text: "保存済み（Mattermost）", labelInsideButton: true,
      });
      rows.forEach(row => {
        expect(row.hint).toBeTruthy();
        if (row.type === "currentChannel") {
          expect(normalized(row.tooltip)).toBe(fullCurrentLabel + "\n" + row.hint);
        } else expect(row.tooltip).toBe(row.hint);
        expect(row.tooltip).not.toBe(row.text);
      });
      expect(rows.map(row => row.hint)).toEqual([...new Set(rows.map(row => row.hint))]);
      const channelRow = rows.find(row => row.type === "channelWatch")!;
      const current = rows.find(row => row.type === "currentChannel")!;
      expect(normalized(current.text)).toBe(fullCurrentLabel);
      expect(current.ariaLabel).toBe(fullCurrentLabel);
      expect(current.text).toContain("\u2068#" + channel.display_name + "\u2069");
      expect(current.ellipsized).toBe(true);
      expect(current.labelInsideButton).toBe(true);
      expect(current.currentIcon).toBe(true);
      expect(current.bg).not.toBe(channelRow.bg);
      expect(current.labelStart).toBe(channelRow.labelStart);
      expect(current.height).toBe(channelRow.height);
      expect(current.radius).toBe(channelRow.radius);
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

    const railRows = await verifyMenu(ids.rail);
    expect((await snapshot("#" + ids.rail))?.positionLabel).toBe("右にペインを追加");
    const hintsByType = (rows: typeof headerRows) => Object.fromEntries(rows.map(row => [row.type!, row.hint]));
    expect(hintsByType(railRows)).toEqual(hintsByType(headerRows));
    await page.keyboard.press("Tab");
    const railShortcut = "#" + ids.rail + ' [data-pane-add-kind="currentChannel"]';
    await snapshot(railShortcut, true);
    await expect.poll(async () => normalized((await snapshot(railShortcut))?.tooltip))
      .toBe(fullCurrentLabel + "\n" + railRows.find(row => row.type === "currentChannel")!.hint);
    await page.keyboard.press("Enter");
    await expect.poll(() => snapshot("#" + ids.rail)).toBeNull();
    await expect.poll(() => worker.evaluate(async ({ channelId }) => {
      const value = (await chrome.storage.local.get("mattermostDeck.layout.v1"))["mattermostDeck.layout.v1"] as { type: string; channelId?: string }[];
      return value.filter(pane => pane.type === "channelWatch" && pane.channelId === channelId).length;
    }, { channelId: channel.id })).toBe(2);

    const below = '.deck-row-add-button[aria-controls="' + ids.rail + '"]';
    // The right-edge and new-row triggers use identical choices, but keep their fixed destinations.
    await page.setViewportSize({ width: 1650, height: 490 });
    await click(below);
    await verifyMenu(ids.rail);
    const rowMenu = (await snapshot("#" + ids.rail))!;
    expect(rowMenu).toMatchObject({ positionLabel: "下に段を追加", fitsWindow: true, scrollable: true });
    await snapshot("#" + ids.rail + ' [data-pane-add-kind="diagnostics"]', true);
    await page.keyboard.press("Enter");
    await expect.poll(() => snapshot("#" + ids.rail)).toBeNull();
    await expect.poll(() => worker.evaluate(async () => {
      const value = (await chrome.storage.local.get("mattermostDeck.layout.v1"))["mattermostDeck.layout.v1"] as { type: string; row?: number }[];
      return value.find(pane => pane.type === "diagnostics")?.row;
    })).toBe(1);

    // Settings opens from More even in a wide header; then check its narrow placement.
    await click('[aria-controls="' + ids.compact + '"]');
    expect(await snapshot(".deck-settings-button")).toBeNull();
    expect((await snapshot("#" + ids.compact))?.settings).toBe(true);
    const [opened] = await Promise.all([
      context!.waitForEvent("page"),
      click("#" + ids.compact + ' [data-deck-menu-action="settings"]'),
    ]);
    await expect(opened.getByTestId("options-nav-appearance")).toHaveAttribute("aria-current", "page");
    await opened.close();

    await page.setViewportSize({ width: 1650, height: 950 });
    await worker.evaluate(() => chrome.storage.local.set({ "mattermostDeck.railWidth.v1": 510 }));
    await page.reload();
    await expect.poll(() => snapshot(".deck-topbar--collapsed")).not.toBeNull();
    await click('[aria-controls="' + ids.compact + '"]');
    const compactRows = await verifyMenu(ids.compact);
    expect(compactRows.map(row => row.hint)).toEqual(headerRows.map(row => row.hint));
    expect((await snapshot("#" + ids.compact))?.settings).toBe(true);

    const compactShortcut = "#" + ids.compact + ' [data-pane-add-kind="currentChannel"]';
    const readLayoutLength = () => worker.evaluate(async () =>
      ((await chrome.storage.local.get("mattermostDeck.layout.v1"))["mattermostDeck.layout.v1"] as unknown[]).length);
    const layoutLength = await readLayoutLength();
    // A click on an already-visible shortcut must not act on a previous SPA route.
    const stale = await worker.evaluate(async ({ origin, selector, next }) => {
      const tab = (await chrome.tabs.query({})).find(item => item.url?.startsWith(origin));
      if (!tab?.id) return false;
      const [response] = await chrome.scripting.executeScript({
        target: { tabId: tab.id }, args: [{ selector, next }], func: ({ selector, next }) => {
          const host = document.getElementById("mattermost-deck-root");
          const shortcut = host && chrome.dom.openOrClosedShadowRoot(host)?.querySelector<HTMLButtonElement>(selector);
          if (!shortcut) return false;
          window.history.replaceState(null, "", next);
          shortcut.click();
          return true;
        },
      });
      return response.result;
    }, { origin, selector: compactShortcut, next: "/hint-qa/channels/" + opaque.name });
    expect(stale).toBe(true);
    expect(await readLayoutLength()).toBe(layoutLength);

    // Keep using the existing resolved route ID; an actual group has no # prefix.
    await page.goto(origin + "/hint-qa/messages/" + group.name);
    await expect.poll(() => snapshot(".deck-topbar--collapsed")).not.toBeNull();
    await click('[aria-controls="' + ids.compact + '"]');
    await expect.poll(() => snapshot(compactShortcut)).toMatchObject({ ariaLabel: group.display_name + " \u3092\u76e3\u8996" });
    await snapshot(compactShortcut, true);
    await page.keyboard.press("Enter");
    await expect.poll(() => worker.evaluate(async id => {
      const layout = (await chrome.storage.local.get("mattermostDeck.layout.v1"))["mattermostDeck.layout.v1"] as {
        type: string; teamId?: string; channelId?: string;
      }[];
      const pane = layout.find(pane => pane.channelId === id);
      return pane && { type: pane.type, teamId: pane.teamId ?? null };
    }, group.id)).toEqual({ type: "dmWatch", teamId: null });
    expect(await readLayoutLength()).toBe(layoutLength + 1);

    // A known ID with an internal-looking display value keeps the generic action.
    await page.goto(origin + "/hint-qa/channels/" + opaque.name);
    await expect.poll(() => snapshot(".deck-topbar--collapsed")).not.toBeNull();
    await click('[aria-controls="' + ids.compact + '"]');
    await expect.poll(() => snapshot(compactShortcut)).toMatchObject({ text: genericCurrentLabel, ariaLabel: null });

    // Do not expose an unresolved DM alias, make it selectable, or look up a fake channel name.
    await page.goto(origin + "/hint-qa/messages/@unresolved-recipient");
    await expect.poll(() => snapshot(".deck-topbar--collapsed")).not.toBeNull();
    await click('[aria-controls="' + ids.compact + '"]');
    await expect.poll(async () => (await snapshot("#" + ids.compact))?.rows.map(row => row.type))
      .toEqual(groupedTypes.filter(type => type !== "currentChannel"));
    expect(namedRouteLookups.some(name => name.includes("unresolved-recipient"))).toBe(false);

    // The scope labels distinguish the pickers without making actual pane titles longer.
    const compactMenu = "#" + ids.compact;
    await snapshot(compactMenu + ' [data-pane-add-kind="favorites"]', true);
    await page.keyboard.press("Enter");
    const favoritesPane = ".deck-column--favorites";
    await expect.poll(() => snapshot(favoritesPane + " .deck-title-with-icon")).toMatchObject({ text: "お気に入り" });
    await expect.poll(() => snapshot(favoritesPane + " .deck-column-heading p")).toMatchObject({ text: "Deckで星を付けた投稿" });

    await click('[aria-controls="' + ids.compact + '"]');
    await snapshot(compactMenu + ' [data-pane-add-kind="saved"]', true);
    await page.keyboard.press("Enter");
    const savedPane = ".deck-column--saved";
    await expect.poll(() => snapshot(savedPane + " .deck-title-with-icon")).toMatchObject({ text: "保存済み" });
    await expect.poll(() => snapshot(savedPane + " .deck-column-heading p")).toMatchObject({ text: "Mattermostで保存した投稿" });
    await expect.poll(() => snapshot(savedPane + " .deck-loading-state")).toMatchObject({
      text: expect.stringContaining("Mattermostで保存した投稿を読み込んでいます。"),
    });
    releaseSavedResponse();
    await expect.poll(() => snapshot(savedPane + " .deck-card p")).toMatchObject({
      text: "「Mattermostに保存」を選んだ投稿がここに表示されます。",
    });
  } finally {
    releaseSavedResponse();
    await context?.close();
    await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
    const resolved = path.resolve(profile);
    if (path.dirname(resolved) === path.resolve(os.tmpdir()) && path.basename(resolved).startsWith("deck-add-pane-hints-")) {
      await fs.rm(resolved, { recursive: true, force: true }).catch(() => {});
    }
  }
});
