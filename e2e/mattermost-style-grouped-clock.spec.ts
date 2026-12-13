import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

for (const config of [
  { label: "host palette", lang: "ja", theme: "mattermost", width: 330, font: 95, hour12: false, touch: false, text: "12:01" },
  { label: "large 12-hour clock in a narrow dark pane", lang: "en", theme: "dark", width: 200, font: 140, hour12: true, touch: false, text: "12:01 PM" },
  { label: "touch-only input", lang: "ja", theme: "light", width: 240, font: 95, hour12: false, touch: true, text: "12:01" },
  { label: "Cards keep the same gap within and between author groups", lang: "ja", theme: "light", width: 360,
    font: 95, hour12: false, touch: false, text: "12:01", style: "standard" },
]) {
  const cardMode = "style" in config;
  test((cardMode ? "" : "grouped-post timestamp: ") + config.label, async ({}, info) => {
    const withSearch = config.theme === "mattermost";
    const user = { id: "u".repeat(26), username: "mori", timezone: {
      useAutomaticTimezone: "false", manualTimezone: "Asia/Tokyo",
    } };
    const other = { id: "a".repeat(26), username: "sato" };
    const team = { id: "t".repeat(26), name: "testteam", display_name: "プロダクト" };
    const channel = { id: "c".repeat(26), team_id: team.id, name: "town-square", display_name: "リリース相談", type: "O" };
    const start = Date.parse("2026-11-10T02:58:00Z");
    const posts = ([
      [0, user.id, "更新内容をまとめました。"],
      [3, user.id, config.lang === "ja" ? "添付の表示も確認できました。" : "Verified."],
      [4, other.id, "ありがとうございます。"],
    ] as const).map(([offset, userId, message], i) => ({ id: "p".repeat(25) + i, user_id: userId, channel_id: channel.id,
      message, create_at: start + offset * 60_000 })).reverse();
    const [peer, grouped, first] = posts;
    const searchHit = { ...first, message: "Release notes with a long line that should use the full width of the search pane." };
    let preferenceReads = 0;
    const server = createServer((req, res) => {
      const p = new URL(req.url ?? "/", "http://localhost").pathname;
      if (!p.startsWith("/api/v4/")) {
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.end('<!doctype html><html lang="' + config.lang + '"><head><style>:root{--sidebar-bg:#153675;--sidebar-header-bg:#153575;--sidebar-text:#fff;--sidebar-header-text-color:#fff;--center-channel-bg:#fff;--center-channel-color:#293448;--button-bg:#1c58d9;--button-color:#fff;--link-color:#1c58d9}</style></head><body class="app__body"><main id="root" class="app__content"><h1>Mattermost fixture</h1></main></body></html>');
        return;
      }
      if (p.endsWith("/image")) {
        const letter = p.includes(user.id) ? "M" : "S";
        res.setHeader("Content-Type", "image/svg+xml");
        res.end('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" rx="16" fill="' + (letter === "M" ? "#168773" : "#4f6bb1") + '"/><text x="16" y="21" fill="white" text-anchor="middle" font-family="Arial" font-size="16">' + letter + '</text></svg>');
        return;
      }
      let data: unknown = [];
      if (p === "/api/v4/users/me") data = user;
      else if (p === "/api/v4/users/ids") data = [user, other];
      else if (p === "/api/v4/users/me/teams") data = [team];
      else if (p === "/api/v4/system/ping") data = { status: "OK" };
      else if (p === `/api/v4/users/${user.id}/preferences`) {
        preferenceReads++;
        if (config.hour12) data = [{ user_id: user.id, category: "display_settings", name: "use_military_time", value: "false" }];
      } else if (p === `/api/v4/channels/${channel.id}/posts`) {
        data = { order: posts.map(post => post.id), posts: Object.fromEntries(posts.map(post => [post.id, post])) };
      } else if (p === `/api/v4/teams/${team.id}/posts/search`) {
        data = { order: [searchHit.id], posts: { [searchHit.id]: searchHit } };
      } else if (p.endsWith("/channels/name/town-square") || p.endsWith(`/channels/${channel.id}`)) data = channel;
      else if (p.endsWith("/channels") || p.endsWith("/channels/ids")) data = [channel];
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(data));
    });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
    const profile = await fs.mkdtemp(path.join(os.tmpdir(), "deck-grouped-clock-"));
    const extension = path.resolve("dist");
    let browser: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
    try {
      browser = await chromium.launchPersistentContext(profile, { channel: "chromium", headless: true,
        hasTouch: config.touch, timezoneId: "UTC", viewport: { width: 1420, height: 650 }, ignoreDefaultArgs: ["--hide-scrollbars"],
        args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension] });
      const worker = browser.serviceWorkers()[0] ?? await browser.waitForEvent("serviceworker");
      const welcome = await waitForInstalledOptions(browser, worker);
      await worker.evaluate(({ origin, team, channel, config, withSearch }) => chrome.storage.local.set({
        "mattermostDeck.serverUrl.v1": origin,
        "mattermostDeck.language.v1": config.lang,
        "mattermostDeck.theme.v1": config.theme,
        "mattermostDeck.postDisplayStyle.v1": "style" in config ? config.style : "mattermost",
        "mattermostDeck.fontScalePercent.v1": String(config.font),
        "mattermostDeck.reversedPostOrder.v1": "true",
        "mattermostDeck.pollingIntervalSeconds.v1": "300",
        "mattermostDeck.layoutMode.v1": withSearch ? "twoRows" : "row",
        "mattermostDeck.layout.v1": [
          { id: "watch", type: "channelWatch", teamId: team.id, channelId: channel.id, width: config.width, row: 0 },
          ...(withSearch ? [{ id: "search", type: "search", teamId: team.id, width: config.width, row: 1, query: "Release" }] : []),
        ],
      }), { origin, team, channel, config, withSearch });
      const page = await browser.newPage();
      await page.goto(origin + "/testteam/channels/town-square");
      await welcome.close();
      await page.bringToFront();
      const inspect = (action: "focus" | "blur" | "without-label" | "" = "") => worker.evaluate(async ({ origin, ids, action }) => {
        const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
        if (tab?.id === undefined) return null;
        const [{ result }] = await chrome.scripting.executeScript({
          target: { tabId: tab.id }, args: [ids, action] as [string[], string], func: (ids, action) => {
            const host = document.getElementById("mattermost-deck-root");
            const root = host && chrome.dom.openOrClosedShadowRoot(host);
            const pane = root?.querySelector('[data-pane-id="watch"]');
            const list = pane?.querySelector<HTMLElement>(".deck-list-viewport");
            if (!list || !pane || !root) return null;
            const card = (id: string) => list.querySelector<HTMLElement>('[data-deck-post-id="' + id + '"] .deck-card--post');
            const [first, grouped, peer] = ids.map(card);
            if (!first || !grouped || !peer) return null;
            const label = grouped.querySelector<HTMLTimeElement>(".deck-grouped-post-time");
            let baselineHorizontal: number | undefined;
            if (action === "without-label" && label) {
              // Isolate existing overflow from the overlay at extreme widths.
              label.style.display = "none";
              baselineHorizontal = list.scrollWidth - list.clientWidth;
              label.style.removeProperty("display");
            }
            const body = grouped.querySelector(".deck-post-disclosure-body:not(.deck-post-disclosure-probe)");
            const opener = grouped.querySelector<HTMLButtonElement>(".deck-post-keyboard-open");
            if (action === "focus") opener?.focus({ preventScroll: true });
            if (action === "blur" && root.activeElement instanceof HTMLElement) root.activeElement.blur();
            const box = (el: Element) => el.getBoundingClientRect().toJSON() as {
              x: number; y: number; width: number; height: number; right: number; bottom: number };
            const ink = (() => {
              if (!label) return [];
              const range = document.createRange();
              range.selectNodeContents(label);
              return [...range.getClientRects()].map(rect => ({ left: rect.left, right: rect.right, bottom: rect.bottom }));
            })();
            const searchPane = root.querySelector('[data-pane-id="search"] .deck-column');
            const searchClip = searchPane?.querySelector(".deck-column-body");
            const searchList = searchPane?.querySelector<HTMLElement>(".deck-list-viewport");
            const searchBody = searchList?.querySelector(".deck-card--post p");
            const search = searchPane && searchClip && searchList && searchBody && body ? {
              inset: box(searchPane).right - box(searchBody).right,
              channelInset: box(pane).right - box(body).right,
              overflow: searchList.scrollWidth - searchList.clientWidth,
              clipCoversList: box(searchClip).right >= box(searchList).right,
            } : null;
            return {
              search,
              baselineHorizontal,
              amount: list.querySelectorAll(".deck-grouped-post-time").length,
              headerFirst: Boolean(first.querySelector(".deck-card-header")),
              headerGrouped: Boolean(grouped.querySelector(".deck-card-header")),
              headerPeer: Boolean(peer.querySelector(".deck-card-header")),
              time: label?.textContent?.trim(), dateTime: label?.dateTime,
              cardGaps: { grouped: box(grouped).y - box(first).bottom, newAuthor: box(peer).y - box(grouped).bottom },
              opacity: label && getComputedStyle(label).opacity,
              card: box(grouped), body: body && box(body), peer: box(peer), pane: box(pane), ink,
              horizontal: list.scrollWidth - list.clientWidth, openerFocused: opener === root.activeElement,
              gutter: getComputedStyle(list).scrollbarGutter,
              scrollbar: getComputedStyle(list).scrollbarWidth,
              inlineStart: getComputedStyle(list).marginInlineStart,
              inlineEnd: getComputedStyle(list).marginInlineEnd,
              rowPaddingEnd: getComputedStyle(grouped).paddingInlineEnd,
              extraTextWidth: body ? (() => {
                const width = body.getBoundingClientRect().width;
                const narrow = pane.getBoundingClientRect().width <= 300;
                const bodyStart = Number.parseFloat(getComputedStyle(grouped).paddingInlineStart);
                list.style.marginInline = narrow ? "0 -4px" : "0";
                list.style.scrollbarWidth = "auto";
                grouped.style.paddingInline = (bodyStart + 2) + "px " + (narrow ? 6 : 8) + "px";
                const originalWidth = body.getBoundingClientRect().width;
                list.style.removeProperty("margin-inline");
                list.style.removeProperty("scrollbar-width");
                grouped.style.removeProperty("padding-inline");
                return width - originalWidth;
              })() : null,
              touchOnly: !matchMedia("(any-hover: hover)").matches,
              style: root.querySelector(".deck-shell")?.getAttribute("data-post-style"),
            };
          },
        });
        return result;
      }, { origin, ids: [first.id, grouped.id, peer.id], action });
      if (cardMode) {
        await expect.poll(inspect, { timeout: 20_000 }).toMatchObject({
          style: "standard", headerFirst: true, headerGrouped: false, headerPeer: true,
          cardGaps: { grouped: 8, newAuthor: 8 },
        });
        return;
      }
      await expect.poll(inspect, { timeout: 20_000 }).toMatchObject({ amount: 1, headerFirst: true, headerGrouped: false, headerPeer: true,
        time: config.text, dateTime: new Date(grouped.create_at).toISOString(), opacity: "0" });
      const idle = (await inspect())!;
      const narrow = config.width <= 300;
      expect(idle).toMatchObject({ gutter: "stable", scrollbar: "thin", inlineStart: "-4px", inlineEnd: "-11px", rowPaddingEnd: "3px" });
      expect(idle.extraTextWidth).toBeGreaterThanOrEqual((narrow ? 10 : 16) - 0.5);
      expect(idle.horizontal).toBe((await inspect("without-label"))?.baselineHorizontal);
      if (withSearch) {
        await expect.poll(async () => (await inspect())?.search).toMatchObject({ overflow: 0, clipCoversList: true });
        const search = (await inspect())!.search!;
        expect(Math.abs(search.inset - search.channelInset)).toBeLessThan(1);
        expect(search.inset).toBeLessThan(20);
      }
      const body = idle.body!;
      const x = body.x + body.width / 2;
      const y = body.y + body.height / 2;
      const baselineReads = preferenceReads;
      if (config.touch) {
        expect(idle.touchOnly).toBe(true);
        // A tap in the left margin may open the existing navigation prompt, not the timestamp.
        const touch = await browser.newCDPSession(page);
        await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
        await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        expect((await inspect())?.opacity).toBe("0");
        return;
      }
      await page.mouse.move(x, y);
      await expect.poll(inspect).toMatchObject({ opacity: "1", body, card: idle.card, horizontal: idle.horizontal });
      const hovered = (await inspect())!;
      expect(hovered.ink.length).toBeGreaterThan(0);
      for (const ink of hovered.ink) {
        expect(ink.left).toBeGreaterThanOrEqual(idle.card.x);
        expect(ink.right).toBeLessThanOrEqual(body.x - 2);
        expect(ink.bottom).toBeLessThanOrEqual(idle.card.bottom);
      }
      if (config.lang === "ja") {
        const pane = hovered.pane;
        await page.screenshot({ path: info.outputPath("deck-grouped-post-hover.png"),
          clip: { x: Math.floor(pane.x), y: Math.floor(pane.y), width: Math.floor(pane.width),
            height: Math.ceil(hovered.peer.bottom - pane.y + 16) }, scale: "css" });
      }
      await page.mouse.move(30, 20);
      await expect.poll(inspect).toMatchObject({ opacity: "0", body, card: idle.card });
      await page.keyboard.press("Tab");
      await expect.poll(() => inspect("focus")).toMatchObject({ opacity: "1", openerFocused: true });
      await expect.poll(() => inspect("blur")).toMatchObject({ opacity: "0" });
      expect(preferenceReads).toBe(baselineReads);
      if (config.lang === "ja") {
        for (const style of ["standard", "compact"]) {
          await worker.evaluate(style => chrome.storage.local.set({ "mattermostDeck.postDisplayStyle.v1": style }), style);
          await expect.poll(inspect).toMatchObject({ amount: 0, style });
        }
      }
    } finally {
      await browser?.close();
      await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
      await fs.rm(profile, { recursive: true, force: true });
    }
  });
}
