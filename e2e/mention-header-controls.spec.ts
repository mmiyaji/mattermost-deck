import { test, expect, chromium } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

test("mention headers retain counts and controls at narrow widths", async () => {
  const user = { id: "u".repeat(26), username: "reviewuser", notify_props: { mention_keys: "reviewuser", channel: "true" } };
  const author = { id: "a".repeat(26), username: "author", first_name: "Long Author Name", notify_props: {} };
  const team = { id: "t".repeat(26), name: "testteam", display_name: "Test team" };
  const channel = { id: "c".repeat(26), name: "town-square", display_name: "Town Square", team_id: team.id, type: "O" };
  const post = { id: "p".repeat(26), user_id: author.id, channel_id: channel.id, create_at: Date.now(), message: "@reviewuser Review fixture" };
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (!url.pathname.startsWith("/api/")) {
      res.setHeader("Content-Type", "text/html");
      res.end('<html><body class="app__body"><div id="root"><div id="SidebarContainer">Test workspace</div><main class="app__content"><h1 class="channel-header">Town Square</h1></main></div></body></html>');
      return;
    }
    res.setHeader("Content-Type", "application/json");
    const p = url.pathname.replace("/api/v4", "");
    let data: unknown = [];
    if (p === "/system/ping") data = { status: "OK" };
    else if (p === "/users/me") data = user;
    else if (p === "/users/ids") data = [user, author];
    else if (p === "/users/me/teams") data = [team];
    else if (p.endsWith("/teams/unread")) data = [{ team_id: team.id, msg_count: 1, mention_count: 1 }];
    else if (p.startsWith("/config/client")) data = { CollapsedThreads: "disabled" };
    else if (p.endsWith("/channels/members")) data = [{ user_id: user.id, channel_id: channel.id, last_viewed_at: 0, mention_count: 1 }];
    else if (p.endsWith(`/members/${user.id}`)) data = { user_id: user.id, channel_id: channel.id, last_viewed_at: 0, mention_count: 1 };
    else if (p.endsWith("/channels")) data = [channel];
    else if (p.includes("/channels/name/") || p === `/channels/${channel.id}`) data = channel;
    else if (p.endsWith("/posts/search") || p.endsWith("/posts")) data = { order: [post.id], posts: { [post.id]: post } };
    else if (p.includes("/threads")) data = { total: 0, threads: [] };
    res.end(JSON.stringify(data));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), "deck-mention-header-"));
  const context = await chromium.launchPersistentContext(profile, {
    channel: "chromium", headless: true, viewport: { width: 1600, height: 900 },
    args: [`--disable-extensions-except=${path.resolve("dist")}`, `--load-extension=${path.resolve("dist")}`],
  });
  try {
    const sw = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    await (await waitForInstalledOptions(context, sw)).close();
    await sw.evaluate(({ origin }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": origin, "mattermostDeck.language.v1": "en", "mattermostDeck.theme.v1": "light",
      "mattermostDeck.pollingIntervalSeconds.v1": 3600,
      "mattermostDeck.postDisplayStyle.v1": "standard",
      "mattermostDeck.layout.v1": [
        { id: "mentions", type: "mentions", width: 280, customTitle: "A deliberately long mention pane title" },
        { id: "review", type: "mentions", mentionReview: true, width: 320, customTitle: "A deliberately long review pane title" },
      ],
    }), { origin });
    const page = await context.newPage();
    await page.goto(`${origin}/testteam/channels/town-square`);
    const inspect = (selector: string, action = "read") => sw.evaluate(async ({ origin, selector, action }) => {
      const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
      if (!tab?.id) return null;
      const [result] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: (selector, action) => {
        const host = document.getElementById("mattermost-deck-root");
        const root = host && (chrome as any).dom.openOrClosedShadowRoot(host);
        const el = root?.querySelector(selector) as HTMLElement | null;
        if (el && action === "open") (el as HTMLDetailsElement).open = true;
        if (el && action === "click") el.click();
        if (el && action === "hover") el.closest(".deck-column")?.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, composed: true }));
        if (el && action === "focus") el.focus();
        const rect = el?.getBoundingClientRect();
        return el ? { text: el.textContent?.trim(), aria: el.getAttribute("aria-label"), expanded: el.getAttribute("aria-expanded"), className: el.className, open: (el as HTMLDetailsElement).open,
          left: rect!.left, top: rect!.top, right: rect!.right, bottom: rect!.bottom, height: rect!.height, width: rect!.width,
          visible: el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden",
          style: getComputedStyle(el).opacity, background: getComputedStyle(el).backgroundColor } : null;
      }, args: [selector, action] });
      return result.result;
    }, { origin, selector, action });
    const clickAt = async (selector: string) => {
      const target = await inspect(selector);
      if (!target || target.width <= 0 || target.height <= 0) throw new Error(`Expected visible control: ${selector}`);
      await page.mouse.click(target.left + target.width / 2, target.top + target.height / 2);
    };
    const pane = '[data-deck-column-id="mentions"]';
    const review = '[data-deck-column-id="review"]';
    await expect.poll(() => inspect(`${pane} .deck-card--post`), { timeout: 15_000 }).not.toBeNull();
    await expect.poll(async () => (await inspect(`${review} .deck-badge`))?.aria).toBe("Pending: 1");
    const header = await inspect(`${pane} .deck-column-header`);
    const badge = await inspect(`${pane} .deck-badge`);
    const title = await inspect(`${pane} .deck-column-heading h2`);
    const actions = await inspect(`${pane} .deck-column-actions`);
    expect(badge?.aria).toContain("unread mention");
    expect(actions!.visible).toBe(false);
    expect(title!.right).toBeLessThanOrEqual(badge!.left);
    expect(badge!.right).toBeLessThanOrEqual(header!.right);
    expect(Math.abs((badge!.top + badge!.bottom) / 2 - (title!.top + title!.bottom) / 2)).toBeLessThanOrEqual(1);
    const postBefore = await inspect(`${pane} .deck-card--post`);
    const authorBefore = await inspect(`${pane} .deck-card-author`);
    await page.mouse.move(header!.left + 8, header!.top + 8);
    expect((await inspect(`${pane} .deck-column-actions button`))?.visible).toBe(false);
    const postAfter = await inspect(`${pane} .deck-card--post`);
    expect(postAfter!.top).toBe(postBefore!.top);
    expect(postAfter!.height).toBe(postBefore!.height);
    const authorAfter = await inspect(`${pane} .deck-card-author`);
    expect(authorAfter!.left).toBe(authorBefore!.left);
    expect(authorAfter!.right).toBe(authorBefore!.right);
    const reviewAction = `${review} .deck-column-actions button`;
    expect((await inspect(reviewAction))?.visible).toBe(true);
    await inspect(reviewAction, "focus");
    await expect.poll(async () => (await inspect(reviewAction))?.style).toBe("1");
    await expect.poll(async () => (await inspect(`${pane} .deck-badge`))?.aria).toContain("unread mention");

    const controls = `${pane} .deck-column-heading [data-pane-settings-toggle]`;
    await clickAt(controls);
    expect((await inspect(`${pane} [data-pane-quick-action="search"]`))?.visible).toBe(true);
    expect((await inspect(`${pane} [data-pane-quick-action="focus"]`))?.visible).toBe(true);
    const exclusion = await inspect(`${pane} [data-deck-exclusion-controls]`);
    const tabGroup = await inspect(`${pane} .deck-review-mode-disclosure`);
    const about = await inspect(`${pane} .deck-mention-scope-disclosure`);
    expect(exclusion?.open).toBe(false);
    expect(tabGroup?.open).toBe(false);
    expect(about?.open).toBe(false);
    await clickAt(`${pane} [data-deck-exclusion-controls] > summary`);
    expect((await inspect(`${pane} [data-deck-exclusion-user-search]`))?.visible).toBe(true);
    const reviewToggle = `${review} [data-pane-settings-toggle]`;
    const reviewHeader = await inspect(`${review} .deck-column-header`);
    await page.mouse.move(reviewHeader!.left + 8, reviewHeader!.top + 8);
    await clickAt(reviewToggle);
    const reviewGroup = await inspect(`${review} .deck-review-mode-disclosure`);
    expect(reviewGroup?.open).toBe(false);
    expect((await inspect(controls))?.expanded).toBe("false");
    await clickAt(`${review} .deck-review-mode-disclosure > summary`);
    expect((await inspect(`${review} [data-deck-review-history]`))?.visible).toBe(true);
    expect((await inspect(`${review} [data-deck-exit-review]`))?.visible).toBe(true);
    const posts = await inspect(`${pane} .deck-post-list`);
    expect(posts!.height).toBeGreaterThan(100);
    expect((await inspect(`${review} .deck-post-list`))!.height).toBeGreaterThan(100);
    expect(badge!.right).toBeLessThanOrEqual(header!.right);
    expect((await inspect(`${review} .deck-badge`))!.right).toBeLessThanOrEqual((await inspect(`${review} .deck-column-actions`))!.left);
    expect(header!.height).toBeGreaterThan(0);
    for (const [width, compact] of [[400, true], [579, true], [580, false], [900, false]] as const) {
      await sw.evaluate(width => chrome.storage.local.set({ "mattermostDeck.railWidth.v1": width }), width);
      await page.reload();
      await expect.poll(async () => {
        const shell = await inspect(".deck-shell");
        const topbar = await inspect(".deck-topbar");
        return { width: Math.round(shell?.width ?? 0), compact: topbar?.className.includes("deck-topbar--collapsed") };
      }).toEqual({ width, compact });
      const topbar = await inspect(".deck-topbar");
      const copy = await inspect(".deck-topbar-copy");
      const topbarActions = await inspect(".deck-topbar-actions");
      const menu = await inspect(".deck-actions-button");
      expect(copy!.right).toBeLessThanOrEqual(topbarActions!.left);
      expect(menu!.right).toBeLessThanOrEqual(topbar!.right);
      expect(topbar!.height).toBeLessThanOrEqual(53);
    }
    for (const language of ["ja", "en", "de", "zh-CN", "fr", "ru", "uk", "es", "ko"]) {
      await sw.evaluate(language => chrome.storage.local.set({
        "mattermostDeck.railWidth.v1": 580,
        "mattermostDeck.language.v1": language,
      }), language);
      await page.reload();
      await expect.poll(async () => Math.round((await inspect(".deck-shell"))?.width ?? 0)).toBe(580);
      await expect.poll(() => inspect(`${pane} .deck-card--post`), { timeout: 15_000 }).not.toBeNull();
      await expect.poll(async () => (await inspect(".deck-views-wrap > button"))?.expanded).toBe("false");
      const settings = await inspect(".deck-settings-button");
      const views = await inspect(".deck-views-wrap > button");
      const add = await inspect(".deck-topbar-actions > .deck-add-wrap:not(.deck-views-wrap):not(.deck-actions-wrap) > button");
      const actionsButton = await inspect(".deck-actions-button");
      expect(settings, language).toBeNull();
      expect(views!.right, language).toBeLessThanOrEqual(add!.left);
      expect(add!.right, language).toBeLessThanOrEqual(actionsButton!.left);
      expect(views!.width, language).toBeGreaterThanOrEqual(36);
      expect(add!.width, language).toBeGreaterThanOrEqual(36);
      await clickAt(".deck-views-wrap > button");
      expect((await inspect(".deck-views-wrap > button"))?.expanded).toBe("true");
      const addSelector = ".deck-topbar-actions > .deck-add-wrap:not(.deck-views-wrap):not(.deck-actions-wrap) > button";
      await clickAt(addSelector);
      expect((await inspect(addSelector))?.expanded).toBe("true");
      await clickAt(".deck-actions-button");

      expect((await inspect(".deck-actions-button"))?.expanded).toBe("true");
      expect((await inspect('[data-deck-menu-action="settings"]'))?.width).toBeGreaterThan(0);
    }
    for (const width of [580, 715, 740]) {
      await sw.evaluate(width => chrome.storage.local.set({
        "mattermostDeck.railWidth.v1": width,
        "mattermostDeck.fontScalePercent.v1": "140",
        "mattermostDeck.language.v1": "de",
      }), width);
      await page.reload();
      await expect.poll(async () => Math.round((await inspect(".deck-shell"))?.width ?? 0)).toBe(width);
      await expect.poll(() => inspect(`${pane} .deck-card--post`), { timeout: 15_000 }).not.toBeNull();
      const topbar = await inspect(".deck-topbar");
      const menu = await inspect(".deck-actions-button");
      const copy = await inspect(".deck-topbar-copy");
      const topbarActions = await inspect(".deck-topbar-actions");
      expect(topbar!.className.includes("deck-topbar--collapsed")).toBe(width === 580);
      expect(menu!.right).toBeLessThanOrEqual(topbar!.right);
      expect(copy!.right).toBeLessThanOrEqual(topbarActions!.left);
      const views = await inspect(".deck-views-wrap > button");
      const add = await inspect(".deck-topbar-actions > .deck-add-wrap:not(.deck-views-wrap):not(.deck-actions-wrap) > button");
      if (width !== 580) {
        expect(views!.right).toBeLessThanOrEqual(add!.left);
        expect(add!.right).toBeLessThanOrEqual(menu!.left);
      }
    }
    const addSelector = ".deck-topbar-actions > .deck-add-wrap:not(.deck-views-wrap):not(.deck-actions-wrap) > button";
    const addBeforeHover = await inspect(addSelector);
    await page.mouse.move(addBeforeHover!.left + addBeforeHover!.width / 2, addBeforeHover!.top + addBeforeHover!.height / 2);
    expect((await inspect(addSelector))!.background).toBe(addBeforeHover!.background);
  } finally {
    await context.close();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await fs.rm(profile, { recursive: true, force: true });
  }
});
