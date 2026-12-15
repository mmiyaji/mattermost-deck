import { test, expect, chromium } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

for (const postStyle of ["standard", "mattermost"] as const) test("built Deck displays and operates favorites in " + postStyle + " style", async ({}, testInfo) => {
  const user = { id: "u".repeat(26), username: "favoriteuser", first_name: "Favorite", last_name: "User", notify_props: {} };
  const team = { id: "t".repeat(26), name: "testteam", display_name: "Test team" };
  const channel = { id: "c".repeat(26), name: "town-square", display_name: "Town Square", team_id: team.id, type: "O" };
  let post = { id: "p".repeat(26), user_id: user.id, channel_id: channel.id, create_at: Date.now(), message: "Favorite UI fixture" };
  let deleted = false;
  let favoritesRequests = 0;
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
    else if (p === "/users/ids") data = [user];
    else if (p === "/users/me/teams") data = [team];
    else if (p.startsWith("/config/client")) data = { CollapsedThreads: "disabled" };
    else if (p.endsWith("/channels/members")) data = [{ user_id: user.id, channel_id: channel.id, last_viewed_at: 0 }];
    else if (p.endsWith("/channels")) data = [channel];
    else if (p.includes("/channels/name/") || p === `/channels/${channel.id}`) data = channel;
    else if (p.endsWith("/posts") || p.includes("/posts/flagged")) data = { order: deleted ? [] : [post.id], posts: deleted ? {} : { [post.id]: post } };
    else if (p === "/posts/ids") { favoritesRequests++; data = deleted ? [] : [post]; }
    else if (p.endsWith(`/members/${user.id}`)) data = { user_id: user.id, channel_id: channel.id, last_viewed_at: 0 };
    else if (p.includes("/threads")) data = { total: 0, threads: [] };
    res.end(JSON.stringify(data));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as { port: number };
  const origin = `http://127.0.0.1:${address.port}`;
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), "deck-favorites-ui-"));
  const context = await chromium.launchPersistentContext(profile, {
    channel: "chromium", headless: true, viewport: { width: 1600, height: 900 },
    args: [`--disable-extensions-except=${path.resolve("dist")}`, `--load-extension=${path.resolve("dist")}`],
  });
  try {
    const sw = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    await (await waitForInstalledOptions(context, sw)).close();
    await sw.evaluate(({ origin, channel, team, postStyle }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": origin, "mattermostDeck.language.v1": "en", "mattermostDeck.theme.v1": postStyle === "mattermost" ? "mm-onyx" : "light", "mattermostDeck.postClickAction.v1": "navigate",
      "mattermostDeck.postDisplayStyle.v1": postStyle,
      "mattermostDeck.layout.v1": [{ id: "watch", type: "channelWatch", channelId: channel.id, teamId: team.id }, { id: "favorites", type: "favorites" }],
    }), { origin, channel, team, postStyle });
    const page = await context.newPage();
    await page.goto(`${origin}/testteam/channels/town-square`);
    const inspect = (selector: string, click: boolean | "focus" | "compose-start" | "compose-end" = false) => sw.evaluate(async ({ origin, selector, click }) => {
      const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
      if (!tab?.id) return null;
      const [result] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: (selector, click) => {
        const host = document.getElementById("mattermost-deck-root");
        const root = host && (chrome as any).dom.openOrClosedShadowRoot(host);
        const el = root?.querySelector(selector) as HTMLElement | null;
        if (click === "focus") el?.focus();
        else if (click === "compose-start" || click === "compose-end") el?.dispatchEvent(new CompositionEvent(click === "compose-start" ? "compositionstart" : "compositionend", { bubbles: true }));
        else if (click) el?.click();
        const postRow = el?.closest(".deck-post-item");
        const siblingStar = postRow?.querySelector<HTMLElement>(".deck-favorite-button");
        const siblingAuthor = postRow?.querySelector<HTMLElement>(".deck-card-author");
        const starGlyph = siblingStar?.querySelector("svg");
        const overlay = siblingStar?.closest<HTMLElement>(".deck-mention-actions--with-favorite");
        const adjacentAction = overlay?.querySelector<HTMLElement>(".deck-mention-post-menu > button");
        const visibleOpacity = (node: HTMLElement) => {
          const group = node.closest<HTMLElement>(".deck-mention-actions--with-favorite");
          return String(Number(getComputedStyle(node).opacity) * (group && group !== node ? Number(getComputedStyle(group).opacity) : 1));
        };
        const rectangle = (node: HTMLElement | null | undefined) => {
          if (!node) return null;
          const rect = node.getBoundingClientRect();
          return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height, opacity: visibleOpacity(node) };
        };
        const glyph = starGlyph?.getBoundingClientRect();
        const hoverSurface = el && getComputedStyle(el, "::before");
        return el ? { hoverSurface: hoverSurface && { background: hoverSurface.backgroundColor, content: hoverSurface.content, width: hoverSurface.width, height: hoverSurface.height }, text: el.textContent, favorite: rectangle(siblingStar), overlay: rectangle(overlay), adjacentAction: rectangle(adjacentAction), glyph: glyph && { x: glyph.x + glyph.width / 2, y: glyph.y + glyph.height / 2, width: glyph.width, fill: starGlyph?.getAttribute("fill") }, author: rectangle(siblingAuthor), rendered: el.closest("[data-deck-post-rendered]")?.getAttribute("data-deck-post-rendered"), postId: el.closest("[data-deck-post-id]")?.getAttribute("data-deck-post-id"), pressed: el.getAttribute("aria-pressed"), expanded: el.getAttribute("aria-expanded"), opacity: visibleOpacity(el), background: getComputedStyle(el).backgroundColor, outline: getComputedStyle(el).outlineStyle, paddingLeft: getComputedStyle(el).paddingLeft, paddingRight: getComputedStyle(el).paddingRight, bottom: el.getBoundingClientRect().bottom, top: el.getBoundingClientRect().top, width: el.getBoundingClientRect().width, right: el.getBoundingClientRect().right, left: el.getBoundingClientRect().left } : null;
      }, args: [selector, click] });
      return result.result;
    }, { origin, selector, click });
    const favoritePane = ".deck-column--favorites";
    await expect.poll(async () => (await inspect(favoritePane))?.text, { timeout: 20_000 }).toContain("Use ☆");
    await expect.poll(async () => (await inspect('.deck-column--channel .deck-card--post'))?.text, { timeout: 20_000 }).toContain(post.message);
    const manifest = JSON.parse(await fs.readFile(path.resolve("dist/manifest.json"), "utf8"));
    expect((await inspect(".deck-version"))?.text).toBe(`v${manifest.version}`);
    expect((await inspect(".deck-version"))?.width).toBeGreaterThan(0);
    await page.setViewportSize({ width: 1050, height: 900 });
    await expect.poll(async () => (await inspect(".deck-topbar--collapsed .deck-version"))?.width).toBeGreaterThan(0);
    await page.screenshot({ path: testInfo.outputPath("header-version-compact.png"), fullPage: true });
    await page.setViewportSize({ width: 1600, height: 900 });
    await expect.poll(async () => (await inspect(".deck-shell"))?.width).toBeGreaterThan(620);
    const oldUrl = page.url();
    const channelStar = '.deck-column--channel .deck-favorite-button';
    expect((await inspect(channelStar))?.opacity).toBe("0");
    const cardBounds = await inspect('.deck-column--channel .deck-card--post');
    const headerSearch = '.deck-column--channel .deck-pane-search-toggle';
    const headerFocus = '.deck-column--channel [data-pane-control="focus"]';
    const clear = "rgba(0, 0, 0, 0)";
    const memberButton = '.deck-column--channel [data-pane-members-toggle]';
    expect(await inspect(headerSearch)).toMatchObject({ opacity: "0", background: clear, hoverSurface: { background: clear } });
    expect(await inspect(headerFocus)).toMatchObject({ opacity: "0", background: clear, hoverSurface: { background: clear } });
    await expect.poll(() => inspect(memberButton)).not.toBeNull();
    const member = (await inspect(memberButton))!;
    await page.mouse.move((member.left + member.right) / 2, (member.top + member.bottom) / 2);
    await expect.poll(async () => (await inspect(memberButton))?.background).not.toBe(clear);
    const accentFill = (await inspect(memberButton))!.background;
    await page.mouse.move(cardBounds!.left + 12, cardBounds!.top + 12);
    await expect.poll(() => inspect(headerSearch)).toMatchObject({ opacity: "1", background: clear });
    await expect.poll(() => inspect(headerFocus)).toMatchObject({ opacity: "1", background: clear });
    await expect.poll(() => inspect(channelStar)).toMatchObject({ opacity: "1", background: clear });
    for (const target of [headerSearch, headerFocus, channelStar]) {
      await expect.poll(async () => {
        const bounds = (await inspect(target))!;
        await page.mouse.move((bounds.left + bounds.right) / 2, (bounds.top + bounds.bottom) / 2);
        const current = (await inspect(target))!;
        if (target === channelStar) return current.background;
        expect(current.background).toBe(clear);
        expect(current.hoverSurface).toMatchObject({ content: '""', width: "28px", height: "28px" });
        return current.hoverSurface?.background;
      }, { message: "match participant button hover color on " + target }).toBe(accentFill);
      for (const other of [headerSearch, headerFocus, channelStar].filter(control => target !== control)) {
        const current = (await inspect(other))!;
        expect(other === channelStar ? current.background : current.hoverSurface?.background).toBe(clear);
      }
    }
    await page.mouse.move(0, 0);
    await expect.poll(async () => (await inspect(channelStar))?.opacity).toBe("0");
    await inspect('.deck-column--channel .deck-favorite-button', "focus");
    expect((await inspect(channelStar))?.opacity).toBe("1");
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await inspect(`${favoritePane} .deck-card--post`))?.text).toContain(post.message);
    expect(page.url()).toBe(oldUrl);
    expect(favoritesRequests).toBe(0);
    await page.reload();
    await expect.poll(async () => (await inspect(`${favoritePane} .deck-card--post`))?.text).toContain(post.message);
    expect(favoritesRequests).toBe(0);
    const searchToggle = `${favoritePane} .deck-pane-search-toggle`;
    const searchInput = `${favoritePane} .deck-pane-search input`;
    expect(await inspect(searchInput)).toBeNull();
    await inspect(searchToggle, true);
    await expect.poll(async () => (await inspect(searchToggle))?.expanded).toBe("true");
    await inspect(searchInput, "focus");
    await page.keyboard.type("missing-result");
    await expect.poll(async () => (await inspect(`${favoritePane} .deck-pane-search-count`))?.text).toBe("0 / 1");
    expect(await inspect(`${favoritePane} .deck-card--post`)).toBeNull();
    expect((await inspect(`${favoritePane} .deck-pane-search-empty`))?.text).toContain("No matching posts");
    await expect.poll(async () => (await inspect('.deck-column--channel .deck-card--post'))?.text).toContain(post.message);
    expect(favoritesRequests).toBe(0);
    await page.screenshot({ path: testInfo.outputPath("pane-search-empty.png"), fullPage: true });
    await page.keyboard.press("Control+A");
    await page.keyboard.type("Favorite");
    await expect.poll(async () => (await inspect(`${favoritePane} .deck-pane-search-count`))?.text).toBe("1 / 1");
    await page.screenshot({ path: testInfo.outputPath("pane-search-active.png"), fullPage: true });
    await page.keyboard.press("Control+A");
    await page.keyboard.type("@favoriteuser");
    await expect.poll(async () => (await inspect(`${favoritePane} .deck-pane-search-count`))?.text).toBe("1 / 1");
    await inspect(searchInput, "compose-start");
    await page.keyboard.press("Control+A");
    await page.keyboard.insertText("変換中");
    expect((await inspect(`${favoritePane} .deck-pane-search-count`))?.text).toBe("1 / 1");
    await inspect(searchInput, "compose-end");
    await expect.poll(async () => (await inspect(`${favoritePane} .deck-pane-search-count`))?.text).toBe("0 / 1");
    await page.keyboard.press("Escape");
    await expect.poll(async () => (await inspect(searchToggle))?.expanded).toBe("false");
    // Clearing a filter remounts the row. The default renderer fills its body
    // after IntersectionObserver reports visibility, independently of whether
    // the search controls have already collapsed.
    const afterEscape = await inspect(`${favoritePane} .deck-card--post`);
    if (!afterEscape?.text) console.log("favorite row awaiting visibility after Escape", { rendered: afterEscape?.rendered, postId: afterEscape?.postId });
    await expect.poll(async () => (await inspect(`${favoritePane} .deck-card--post`))?.text).toContain(post.message);
    expect(favoritesRequests).toBe(0);
    const controlsToggle = `${favoritePane} .deck-column-header [aria-expanded]:not(.deck-pane-search-toggle)`;
    expect((await inspect(controlsToggle))?.expanded).toBe("false");
    expect(await inspect(`${favoritePane} [data-pane-control="refresh"]`)).toBeNull();
    await inspect(controlsToggle, true);
    await expect.poll(async () => (await inspect(controlsToggle))?.expanded).toBe("true");
    expect(await inspect(`${favoritePane} [data-pane-control="refresh"]`)).not.toBeNull();
    await inspect(controlsToggle, true);
    await expect.poll(async () => (await inspect(controlsToggle))?.expanded).toBe("false");
    expect((await inspect(`${favoritePane} .deck-card--post`))?.text).toContain(post.message);
    expect(favoritesRequests).toBe(0);
    await inspect(controlsToggle, true);
    await expect.poll(async () => (await inspect(controlsToggle))?.expanded).toBe("true");
    post = { ...post, message: "Favorite UI fixture edited" };
    await inspect(`${favoritePane} [data-pane-control="refresh"]`, true);
    await expect.poll(async () => (await inspect(`${favoritePane} .deck-card--post`))?.text).toContain("edited");
    expect(favoritesRequests).toBe(1);
    await inspect(controlsToggle, true);
    await expect.poll(async () => (await inspect(controlsToggle))?.expanded).toBe("false");
    const favoriteCard = await inspect(`${favoritePane} .deck-card--post`);
    // Measure the card and its overlay in one browser task; cache and channel
    // metadata updates may change their heights between separate round trips.
    const author = favoriteCard!.author;
    const star = favoriteCard!.favorite;
    const overlay = favoriteCard!.overlay!;
    const adjacent = favoriteCard!.adjacentAction!;
    expect(favoriteCard!.right - overlay.right).toBeCloseTo(4, 0);
    expect(adjacent.left - star!.right).toBeCloseTo(4, 0);
    expect(overlay.right - adjacent.right).toBeCloseTo(0, 0);
    if (postStyle === "mattermost") {
      // Space for the avatar is on the left, not reserved for the star.
      expect(favoriteCard!.paddingRight).toBe("3px");
      expect(Number.parseFloat(favoriteCard!.paddingLeft)).toBeGreaterThan(30);
      expect(star!.top - favoriteCard!.top).toBeCloseTo(4, 0);
      expect(star!.width).toBe(26);
      expect(favoriteCard!.glyph?.width).toBe(14);
    } else {
      expect(favoriteCard!.paddingRight).toBe(favoriteCard!.paddingLeft);
      expect(favoriteCard!.right - author!.right).toBeLessThan(20);
      expect(favoriteCard!.bottom - overlay.bottom).toBeCloseTo(5, 0);
    }
    expect(favoriteCard!.glyph?.fill).toBe("currentColor");
    expect(favoriteCard!.glyph?.x).toBeCloseTo((star!.left + star!.right) / 2, 0);
    expect(favoriteCard!.glyph?.y).toBeCloseTo((star!.top + star!.bottom) / 2, 0);
    expect(star!.opacity).toBe("0");
    await page.screenshot({ path: testInfo.outputPath("favorites-pane.png"), fullPage: true });
    // The edited cached post can shift as the pane settles after its screenshot.
    // Hover the current row, then verify that its overlay can receive the pointer.
    await expect.poll(async () => {
      const card = await inspect(favoritePane + " .deck-card--post");
      if (!card) return undefined;
      await page.mouse.move(card.left + 65, (card.top + card.bottom) / 2);
      return (await inspect(favoritePane + " .deck-favorite-button"))?.opacity;
    }).toBe("1");
    const activeStar = (await inspect(favoritePane + " .deck-card--post"))!.favorite!;
    await page.mouse.move((activeStar.left + activeStar.right) / 2, (activeStar.top + activeStar.bottom) / 2);
    await expect.poll(async () => (await inspect(favoritePane + " .deck-favorite-button"))?.opacity).toBe("1");
    const hoveredCard = await inspect(favoritePane + " .deck-card--post");
    expect(hoveredCard?.paddingRight).toBe(favoriteCard!.paddingRight);
    expect(hoveredCard?.width).toBeCloseTo(favoriteCard!.width, 0);
    await page.screenshot({ path: testInfo.outputPath("favorites-hover.png"), fullPage: true });
    await page.mouse.move(0, 0);
    await expect.poll(async () => (await inspect(`${favoritePane} .deck-favorite-button`))?.opacity).toBe("0");
    await inspect(`${favoritePane} .deck-card--post`, true);
    await expect(page).toHaveURL(`${origin}/testteam/pl/${post.id}`);
    // Finish desktop assertions before touch emulation. Linux Chromium does not
    // consistently restore hover media features when a CDP session is detached.
    const touchSession = await context.newCDPSession(page);
    await touchSession.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
    await expect.poll(async () => (await inspect(`${favoritePane} .deck-favorite-button`))?.opacity).toBe("1");
    expect((await inspect(`${favoritePane} .deck-favorite-button`))?.width).toBe(36);
    deleted = true;
    await inspect(controlsToggle, true);
    await expect.poll(async () => (await inspect(controlsToggle))?.expanded).toBe("true");
    await inspect(`${favoritePane} [data-pane-control="refresh"]`, true);
    await expect.poll(async () => (await inspect(`${favoritePane} .deck-favorites-unavailable`))?.text).toContain("unavailable");
    await inspect(controlsToggle, true);
    await expect.poll(async () => (await inspect(controlsToggle))?.expanded).toBe("false");
    await inspect(`${favoritePane} .deck-favorites-unavailable button`, true);
    await expect.poll(async () => (await inspect(favoritePane))?.text).toContain("Use ☆");
  } finally {
    await context.close();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await fs.rm(profile, { recursive: true, force: true });
  }
});
