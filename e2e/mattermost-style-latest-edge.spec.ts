import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

for (const action of ["wheel", "latest", "latest-then-read", "read", "favorite", "standard", "lightbox"] as const) {
  test(action === "standard" ? "Standard newest-at-bottom can jump from a deep reading position"
    : action === "lightbox" ? "Esc from an image restores thumbnail focus without sticking hover actions"
    : `Mattermost-style handles a late attachment after ${action}`, async ({}, info) => {
    const user = { id: "u".repeat(26), username: "tester" };
    const author = { id: "a".repeat(26), username: "author" };
    const team = { id: "t".repeat(26), name: "testteam", display_name: "Test workspace" };
    const channel = { id: "c".repeat(26), team_id: team.id, name: "town-square", display_name: "Town Square", type: "O" };
    const file = { id: "f".repeat(26), name: "late-picture.svg", mime_type: "image/svg+xml", extension: "svg", size: 120, has_preview_image: true };
    const now = Date.now() - 60_000;
    const posts = Array.from({ length: 56 }, (_, i) => ({
      id: "p" + String(i).padStart(25, "0"), channel_id: channel.id, user_id: author.id,
      create_at: now + i * 1000, update_at: now + i * 1000,
      message: "Synthetic history " + i + (i % 3 === 1 ? "\nA second line to vary post height." : ""),
      ...(i === 55 ? { file_ids: [file.id] } : {}),
    })).reverse();
    let requested = false;
    let release = () => {};
    const waitForFile = new Promise<void>(resolve => { release = resolve; });
    const server = createServer(async (req, res) => {
      const url = new URL(req.url ?? "/", "http://localhost");
      const p = url.pathname;
      if (!p.startsWith("/api/v4/")) {
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.end('<!doctype html><html lang="en"><body class="app__body"><main id="root" class="app__content"><h1>Synthetic Mattermost workspace</h1></main></body></html>');
        return;
      }
      let result: unknown = [];
      if (p === "/api/v4/users/me") result = user;
      else if (p === "/api/v4/users/ids") result = [user, author];
      else if (p === "/api/v4/users/me/teams") result = [team];
      else if (p === "/api/v4/system/ping") result = { status: "OK" };
      else if (p === "/api/v4/posts/" + posts[0].id + "/files/info") {
        requested = true;
        await waitForFile;
        result = [file];
      } else if (p === "/api/v4/files/" + file.id + "/preview" || p === "/api/v4/files/" + file.id) {
        res.setHeader("Content-Type", "image/svg+xml");
        res.end('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="60"><rect width="80" height="60" fill="#198d99"/></svg>');
        return;
      } else if (p === "/api/v4/channels/" + channel.id + "/posts") {
        const rows = Number(url.searchParams.get("page") ?? 0) > 0 ? [] : posts;
        result = { order: rows.map(post => post.id), posts: Object.fromEntries(rows.map(post => [post.id, post])) };
      } else if (p.endsWith("/channels/name/town-square") || p.endsWith("/channels/" + channel.id)) result = channel;
      else if (p.endsWith("/channels") || p.endsWith("/channels/ids")) result = [channel];
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(result));
    });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
    const profile = await fs.mkdtemp(path.join(os.tmpdir(), "deck-latest-edge-"));
    const extension = path.resolve("dist");
    let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
    try {
      context = await chromium.launchPersistentContext(profile, { channel: "chromium", headless: true,
        viewport: { width: 1500, height: 800 }, args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension] });
      const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
      const options = await waitForInstalledOptions(context, worker);
      await worker.evaluate(({origin, team, channel, style, width}) => chrome.storage.local.set({
        "mattermostDeck.serverUrl.v1": origin,
        "mattermostDeck.language.v1": "en",
        "mattermostDeck.postDisplayStyle.v1": style,
        "mattermostDeck.reversedPostOrder.v1": "true",
        "mattermostDeck.layout.v1": [{ id: "watch", type: "channelWatch", teamId: team.id, channelId: channel.id, width }],
      }), {origin, team, channel, style: action === "standard" ? "standard" : "mattermost", width: action === "wheel" ? 280 : 400});
      const page = await context.newPage();
      await page.goto(origin + "/testteam/channels/town-square");
      await options.close();
      await page.bringToFront();
      const read = (focus?: "header" | "star") => worker.evaluate(async ({origin, focus}) => {
        const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
        if (tab?.id === undefined) return null;
        const [{ result }] = await chrome.scripting.executeScript({ target: {tabId: tab.id}, args:[focus ?? null], func: focus => {
          const host = document.getElementById("mattermost-deck-root");
          const root = host && chrome.dom.openOrClosedShadowRoot(host);
          const pane = root?.querySelector<HTMLElement>('[data-pane-id="watch"]');
          const list = pane?.querySelector<HTMLElement>(".deck-list-viewport");
          if (!list || !root || !pane) return null;
          const box = list.getBoundingClientRect();
          const thumb = list.querySelector<HTMLImageElement>(".deck-file-thumb");
          const posts = Array.from(list.querySelectorAll<HTMLElement>("[data-deck-post-id]"));
          const newest = posts.at(-1);
          const jump = list.parentElement?.querySelector(".deck-new-posts-button")?.getBoundingClientRect();
          const star = newest?.querySelector<HTMLButtonElement>(".deck-favorite-button");
          const starRect = star?.getBoundingClientRect();
          const grouped = list.querySelector(".deck-card--post-grouped");
          const groupedBox = grouped?.getBoundingClientRect();
          const groupActions = grouped?.querySelector(".deck-mention-actions--with-favorite");
          const groupBox = groupActions?.getBoundingClientRect();
          const groupStar = groupActions?.querySelector(".deck-favorite-button")?.getBoundingClientRect();
          const groupMenu = groupActions?.querySelector(".deck-mention-post-menu > button")?.getBoundingClientRect();
          const starGroup = star?.closest(".deck-mention-actions--with-favorite");
          const thumbButton = thumb?.closest("button");
          const thumbRect = thumbButton?.getBoundingClientRect();
          const header = pane.querySelector(".deck-column-actions");
          const headerButton = header?.querySelector("button");
          if (focus) (focus === "star" ? star : headerButton)?.focus({ preventScroll: true });
          const starOpacity = star
            ? String(Number(getComputedStyle(star).opacity) * (starGroup ? Number(getComputedStyle(starGroup).opacity) : 1))
            : undefined;
          const dialog = root.querySelector(".deck-lightbox-backdrop");
          return {
            gap: Math.abs(list.scrollHeight - list.clientHeight - list.scrollTop),
            overflowX: list.scrollWidth - list.clientWidth, gutter: getComputedStyle(list).scrollbarGutter,
            last: newest?.dataset.deckPostId, lastHeight: newest?.getBoundingClientRect().height,
            clipped: newest ? Math.max(0, newest.getBoundingClientRect().bottom - box.bottom) : null,
            loaded: Boolean(thumb?.complete && thumb.naturalWidth),
            jump: jump && { x: jump.left + jump.width / 2, y: jump.top + jump.height / 2 },
            star: starRect && { x: starRect.left + starRect.width / 2, y: starRect.top + starRect.height / 2 },
            favorite: star?.getAttribute("aria-pressed") === "true",
            groupedInsets: groupedBox && groupBox && groupStar && groupMenu ? {
              top: groupBox.top - groupedBox.top, right: groupedBox.right - groupBox.right,
              roomBelow: groupedBox.bottom - Math.max(groupStar.bottom, groupMenu.bottom),
              starMenuGap: groupMenu.left - groupStar.right,
            } : null,
            thumb: thumbRect && { x: thumbRect.left + thumbRect.width / 2, y: thumbRect.top + thumbRect.height / 2 },
            dialog: Boolean(dialog), dialogFocused: Boolean(dialog?.contains(root.activeElement)),
            thumbFocused: root.activeElement === thumbButton,
            headerOpacity: headerButton && getComputedStyle(headerButton).opacity,
            starOpacity,
            starFocused: Boolean(star && root.activeElement === star && star.matches(":focus-visible")),
            x: box.left + box.width / 2, y: box.top + box.height / 2,
          };
        }});
        return result;
      }, {origin, focus});
      await expect.poll(() => requested).toBe(true);
      // Reach the bottom through native scroll events, not a fake "is at bottom" state.
      await expect.poll(async () => (await read())?.last).toBe(posts[0].id);
      if (action === "lightbox") {
        release();
        await expect.poll(async () => (await read())?.loaded).toBe(true);
        await expect.poll(async () => (await read())?.gap ?? Infinity).toBeLessThan(1.1);
        const thumb = (await read())!.thumb!;
        const outside = { x: 24, y: 350 };
        await page.mouse.move(thumb.x, thumb.y);
        await expect.poll(read).toMatchObject({headerOpacity:"1", starOpacity:"1"});
        await page.mouse.click(thumb.x, thumb.y);
        await expect.poll(read).toMatchObject({dialog:true, dialogFocused:true});
        await page.mouse.move(outside.x, outside.y);
        await page.keyboard.press("Escape");
        await expect.poll(read).toMatchObject({dialog:false, thumbFocused:true, headerOpacity:"0", starOpacity:"0"});

        await page.keyboard.press("Enter");
        await expect.poll(read).toMatchObject({dialog:true, dialogFocused:true});
        await page.keyboard.press("Escape");
        await expect.poll(read).toMatchObject({dialog:false, thumbFocused:true, headerOpacity:"0", starOpacity:"0"});
        await page.keyboard.press("Tab");
        expect(await read("header")).toMatchObject({headerOpacity:"1"});
        expect(await read("star")).toMatchObject({starFocused: true, starOpacity: "1"});
        await page.mouse.move(thumb.x, thumb.y);
        await expect.poll(read).toMatchObject({headerOpacity:"1", starOpacity:"1"});
        return;
      }
      const point = (await read())!;
      await page.mouse.move(point.x, point.y);
      await page.mouse.wheel(0, action === "standard" ? -2300 : -160);
      await expect.poll(async () => (await read())?.gap ?? 0).toBeGreaterThan(action === "standard" ? 1500 : 90);
      if (action === "wheel" || action === "favorite") {
        await page.mouse.wheel(0, 5000);
      } else if (action === "latest" || action === "latest-then-read" || action === "standard") {
        await expect.poll(async () => (await read())?.jump).toBeTruthy();
        const { x, y } = (await read())!.jump!;
        await page.mouse.click(x, y);
      }
      if (action !== "read") {
        await expect.poll(async () => (await read())?.gap ?? Infinity).toBeLessThan(1.1);
      }
      if (action === "standard") {
        await expect.poll(async () => (await read())?.last).toBe(posts[0].id);
        expect((await read())?.clipped ?? Infinity).toBeLessThan(1.1);
        return;
      }
      if (action === "favorite") {
        const current = (await read())!;
        expect(current.groupedInsets).toMatchObject({ top: expect.closeTo(4, 0), right: expect.closeTo(4, 0) });
        expect(current.groupedInsets!.roomBelow).toBeGreaterThanOrEqual(-0.5);
        expect(current.groupedInsets!.starMenuGap).toBeGreaterThanOrEqual(3.5);
        const star = current.star!;
        await page.mouse.move(star.x, star.y);
        await page.mouse.click(star.x, star.y);
        await expect.poll(async () => (await read())?.favorite).toBe(true);
        await page.mouse.move(24, 350);
        await expect.poll(read).toMatchObject({ favorite: true, headerOpacity: "0", starOpacity: "0" });
        expect((await read())?.gap ?? Infinity).toBeLessThan(1.1);
      }
      if (action === "latest-then-read") {
        await page.mouse.move(point.x, point.y);
        await page.mouse.wheel(0, -160);
        await expect.poll(async () => (await read())?.gap ?? 0).toBeGreaterThan(90);
      }
      const before = (await read())!;
      expect(before.loaded).toBe(false);
      release();
      await expect.poll(async () => (await read())?.loaded).toBe(true);
      await expect.poll(async () => (await read())?.lastHeight ?? 0).toBeGreaterThan((before.lastHeight ?? 0) + 50);
      if (action === "wheel") expect(await read()).toMatchObject({overflowX: 0, gutter: "stable"});
      if (action !== "read" && action !== "latest-then-read") {
        await expect.poll(async () => (await read())?.gap ?? Infinity, { timeout: 4500 }).toBeLessThan(1.1);
        expect((await read())?.clipped ?? Infinity).toBeLessThan(1.1);
      } else {
        // Virtuoso can re-estimate preceding rows when the newest row grows.
        // A reader who has scrolled away must not be snapped to the latest edge.
        expect((await read())?.gap ?? 0).toBeGreaterThan(90);
      }
      await page.screenshot({ path: info.outputPath("late-attachment.png") });
    } finally {
      release();
      await context?.close();
      await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
      await fs.rm(profile, { recursive: true, force: true });
    }
  });
}
