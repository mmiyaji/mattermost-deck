import { test, expect, chromium } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

for (const { reversed, lang, zoom, width, scale, label, style = "standard", clockRollbackMs = 0 } of [
  { reversed: true, lang: "en", zoom: 1, width: 400, scale: 95, label: /Show 1 new post/, style: "mattermost" },
  { reversed: true, lang: "en", zoom: 1, width: 400, scale: 95, label: /Show 1 new post/, style: "mattermost", clockRollbackMs: 26_000 },
  { reversed: false, lang: "ja", zoom: 1, width: 400, scale: 95, label: /\u65b0\u7740\s*1\s*\u4ef6\u3092\u8868\u793a/ },
  { reversed: true, lang: "ja", zoom: 0.8, width: 400, scale: 95, label: /\u65b0\u7740\s*1\s*\u4ef6\u3092\u8868\u793a/ },
  { reversed: false, lang: "de", zoom: 1.25, width: 240, scale: 120, label: /1 neuen Beitrag anzeigen/ },
  { reversed: true, lang: "ru", zoom: 1.5, width: 240, scale: 120, label: /\u043d\u043e\u0432\u044b\u0435 \(1\)/ },
]) {
  test(`mentions follow the latest edge; aligned in ${lang} at ${zoom * 100}% (${style}, ${reversed ? "reversed" : "normal"})${clockRollbackMs ? " after a backward clock change" : ""}`, async ({}, info) => {
    test.setTimeout(110_000);
    // Keep the browser fixture deterministic without touching any live workspace.
    const user = { id: "u".repeat(26), username: "tester", notify_props: { mention_keys: "tester", channel: "true" }};
    const author = { id: "a".repeat(26), username: "author" };
    const team = { id: "t".repeat(26), name: "testteam", display_name: "Test workspace" };
    const channel = { id: "c".repeat(26), team_id: team.id, name: "town-square", display_name: "Town Square", type: "O" };
    const now = Date.now();
    const makePost = (i: number, label: string) => ({
      id: `p${String(i).padStart(25, "0")}`,
      channel_id: channel.id, user_id: author.id, create_at: now + i * 1000,
      update_at: now + i * 1000, message: `@tester ${label}${style === "mattermost" && i < 28 ? "\nA second line of example history.\nA third line kept to exercise the scroll anchor." : ""}`,
    });
    let searches = 0;
    let live = Array.from({ length: 28 }, (_, i) => makePost(i, `Earlier mention ${i}`)).reverse();
    const server = createServer(async (req, res) => {
      const p = new URL(req.url ?? "/", "http://localhost").pathname.replace("/api/v4", "");
      if (!req.url?.startsWith("/api/")) {
        res.setHeader("Content-Type", "text/html");
        res.end('<html><body class="app__body"><div id="SidebarContainer">Test workspace</div><main id="root" class="app__content"><h1 class="channel-header">Town Square</h1></main></body></html>');
        return;
      }
      let data: unknown = [];
      if (p === "/users/me") data = user;
      else if (p === "/users/ids") data = [user, author];
      else if (p === "/users/me/teams") data = [team];
      else if (p.startsWith("/config/client")) data = { CollapsedThreads: "disabled" };
      else if (p === "/system/ping") data = { status: "OK" };
      else if (p.endsWith("/teams/unread")) data = [{ team_id: team.id, msg_count: live.length, mention_count: live.length }];
      else if (p.endsWith("/channels/members")) data = [{ user_id: user.id, channel_id: channel.id, last_viewed_at: 0, mention_count: live.length }];
      else if (p.endsWith("/channels") || p === "/channels/ids") data = [channel];
      else if (p.endsWith("/posts/search") || p === `/channels/${channel.id}/posts`) {
        data = { order: live.map(post => post.id), posts: Object.fromEntries(live.map(post => [post.id, post])) };
        if (p.endsWith("/posts/search")) searches++;
      } else if (p.startsWith("/channels/")) data = channel;
      else if (p === "/posts/ids") {
        let body = "";
        for await (const piece of req) body += piece;
        const ids = JSON.parse(body) as string[];
        data = live.filter(post => ids.includes(post.id));
      } else if (p.includes("/threads")) data = { total: 0, total_unread_threads: 0, threads: [] };
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(data));
    });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const profile = await fs.mkdtemp(path.join(os.tmpdir(), "deck-live-tail-"));
    const ext = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
    const context = await chromium.launchPersistentContext(profile, {
      channel: "chromium", headless: true, viewport: { width: 1800, height: 800 },
      args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
    });
    try {
      const sw = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
      await waitForInstalledOptions(context, sw);
      await sw.evaluate(({ origin, reversed, lang, scale, width, style }) => chrome.storage.local.set({
        "mattermostDeck.serverUrl.v1": origin,
        "mattermostDeck.language.v1": lang,
        "mattermostDeck.fontScalePercent.v1": String(scale),
        "mattermostDeck.theme.v1": reversed ? "dark" : "light",
        "mattermostDeck.reversedPostOrder.v1": reversed ? "true" : "false",
        "mattermostDeck.postDisplayStyle.v1": style,
        "mattermostDeck.pollingIntervalSeconds.v1": "3600",
        "mattermostDeck.layout.v1": [{ id: "mentions", type: "mentions", width }],
      }), { origin, reversed, lang, scale, width, style });
      const page = await context.newPage();
      await page.addInitScript(() => localStorage.setItem("mattermostDeck.debugLogs", "1"));
      await page.goto(`${origin}/testteam/channels/town-square`);
      await page.bringToFront();
      await sw.evaluate(async ({ origin, zoom }) => {
        const tab = (await chrome.tabs.query({})).find(tab => tab.url?.startsWith(origin));
        if (!tab?.id) throw new Error("Test tab missing");
        await chrome.tabs.setZoom(tab.id, zoom);
      }, { origin, zoom });
      const inspect = (operation = "read", anchorId?: string) => sw.evaluate(async ({ origin, operation, reversed, anchorId }) => {
        const tab = (await chrome.tabs.query({})).find(tab => tab.url?.startsWith(origin));
        if (!tab?.id) throw new Error("Test tab missing");
        const [result] = await chrome.scripting.executeScript({
          target: { tabId: tab.id }, args: [operation, reversed, anchorId ?? ""],
          func: (operation, reversed, anchorId) => {
            const host = document.getElementById("mattermost-deck-root");
            const root = host && chrome.dom.openOrClosedShadowRoot(host) as unknown as ShadowRoot;
            const pane = root?.querySelector('[data-deck-column-id="mentions"]');
            const viewport = pane?.querySelector<HTMLDivElement>(".deck-list-viewport");
            const protectedButton = pane?.querySelector<HTMLButtonElement>(".deck-mention-updates-button");
            const notice = pane?.querySelector<HTMLElement>(".deck-list-floating-action--notice");
            const button = notice?.querySelector<HTMLButtonElement>(".deck-new-posts-button");
            if (operation === "dismiss") notice?.querySelector<HTMLButtonElement>(".deck-new-posts-dismiss")?.click();
            const bounds = viewport?.getBoundingClientRect();
            const rows = Array.from(viewport?.querySelectorAll<HTMLElement>("[data-deck-post-id]") ?? []);
            const visibleRow = anchorId ? rows.find(row => row.dataset.deckPostId === anchorId) : bounds && rows.find(row => {
              const r = row.getBoundingClientRect();
              return r.top >= bounds.top && r.bottom <= bounds.bottom;
            });
            if (viewport && operation === "edge") {
              viewport.dispatchEvent(new WheelEvent("wheel", { deltaY: reversed ? 440 : -440 }));
              viewport.scrollTop = reversed ? viewport.scrollHeight : 0;
            }
            if (viewport && operation === "history") {
              // Real wheel/pointer input cancels a pending follow-latest frame;
              // setting scrollTop in isolation does not.
              viewport.dispatchEvent(new WheelEvent("wheel", { deltaY: 440 }));
              viewport.scrollTop = 440;
            }
            if (button && operation === "apply") button.click();
            if (viewport && operation === "selectInside") {
              const row = viewport.querySelector("[data-deck-post-id]");
              if (!row) throw new Error("No visible mention to select");
              const range = document.createRange();
              range.selectNodeContents(row);
              const selection = document.getSelection()!;
              selection.removeAllRanges();
              selection.addRange(range);
            }
            if (operation === "clearSelection") document.getSelection()?.removeAllRanges();
            if (operation === "focusPaneTitle") pane?.querySelector<HTMLElement>("[data-pane-settings-toggle]")?.focus({ preventScroll: true });
            const settings = pane?.querySelector(".deck-pane-settings:popover-open");
            if (operation === "focusQuickSearch") settings?.querySelector<HTMLElement>('[data-pane-quick-action="search"]')?.focus({ preventScroll: true });
            if (operation === "focusQuickExpand") settings?.querySelector<HTMLElement>('[data-pane-quick-action="focus"]')?.focus({ preventScroll: true });
            const input = pane?.querySelector(".deck-pane-search-row input");
            const quickActions = [...settings?.querySelectorAll<HTMLElement>("[data-pane-quick-action]") ?? []];
            const rect = (selector: string) => {
              const box = pane?.querySelector(selector)?.getBoundingClientRect();
              return box ? { x: box.x, y: box.y, right: box.right, bottom: box.bottom, w: box.width, h: box.height } : null;
            };
            const label = button?.querySelector("span");
            return {
              zoom: devicePixelRatio,
              paneWidth: pane?.getBoundingClientRect().width ?? 0,
              header: rect(".deck-column-header"),
              heading: rect(".deck-column-heading h2"),
              badge: rect(".deck-column-header > .deck-badge"),
              actions: rect(".deck-column-actions"),
              quickActions: quickActions.filter(node => node.getClientRects().length > 0).map(node => node.dataset.paneQuickAction),
              quickFocused: quickActions.find(node => root?.activeElement === node)?.dataset.paneQuickAction,
              searchFocused: !!input && root?.activeElement === input,
              expandedPane: !!pane?.classList.contains("deck-column--pane-focused"),
              slot: rect(".deck-mention-subtitle"),
              list: rect(".deck-list-viewport"),
              card: rect(".deck-list-viewport .deck-card--post"),
              button: rect(".deck-list-floating-action--notice .deck-new-posts-button"),
              icon: rect(".deck-list-floating-action--notice svg"),
              label: rect(".deck-list-floating-action--notice .deck-new-posts-button span"),
              notice: rect(".deck-list-floating-action--notice"),
              anchor: visibleRow ? { id: visibleRow.dataset.deckPostId, y: visibleRow.getBoundingClientRect().y } : null,
              labelClipped: label ? label.scrollWidth - label.clientWidth : 0,
              maxScroll: viewport ? viewport.scrollHeight - viewport.clientHeight : 0,
              top: viewport?.scrollTop ?? 0,
              near: viewport !== undefined && viewport !== null && (reversed
                ? viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop < 24
                : viewport.scrollTop < 24),
              buttonText: button?.textContent?.trim() ?? "",
              added: Number(button?.getAttribute("data-new-post-count") ?? 0),
              protectedCount: Number(protectedButton?.getAttribute("data-new-count") ?? 0),
              buttonBackground: notice && getComputedStyle(notice).backgroundColor,
              buttonColor: button && getComputedStyle(button).color,
              buttonHeight: button?.getBoundingClientRect().height ?? 0,
              focus: root?.activeElement?.tagName ?? null,
              busy: !!pane?.querySelector('[aria-busy="true"]'),
              bodies: viewport?.textContent ?? "",
            };
          },
        });
        return result.result;
      }, { origin, operation, reversed, anchorId });
      const refresh = () => page.evaluate(() => {
        window.dispatchEvent(new CustomEvent("mattermost-deck-debug-request", { detail: { id: "e2e-reconcile", action: "reconcileMentions", payload: {} } }));
      });
      await expect.poll(async () => (await inspect())?.maxScroll ?? 0, { timeout: 25_000 }).toBeGreaterThan(1000);
      await inspect("edge");
      await expect.poll(async () => (await inspect())?.near).toBe(true);

      // Selecting text in Mattermost itself must not defer Deck updates.
      await page.evaluate(() => {
        const range = document.createRange();
        range.selectNodeContents(document.querySelector("h1")!);
        const selection = document.getSelection()!;
        selection.removeAllRanges();
        selection.addRange(range);
      });
      live = [makePost(28, "First automatic mention"), ...live];
      await refresh();
      await expect.poll(async () => (await inspect())?.bodies, { timeout: 15_000 }).toContain("First automatic mention");
      expect((await inspect())?.buttonText).toBe("");
      await expect.poll(async () => (await inspect())?.near).toBe(true);

      await inspect("clearSelection");
      if (lang === "ja" && zoom === 1) {
        // Real selection inside the Deck is protected only while it exists.
        await inspect("selectInside");
        live = [{ ...makePost(80, "Selection-protected mention"), create_at: now + 28_500, update_at: now + 28_500 }, ...live];
        await refresh();
        await expect.poll(async () => (await inspect())?.protectedCount, { timeout: 15_000 }).toBe(1);
        expect((await inspect())?.bodies).not.toContain("Selection-protected mention");
        await inspect("clearSelection");
        await expect.poll(async () => (await inspect())?.bodies, { timeout: 15_000 }).toContain("Selection-protected mention");
        expect((await inspect())?.buttonText).toBe("");
      }
      const scrollIntoHistory = async () => {
        const pane = (await inspect())!.list!;
        await page.mouse.move(pane.x + pane.w / 2, pane.y + pane.h / 2);
        await page.mouse.wheel(0, reversed ? -440 : 440);
        await expect.poll(async () => {
          const state = await inspect();
          return state ? (reversed ? state.maxScroll - state.top : state.top) : -1;
        }, { timeout: 10_000 }).toBeGreaterThanOrEqual(24);
        // Sample after the real wheel gesture has settled, rather than during
        // Chromium's asynchronous scroll animation (especially at 80% zoom).
        await expect.poll(async () => {
          const start = (await inspect())?.top;
          await page.waitForTimeout(120);
          const end = (await inspect())?.top;
          return start !== undefined && end !== undefined ? Math.abs(start - end) : Infinity;
        }).toBeLessThan(1);
      };
      await scrollIntoHistory();
      const before = (await inspect())!;
      expect(before.anchor).not.toBeNull();
      if (clockRollbackMs) {
        const shifted = await sw.evaluate(async ({ origin, clockRollbackMs }) => {
          const tab = (await chrome.tabs.query({})).find(entry => entry.url?.startsWith(origin + "/"));
          if (tab?.id === undefined) throw new Error("Synthetic test tab missing");
          const [frame] = await chrome.scripting.executeScript({
            target: { tabId: tab.id }, args: [clockRollbackMs], func: offset => {
              const actualNow = Date.now.bind(Date);
              Date.now = () => actualNow() - offset;
              return actualNow() - Date.now();
            },
          });
          return frame.result;
        }, { origin, clockRollbackMs });
        expect(shifted).toBeGreaterThanOrEqual(clockRollbackMs - 1);
        expect(shifted).toBeLessThanOrEqual(clockRollbackMs + 1);
      }
      live = [makePost(29, "Second queued mention"), ...live.map((post, i) =>
        i === 4 ? { ...post, message: "@tester Corrected earlier mention", update_at: now + 30_000 } : post)];
      await refresh();
      const searchesAtSecondRefresh = searches;
      const secondRefreshStarted = performance.now();
      try {
        await expect.poll(async () => (await inspect())?.added, { timeout: 15_000 }).toBe(1);
      } finally {
        if (clockRollbackMs) {
          const view = await inspect();
          console.log("TAIL_CLOCK_DIAG", JSON.stringify({
            clockRollbackMs,
            elapsedMs: Math.round(performance.now() - secondRefreshStarted),
            newSearches: searches - searchesAtSecondRefresh,
            added: view?.added,
            protectedCount: view?.protectedCount,
            nearLatest: view?.near,
            newPostVisible: view?.bodies.includes("Second queued mention"),
          }));
        }
      }
      const pending = (await inspect())!;
      expect(pending.buttonText).toMatch(label);
      const luminance = (rgb: string | null) => {
        const components = rgb?.match(/[0-9.]+/g)?.slice(0, 3).map(value => Number(value) / 255);
        if (!components || components.length !== 3) throw new Error("Expected an explicit RGB button color");
        const linear = components.map(value => value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4));
        return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
      };
      const colors = [luminance(pending.buttonBackground ?? null), luminance(pending.buttonColor ?? null)].sort((a, b) => a - b);
      expect((colors[1] + 0.05) / (colors[0] + 0.05)).toBeGreaterThanOrEqual(4.5);
      expect(pending.buttonHeight, JSON.stringify(pending)).toBeGreaterThanOrEqual(23.95);
      const center = (box: { y: number; h: number }) => box.y + box.h / 2;
      expect(Math.abs(pending.zoom - zoom)).toBeLessThan(0.015);
      expect(Math.abs(pending.paneWidth - width)).toBeLessThan(1);
      expect(pending.notice!.x).toBeGreaterThanOrEqual(pending.list!.x);
      expect(pending.notice!.right).toBeLessThanOrEqual(pending.list!.right);
      expect(Math.abs(center(pending.heading!) - center(pending.badge!))).toBeLessThan(1);
      if (width <= 280) {
        // Header actions move into the title settings menu at this pane width.
        expect(pending.actions).toMatchObject({ w: 0, h: 0 });
        expect(pending.heading!.right).toBeLessThanOrEqual(pending.badge!.x);
        expect(pending.badge!.right).toBeLessThanOrEqual(pending.header!.right);
      } else {
        expect(Math.abs(center(pending.heading!) - center(pending.actions!))).toBeLessThan(1);
        expect(pending.badge!.right).toBeLessThanOrEqual(pending.actions!.x);
      }
      expect(pending.heading!.w).toBeGreaterThanOrEqual(24);
      expect(Math.abs(center(pending.button!) - center(pending.icon!))).toBeLessThan(1);
      expect(Math.abs(center(pending.button!) - center(pending.label!))).toBeLessThan(1);
      if (reversed) {
        expect(pending.list!.bottom - pending.notice!.bottom).toBeCloseTo(8, 0);
      } else {
        expect(pending.notice!.y - pending.list!.y).toBeCloseTo(8, 0);
      }
      expect(Math.abs(pending.list!.y - before.list!.y)).toBeLessThan(1);
      expect(Math.abs(pending.list!.h - before.list!.h)).toBeLessThan(1);
      expect(pending.labelClipped).toBeLessThanOrEqual(1);
      expect(pending.slot!.right).toBeLessThanOrEqual(pending.header!.right + 1);
      await expect.poll(async () => {
        const row = (await inspect("read", before.anchor!.id))?.anchor;
        return row ? Math.abs(row.y - before.anchor!.y) : Infinity;
      }, { timeout: 8_000 }).toBeLessThan(4);
      expect(pending.protectedCount).toBe(0);
      await page.screenshot({ path: info.outputPath("mention-new-button.png"), fullPage: true });
      if (lang === "ja" && zoom === 1) {
        const header = pending.header!;
        await page.screenshot({
          path: info.outputPath("mention-new-button-detail.png"),
          clip: {
            x: Math.floor(header.x - 12),
            y: Math.floor(header.y - 12),
            width: Math.ceil(header.w + 24),
            height: 290,
          },
        });
      }

      const searchesBeforeJump = searches;
      await inspect("apply");
      await expect.poll(async () => (await inspect())?.bodies, { timeout: 12_000 }).toContain("Second queued mention");
      expect(searches).toBe(searchesBeforeJump);
      await expect.poll(async () => (await inspect())?.near).toBe(true);
      expect((await inspect())?.buttonText).toBe("");

      await scrollIntoHistory();
      live = [makePost(30, "Third return-to-edge mention"), ...live];
      await refresh();
      await expect.poll(async () => (await inspect())?.added, { timeout: 15_000 }).toBe(1);
      const searchesBeforeDismiss = searches;
      await inspect("dismiss");
      await expect.poll(async () => (await inspect())?.added).toBe(0);
      expect((await inspect())?.near).toBe(false);
      await inspect("edge");
      await expect.poll(async () => (await inspect())?.bodies, { timeout: 12_000 }).toContain("Third return-to-edge mention");
      expect(searches).toBe(searchesBeforeDismiss);
      expect((await inspect())?.buttonText).toBe("");
      // Saving the behavior applies to this already-mounted pane as well.
      if (lang === "ja") {
        await sw.evaluate(() => chrome.storage.local.set({ "mattermostDeck.alwaysFollowNewPosts.v1": "true" }));
        await scrollIntoHistory();
        live = [makePost(31, "Opt-in follow mention"), ...live];
        await refresh();
        await expect.poll(async () => (await inspect())?.bodies, { timeout: 15_000 }).toContain("Opt-in follow mention");
        await expect.poll(async () => (await inspect())?.near).toBe(true);
        expect((await inspect())?.added).toBe(0);
      }
      if (width <= 280) {
        // At the compact breakpoint the same tools live in the title menu.
        await inspect("focusPaneTitle");
        await page.keyboard.press("Enter");
        await expect.poll(async () => (await inspect())?.quickActions).toEqual(["search", "focus"]);
        expect((await inspect("focusQuickSearch"))?.quickFocused).toBe("search");
        await page.keyboard.press("Enter");
        await expect.poll(async () => (await inspect())?.searchFocused).toBe(true);
        await page.keyboard.press("Escape");
        await expect.poll(async () => (await inspect())?.searchFocused).toBe(false);
        await inspect("focusPaneTitle");
        await page.keyboard.press("Enter");
        await expect.poll(async () => (await inspect())?.quickActions).toEqual(["search", "focus"]);
        expect((await inspect("focusQuickExpand"))?.quickFocused).toBe("focus");
        await page.keyboard.press("Space");
        await expect.poll(async () => (await inspect())?.expandedPane).toBe(true);
        await page.keyboard.press("Escape");
        await expect.poll(async () => (await inspect())?.expandedPane).toBe(false);
      }
    } finally {
      await context.close();
      await new Promise<void>(resolve => (server.close(() => resolve()), server.closeAllConnections()));
      const relative = path.relative(os.tmpdir(), profile);
      if (relative.startsWith("deck-live-tail-") && !relative.includes(path.sep)) {
        await fs.rm(profile, { recursive: true, force: true });
      }
    }
  });
}
