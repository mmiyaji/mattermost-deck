import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

for (const { lang, theme, width, zoom } of [
  { lang: "ja", theme: "light", width: 320, zoom: 1 },
  { lang: "en", theme: "dark", width: 200, zoom: 2 },
] as const) {
  test("inline post disclosure in " + lang + " at " + width + "px and " + (zoom * 100) + "%", async ({}, info) => {
    const user = { id: "u".repeat(26), username: "tester" };
    const author = { id: "a".repeat(26), username: "author" };
    const team = { id: "t".repeat(26), name: "testteam", display_name: "Test Team" };
    const channel = { id: "c".repeat(26), team_id: team.id, name: "town-square", display_name: "リリース相談", type: "O" };
    const url = "https://example.invalid/releases/" + "a".repeat(115);
    const tail = lang === "ja" ? "〈1行目の末尾〉" : "[END OF FIRST LINE]";
    const second = lang === "ja" ? "次の行：画像の確認まで終わりました。" : "Second line: the images are verified.";
    const first = lang === "ja"
      ? "朝会で共有した対応方針と、リリース前に確認しておきたい項目をここにまとめます。念のため、手順と確認結果も残しておきます。"
      : "The release checklist and the work that still needs to be verified before the update will be summarised here.";
    const message = first + " 👩🏽‍💻 ぴ".normalize("NFD") + " :slightly_smiling_face: " + tail + "\r\n\r\n" + second + "\n" + url;
    const expected = message.replaceAll("\r\n", "\n").replace(":slightly_smiling_face:", "🙂");
    const now = Date.now() - 60_000;
    const makePost = (i: number, message: string, createdAt = now + i * 1000) => ({
      id: "p" + String(i).padStart(25, "0"), channel_id: channel.id, user_id: i === 35 ? user.id : author.id,
      create_at: createdAt, update_at: createdAt, message,
    });
    const short = makePost(35, "**Ready** *now*.");
    const paragraph = makePost(34, "A\nB\nC\n" + "A lengthy second paragraph is provided for context. ".repeat(4));
    const featured = makePost(36, message);
    // Enough rows to scroll beyond Virtuoso's overscan and prove that the
    // disclosure actually unmounts, rather than just moving off the screen.
    const history = Array.from({ length: zoom === 1 ? 82 : 34 }, (_, i) =>
      makePost(i + 37, i === 24 ? "A longer update with enough text to expand the item. ".repeat(11) : "Synthetic history " + i, now - i * 1000));
    const posts = [featured, short, paragraph, ...history];
    const server = createServer((req, res) => {
      const path = new URL(req.url ?? "/", "http://localhost").pathname;
      if (!path.startsWith("/api/v4/")) {
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.end('<!doctype html><html lang="' + lang + '"><body class="app__body"><main id="root" class="app__content"><h1>Mattermost Deck · test workspace</h1></main></body></html>');
        return;
      }
      if (path.endsWith("/image")) {
        res.setHeader("Content-Type", "image/svg+xml");
        res.end('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" rx="16" fill="#168a6a"/><text x="16" y="21" fill="white" text-anchor="middle" font-family="Arial" font-size="16">A</text></svg>');
        return;
      }
      let result: unknown = [];
      if (path === "/api/v4/users/me") result = user;
      else if (path === "/api/v4/users/ids") result = [user, author];
      else if (path === "/api/v4/users/me/teams") result = [team];
      else if (path === "/api/v4/system/ping") result = { status: "OK" };
      else if (path === "/api/v4/channels/" + channel.id + "/posts" || path.endsWith("/posts/search")) {
        const rows = path.endsWith("/posts/search") ? [featured] : posts;
        result = { order: rows.map(post => post.id), posts: Object.fromEntries(rows.map(post => [post.id, post])) };
      } else if (path.endsWith("/channels/name/town-square") || path.endsWith("/channels/" + channel.id)) result = channel;
      else if (path.endsWith("/channels") || path.endsWith("/channels/ids")) result = [channel];
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(result));
    });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
    const profile = await fs.mkdtemp(path.join(os.tmpdir(), "deck-disclosure-"));
    const extension = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
    let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
    try {
      context = await chromium.launchPersistentContext(profile, {
        channel: "chromium", headless: true, ignoreDefaultArgs: ["--hide-scrollbars"],
        viewport: zoom === 1 ? { width: 1500, height: 800 } : { width: 2600, height: 1500 }, args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension],
      });
      const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
      const options = await waitForInstalledOptions(context, worker);
      await worker.evaluate(({ origin, team, channel, lang, theme, width }) => chrome.storage.local.set({
        "mattermostDeck.serverUrl.v1": origin,
        "mattermostDeck.language.v1": lang,
        "mattermostDeck.theme.v1": theme,
        "mattermostDeck.postDisplayStyle.v1": "mattermost",
        "mattermostDeck.postClickAction.v1": "ask",
        "mattermostDeck.highlightKeywords.v1": "リリース release",
        "mattermostDeck.layout.v1": [{ id: "watch", type: "channelWatch", teamId: team.id, channelId: channel.id, width }],
      }), { origin, team, channel, lang, theme, width });
      const page = await context.newPage();
      await page.goto(origin + "/testteam/channels/town-square");
      await options.close();
      await page.bringToFront();
      if (zoom !== 1) {
        await worker.evaluate(async ({ origin, zoom }) => {
          const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
          if (tab?.id != null) await chrome.tabs.setZoom(tab.id, zoom);
        }, { origin, zoom });
      }
      const inDeck = (action = "") => worker.evaluate(async ({ origin, id, shortId, paragraphId, action }) => {
        const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
        if (tab?.id === undefined) return null;
        const [{ result }] = await chrome.scripting.executeScript({
          target: { tabId: tab.id }, args: [id, shortId, paragraphId, action], func: async (id, shortId, paragraphId, action) => {
            const host = document.getElementById("mattermost-deck-root");
            const root = host && chrome.dom.openOrClosedShadowRoot(host);
            const column = root?.querySelector<HTMLElement>('[data-pane-id="watch"]');
            const list = column?.querySelector<HTMLElement>(".deck-list-viewport");
            const card = list?.querySelector<HTMLElement>('[data-deck-post-id="' + id + '"] .deck-card--post');
            if (!list || !card || !root || !column) return null;
            const body = card.querySelector<HTMLParagraphElement>(".deck-post-disclosure-body:not(.deck-post-disclosure-probe)");
            const toggle = body?.querySelector<HTMLButtonElement>(".deck-post-disclosure-toggle");
            const opener = card.querySelector<HTMLButtonElement>(".deck-post-keyboard-open");
            const full = body?.firstElementChild;
            const link = full?.querySelector("a");
            if (action === "focusToggle") toggle?.focus({ preventScroll: true });
            if (action === "focusOpener") opener?.focus({ preventScroll: true });
            if (action === "focusWidth") column.querySelector<HTMLElement>(".deck-column-resize")?.focus({ preventScroll: true });
            if (action === "useLateFont" && body) {
              const style = document.createElement("style");
              const selector = '[data-deck-post-id="' + id + '"] .deck-post-disclosure-body';
              const typography = getComputedStyle(body);
              // Hold the visible box size fixed; the hidden measurement probe
              // stays auto-sized. A ResizeObserver alone cannot flag this change.
              style.textContent = selector + ' { font-family: "DeckFixtureLateFont", ' + typography.fontFamily + '; }' +
                selector + ':not(.deck-post-disclosure-probe) { height: ' + typography.height + '; }';
              root.append(style);
            }
            if (action === "loadLateFont") {
              const face = new FontFace("DeckFixtureLateFont", 'local("Courier New"), local("Liberation Mono"), local("DejaVu Sans Mono")');
              document.fonts.add(face);
              await face.load();
              await document.fonts.ready;
            }
            const pos = (node: Element) => {
              const r = node.getBoundingClientRect();
              return { x: r.x, y: r.y, width: r.width, height: r.height, right: r.right, bottom: r.bottom };
            };
            const short = list.querySelector('[data-deck-post-id="' + shortId + '"]');
            const paragraph = list.querySelector('[data-deck-post-id="' + paragraphId + '"] .deck-post-disclosure-toggle');
            const rect = pos(list);
            const linkRect = link?.getClientRects()[0];
            const toggleStyle = toggle && getComputedStyle(toggle);
            const textNodes = full && document.createTreeWalker(full, NodeFilter.SHOW_TEXT);
            let lastText = textNodes?.nextNode();
            for (let next = textNodes?.nextNode(); next; next = textNodes?.nextNode()) {
              if (next.textContent?.trim()) lastText = next;
            }
            const marker = body?.querySelector(".deck-post-disclosure-ellipsis");
            const lastGlyph = document.createRange();
            if (lastText?.textContent) {
              const end = lastText.textContent.trimEnd().length;
              lastGlyph.setStart(lastText, Math.max(0, end - 1));
              lastGlyph.setEnd(lastText, end);
            }
            const lastGlyphBox = lastGlyph.getBoundingClientRect();
            const toggleBox = toggle?.getBoundingClientRect();
            return {
              toggleReceivesPointer: action === "verifyToggleHit" && toggle ? (() => {
                const box = toggle.getBoundingClientRect();
                const hit = root.elementFromPoint(box.left + 2, box.top + box.height / 2);
                return hit === toggle || (hit !== null && toggle.contains(hit));
              })() : undefined,
              toggle: toggle && pos(toggle), label: toggle?.getAttribute("aria-label"), expanded: toggle?.getAttribute("aria-expanded"),
              marker: marker?.textContent, markerHidden: marker?.getAttribute("aria-hidden"),
              onTextLine: !!lastGlyphBox.height && !!toggleBox &&
                lastGlyphBox.bottom > toggleBox.top && lastGlyphBox.top < toggleBox.bottom,
              toggleBackground: toggleStyle?.backgroundColor, toggleCursor: toggleStyle?.cursor,
              toggleInk: toggleStyle && { color: toggleStyle.color, decoration: toggleStyle.textDecorationLine, offset: toggleStyle.textUnderlineOffset },
              toggleOutline: toggleStyle?.outlineStyle, toggleHovered: toggle?.matches(":hover"),
              body: body && pos(body), text: full?.textContent, lineHeight: body && parseFloat(getComputedStyle(body).lineHeight),
              font: body && parseFloat(getComputedStyle(body).fontSize), controlFont: toggle && parseFloat(getComputedStyle(toggle).fontSize),
              hasHighlight: Boolean(full?.querySelector("mark")), link: link?.getAttribute("href"),
              card: pos(card), linkPoint: linkRect && { x: linkRect.x + 5, y: linkRect.y + linkRect.height / 2 },
              shortStrongDisplay: short?.querySelector(".deck-post-disclosure-body strong") && getComputedStyle(short.querySelector(".deck-post-disclosure-body strong")!).display,
              shortEmphasis: short?.querySelector(".deck-post-disclosure-body em")?.textContent,
              shortHasToggle: Boolean(short?.querySelector(".deck-post-disclosure-toggle")),
              shortHeight: short?.querySelector(".deck-post-disclosure-body")?.getBoundingClientRect().height,
              paragraphLabel: paragraph?.textContent, gap: list.scrollHeight - list.clientHeight - list.scrollTop,
              horizontal: list.scrollWidth - list.clientWidth, list: rect, pane: pos(column), top: full?.getBoundingClientRect().top,
              openDialog: Boolean(root.querySelector(".deck-post-open-dialog[open]")), active: root.activeElement === toggle,
              openerFocused: !!opener && root.activeElement === opener,
              role: card.getAttribute("role"), hiddenProbeFocusables: card.querySelector(".deck-post-disclosure-probe")?.children.length,
            };
          },
        });
        return result;
      }, { origin, id: featured.id, shortId: short.id, paragraphId: paragraph.id, action });
      const viewportState = (focus = false) => worker.evaluate(async ({ origin, id, focus }) => {
        const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
        if (tab?.id === undefined) return null;
        const [{ result }] = await chrome.scripting.executeScript({
          target: { tabId: tab.id }, args: [id, focus], func: (id, focus) => {
            const host = document.getElementById("mattermost-deck-root");
            const root = host && chrome.dom.openOrClosedShadowRoot(host);
            const list = root?.querySelector<HTMLElement>('[data-pane-id="watch"] .deck-list-viewport');
            if (!list) return null;
            if (focus) list.focus({ preventScroll: true });
            return {
              mounted: Boolean(list.querySelector('[data-deck-post-id="' + id + '"]')),
              focused: root?.activeElement === list,
              top: list.scrollTop,
              gap: list.scrollHeight - list.clientHeight - list.scrollTop,
            };
          },
        });
        return result;
      }, { origin, id: featured.id, focus });
      const recycleFeaturedPost = async (expanded: "true" | "false") => {
        const list = (await inDeck())!.list;
        await expect.poll(async () => (await viewportState(true))?.focused).toBe(true);
        await page.mouse.move(list.x + list.width / 2, list.y + list.height / 2);
        await page.mouse.wheel(0, -20_000);
        await expect.poll(async () => (await viewportState())?.mounted).toBe(false);
        await expect.poll(async () => (await viewportState())?.top ?? Infinity).toBeLessThanOrEqual(1);
        await page.mouse.wheel(0, 20_000);
        await expect.poll(async () => (await inDeck())?.expanded).toBe(expanded);
        await expect.poll(async () => (await viewportState())?.gap ?? Infinity).toBeLessThanOrEqual(1);
        expect((await viewportState())?.focused).toBe(true);
      };

      await expect.poll(async () => (await inDeck())?.expanded).toBe("false");
      await expect.poll(async () => (await inDeck())?.gap ?? Infinity).toBeLessThanOrEqual(1);
      // Virtuoso can expose row geometry while the viewport is still being
      // positioned. Wait until the same button edge receives pointer events;
      // a physical pointer move at this edge must then reveal its hover ink.
      await expect.poll(async () => (await inDeck("verifyToggleHit"))?.toggleReceivesPointer).toBe(true);
      const before = (await inDeck())!;
      expect(before.label).toBe(lang === "ja" ? "続きを読む" : "Read more");
      expect(before.text).toBeTruthy();
      expect(first.startsWith(before.text!)).toBe(true);
      expect(before.text).not.toContain(tail);
      expect(before.text).not.toContain(second);
      expect(before.link).toBeUndefined();
      expect(before.hiddenProbeFocusables).toBe(0);
      expect(before.role).toBeNull();
      expect(before.controlFont).toBeLessThan(before.font!);
      expect(before.toggle!.right).toBeLessThanOrEqual(before.body!.right + 0.5);
      expect(before.marker).toBe("\u2026");
      expect(before.markerHidden).toBe("true");
      expect(before.onTextLine).toBe(true);
      expect(before.body!.height).toBeLessThanOrEqual(before.lineHeight! * 3 + 1);
      expect(before.body!.height).toBeGreaterThan(before.lineHeight! * 2);
      expect(before.horizontal).toBe(0);
      expect(before.shortStrongDisplay).toBe("inline");
      expect(before.shortEmphasis).toBe("now");
      expect(before.shortHasToggle).toBe(false);
      expect(before.shortHeight).toBeLessThanOrEqual(before.lineHeight! + 1);
      // The first authored line of this separate post is complete, not cut short.
      expect(before.paragraphLabel).toBe(before.label);
      const target = before.toggle!;
      const edge = { x: target.x + 2, y: target.y + target.height / 2 };
      expect(before.toggleBackground).toBe("rgba(0, 0, 0, 0)");
      expect(before.toggleInk).toMatchObject({ decoration: "underline", offset: "2px" });
      await page.mouse.move(edge.x, edge.y);
      await expect.poll(async () => (await inDeck())?.toggleHovered).toBe(true);
      const hovered = (await inDeck())!;
      expect(hovered.toggleBackground).not.toBe(before.toggleBackground);
      expect(hovered.toggleInk).toEqual(before.toggleInk);
      expect(hovered.toggleCursor).toBe("pointer");
      expect(hovered.toggle).toEqual(target);
      expect(hovered.body).toEqual(before.body);
      await page.mouse.move(before.body!.x + 8, before.body!.y + 8);
      await expect.poll(async () => (await inDeck())?.toggleBackground).toBe(before.toggleBackground);
      if (zoom === 1) {
        const { x, y, width, height } = before.card;
        await page.screenshot({ path: info.outputPath("closed.png"), clip: { x, y, width, height } });
        await page.mouse.click(edge.x, edge.y);
      } else {
        await page.keyboard.press("Tab");
        await expect.poll(async () => (await inDeck("focusToggle"))?.active).toBe(true);
        expect((await inDeck())?.toggleOutline).toBe("solid");
        await page.keyboard.press("Enter");
      }
      await expect.poll(async () => (await inDeck())?.expanded).toBe("true");
      const after = (await inDeck())!;
      expect(after.openDialog).toBe(false);
      expect(after.text).toBe(expected);
      expect(after.link).toBe(url);
      expect(after.hasHighlight).toBe(true);
      expect(after.horizontal).toBe(0);
      expect(after.label).toBe(lang === "ja" ? "折りたたむ" : "Show less");
      expect(after.toggleInk).toEqual(before.toggleInk);
      // Wait out the follow-latest debounce: opening the post must not jump
      // down immediately or after the virtual list settles its new height.
      await page.waitForTimeout(280);
      expect(Math.abs((await inDeck())!.top! - before.top!)).toBeLessThan(3);

      if (zoom === 1) {
        await page.mouse.move(after.list.x + after.list.width / 2, after.list.y + after.list.height / 2);
        await page.mouse.wheel(0, 1000);
        await expect.poll(async () => (await inDeck())?.gap ?? Infinity).toBeLessThanOrEqual(1);
        const latest = (await inDeck())!;
        const { x, y, width, height } = latest.card;
        await page.screenshot({ path: info.outputPath("open.png"), clip: { x, y, width, height } });
        const collapse = latest.toggle!;
        await page.mouse.move(collapse.x + 2, collapse.y + collapse.height / 2);
        await expect.poll(async () => (await inDeck())?.toggleHovered).toBe(true);
        expect(await inDeck()).toMatchObject({ toggleBackground: hovered.toggleBackground, toggleInk: before.toggleInk });
        await page.screenshot({ path: info.outputPath("open-hover.png"), clip: { x, y, width, height } });
        await context.route(url, route => route.fulfill({ body: "Synthetic release notes" }));
        const opened = context.waitForEvent("page");
        await page.mouse.click(latest.linkPoint!.x, latest.linkPoint!.y);
        const linked = await opened;
        await expect(linked).toHaveURL(url);
        await linked.close();
        await page.bringToFront();
        await recycleFeaturedPost("true");
        expect((await inDeck())?.text).toBe(expected);
      }
      await inDeck("focusToggle");
      await page.keyboard.press("Space");
      await expect.poll(async () => (await inDeck())?.expanded).toBe("false");
      expect((await inDeck())?.active).toBe(true);
      expect((await inDeck())?.openDialog).toBe(false);
      expect((await inDeck())?.text).toBe(before.text);
      if (lang === "en") {
        // Use the same CSS font family before and after the face actually
        // loads. Only its metrics change, even if the row stays three lines.
        await inDeck("useLateFont");
        const beforeLoad = (await inDeck())!;
        expect(beforeLoad.text).toBe(before.text);
        await inDeck("loadLateFont");
        let afterLoad: typeof beforeLoad | undefined;
        await expect.poll(async () => {
          const current = await inDeck();
          if (!current?.text || current.text === beforeLoad.text) return false;
          afterLoad = current;
          return true;
        }).toBe(true);
        expect(afterLoad).toBeDefined();
        expect(afterLoad!.expanded).toBe("false");
        expect(afterLoad!.body!.height).toBeCloseTo(beforeLoad.body!.height, 0);
        expect(afterLoad!.body!.height).toBeLessThanOrEqual(afterLoad!.lineHeight! * 3 + 1);
      }
      if (zoom === 1) {
        await recycleFeaturedPost("false");
        expect((await inDeck())?.text).toBe(before.text);
        const resizePane = async (direction: "Left" | "Right", expectedWidth: number) => {
          await inDeck("focusWidth");
          await page.keyboard.press("Shift+Arrow" + direction);
          await expect.poll(async () => (await inDeck())?.pane.width).toBe(expectedWidth);
        };
        // A revisit may use the remembered preview, but resizing must use the
        // new geometry. Restoring the original width restores the exact cut.
        await resizePane("Left", 280);
        await resizePane("Left", 240);
        await expect.poll(async () => (await inDeck())?.text?.length ?? Infinity).toBeLessThan(before.text!.length);
        await recycleFeaturedPost("false");
        expect((await inDeck())!.text!.length).toBeLessThan(before.text!.length);
        await resizePane("Right", 280);
        await resizePane("Right", 320);
        await expect.poll(async () => (await inDeck())?.text).toBe(before.text);
        // Deck font scale can change the cut without changing the pane width.
        await worker.evaluate(() => chrome.storage.local.set({ "mattermostDeck.fontScalePercent.v1": "125" }));
        await expect.poll(async () => {
          const post = await inDeck();
          return !!post?.text && post.font! > before.font! && post.pane.width === 320 &&
            post.text.length < before.text!.length && post.body!.height <= post.lineHeight! * 3 + 1;
        }).toBe(true);
        await worker.evaluate(() => chrome.storage.local.set({ "mattermostDeck.fontScalePercent.v1": "95" }));
        await expect.poll(async () => (await inDeck())?.text).toBe(before.text);
        const { x, y } = (await inDeck())!.body!;
        await page.mouse.click(x + 8, y + 8);
        await expect.poll(async () => (await inDeck())?.openDialog).toBe(true);
        await page.keyboard.press("Escape");
        await expect.poll(async () => (await inDeck())?.openDialog).toBe(false);
      }
      await expect.poll(async () => (await inDeck("focusOpener"))?.openerFocused).toBe(true);
      await page.keyboard.press("Enter");
      await expect.poll(async () => (await inDeck())?.openDialog).toBe(true);
      if (zoom === 1) {
        await page.keyboard.press("Escape");
        // A collapse in scrollable history must not move other rows down
        // while Virtuoso still holds the old total height.
        const foldHistory = (action: "position" | "expand" | "arm" | "result") => worker.evaluate(async ({ origin, postId, priorId, action }) => {
          const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
          if (tab?.id === undefined) return null;
          const [{ result }] = await chrome.scripting.executeScript({
            target: { tabId: tab.id }, args: [postId, priorId, action],
            func: (postId, priorId, action) => {
              const host = document.getElementById("mattermost-deck-root");
              const root = host && chrome.dom.openOrClosedShadowRoot(host);
              const viewport = root?.querySelector<HTMLElement>('[data-pane-id="watch"] .deck-list-viewport');
              if (!viewport) return null;
              const row = viewport.querySelector('[data-deck-post-id="' + postId + '"]');
              const prior = viewport.querySelector('[data-deck-post-id="' + priorId + '"]');
              const button = row?.querySelector<HTMLButtonElement>(".deck-post-disclosure-toggle");
              const list = viewport.querySelector<HTMLElement>(".deck-virtual-list");
              const itemList = list?.querySelector<HTMLElement>("[role=list]");
              const state = viewport as HTMLElement & { foldTrace?: Promise<{ maxShift: number; held: boolean; cleared: boolean }> };
              if (action === "result") return state.foldTrace;
              if (action === "position") {
                if (!button) viewport.scrollTop = viewport.scrollHeight - viewport.clientHeight - 680;
                else button.scrollIntoView({ block: "center" });
              } else if (action === "expand" && button) {
                button.click();
              } else if (action === "arm" && prior && itemList && button?.getAttribute("aria-expanded") === "true") {
                const anchor = prior;
                const contentOffset = () => anchor.getBoundingClientRect().top - viewport.getBoundingClientRect().top + viewport.scrollTop;
                const before = contentOffset();
                const hasHold = () => !!itemList.style.getPropertyValue("--deck-post-list-auto-margin");
                state.foldTrace = new Promise(resolve => {
                  let remaining = 18;
                  let maxShift = 0;
                  let held = false;
                  // Observe the commit as well as animation frames. A fast
                  // machine can remeasure before the first screenshot frame.
                  const observer = new MutationObserver(sample);
                  observer.observe(itemList, { attributes: true, attributeFilter: ["style"] });
                  function sample() {
                    held ||= hasHold();
                    maxShift = Math.max(maxShift, anchor.isConnected ? Math.abs(contentOffset() - before) : Infinity);
                  }
                  function frame() {
                    sample();
                    if (--remaining) requestAnimationFrame(frame);
                    else {
                      observer.disconnect();
                      resolve({ maxShift, held, cleared: !hasHold() });
                    }
                  }
                  requestAnimationFrame(frame);
                });
              }
              const rect = button?.getBoundingClientRect();
              const view = viewport.getBoundingClientRect();
              return rect && rect.top >= view.top && rect.bottom <= view.bottom
                ? { point: { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 } } : null;
            },
          });
          return result;
        }, { origin, postId: history[24].id, priorId: history[25].id, action });
        await expect.poll(async () => !!(await foldHistory("position"))).toBe(true);
        await foldHistory("expand");
        await expect.poll(async () => !!(await foldHistory("position"))).toBe(true);
        // Stabilize the expanded height before tracing the next action.
        await page.waitForTimeout(300);
        const armed = await foldHistory("arm");
        if (!armed || !("point" in armed)) throw new Error("Expanded history control was not visible");
        await page.mouse.click(armed.point.x, armed.point.y);
        const fold = await foldHistory("result");
        expect(fold).toMatchObject({ held: true, cleared: true });
        if (!fold || !("maxShift" in fold)) throw new Error("Missing disclosure trace");
        // The fixture's first measurements round estimated row heights.
        // Allow single-digit pixel settling, not a jump by the hidden body.
        expect(fold.maxShift).toBeLessThanOrEqual(6);
      }
    } finally {
      await context?.close();
      await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
      await fs.rm(profile, { recursive: true, force: true });
    }
  });
}
