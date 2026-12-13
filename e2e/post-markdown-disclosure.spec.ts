import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

for (const style of ["mattermost", "standard"] as const) {
  test(style + ": Markdown preview, expand, collapse and link navigation preserve lists and code", async () => {
    const user = { id: "u".repeat(26), username: "tester" };
    const author = { id: "a".repeat(26), username: "author" };
    const team = { id: "t".repeat(26), name: "testteam", display_name: "Test Team" };
    const channel = { id: "c".repeat(26), team_id: team.id, name: "town-square", display_name: "Demo", type: "O" };
    const url = "https://example.invalid/notes(v2)";
    const longLabel = "A release note label that stays clickable when shortened. ".repeat(4).trim();
    const fence = String.fromCharCode(96).repeat(3);
    const code = ["  const version = '1.6.0';", "  keepIndent();", "", "  - literal list marker", "  [literal](https://example.invalid)", "  // " + "long literal code ".repeat(12), "end();"].join("\n");
    const samples = [
      "- [**Release** notes](" + url + ")\n- Second\n- Third\n  - Nested detail\n- Fourth\n- Last bullet\n\n3. Ordered first\n4. Ordered second",
      fence + "txt\n" + code + "\n" + fence,
      "[" + longLabel + "](" + url + ") needle-at-end",
      "**Important** text",
    ];
    const baseTime = Date.now() - 60_000;
    const posts = samples.map((message, index) => ({
      id: "p" + String(index).padStart(25, "0"), channel_id: channel.id, user_id: author.id,
      create_at: baseTime + index * 1000, update_at: baseTime + index * 1000, message,
    }));
    const server = createServer((req, res) => {
      const route = new URL(req.url ?? "/", "http://localhost").pathname;
      if (!route.startsWith("/api/v4/")) {
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.end('<!doctype html><html><body class="app__body"><main id="root" class="app__content"><h1>Test workspace</h1></main></body></html>');
        return;
      }
      let data: unknown = [];
      if (route === "/api/v4/users/me") data = user;
      else if (route === "/api/v4/users/ids") data = [user, author];
      else if (route === "/api/v4/users/me/teams") data = [team];
      else if (route === "/api/v4/system/ping") data = { status: "OK" };
      else if (route.endsWith("/channels/" + channel.id + "/posts")) data = {
        order: posts.map(post => post.id).reverse(), posts: Object.fromEntries(posts.map(post => [post.id, post])),
      };
      else if (route.endsWith("/channels/name/town-square") || route.endsWith("/channels/" + channel.id)) data = channel;
      else if (route.endsWith("/channels") || route.endsWith("/channels/ids")) data = [channel];
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(data));
    });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
    const profile = await fs.mkdtemp(path.join(os.tmpdir(), "deck-markdown-disclosure-"));
    const ext = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
    let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
    try {
      context = await chromium.launchPersistentContext(profile, {
        channel: "chromium", headless: true, viewport: { width: 1360, height: 820 },
        args: ["--disable-extensions-except=" + ext, "--load-extension=" + ext],
      });
      const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
      const options = await waitForInstalledOptions(context, worker);
      await worker.evaluate(({ origin, teamId, channelId, style }) => chrome.storage.local.set({
        "mattermostDeck.serverUrl.v1": origin,
        "mattermostDeck.language.v1": "ja",
        "mattermostDeck.theme.v1": "light",
        "mattermostDeck.postFoldLines.v1": "3",
        "mattermostDeck.postDisplayStyle.v1": style,
        "mattermostDeck.postClickAction.v1": "ask",
        "mattermostDeck.layout.v1": [{ id: "markdown", type: "channelWatch", teamId, channelId, width: 320 }],
      }), { origin, teamId: team.id, channelId: channel.id, style });
      const page = await context.newPage();
      await page.goto(origin + "/testteam/channels/town-square");
      await options.close();
      await page.bringToFront();
      const inspect = (id: string) => worker.evaluate(async ({ origin, id }) => {
        const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
        if (tab?.id === undefined) return null;
        const [{ result }] = await chrome.scripting.executeScript({
          target: { tabId: tab.id }, args: [id], func: id => {
            const host = document.querySelector<HTMLElement>("#mattermost-deck-root");
            const root = host && chrome.dom.openOrClosedShadowRoot(host);
            const row = root?.querySelector('[data-deck-post-id="' + id + '"]');
            const body = row?.querySelector(".deck-post-disclosure-body, .deck-post-compact-body") ?? row?.querySelector(".deck-card--post > p");
            if (!row || !body) return null;
            const btn = row.querySelector(".deck-post-disclosure-toggle");
            const links = [...body.querySelectorAll("a")];
            const coordinate = (el: Element | undefined | null) => {
              if (!el) return null;
              const box = el.getBoundingClientRect();
              return { x: box.left + Math.min(8, box.width / 2), y: box.top + Math.min(7, box.height / 2) };
            };
            const compactLine = body.closest(".deck-post-compact-line");
            const compact = compactLine && (() => {
              const lineBox = compactLine.getBoundingClientRect();
              const author = compactLine.querySelector(".deck-post-compact-author")!.getBoundingClientRect();
              const bodyText = document.createRange();
              bodyText.selectNodeContents(body);
              const firstText = Array.from(bodyText.getClientRects()).find(rect => rect.width > 0);
              const style = getComputedStyle(compactLine);
              return {
                startsBesideAuthor: !!firstText && firstText.left >= author.right && Math.abs(firstText.top - author.top) <= 2,
                lines: Math.round(lineBox.height / parseFloat(style.lineHeight)),
                clamp: style.webkitLineClamp,
                actuallyClipped: compactLine.scrollHeight > compactLine.clientHeight,
                linkTabs: links.map(link => link.tabIndex),
                highlight: body.querySelector("mark")?.textContent,
              };
            })();
            return {
              compact,
              expanded: btn?.getAttribute("aria-expanded"),
              toggle: coordinate(btn), link: coordinate(links[0]),
              label: links[0]?.textContent, href: links[0]?.getAttribute("href"),
              strongInLink: links[0]?.querySelector("strong")?.textContent,
              mask: body.firstElementChild && getComputedStyle(body.firstElementChild).maskImage,
              clippedItems: [...body.querySelectorAll("li")].filter(item => item.getBoundingClientRect().top >= body.getBoundingClientRect().bottom).length,
              linkCount: links.length, text: (body.querySelector(".deck-post-disclosure-content") ?? body).textContent, code: body.querySelector("pre code")?.textContent,
              inlineCode: body.querySelector("code")?.textContent,
              boldDisplay: body.querySelector("strong") ? getComputedStyle(body.querySelector("strong")!).display : undefined,
              items: body.querySelectorAll("li").length, nesting: Boolean(body.querySelector("li ul")),
              numberedStart: body.querySelector("ol")?.getAttribute("start"),
              meaningfulProbeLinks: row.querySelectorAll(".deck-post-disclosure-probe a").length,
              postDialog: Boolean(root?.querySelector(".deck-post-open-dialog[open]")),
            };
          },
        });
        return result;
      }, { origin, id });

      const shortId = posts[3].id;
      await expect.poll(async () => (await inspect(shortId))?.boldDisplay).toBe("inline");
      const listId = posts[0].id;
      await expect.poll(async () => (await inspect(listId))?.expanded).toBe("false");
      const listPreview = (await inspect(listId))!;
      expect(listPreview.items).toBeGreaterThan(0);
      expect(listPreview.clippedItems).toBeGreaterThan(0);
      expect(listPreview.mask).toContain("linear-gradient");
      expect(listPreview.text).toContain("Last bullet");
      expect(listPreview).toMatchObject({ label: "Release notes", href: url, strongInLink: "Release", linkCount: 1, meaningfulProbeLinks: 0 });

      async function clickPostControl(id: string, selector: string) {
        // Virtual row measurements can move a link or button between an
        // inspection and a click. Require an actually hittable stable point.
        const point = () => worker.evaluate(async ({ origin, id, selector }) => {
          const tab = (await chrome.tabs.query({})).find(item => item.url?.startsWith(origin));
          if (tab?.id === undefined) return null;
          const [{ result }] = await chrome.scripting.executeScript({
            target: { tabId: tab.id }, args: [id, selector], func: async (id, selector) => {
              const host = document.querySelector<HTMLElement>("#mattermost-deck-root");
              const root = host && chrome.dom.openOrClosedShadowRoot(host);
              const control = root?.querySelector('[data-deck-post-id="' + id + '"] ' + selector);
              if (!root || !control) return null;
              const at = () => {
                if (!control.isConnected) return null;
                const rects = Array.from(control.getClientRects());
                for (const r of rects) {
                  if (r.width === 0 || r.height === 0) continue;
                  const x = r.left + r.width / 2;
                  const y = r.top + r.height / 2;
                  const hit = root.elementFromPoint(x, y);
                  if (hit && control.contains(hit)) return { x, y };
                }
                return null;
              };
              let first = at();
              if (!first) {
                control.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
                first = at();
              }
              if (!first) return null;
              await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
              const next = at();
              return next && Math.abs(first.x - next.x) < .5 && Math.abs(first.y - next.y) < .5 ? next : null;
            },
          });
          return result ?? null;
        }, { origin, id, selector });
        let target: { x: number; y: number } | null = null;
        await expect.poll(async () => (target = await point()), {
          message: "The Markdown control settles and can be clicked: " + selector,
        }).not.toBeNull();
        if (!target) throw new Error("Missing Markdown click target: " + selector);
        const { x, y } = target;
        await page.mouse.click(x, y);
      }
      const clickToggle = (id: string) => clickPostControl(id, ".deck-post-disclosure-toggle");

      // Opening a link from a collapsed post must not open the post dialog.
      await context.route(url, route => route.fulfill({ body: "Release notes (synthetic)" }));
      const [linked] = await Promise.all([
        context.waitForEvent("page", { timeout: 10_000 }),
        clickPostControl(listId, ".deck-post-disclosure-content a"),
      ]);
      await expect(linked).toHaveURL(url);
      await linked.close();
      await page.bringToFront();
      expect(await inspect(listId)).toMatchObject({ expanded: "false", postDialog: false });

      await clickToggle(listId);
      await expect.poll(async () => (await inspect(listId))?.expanded).toBe("true");
      expect(await inspect(listId)).toMatchObject({ items: 8, nesting: true, numberedStart: "3", href: url, linkCount: 1, postDialog: false });
      expect((await inspect(listId))?.text).toContain("Last bullet");
      await clickToggle(listId);
      await expect.poll(async () => (await inspect(listId))?.expanded).toBe("false");
      expect(await inspect(listId)).toMatchObject({ items: listPreview.items, text: listPreview.text });

      const codeId = posts[1].id;
      await expect.poll(async () => (await inspect(codeId))?.expanded).toBe("false");
      const codePreview = (await inspect(codeId))!;
      expect(codePreview.code?.startsWith("  const version")).toBe(true);
      expect(codePreview.code).toContain("end();");
      expect(codePreview.mask).toContain("linear-gradient");
      await clickToggle(codeId);
      await expect.poll(async () => (await inspect(codeId))?.expanded).toBe("true");
      expect(await inspect(codeId)).toMatchObject({ code, linkCount: 0, items: 0 });
      await clickToggle(codeId);
      await expect.poll(async () => (await inspect(codeId))?.expanded).toBe("false");
      expect((await inspect(codeId))?.code).toBe(codePreview.code);
      await clickToggle(codeId);
      await expect.poll(async () => (await inspect(codeId))?.code).toBe(code);

      await worker.evaluate(() => chrome.storage.local.set({ "mattermostDeck.postDisplayStyle.v1": "compact" }));
      await page.reload();
      const compactId = posts[2].id;
      await expect.poll(async () => (await inspect(compactId))?.href).toBe(url);
      const clipped = (await inspect(compactId))!;
      expect(clipped).toMatchObject({ label: longLabel, linkCount: 1, compact: {
        startsBesideAuthor: true, lines: 3, clamp: "3", actuallyClipped: true, linkTabs: [-1],
      } });
      const [compactLink] = await Promise.all([
        context.waitForEvent("page", { timeout: 10_000 }),
        clickPostControl(compactId, ".deck-post-compact-body a"),
      ]);
      await expect(compactLink).toHaveURL(url);
      await compactLink.close();
      await page.bringToFront();
      expect((await inspect(compactId))?.postDialog).toBe(false);
      expect((await inspect(listId))?.text).toContain("• Release notes");
      await expect.poll(async () => (await inspect(codeId))?.text).toContain("const version");
      const compactCode = (await inspect(codeId))!;
      expect(compactCode.text).toContain("keepIndent();");
      expect(compactCode.text).toContain("end();");
      expect(compactCode).toMatchObject({ compact: {
        startsBesideAuthor: true, lines: 3, clamp: "3", actuallyClipped: true,
      } });
      expect(compactCode).toMatchObject({ linkCount: 0, items: 0, toggle: null, postDialog: false });
      expect(compactCode.code).toBeUndefined();
      expect(compactCode.inlineCode).toContain("const version");
      expect(await inspect(shortId)).toMatchObject({ boldDisplay: "inline", compact: {
        startsBesideAuthor: true, lines: 1, actuallyClipped: false,
      } });

      // Local search still prioritizes a late match over the start of a long post.
      await worker.evaluate(async origin => {
        const tab = (await chrome.tabs.query({})).find(item => item.url?.startsWith(origin));
        if (tab?.id === undefined) throw new Error("Missing search tab");
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => {
          const host = document.getElementById("mattermost-deck-root");
          const root = host && chrome.dom.openOrClosedShadowRoot(host);
          root?.querySelector<HTMLButtonElement>(".deck-pane-search-toggle")?.click();
        } });
      }, origin);
      await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe("mattermost-deck-root");
      await page.keyboard.insertText("needle-at-end");
      await expect.poll(() => inspect(compactId)).toMatchObject({
        text: expect.stringMatching(/^\.\.\..*needle-at-end$/),
        compact: { clamp: "none", highlight: "needle-at-end" },
      });
    } finally {
      await context?.close();
      await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
      await fs.rm(profile, { recursive: true, force: true });
    }
  });
}
