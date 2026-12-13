import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

for (const { width, theme } of [{ width: 200, theme: "dark" }, { width: 380, theme: "light" }, { width: 310, theme: "mattermost" }]) {
  test("reads Mattermost reactions without modifying a post, " + width + "px " + theme, async ({}, info) => {
    const user = { id: "u".repeat(26), username: "tester", first_name: "試用中" };
    const author = { id: "a".repeat(26), username: "author", first_name: "青井" };
    const observer = { id: "x".repeat(26), username: "observer", first_name: "藤井" };
    const unavailableUserId = "z".repeat(26);
    const team = { id: "t".repeat(26), name: "testteam", display_name: "Deck test" };
    const channel = { id: "c".repeat(26), team_id: team.id, name: "town-square", display_name: "リリース相談", type: "O" };
    const custom = { id: "e".repeat(26), name: "ship_it" };
    const makePost = (i: number, message: string) => ({
      id: "p" + String(i).padStart(25, "0"), channel_id: channel.id, user_id: i === 2 ? user.id : author.id,
      create_at: Date.now() - 50_000 + i * 1000, message,
    });
    const plain = makePost(1, "他の投稿には余計な行を足しません。");
    const fallback = { ...makePost(2, "一覧に情報がない投稿。"), has_reactions: true };
    const featured = makePost(3, "更新の動作確認をお願いします。");
    const toReaction = (emoji_name: string, user_id = author.id, post_id = featured.id) => ({ emoji_name, user_id, post_id });
    const posts = [
      { ...featured, has_reactions: true, metadata: { emojis: [custom], reactions: [
        toReaction("+1"), toReaction("+1", user.id), toReaction("+1", user.id),
        toReaction(custom.name), toReaction("heart", observer.id), toReaction("shushing_face", unavailableUserId), toReaction("face_with_raised_eyebrow"),
      ] } },
      fallback,
      plain,
    ];
    let latest = posts.flatMap(post => "metadata" in post ? post.metadata.reactions : []);
    const reads: string[] = [];
    const fallbackReads: string[][] = [];
    const writes: Array<{ path: string; method?: string; body?: unknown }> = [];
    let rejectWrite = false;
    const reactorLookups: string[][] = [];
    let imageReads = 0;
    let flagReads = 0;
    const server = createServer(async (req, res) => {
      res.setHeader("Content-Type", "application/json");
      const p = new URL(req.url ?? "/", "http://localhost").pathname;
      if (p === "/static/emoji/1f1e6-1f1eb.png") {
        flagReads += 1;
        res.setHeader("Content-Type", "image/png");
        res.end(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a7J0AAAAASUVORK5CYII=", "base64"));
        return;
      }
      if (!p.startsWith("/api/v4/")) {
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.end('<!doctype html><html lang="ja"><head><style>:root{--sidebar-bg:#153675;--sidebar-header-bg:#153575;--sidebar-text:#fff;--center-channel-bg:#fff;--center-channel-color:#293448;--button-bg:#1c58d9;--button-color:#fff;--link-color:#1c58d9}</style></head><body class="app__body"><main id="root" class="app__content"><h1>Deck synthetic workspace</h1></main></body></html>');
        return;
      }
      if (p.endsWith("/image")) {
        imageReads += Number(p.includes("/emoji/"));
        res.setHeader("Content-Type", "image/svg+xml");
        res.end('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><circle cx="16" cy="16" r="16" fill="#0f8b69"/><path d="M8 17l6 6L25 11" fill="none" stroke="white" stroke-width="3"/></svg>');
        return;
      }
      let result: unknown = [];
      if (p === "/api/v4/users/me") result = user;
      else if (p === "/api/v4/users/ids") {
        let body = "";
        for await (const chunk of req) body += chunk;
        const ids: string[] = JSON.parse(body);
        if (ids.includes(observer.id) || ids.includes(unavailableUserId)) reactorLookups.push(ids);
        result = [user, author, observer].filter(entry => ids.includes(entry.id));
      }
      else if (p === "/api/v4/users/me/teams") result = [team];
      else if (p === "/api/v4/system/ping") result = { status: "OK" };
      else if (p === "/api/v4/channels/" + channel.id + "/posts") {
        result = { order: posts.map(post => post.id), posts: Object.fromEntries(posts.map(post => [post.id, post])) };
      } else if (p.endsWith("/channels/name/town-square") || p.endsWith("/channels/" + channel.id)) result = channel;
      else if (p.endsWith("/channels") || p.endsWith("/channels/ids")) result = [channel];
      else if (p === "/api/v4/posts/ids/reactions" && req.method === "POST") {
        let body = "";
        for await (const chunk of req) body += chunk;
        const ids: string[] = JSON.parse(body);
        fallbackReads.push(ids);
        result = {
          ...(ids.includes(fallback.id) ? { [fallback.id]: [
            toReaction("flag-af", user.id, fallback.id), toReaction("fixture_unknown_custom", user.id, fallback.id),
          ] } : {}),
        };
      }
      else if (p.includes("/reactions")) {
        if (req.method === "GET") {
          reads.push(p);
          result = p.includes(featured.id) ? latest : [];
        } else if (p === "/api/v4/reactions" && req.method === "POST") {
          let body = "";
          for await (const chunk of req) body += chunk;
          const reaction = JSON.parse(body);
          writes.push({ path: p, method: req.method, body: reaction });
          if (rejectWrite) {
            res.statusCode = 403;
            result = { message: "Fixture denies this write" };
          } else {
            res.statusCode = 201;
            latest = [...latest, reaction];
            result = reaction;
          }
        } else if (req.method === "DELETE" && p.startsWith("/api/v4/users/" + user.id + "/posts/" + featured.id + "/reactions/")) {
          writes.push({ path: p, method: req.method });
          if (rejectWrite) {
            res.statusCode = 403;
            result = { message: "Fixture denies this write" };
          } else {
            const name = decodeURIComponent(p.split("/").at(-1)!);
            latest = latest.filter(row => row.user_id !== user.id || row.emoji_name !== name);
            result = { status: "OK" };
          }
        } else writes.push({ path: p, method: req.method });
      }
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(result));
    });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
    const profile = await fs.mkdtemp(path.join(os.tmpdir(), "deck-reactions-"));
    const extension = path.resolve("dist");
    let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
    try {
      context = await chromium.launchPersistentContext(profile, { channel: "chromium", headless: true,
        viewport: { width: 1460, height: 880 }, hasTouch: width === 200, args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension] });
      const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
      const options = await waitForInstalledOptions(context, worker);
      await worker.evaluate(({ origin, team, channel, theme, width }) => chrome.storage.local.set({
        "mattermostDeck.serverUrl.v1": origin,
        "mattermostDeck.language.v1": "ja",
        "mattermostDeck.theme.v1": theme,
        "mattermostDeck.postDisplayStyle.v1": "mattermost",
        "mattermostDeck.layout.v1": [{ id: "watch", type: "channelWatch", teamId: team.id, channelId: channel.id, width }],
      }), { origin, team, channel, theme, width });
      const page = await context.newPage();
      await page.goto(origin + "/testteam/channels/town-square");
      await options.close();
      await page.bringToFront();
      const read = () => worker.evaluate(async ({ origin, featured, plain, fallback }) => {
        const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
        if (tab?.id == null) return null;
        const [{ result }] = await chrome.scripting.executeScript({
          target: { tabId: tab.id }, args: [featured, plain, fallback], func: (featured, plain, fallback) => {
            const host = document.getElementById("mattermost-deck-root");
            const root = host && chrome.dom.openOrClosedShadowRoot(host);
            const lookup = (id: string) => root?.querySelector('[data-pane-id="watch"] [data-deck-post-id="' + id + '"]');
            const post = lookup(featured);
            const button = post?.querySelector<HTMLButtonElement>(".deck-reaction-summary");
            const panel = post?.querySelector<HTMLElement>(".deck-reaction-popover:popover-open");
            const viewport = root?.querySelector('[data-pane-id="watch"] .deck-list-viewport');
            if (!button || !viewport) return null;
            const box = button.getBoundingClientRect();
            const rows = [...(panel?.querySelectorAll("li") ?? [])].map(li => ({
              name: li.querySelector(".deck-reaction-name")?.textContent, count: li.querySelector("strong")?.textContent,
            }));
            const reactionGlyphs = [...(panel?.querySelectorAll("li .deck-reaction-glyph") ?? [])].map(glyph => glyph.textContent);
            const users = [...(panel?.querySelectorAll("li .deck-reaction-users") ?? [])].map(row => [...row.children].map(name => name.textContent));
            const popBounds = panel?.getBoundingClientRect();
            const cardBounds = post?.querySelector(".deck-card")?.getBoundingClientRect();
            const clip = popBounds && cardBounds ? (() => {
              const x = Math.max(0, Math.floor(Math.min(popBounds.left, cardBounds.left) - 12));
              const y = Math.max(0, Math.floor(Math.min(popBounds.top, cardBounds.top) - 12));
              return {
                x, y,
                width: Math.min(innerWidth, Math.ceil(Math.max(popBounds.right, cardBounds.right) + 12)) - x,
                height: Math.min(innerHeight, Math.ceil(Math.max(popBounds.bottom, cardBounds.bottom) + 12)) - y,
              };
            })() : undefined;
            const canvas = document.createElement("canvas");
            canvas.width = canvas.height = 1;
            const ctx = canvas.getContext("2d")!;
            const luminance = (pixels: Uint8ClampedArray) => {
              const [r, g, b] = [...pixels].slice(0, 3).map(value => {
                const c = value / 255;
                return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
              });
              return 0.2126 * r + 0.7152 * g + 0.0722 * b;
            };
            const contrast = (node: Element) => {
              const css = getComputedStyle(node);
              ctx.clearRect(0, 0, 1, 1);
              ctx.fillStyle = css.backgroundColor;
              ctx.fillRect(0, 0, 1, 1);
              const background = luminance(ctx.getImageData(0, 0, 1, 1).data);
              ctx.fillStyle = css.color;
              ctx.fillRect(0, 0, 1, 1);
              const ink = luminance(ctx.getImageData(0, 0, 1, 1).data);
              return (Math.max(background, ink) + 0.05) / (Math.min(background, ink) + 0.05);
            };
            const visibleChips = [...button.children].filter(node => getComputedStyle(node).display !== "none");
            return {
              point: { x: box.left + box.width / 2, y: box.top + box.height / 2 },
              clip, writeError: panel?.querySelector("[role=alert]")?.textContent,
              chips: [...(panel?.querySelectorAll<HTMLButtonElement>("button.deck-reaction-detail-chip") ?? [])].map(chip => {
                const { width, height } = chip.getBoundingClientRect();
                return { label: chip.getAttribute("aria-label"), pressed: chip.getAttribute("aria-pressed"),
                  tip: chip.title, width, height };
              }),
              active: root?.activeElement === button, hasFocusInPanel: panel?.contains(root?.activeElement ?? null),
              open: Boolean(panel), expanded: button.getAttribute("aria-expanded"), rows, users, reactionGlyphs,
              empty: panel?.querySelector(".deck-reaction-empty")?.textContent,
              summary: visibleChips.map(node => node.textContent),
              summaryContrast: visibleChips.map(contrast),
              detailContrast: [...(panel?.querySelectorAll(".deck-reaction-detail-chip") ?? [])].map(contrast),
              summaryTooltip: button.getAttribute("aria-label"),
              flagReady: Boolean(lookup(fallback)?.querySelector<HTMLImageElement>(".deck-reaction-chip img")?.naturalWidth),
              fallbackChips: lookup(fallback)?.querySelectorAll(".deck-reaction-chip").length,
              fallbackUnknown: lookup(fallback)?.querySelector(".deck-reaction-glyph[title=fixture_unknown_custom]")?.textContent,
              plainHasReactions: Boolean(lookup(plain)?.querySelector(".deck-post-reactions")),
              overflow: viewport.scrollWidth - viewport.clientWidth,
              openPostDialog: Boolean(root?.querySelector(".deck-post-open-dialog[open]")),
              fits: popBounds ? popBounds.top >= 0 && popBounds.bottom <= innerHeight && popBounds.right <= innerWidth : null,
              customReady: Boolean(panel?.querySelector<HTMLImageElement>("img")?.naturalWidth),
            };
          },
        });
        return result;
      }, { origin, featured: featured.id, plain: plain.id, fallback: fallback.id });
      // Startup also waits for the first batched reaction read and a lazy
      // image decode. This test checks the rendered result, not start-up speed.
      await expect.poll(async () => (await read())?.flagReady, {
        timeout: 15_000,
        message: "the initial flag renders after the batched fallback read",
      }).toBe(true);
      expect(flagReads).toBeGreaterThan(0);
      const contrastValues = (await read())!.summaryContrast;
      expect(contrastValues.length).toBeGreaterThan(1);
      expect(Math.min(...contrastValues)).toBeGreaterThanOrEqual(4.5);
      const before = (await read())!;
      expect(before.summaryTooltip).toBe("リアクション (6)");
      // The slimmer post insets can fit another chip at the same pane width.
      // Assert the count of hidden emoji groups, not a specific wrap point.
      const emojiGroups = new Set(posts.flatMap(post => "metadata" in post ? post.metadata.reactions.map(reaction => reaction.emoji_name) : [])).size;
      const visibleGroups = before.summary.length - 1;
      expect(visibleGroups).toBeGreaterThan(0);
      expect(visibleGroups).toBeLessThan(emojiGroups);
      expect(before.summary.at(-1)).toBe(`+${emojiGroups - visibleGroups}`);
      expect(before.plainHasReactions).toBe(false);
      expect(before.overflow).toBe(0);
      expect(fallbackReads).toEqual([[fallback.id]]);
      expect(reads).toEqual([]);
      expect(before.fallbackChips).toBe(2);
      expect(before.fallbackUnknown).toBe("…");
      if (width === 380) {
        const settings = await context.newPage();
        await settings.goto("chrome-extension://" + new URL(worker.url()).host + "/options.html");
        await expect(settings.locator(".options-app")).toHaveAttribute("data-loaded", "true");
        await settings.getByTestId("options-nav-appearance").click();
        const checkbox = settings.getByRole("switch", { name: "スタンプを表示", exact: true });
        await expect(checkbox).toBeChecked();
        await expect(settings.getByTestId("appearance-preview-reactions")).toHaveCount(2);
        await expect.poll(() => imageReads).toBeGreaterThan(0);
        const goOff = reads.length;
        const bulkCount = fallbackReads.length;
        const imageCount = imageReads;
        const flagCount = flagReads;
        const settledWithoutReactions = () => worker.evaluate(async origin => {
          const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
          if (tab?.id == null) return null;
          const [{ result }] = await chrome.scripting.executeScript({ target: {tabId: tab.id}, func: () => {
            const host = document.getElementById("mattermost-deck-root");
            const root = host && chrome.dom.openOrClosedShadowRoot(host);
            return { rows: root?.querySelectorAll('[data-pane-id="watch"] [data-deck-post-id]').length ?? 0,
              reactions: root?.querySelectorAll(".deck-post-reactions").length ?? 0 };
          } });
          return result;
        }, origin);
        const saved = (value: string) => worker.evaluate(async value => Object.entries(await chrome.storage.local.get(null))
          .some(([key, actual]) => key.startsWith("mattermostDeck.showPostReactions.v1") && actual === value), value);
        await checkbox.uncheck();
        await expect(settings.getByTestId("appearance-preview-reactions")).toHaveCount(0);
        await expect(settings.getByTestId("options-save-footer")).toHaveAttribute("data-state", "saved");
        await expect.poll(() => saved("false")).toBe(true);
        await page.bringToFront();
        await expect.poll(settledWithoutReactions).toEqual({ rows: 3, reactions: 0 });
        await page.reload();
        await expect.poll(settledWithoutReactions).toEqual({ rows: 3, reactions: 0 });
        expect(reads).toHaveLength(goOff);
        expect(fallbackReads).toHaveLength(bulkCount);
        expect(imageReads).toBe(imageCount);
        expect(flagReads).toBe(flagCount);
        await settings.reload();
        await settings.getByTestId("options-nav-appearance").click();
        await expect(checkbox).not.toBeChecked();
        await checkbox.check();
        await expect(settings.getByTestId("options-save-footer")).toHaveAttribute("data-state", "saved");
        await expect.poll(() => saved("true")).toBe(true);
        await expect.poll(async () => (await read())?.summaryTooltip).toBe("リアクション (6)");
        await expect.poll(() => fallbackReads.length).toBe(bulkCount + 1);
        expect(fallbackReads.at(-1)).toEqual([fallback.id]);
        await settings.close();
        await page.bringToFront();
      }
      expect(reactorLookups).toEqual([]);
      const testPoint = (await read())!.point;
      if (width === 200) await page.touchscreen.tap(testPoint.x, testPoint.y);
      else await page.mouse.click(testPoint.x, testPoint.y);
      await expect.poll(async () => (await read())?.customReady).toBe(true);
      await expect.poll(async () => (await read())?.users).toEqual([
        ["@author", "@tester"], ["@author"], ["@observer"], ["名前を確認できない人：1人"], ["@author"],
      ]);
      expect(reactorLookups).toHaveLength(1);
      expect(reactorLookups[0]).toEqual(expect.arrayContaining([observer.id, unavailableUserId]));
      const expanded = (await read())!;
      expect(expanded.rows).toEqual([
        { name: "+1", count: "2" }, { name: custom.name, count: "1" },
        { name: "heart", count: "1" }, { name: "shushing_face", count: "1" }, { name: "face_with_raised_eyebrow", count: "1" },
      ]);
      expect(expanded.reactionGlyphs.slice(-2)).toEqual(["🤫", "🤨"]);
      expect(expanded.hasFocusInPanel).toBe(true);
      expect(expanded.fits).toBe(true);
      expect(Math.min(...expanded.detailContrast)).toBeGreaterThanOrEqual(4.5);
      const chipSizes = new Set(expanded.chips.map(({ width, height }) => width + "×" + height));
      expect(chipSizes.size).toBe(1);
      expect(expanded.chips).toHaveLength(5);
      expect(expanded.chips.every(chip => chip.height >= (width === 200 ? 36 : 28))).toBe(true);
      expect(expanded.openPostDialog).toBe(false);
      expect(imageReads).toBeGreaterThan(0);
      // Opening the popover never writes. Exercise custom-emoji add, remove and denial
      // on the controlled loopback fixture only, leaving the ordinary feed untouched.
      expect(writes).toEqual([]);
      if (width === 380) {
        const toggleChip = async (label: string, keyboard = false) => {
          const point = await worker.evaluate(async ({ origin, label, keyboard }) => {
            const tab = (await chrome.tabs.query({})).find(entry => entry.url?.startsWith(origin));
            if (tab?.id == null) return null;
            const [{ result }] = await chrome.scripting.executeScript({
              target: { tabId: tab.id }, args: [label, keyboard], func: (label, keyboard) => {
                const host = document.getElementById("mattermost-deck-root");
                const root = host && chrome.dom.openOrClosedShadowRoot(host);
                const popup = root?.querySelector(".deck-reaction-popover:popover-open");
                const action = [...(popup?.querySelectorAll<HTMLButtonElement>("button.deck-reaction-detail-chip") ?? [])]
                  .find(node => node.getAttribute("aria-label") === label);
                if (!action || action.getAttribute("aria-disabled") === "true") return null;
                action.scrollIntoView({ block: "nearest" });
                if (keyboard) action.focus({ preventScroll: true });
                const box = action.getBoundingClientRect();
                return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
              },
            });
            return result;
          }, { origin, label, keyboard });
          if (!point) throw new Error("Missing enabled reaction chip: " + label);
          if (keyboard) await page.keyboard.press("Space");
          else await page.mouse.click(point.x, point.y);
        };
        const clip = (await read())?.clip;
        if (!clip) throw new Error("Expected the post and open reaction details to be in view");
        const capture = (filename: string) => page.screenshot({ path: info.outputPath(filename), clip, scale: "css", animations: "disabled" });
        const label = ":ship_it: のリアクション";
        const readChip = async () => (await read())?.chips.find(chip => chip.label === label);
        const startChip = await readChip();
        expect(startChip).toMatchObject({ pressed: "false", tip: ":ship_it: を自分も押す" });
        await capture("01-chip-before.png");
        await toggleChip(label);
        await expect.poll(async () => (await read())?.rows?.find(row => row.name === custom.name)?.count).toBe("2");
        expect(await readChip()).toEqual({ ...startChip, pressed: "true", tip: "自分の :ship_it: を取り消す" });
        await capture("02-chip-pressed.png");
        expect(writes[0]).toEqual({ path: "/api/v4/reactions", method: "POST", body: toReaction(custom.name, user.id) });
        expect(latest.filter(row => row.emoji_name === custom.name)).toHaveLength(2);
        await toggleChip(label, true);
        await expect.poll(async () => (await read())?.rows?.find(row => row.name === custom.name)?.count).toBe("1");
        expect(await readChip()).toEqual(startChip);
        await capture("03-chip-removed.png");
        expect(writes[1]).toEqual({
          path: "/api/v4/users/" + user.id + "/posts/" + featured.id + "/reactions/ship_it", method: "DELETE",
        });
        expect(latest.filter(row => row.emoji_name === custom.name)).toEqual([toReaction(custom.name)]);
        rejectWrite = true;
        await toggleChip(label);
        await expect.poll(async () => (await read())?.writeError).toContain("変更を確認できませんでした");
        expect((await read())?.rows?.find(row => row.name === custom.name)?.count).toBe("1");
        expect(writes).toHaveLength(3);
      }
      await page.screenshot({ path: info.outputPath("reactions-details.png") });
      await page.keyboard.press("Escape");
      await expect.poll(async () => (await read())?.expanded).toBe("false");
      expect((await read())?.active).toBe(true);
      const featuredPath = "/api/v4/posts/" + featured.id + "/reactions";
      expect(reads.filter(value => value === featuredPath)).toHaveLength(1);
      // The cached post still carries its original stamps, but the detail
      // request must confirm the server's now-empty reaction list.
      latest = [];
      await page.mouse.click(before.point.x, before.point.y);
      await expect.poll(async () => (await read())?.empty).toBe("リアクションはありません");
      await page.keyboard.press("Escape");
      await expect.poll(async () => await read()).toBeNull();
      expect(reads.filter(value => value === featuredPath)).toHaveLength(2);
      expect(reactorLookups).toHaveLength(1);
      expect(writes).toHaveLength(width === 380 ? 3 : 0);
    } finally {
      await context?.close();
      await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
      await fs.rm(profile, { recursive: true, force: true });
    }
  });
}
