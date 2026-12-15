import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

test("review actions overlay the card without moving content when stale renderer settings change", async ({}, testInfo) => {
  const user = { id: "u".repeat(26), username: "tester", notify_props: { mention_keys: "tester" } };
  const author = { id: "a".repeat(26), username: "author" };
  const team = { id: "t".repeat(26), name: "testteam", display_name: "Test Team" };
  const channel = { id: "c".repeat(26), name: "town-square", display_name: "Town Square", team_id: team.id, type: "O" };
  const posts = Array.from({ length: 3 }, (_, i) => ({ id: `p${String(i).padStart(25, "0")}`, channel_id: channel.id, user_id: author.id, create_at: Date.now() - (i === 1 ? 60_000 : i * 3600000), message: i === 1 ? "@tester hi" : "@tester Review layout fixture. A message that wraps across several lines so changing the action controls must not move its text." }));
  const server = createServer((req, res) => {
    const route = new URL(req.url ?? "/", "http://localhost").pathname;
    if (!route.startsWith("/api/")) { res.setHeader("Content-Type", "text/html"); res.end('<html><body class="app__body"><main id="root" class="app__content">Layout fixture</main></body></html>'); return; }
    const p = route.replace("/api/v4", ""); let data: unknown = [];
    if (/^\/users\/[^/]+\/image$/.test(p)) {
      res.setHeader("Content-Type", "image/svg+xml");
      res.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="16" fill="#167b79"/><circle cx="16" cy="11" r="5" fill="white"/><path fill="white" d="M7 26a9 9 0 0 1 18 0z"/></svg>');
      return;
    }
    if (p === "/users/me") data = user;
    else if (p === "/users/ids") data = [user, author];
    else if (p === "/users/me/teams") data = [team];
    else if (p.startsWith("/config/client")) data = { CollapsedThreads: "disabled" };
    else if (p === "/system/ping") data = { status: "OK" };
    else if (p.endsWith("/teams/unread")) data = [{ team_id: team.id, msg_count: 3, mention_count: 3 }];
    else if (p.endsWith("/channels/members")) data = [{ user_id: user.id, channel_id: channel.id, last_viewed_at: 0 }];
    else if (p.endsWith("/channels")) data = [channel];
    else if (p.includes("/channels/")) data = channel;
    else if (p.endsWith("/posts/search")) data = { order: posts.map(p => p.id), posts: Object.fromEntries(posts.map(p => [p.id, p])) };
    else if (p.includes("/threads")) data = { total: 0, total_unread_threads: 0, threads: [] };
    res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(data));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), "deck-review-actions-"));
  const extension = path.resolve("dist");
  const context = await chromium.launchPersistentContext(profile, { channel: "chromium", headless: true, viewport: { width: 1500, height: 1000 }, args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`] });
  try {
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    await (await waitForInstalledOptions(context, worker)).close();
    await worker.evaluate(({ origin, posts, userId }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": origin, "mattermostDeck.language.v1": "en", "mattermostDeck.theme.v1": "light", "mattermostDeck.preferredRailWidth.v1": 900,
      "mattermostDeck.pollingIntervalSeconds.v1": 3600, "mattermostDeck.postClickAction.v1": "navigate",
      "mattermostDeck.postDisplayStyle.v1": "mattermost",
      "mattermostDeck.layout.v1": [{ id: "normal", type: "mentions", unreadOnly: false, width: 280 }, { id: "review", type: "mentions", mentionReview: true, width: 280 }],
      ...Object.fromEntries(posts.map(post => [`mattermostDeck.mentionReview.v1:${encodeURIComponent(origin + "/")}:${encodeURIComponent(userId)}:post:*:${post.id}`, post])),
    }), { origin, posts, userId: user.id });
    const page = await context.newPage();
    await page.goto(`${origin}/testteam/channels/town-square`);
    const inspect = (focus = false) => worker.evaluate(async ({ origin, focus }) => {
      const tab = (await chrome.tabs.query({})).find(tab => tab.url?.startsWith(origin));
      const [result] = await chrome.scripting.executeScript({ target: { tabId: tab!.id! }, func: focus => {
        const host = document.getElementById("mattermost-deck-root");
        if (!host) return null;
        const root = (chrome as any).dom.openOrClosedShadowRoot(host) as ShadowRoot | null;
        if (!root) return null;
        const panes = ["normal", "review"].map(id => root.querySelector(`[data-pane-id="${id}"]`));
        const control = panes[1]?.querySelector<HTMLButtonElement>("[data-deck-review-confirm]");
        const commands = panes.map(pane => {
          const row = pane?.querySelector<HTMLElement>(".deck-post-item:has([data-deck-mention-menu])");
          if (!row) return null;
          const actionRect = (button: HTMLButtonElement) => {
            const { left, top, width, height, right, bottom } = button.getBoundingClientRect();
            const x = left + width / 2, y = top + height / 2;
            return { left, top, right, bottom, width, height, x, y,
              hittable: button.contains(root.elementFromPoint(x, y)),
              opacity: getComputedStyle(button).opacity };
          };
          const star = row.querySelector<HTMLButtonElement>(".deck-favorite-button")!;
          const menu = row.querySelector<HTMLButtonElement>("[data-deck-mention-menu]")!;
          const review = row.querySelector<HTMLButtonElement>("[data-deck-review-confirm]");
          const card = row.querySelector(".deck-card--post")!.getBoundingClientRect();
          const starGlyph = star.querySelector("svg")?.getBoundingClientRect();
          return { star: actionRect(star), menu: actionRect(menu), review: review && actionRect(review),
            insetTop: star.getBoundingClientRect().top - card.top, insetEnd: card.right - menu.getBoundingClientRect().right,
            starGlyph: starGlyph && { x: starGlyph.x + starGlyph.width / 2, y: starGlyph.y + starGlyph.height / 2, width: starGlyph.width },
            menuOpen: menu.getAttribute("aria-expanded") === "true", favorite: star.getAttribute("aria-pressed") === "true" };
        });
        const grouped = panes.map(pane => {
          const card = pane?.querySelector(".deck-card--post-grouped");
          const star = card?.querySelector(".deck-favorite-button")?.getBoundingClientRect();
          const menu = card?.querySelector("[data-deck-mention-menu]")?.getBoundingClientRect();
          const box = card?.getBoundingClientRect();
          return star && menu && box && { top: star.top - box.top, right: box.right - menu.right,
            roomBelow: box.bottom - Math.max(star.bottom, menu.bottom) };
        });
        if (focus) control?.focus();
        const cards = panes.map(pane => {
          const card = pane?.querySelector<HTMLElement>(".deck-card--post"); const rect = card?.getBoundingClientRect();
          const body = card?.querySelector("p")?.getBoundingClientRect();
          return rect ? { width: rect.width, height: rect.height, bodyOffset: body ? body.top - rect.top : null, bodyWidth: body?.width } : null;
        });
        const action = control?.getBoundingClientRect(); const card = control?.closest(".deck-card--post")?.getBoundingClientRect();
        const center = action ? { x: action.x + action.width / 2, y: action.y + action.height / 2 } : null;
        const button = control && center ? (() => {
          const hit = root.elementFromPoint(center.x, center.y);
          return { ...center, hittable: control.contains(hit),
            hit: hit ? { tag: hit.tagName, classes: hit.getAttribute("class"), post: hit.closest("[data-deck-post-id]")?.getAttribute("data-deck-post-id") } : null,
            hover: control.closest(".deck-card--post")?.matches(":hover"),
            post: control.closest("[data-deck-post-id]")?.getAttribute("data-deck-post-id"),
            pointer: getComputedStyle(control).pointerEvents };
        })() : null;
        return { cards, commands, grouped, button,
          hover: card ? { x: card.x + Math.min(20, card.width / 2), y: card.y + Math.min(10, card.height / 2) } : null,
          opacity: control ? getComputedStyle(control.closest(".deck-mention-actions")!).opacity : null,
          inMeta: !!control?.closest(".deck-card-meta"), counts: panes.map(pane => pane?.querySelectorAll("[data-deck-post-id]").length ?? 0),
          reviewIds: Array.from(panes[1]?.querySelectorAll("[data-deck-post-id]") ?? [], row => row.getAttribute("data-deck-post-id")),
          virtual: !!panes[1]?.querySelector(".deck-virtual-list") };
      }, args: [focus] }); return result.result as any;
    }, { origin, focus });
    await expect.poll(async () => (await inspect())?.counts, { timeout: 30000 }).toEqual([3, 3]);
    for (const staleSetting of [false, true]) {
      await worker.evaluate(value => chrome.storage.local.set({ "mattermostDeck.virtualPostListExperiment.v1": value }), staleSetting);
      await expect.poll(async () => (await inspect())?.virtual).toBe(true);
      await page.mouse.move(10, 10);
      await page.waitForTimeout(300);
      const before = await inspect();
      expect(before.inMeta).toBe(false);
      expect(before.opacity).toBe("0");
      expect(before.cards[1]).toEqual(before.cards[0]);
      await page.mouse.move(before.hover.x, before.hover.y);
      await expect.poll(async () => (await inspect())?.opacity).toBe("1");
      expect((await inspect()).cards).toEqual(before.cards);
      await page.mouse.move(10, 10);
      const focused = await inspect(true);
      expect(focused.opacity).toBe("1");
      expect(focused.cards).toEqual(before.cards);
      await page.screenshot({ path: testInfo.outputPath(`review-actions-stale-${staleSetting}.png`) });
      await worker.evaluate(async origin => {
        const tab = (await chrome.tabs.query({})).find(tab => tab.url?.startsWith(origin));
        await chrome.scripting.executeScript({ target: { tabId: tab!.id! }, func: () => {
          const root = (chrome as any).dom.openOrClosedShadowRoot(document.getElementById("mattermost-deck-root"));
          root.activeElement?.blur();
        } });
      }, origin);
    }
    const initial = await inspect();
    const firstRow = initial.commands[0];
    const secondRow = initial.commands[1];
    expect(initial.cards[0].width).toBeLessThan(280); // 280px pane, minus its borders and list padding
    expect(firstRow.star.right + 2).toBeLessThanOrEqual(firstRow.menu.left);
    expect(secondRow.star.right + 2).toBeLessThanOrEqual(secondRow.review.left);
    expect(secondRow.review.right + 2).toBeLessThanOrEqual(secondRow.menu.left);
    for (const row of [firstRow, secondRow]) {
      expect(row.insetTop).toBeCloseTo(4, 0);
      expect(row.insetEnd).toBeCloseTo(row.insetTop, 0);
      expect(row.star.y).toBeCloseTo(row.menu.y, 0);
      expect(row.starGlyph?.width).toBe(14);
      expect(row.starGlyph?.x).toBeCloseTo(row.star.x, 0);
      expect(row.starGlyph?.y).toBeCloseTo(row.star.y, 0);
    }

    for (const row of initial.grouped) {
      expect(row).toBeTruthy();
      expect(row.top).toBeCloseTo(4, 0);
      expect(row.right).toBeCloseTo(row.top, 0);
      expect(row.roomBelow).toBeGreaterThanOrEqual(0);
    }

    // Real hit testing: each icon should get its own pointer event, and opening
    // the menu must not accidentally favorite or navigate to the host post.
    await page.mouse.move(firstRow.menu.x, firstRow.menu.y);
    await expect.poll(async () => (await inspect()).commands[0].menu.hittable).toBe(true);
    await page.mouse.click(firstRow.menu.x, firstRow.menu.y);
    await expect.poll(async () => (await inspect()).commands[0]).toMatchObject({ menuOpen: true, favorite: false });
    await page.keyboard.press("Escape");
    await expect.poll(async () => (await inspect()).commands[0].menuOpen).toBe(false);
    await expect.poll(async () => (await inspect()).commands[0].star.hittable).toBe(true);
    await page.mouse.click(firstRow.star.x, firstRow.star.y);
    await expect.poll(async () => (await inspect()).commands[0]).toMatchObject({ menuOpen: false, favorite: true });
    expect((await inspect()).cards).toEqual(initial.cards);
    await page.mouse.move(10, 10);
    await expect.poll(async () => (await inspect()).commands[0].star.hittable).toBe(false);
    await page.mouse.move(firstRow.star.x, firstRow.star.y);
    await page.screenshot({ path: testInfo.outputPath("mention-actions-mouse.png"), clip: {
      x: Math.floor(firstRow.menu.right - 280), y: Math.floor(firstRow.menu.top - 48), width: 290, height: 190,
    } });

    const revealReviewByMouse = async () => {
      // Start from hidden; neither keyboard focus nor a previous rollover may
      // satisfy the visible-control assertion in this pointer-only check.
      await page.mouse.move(10, 10);
      await expect.poll(async () => (await inspect())?.opacity).toBe("0");
      const target = await inspect();
      const targetPost = target.button.post;
      expect(target.reviewIds).toContain(targetPost);
      await page.mouse.move(target.hover.x, target.hover.y);
      await expect.poll(async () => {
        const current = await inspect();
        return { button: current?.button, opacity: current?.opacity };
      }).toMatchObject({ button: { post: targetPost, hittable: true, hit: { post: targetPost } }, opacity: "1" });
      const revealed = await inspect();
      expect(revealed.cards).toEqual(target.cards);
      expect(revealed.button.x).toBeCloseTo(target.button.x, 0);
      expect(revealed.button.y).toBeCloseTo(target.button.y, 0);
      await page.mouse.move(revealed.button.x, revealed.button.y);
      const ready = await inspect();
      expect(ready).toMatchObject({
        button: { post: targetPost, x: revealed.button.x, y: revealed.button.y, hittable: true, hit: { post: targetPost } },
        opacity: "1",
        cards: target.cards,
      });
      return { ready, target, targetPost };
    };

    // Verify the desktop confirm click before changing the page's pointer media.
    const { ready, target, targetPost } = await revealReviewByMouse();
    await page.mouse.click(ready.button.x, ready.button.y);
    await expect.poll(async () => {
      const current = await inspect();
      return { counts: current?.counts, reviewIds: current?.reviewIds };
    }).toEqual({ counts: [3, 2], reviewIds: target.reviewIds.filter((id: string) => id !== targetPost) });
    expect(page.url()).toBe(`${origin}/testteam/channels/town-square`);

    // The touch layout keeps the existing footer height and shows both actions.
    const touch = await context.newCDPSession(page);
    await touch.send("Emulation.setTouchEmulationEnabled", { enabled: true });
    await expect.poll(async () => (await inspect()).commands[0].star.width).toBe(36);
    const touchRow = (await inspect()).commands[0];
    expect(touchRow.star.hittable).toBe(true);
    expect(touchRow.menu.hittable).toBe(true);
    expect(touchRow.star.right + 2).toBeLessThanOrEqual(touchRow.menu.left);
    expect(Math.abs(touchRow.star.top - touchRow.menu.top)).toBeLessThan(1);
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: touchRow.star.x, y: touchRow.star.y }] });
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect.poll(async () => (await inspect()).commands[0].favorite).toBe(false);
    await page.screenshot({ path: testInfo.outputPath("mention-actions-touch.png") });
    await touch.send("Emulation.setTouchEmulationEnabled", { enabled: false });
    await touch.detach();
    await expect.poll(async () => ({
      mouse: await page.evaluate(() => matchMedia("(hover: hover) and (pointer: fine)").matches),
      favoriteWidth: (await inspect())?.commands[0]?.star.width,
    })).toEqual({ mouse: true, favoriteWidth: firstRow.star.width });
    // Re-measure a remaining Review card after returning to desktop layout.
    // The pointer must reveal its control again without a second confirmation.
    await revealReviewByMouse();
  } finally {
    await context.close(); await new Promise<void>(resolve => server.close(() => resolve())); await fs.rm(profile, { recursive: true, force: true });
  }
});
