import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

for (const style of ["mattermost", "standard", "compact"] as const) {
  test(style + " copies complete fenced blocks without activating the post", async () => {
    const user = { id: "u".repeat(26), username: "reader" };
    const author = { id: "a".repeat(26), username: "author" };
    const team = { id: "t".repeat(26), name: "testteam", display_name: "Test Team" };
    const channel = { id: "c".repeat(26), team_id: team.id, name: "town-square", display_name: "Demo", type: "O" };
    const fence = String.fromCharCode(96).repeat(3);
    const code = [
      "  if (ready) {", "\tconst note = '<b>@all :smile:</b>';  ", "",
      "    use(note);", "    // " + "wrapped code ".repeat(16), "  }",
    ].join("\n");
    const second = "  const result = anotherBlock(" + "longArgument, ".repeat(10) + "value);\n\tkeepIndent()  \n";
    const tiny = "  oneLine()";
    const format = (body: string, language: string) => fence + language + "\n" + body + "\n" + fence;
    const now = Date.now();
    const post = { id: "p".repeat(26), channel_id: channel.id, user_id: author.id,
      create_at: now - 3000, message: format(code, "js") + "\n\nThen:\n\n" + format(second, "") };
    const shortPost = { ...post, id: "s".repeat(26), create_at: now - 1000, message: format(tiny, "js") };
    const packed = { order: [shortPost.id, post.id], posts: { [post.id]: post, [shortPost.id]: shortPost } };
    const server = createServer((req, res) => {
      const url = new URL(req.url ?? "/", "http://localhost");
      const route = url.pathname;
      if (!route.startsWith("/api/v4/")) {
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.end('<!doctype html><html lang="en"><body class="app__body"><main id="root" class="app__content">Test workspace</main></body></html>');
        return;
      }
      let data: unknown = [];
      if (route === "/api/v4/users/me") data = user;
      else if (route === "/api/v4/users/ids") data = [user, author];
      else if (route === "/api/v4/users/me/teams") data = [team];
      else if (route === "/api/v4/system/ping") data = { status: "OK" };
      else if (route === "/api/v4/posts/" + post.id) data = post;
      else if (route.endsWith("/channels/" + channel.id + "/posts")) {
        data = url.searchParams.has("before") || url.searchParams.has("after") ? { order: [], posts: {} } : packed;
      } else if (route.endsWith("/channels/name/town-square") || route.endsWith("/channels/" + channel.id)) data = channel;
      else if (route.endsWith("/channels") || route.endsWith("/channels/ids")) data = [channel];
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(data));
    });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
    const tmp = path.resolve(os.tmpdir());
    const profile = await fs.mkdtemp(path.join(tmp, "deck-code-copy-"));
    const extension = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
    let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
    try {
      context = await chromium.launchPersistentContext(profile, {
        channel: "chromium", headless: true, viewport: { width: 1240, height: 870 }, hasTouch: style === "compact",
        args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension],
      });
      const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
      const options = await waitForInstalledOptions(context, worker);
      await worker.evaluate(({ origin, teamId, channelId, style }) => chrome.storage.local.set({
        "mattermostDeck.serverUrl.v1": origin,
        "mattermostDeck.language.v1": "en",
        "mattermostDeck.theme.v1": "light",
        "mattermostDeck.postFoldLines.v1": "3",
        "mattermostDeck.postDisplayStyle.v1": style,
        "mattermostDeck.postClickAction.v1": "ask",
        "mattermostDeck.drawerOpen.v1": 1,
        "mattermostDeck.railWidth.v1": 260,
        "mattermostDeck.layout.v1": [{ id: "code", type: "channelWatch", teamId, channelId, width: 220 }],
      }), { origin, teamId: team.id, channelId: channel.id, style });
      const page = await context.newPage();
      const pageErrors: string[] = [];
      page.on("pageerror", error => pageErrors.push(error.message));
      const targetPage = origin + "/testteam/channels/town-square";
      await page.goto(targetPage);
      await options.close();
      await page.bringToFront();

      const postSelector = '[data-deck-post-id="' + post.id + '"]';
      const shortSelector = '[data-deck-post-id="' + shortPost.id + '"]';
      const toggleSelector = ".deck-post-disclosure-toggle";
      const buttonSelector = "[data-deck-code-copy]";
      type Action = "read" | "point" | "focus" | "allow" | "deny" | "click";
      const inspect = (scope: string, action: Action = "read", selector = "", index = 0) =>
        worker.evaluate(async ({ origin, scope, action, selector, index }) => {
          const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
          if (tab?.id === undefined) return null;
          const [{ result }] = await chrome.scripting.executeScript({
            target: { tabId: tab.id }, args: [{ scope, action, selector, index }],
            func: async ({ scope, action, selector, index }) => {
              const host = document.querySelector<HTMLElement>("#mattermost-deck-root");
              const root = host && chrome.dom.openOrClosedShadowRoot(host);
              const row = root?.querySelector(scope);
              const fixture = window as Window & { codeCopyFixture?: { writes: string[]; denied: boolean } };
              if (!root || !row) return null;
              if (action === "allow" || action === "deny") {
                fixture.codeCopyFixture ??= { writes: [], denied: false };
                fixture.codeCopyFixture.denied = action === "deny";
                // Intercept the real UI action in the extension world without touching the host clipboard.
                Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
                  writeText: async (text: string) => {
                    if (fixture.codeCopyFixture?.denied) throw new DOMException("Fixture denial", "NotAllowedError");
                    fixture.codeCopyFixture?.writes.push(text);
                  },
                } });
              }
              const target = selector ? row.querySelectorAll<HTMLElement>(selector)[index] : null;
              if ((action === "point" || action === "focus" || action === "click") && !target) return null;
              if (action === "focus") target?.focus();
              if (action === "click") target?.click();
              let point: { x: number; y: number } | null = null;
              if (action === "point" && target) {
                target.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
                await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
                const rect = target.getBoundingClientRect();
                const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
                const hit = root.elementFromPoint(x, y);
                if (rect.width && rect.height && hit && target.contains(hit)) point = { x, y };
              }
              const buttons = [...row.querySelectorAll<HTMLButtonElement>("[data-deck-code-copy]")];
              const textarea = row.querySelector<HTMLTextAreaElement>("[data-deck-code-copy-fallback]");
              const pane = row.closest(".deck-pane-frame");
              const width = pane?.getBoundingClientRect().width;
              const overlays = buttons.map(button => {
                const block = button.closest(".deck-post-code-block")!;
                const pre = block.querySelector("pre")!;
                const code = pre.querySelector("code")!;
                const rect = button.getBoundingClientRect();
                const bg = block.getBoundingClientRect(), preBox = pre.getBoundingClientRect();
                const range = document.createRange();
                range.selectNodeContents(code);
                const ink = Array.from(range.getClientRects()).filter(r => r.width > 0 && r.height > 0);
                return {
                  within: rect.left >= bg.left && rect.right <= bg.right && rect.bottom <= preBox.bottom,
                  iconOnly: !button.textContent?.trim() && !!button.getAttribute("aria-label") && !!button.querySelector("svg"),
                  topRight: Math.abs(rect.top - preBox.top) <= 5 && Math.abs(rect.right - preBox.right) <= 5,
                  noToolbarSpace: Math.abs(bg.top - preBox.top) <= 1 && ink.length > 0 && ink[0].top - preBox.top < 8,
                  clear: ink.every(r => r.bottom <= rect.top + .5 || r.top >= rect.bottom - .5 || r.right <= rect.left + .5 || r.left >= rect.right - .5),
                  usesWidthBelow: ink.some(r => r.top >= rect.bottom - .5 && r.right > rect.left + .5),
                  size: rect.width,
                };
              });
              return {
                toggle: row.querySelector(".deck-post-disclosure-toggle")?.getAttribute("aria-expanded") ?? null,
                provisional: row.querySelector(".deck-post-disclosure-body")?.hasAttribute("data-deck-preview-provisional") ?? false,
                codes: [...row.querySelectorAll("pre code")].map(node => node.textContent),
                clipboard: fixture.codeCopyFixture?.writes ?? [],
                copied: buttons.map(button => button.hasAttribute("data-deck-code-copied")),
                tooltip: root.querySelector('[role="tooltip"].deck-pointer-tooltip')?.textContent ?? null,
                feedback: root.querySelector(".deck-pointer-tooltip[data-deck-tooltip-feedback]")?.textContent ?? null,
                highlight: [...row.querySelectorAll("pre code")].map(code =>
                  code.querySelector(".deck-code-keyword")?.textContent ?? null),
                activeMarkup: row.querySelectorAll("pre code :is(img, script, b, a)").length,
                keywordColor: row.querySelector(".deck-code-keyword") ? getComputedStyle(row.querySelector(".deck-code-keyword")!).color : null,
                controlFocused: !!target && root.activeElement === target,
                fallback: textarea ? { value: textarea.value, start: textarea.selectionStart, end: textarea.selectionEnd,
                  focused: root.activeElement === textarea, readOnly: textarea.readOnly } : null,
                probeButtons: row.querySelectorAll(".deck-post-disclosure-probe button[data-deck-code-copy]").length,
                dialog: !!root.querySelector(".deck-post-open-dialog[open]"),
                point, width, overlays,
              };
            },
          });
          return result ?? null;
        }, { origin, scope, action, selector, index });
      const click = async (scope: string, selector: string, index = 0) => {
        const target: { point: { x: number; y: number } | null } = { point: null };
        await expect.poll(async () => {
          const previous = target.point;
          target.point = (await inspect(scope, "point", selector, index))?.point ?? null;
          if (selector !== toggleSelector) return target.point;
          // A just-collapsed post can still move while the virtual list settles.
          // Use the real pointer after the control has stopped moving.
          return previous && target.point &&
            Math.abs(target.point.x - previous.x) < 0.5 && Math.abs(target.point.y - previous.y) < 0.5
            ? target.point : null;
        }).not.toBeNull();
        if (!target.point) throw new Error("No clickable code control");
        if (style === "compact") await page.touchscreen.tap(target.point.x, target.point.y);
        else await page.mouse.click(target.point.x, target.point.y);
      };

      await expect.poll(() => inspect(postSelector), { timeout: 12_000 }).not.toBeNull();
      let scope = postSelector;
      if (style === "compact") {
        expect(await inspect(postSelector)).toMatchObject({ toggle: null, codes: [], copied: [] });
        await expect.poll(() => inspect(postSelector, "click", "[data-deck-post-menu]")).not.toBeNull();
        await expect.poll(() => inspect(postSelector, "click", "[data-deck-post-surrounding-action]")).not.toBeNull();
        scope = "[data-deck-post-surrounding-selected]";
      } else {
        await expect.poll(() => inspect(shortSelector)).toMatchObject({ toggle: null, provisional: false, codes: [tiny], copied: [false] });
      }

      await expect.poll(() => inspect(scope)).toMatchObject({ toggle: "false", provisional: false, copied: [], probeButtons: 0 });
      await click(scope, toggleSelector);
      await expect.poll(() => inspect(scope)).toMatchObject({ toggle: "true", codes: [code, second], copied: [false, false],
        width: 220, probeButtons: 0, overlays: Array.from({ length: 2 }, () => ({
          within: true, iconOnly: true, topRight: true, noToolbarSpace: true, clear: true, size: style === "compact" ? 32 : 24,
        })) });
      await expect.poll(() => inspect(scope)).toMatchObject({ highlight: ["if", "const"], activeMarkup: 0,
        codes: [code, second], overlays: Array.from({ length: 2 }, () => ({
          clear: true, noToolbarSpace: true,
        })) });
      expect((await inspect(scope))!.overlays.some(geometry => geometry.usesWidthBelow)).toBe(true);
      if (style !== "compact") {
        const target = await inspect(scope, "point", buttonSelector);
        expect(target?.point).toBeTruthy();
        await page.mouse.move(target!.point!.x, target!.point!.y);
        await expect.poll(() => inspect(scope)).toMatchObject({ tooltip: "Copy code" });
        await page.mouse.move(15, 15);
        await expect.poll(() => inspect(scope)).toMatchObject({ tooltip: null });
      }
      await page.keyboard.press("Tab");
      await expect.poll(() => inspect(scope, "focus", buttonSelector, 1))
        .toMatchObject({ tooltip: "Copy code", controlFocused: true });
      await page.keyboard.press("Escape");
      await expect.poll(() => inspect(scope, "read", buttonSelector, 1))
        .toMatchObject({ tooltip: null, controlFocused: true });
      await inspect(scope, "allow");
      await click(scope, buttonSelector);
      await expect.poll(() => inspect(scope), { timeout: 1200 })
        .toMatchObject({ clipboard: [code], copied: [true, false], feedback: "Code copied", tooltip: null, dialog: false });
      if (style !== "compact") await page.mouse.move(15, 15);
      await expect.poll(() => inspect(scope), { timeout: 700 }).toMatchObject({ feedback: "Code copied" });
      await expect.poll(() => inspect(scope), { timeout: 3000 }).toMatchObject({ feedback: null, copied: [true, false] });
      if (style !== "compact") {
        const target = await inspect(scope, "point", buttonSelector);
        expect(target?.point).toBeTruthy();
        await page.mouse.move(15, 15);
        await page.mouse.move(target!.point!.x, target!.point!.y);
        await expect.poll(() => inspect(scope)).toMatchObject({ tooltip: "Copy code", feedback: null });
        await page.mouse.move(15, 15);
      }
      await expect.poll(() => inspect(scope, "focus", buttonSelector, 1)).toMatchObject({ controlFocused: true });
      await page.keyboard.press("Enter");
      await expect.poll(() => inspect(scope), { timeout: 1200 })
        .toMatchObject({ clipboard: [code, second], copied: [true, true], feedback: "Code copied", dialog: false });
      await expect(page).toHaveURL(targetPage);

      await inspect(scope, "deny");
      await expect.poll(() => inspect(scope, "focus", buttonSelector, 0)).toMatchObject({ controlFocused: true });
      await page.keyboard.press("Space");
      await expect.poll(() => inspect(scope)).toMatchObject({ clipboard: [code, second], copied: [false, true], dialog: false, feedback: null,
        fallback: { value: code, start: 0, end: code.length, focused: true, readOnly: true } });
      await page.keyboard.press("Escape");
      await expect.poll(() => inspect(scope)).toMatchObject({ fallback: null });
      await click(scope, toggleSelector);
      await expect.poll(() => inspect(scope)).toMatchObject({ toggle: "false", copied: [], probeButtons: 0, dialog: false });
      await click(scope, toggleSelector);
      await expect.poll(() => inspect(scope)).toMatchObject({ toggle: "true", codes: [code, second], copied: [false, false] });
      if (style === "standard") {
        await expect.poll(async () => (await inspect(scope))?.keywordColor).toBeTruthy();
        const lightColor = (await inspect(scope))!.keywordColor;
        await worker.evaluate(() => chrome.storage.local.set({ "mattermostDeck.theme.v1": "dark" }));
        await expect.poll(async () => (await inspect(scope))?.keywordColor)
          .not.toBe(lightColor);
        await expect.poll(() => inspect(scope)).toMatchObject({ toggle: "true", codes: [code, second], activeMarkup: 0,
          overlays: [{ clear: true }, { clear: true }] });
        expect((await inspect(scope))?.keywordColor).toBeTruthy();
      }
      expect(pageErrors).toEqual([]);
    } finally {
      await context?.close();
      await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
      if (path.dirname(path.resolve(profile)) === tmp && path.basename(profile).startsWith("deck-code-copy-")) {
        await fs.rm(profile, { recursive: true, force: true });
      }
    }
  });
}
