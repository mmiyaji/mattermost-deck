import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

for (const [style, width] of [["standard", 220], ["mattermost", 620], ["compact", 220]] as const) {
  test(style + ": formatted post expands safely and tables never widen the pane", async ({}, info) => {
    const user = { id: "u".repeat(26), username: "tester" };
    const author = { id: "a".repeat(26), username: "author" };
    const team = { id: "t".repeat(26), name: "testteam", display_name: "Test Team" };
    const channel = { id: "c".repeat(26), team_id: team.id, name: "town-square", display_name: "Demo", type: "O" };
    const post = { id: "p".repeat(26), channel_id: channel.id, user_id: author.id, create_at: Date.now() - 60000,
      message: ["## Rollout", "> ~~Old~~ plan", "- [x] Done", "- [ ] Review", "",
        "| Region | Owner | Queue | Result | Notes |", "| --- | --- | ---: | --- | --- |",
        "| North | [A](https://example.invalid/runbook) | 25 | Ready | First cell note |", "| South | | 0 | Pending | Final cell |",
        "", "Tail after the table", "", "```sh", "  echo ok", "```"].join("\n") };
    const others = Array.from({ length: 12 }, (_, i) => ({
      ...post, id: String(i).padStart(26, "0"), create_at: post.create_at - (i + 1) * 1000, message: "Earlier update " + i,
    }));
    const posts = [post, ...others];
    const pack = (rows: typeof posts) => ({ order: rows.map(row => row.id), posts: Object.fromEntries(rows.map(row => [row.id, row])) });
    let contentReads = 0;
    let writeCount = 0;
    const server = createServer((req, res) => {
      const url = new URL(req.url ?? "/", "http://localhost");
      const p = url.pathname;
      if (!p.startsWith("/api/")) {
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.end('<!doctype html><html><body class="app__body"><main id="root" class="app__content"><h1>Markdown QA</h1></main></body></html>');
        return;
      }
      if (req.method !== "GET" && !p.endsWith("/ids") && !p.endsWith("/stats/member_count")) writeCount++;
      let data: unknown = [];
      if (p.endsWith("/users/me")) data = user;
      else if (p.endsWith("/users/ids")) data = [user, author];
      else if (p.endsWith("/users/me/teams")) data = [team];
      else if (p.endsWith("/system/ping")) data = { status: "OK" };
      else if (p.endsWith("/posts/" + post.id)) { contentReads++; data = post; }
      else if (p.endsWith("/channels/" + channel.id + "/posts")) {
        contentReads++;
        data = pack(url.searchParams.has("after") || url.searchParams.has("before") ? [] : posts);
      } else if (p.endsWith("/channels/name/town-square") || p.endsWith("/channels/" + channel.id)) data = channel;
      else if (p.endsWith("/channels") || p.endsWith("/channels/ids")) data = [channel];
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(data));
    });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
    const profile = await fs.mkdtemp(path.join(os.tmpdir(), "deck-markdown-forms-"));
    const ext = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
    let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
    try {
      context = await chromium.launchPersistentContext(profile, {
        channel: "chromium", headless: true, viewport: { width: 1440, height: 880 },
        args: ["--disable-extensions-except=" + ext, "--load-extension=" + ext],
      });
      const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
      const options = await waitForInstalledOptions(context, worker);
      await worker.evaluate(({ origin, teamId, channelId, style, width }) => chrome.storage.local.set({
        "mattermostDeck.serverUrl.v1": origin, "mattermostDeck.language.v1": "en", "mattermostDeck.theme.v1": "light",
        "mattermostDeck.postDisplayStyle.v1": style, "mattermostDeck.postClickAction.v1": "ask",
        "mattermostDeck.railWidth.v1": 700, "mattermostDeck.pollingIntervalSeconds.v1": 3600,
        "mattermostDeck.layout.v1": [{ id: "markdown-forms", type: "channelWatch", teamId, channelId, width }],
      }), { origin, teamId: team.id, channelId: channel.id, style, width });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.goto(origin + "/testteam/channels/town-square");
      await options.close();
      await page.bringToFront();
      const read = (action?: "menu" | "context" | "toggle") => worker.evaluate(async ({ origin, id, action }) => {
        const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
        if (tab?.id === undefined) return null;
        const [script] = await chrome.scripting.executeScript({
          target: { tabId: tab.id }, args: [id, action ?? ""], func: (id, action) => {
            const host = document.querySelector<HTMLElement>("#mattermost-deck-root");
            const root = host && chrome.dom.openOrClosedShadowRoot(host);
            const frame = root?.querySelector<HTMLElement>('[data-pane-id="markdown-forms"]');
            const row = frame?.querySelector<HTMLElement>('[data-deck-post-id="' + id + '"]');
            if (!frame || !row) return null;
            const surrounding = frame.querySelector<HTMLElement>("[data-deck-post-surrounding]");
            const active = surrounding?.querySelector<HTMLElement>("[data-deck-post-surrounding-selected]") ?? row;
            const body = active.querySelector<HTMLElement>(".deck-post-disclosure-body, .deck-post-compact-body");
            if (!body) return null;
            const toggle = body.querySelector<HTMLButtonElement>(".deck-post-disclosure-toggle");
            const table = body.querySelector<HTMLElement>(".deck-markdown-table-scroll");
            const selectors = {
              menu: row.querySelector<HTMLElement>("[data-deck-post-menu]"),
              context: row.querySelector<HTMLElement>("[data-deck-post-surrounding-action]"),
              toggle,
            };
            if (action) {
              const element = selectors[action as keyof typeof selectors];
              if (!element) return null;
              element.focus({ preventScroll: true });
              element.click();
            }
            const viewport = surrounding?.querySelector<HTMLElement>(".deck-post-surrounding-viewport") ??
              frame.querySelector<HTMLElement>(".deck-list-viewport");
            const paneWidth = frame.getBoundingClientRect().width;
            const tableBounds = table?.getBoundingClientRect();
            const lastCellBounds = table?.querySelector("tbody tr:last-child td:last-child")?.getBoundingClientRect();
            const linkedCell = table?.querySelector("td a");
            return {
              expanded: toggle?.getAttribute("aria-expanded") ?? null, inContext: Boolean(surrounding),
              underlineOffset: toggle ? getComputedStyle(toggle).textUnderlineOffset : null,
              toggleOverflow: toggle ? [getComputedStyle(toggle).overflowX, getComputedStyle(toggle).overflowY] : null,
              toggleHeight: toggle?.getBoundingClientRect().height ?? 0,
              focused: !!table && root?.activeElement === table, menuFocused: root?.activeElement === selectors.menu,
              tableFocusVisible: table?.matches(":focus-visible") ?? false,
              tableOutline: table ? getComputedStyle(table).outlineStyle : null,
              tableTabIndex: table?.getAttribute("tabindex") ?? null,
              tableName: table?.getAttribute("aria-label") ?? null,
              linkedCellFocused: !!linkedCell && root?.activeElement === linkedCell,
              lastCellFullyVisible: !!tableBounds && !!lastCellBounds && lastCellBounds.right <= tableBounds.right + 1 && lastCellBounds.left >= tableBounds.left - 1,
              horizontalOutside: [viewport?.scrollLeft ?? 0, frame.scrollLeft, window.scrollX],
              width: Math.round(paneWidth), listWidth: viewport?.clientWidth ?? 0, listScrollWidth: viewport?.scrollWidth ?? 0,
              scrollOffset: viewport ? body.getBoundingClientRect().top - viewport.getBoundingClientRect().top : null,
              scrollX: table?.scrollLeft, tableWidth: table?.clientWidth, tableContent: table?.scrollWidth,
              headerCells: table?.querySelectorAll("th[scope=col]").length ?? 0,
              lastCell: table?.querySelector("tbody tr:last-child td:last-child")?.textContent,
              tableRows: table?.querySelectorAll("tbody tr").length ?? 0,
              emptyCell: table?.querySelector("tbody tr:last-child td:nth-child(2)")?.textContent,
              aligned: table ? getComputedStyle(table.querySelector("th:nth-child(3)")!).textAlign : null,
              probeTable: active.querySelectorAll(".deck-post-disclosure-probe table").length,
              codeCopies: body.querySelectorAll("[data-deck-code-copy]").length,
              heading: body.querySelector("h2")?.textContent,
              quote: body.querySelector("blockquote s")?.textContent,
              tasks: Array.from(body.querySelectorAll<HTMLInputElement>("input[type=checkbox]"))
                .map(input => [input.checked, input.disabled, input.getAttribute("aria-label")]),
              text: body.textContent,
              dialog: Boolean(root?.querySelector(".deck-post-open-dialog[open]")),
            };
          },
        });
        return script.result ?? null;
      }, { origin, id: post.id, action });
      await expect.poll(read, { timeout: 18_000 }).toMatchObject({ width, headerCells: 0, listWidth: expect.any(Number) });
      if (style === "compact") {
        expect(await read()).toMatchObject({ expanded: null, inContext: false, text: expect.stringContaining("Rollout") });
        await expect.poll(() => read("menu")).not.toBeNull();
        await expect.poll(() => read("context")).not.toBeNull();
      }
      await expect.poll(read).toMatchObject({ expanded: "false", headerCells: 0, codeCopies: 0, probeTable: 0, heading: "Rollout" });
      const before = (await read())!;
      expect(before.text).not.toContain("Tail after the table");
      expect(before.underlineOffset).toBe("2px");
      expect(before.toggleOverflow).toEqual(["clip", "visible"]);
      expect(before.toggleHeight).toBeGreaterThan(0);
      const count = contentReads;
      await expect.poll(() => read("toggle")).not.toBeNull();
      await expect.poll(read).toMatchObject({
        expanded: "true", headerCells: 5, tableRows: 2, lastCell: "Final cell", emptyCell: "",
        aligned: "right", heading: "Rollout", quote: "Old", tasks: [[true, true, "Done"], [false, true, "Review"]],
        probeTable: 0, codeCopies: 1, width, dialog: false,
      });
      const open = (await read())!;
      expect(open.underlineOffset).toBe(before.underlineOffset);
      expect(open.toggleOverflow).toEqual(before.toggleOverflow);
      expect(open.toggleHeight).toBe(before.toggleHeight);
      expect(open.listScrollWidth - open.listWidth).toBeLessThanOrEqual(1);
      expect(Math.abs(open.scrollOffset! - before.scrollOffset!)).toBeLessThanOrEqual(3);
      if (width === 220) {
        expect(open.tableContent! - open.tableWidth!).toBeGreaterThan(80);
        // Real Tab order, not element.focus(). A linked cell prevents relying
        // on the implicit keyboard focus that newer Chromium sometimes adds.
        await page.keyboard.press("Tab");
        await expect.poll(read).toMatchObject({ focused: true, tableFocusVisible: true, tableOutline: "solid",
          tableTabIndex: "0", tableName: "Region / Owner / Queue / Result / Notes" });
        for (let i = 0; i < 20; i++) await page.keyboard.press("ArrowRight");
        await expect.poll(read).toMatchObject({ focused: true, lastCellFullyVisible: true, width,
          horizontalOutside: open.horizontalOutside });
        await expect.poll(async () => (await read())?.scrollX).toBeGreaterThan(80);
      }
      await page.screenshot({ path: info.outputPath(style + "-expanded-markdown.png") });
      await expect.poll(() => read("toggle")).not.toBeNull();
      await expect.poll(read).toMatchObject({ expanded: "false", headerCells: 0, codeCopies: 0, width, dialog: false });
      expect(contentReads).toBe(count);
      if (style === "compact") {
        await expect.poll(() => read("toggle")).not.toBeNull();
        await expect.poll(read).toMatchObject({ expanded: "true" });
        await page.keyboard.press("Tab");
        await expect.poll(read).toMatchObject({ focused: true });
        await page.keyboard.press("Tab");
        await expect.poll(read).toMatchObject({ linkedCellFocused: true });
        await page.keyboard.press("Escape");
        await expect.poll(read).toMatchObject({ inContext: false, menuFocused: true, width });
      }
      expect(writeCount).toBe(0);
      expect(errors).toEqual([]);
    } finally {
      await context?.close();
      await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
      if (path.dirname(path.resolve(profile)) === path.resolve(os.tmpdir()) && path.basename(profile).startsWith("deck-markdown-forms-")) {
        await fs.rm(profile, { recursive: true, force: true });
      }
    }
  });
}
