import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

test("narrow post metadata neither overflows nor moves when overlay actions appear", async ({}, info) => {
  const owner = { id: "u".repeat(26), username: "testerwithareallylongusername" };
  const other = { id: "m".repeat(26), username: "mika" };
  const team = { id: "t".repeat(26), name: "testteam", display_name: "Header QA" };
  const channel = { id: "c".repeat(26), team_id: team.id, name: "town-square", display_name: "Off-Topic QA", type: "O" };
  const now = Date.now();
  const post = (digit: string, user_id: string, offset: number, message: string) => ({
    id: "p".repeat(25) + digit, channel_id: channel.id, user_id, create_at: now + offset,
    update_at: now, edit_at: 0, file_ids: [], is_pinned: false, message,
  });
  const root = post("0", other.id, -900_000, "Root preview with enough text to elide.");
  const table = post("4", other.id, -800_000, "| FirstLongHeader | SecondLongHeader | ThirdLongHeader | FourthLongHeader |\n| --- | --- | --- | --- |\n| ABCDEFGHIJKLMNOP | ABCDEFGHIJKLMNOP | ABCDEFGHIJKLMNOP | ABCDEFGHIJKLMNOP |");
  const reply = { ...post("1", owner.id, -600_000, "Edited pinned reply.\n\n" + table.message), edit_at: now, is_pinned: true, root_id: root.id,
    metadata: { priority: { priority: "important" } } };
  const standalone = { ...post("3", owner.id, -300_000, "Edited top-level post."), edit_at: now };
  const posts = [standalone, reply, root];
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const p = url.pathname;
    if (!p.startsWith("/api/v4/")) {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end('<!doctype html><html lang="ja"><body class="app__body"><main id="root" class="app__content"><h1>Mattermost fixture</h1></main></body></html>');
      return;
    }
    let result: unknown = [];
    if (p === "/api/v4/users/me") result = owner;
    else if (p === "/api/v4/users/ids") result = [owner, other];
    else if (p === "/api/v4/users/me/teams") result = [team];
    else if (p === "/api/v4/system/ping") result = { status: "OK" };
    else if (p === "/api/v4/channels/" + channel.id + "/posts" || p.endsWith("/posts/search")) {
      const rows = Number(url.searchParams.get("page") ?? 0) > 0 ? [] : posts;
      result = { order: rows.map(post => post.id), posts: Object.fromEntries(rows.map(post => [post.id, post])) };
    } else if (p.startsWith("/api/v4/posts/")) {
      result = posts.find(post => p === "/api/v4/posts/" + post.id) ?? [];
    } else if (p.endsWith("/channels/name/town-square") || p.endsWith("/channels/" + channel.id)) result = channel;
    else if (p.endsWith("/channels/ids") || p.endsWith("/channels")) result = [channel];
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(result));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const tmpRoot = path.resolve(os.tmpdir());
  const profile = await fs.mkdtemp(path.join(tmpRoot, "deck-edited-posts-"));
  const extension = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
  let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
  try {
    context = await chromium.launchPersistentContext(profile, {
      channel: "chromium", headless: true, viewport: { width: 1400, height: 900 },
      args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension],
    });
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    const options = await waitForInstalledOptions(context, worker);
    await worker.evaluate(({ origin, team, channel }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": origin, "mattermostDeck.language.v1": "ja",
      "mattermostDeck.postDisplayStyle.v1": "mattermost", "mattermostDeck.fontScalePercent.v1": "120", "mattermostDeck.theme.v1": "light",
      "mattermostDeck.drawerOpen.v1": 1, "mattermostDeck.reversedPostOrder.v1": "true", "mattermostDeck.railWidth.v1": 950,
      "mattermostDeck.pollingIntervalSeconds.v1": 3600,
      "mattermostDeck.layout.v1": [
        { id: "watch", type: "channelWatch", teamId: team.id, channelId: channel.id, width: 200 },
        { id: "merged", type: "mergedWatch", teamId: team.id, channelIds: [channel.id], width: 240 },
        { id: "search", type: "search", teamId: team.id, query: "fixture", width: 350 },
      ],
    }), { origin, team, channel });
    const page = await context.newPage();
    const errors: Error[] = [];
    page.on("pageerror", error => errors.push(error));
    await page.goto(origin + "/testteam/channels/town-square");
    await options.close();
    await page.bringToFront();

    const sample = (paneId: string, digit: string, action: string) => worker.evaluate(async ({origin, paneId, digit, action}) => {
      const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
      const [s] = await chrome.scripting.executeScript({target: {tabId: tab!.id!}, args:[paneId, digit, action], func: (paneId: string, digit: string, action: string) => {
        const host = document.querySelector<HTMLElement>("#mattermost-deck-root"); if (!host) return null; const root = chrome.dom.openOrClosedShadowRoot(host);
        const pane = root?.querySelector<HTMLElement>('[data-pane-id="'+paneId+'"]');
        const list = pane?.querySelector<HTMLElement>('.deck-list-viewport');
        const card = list?.querySelector<HTMLElement>('[data-deck-post-id="'+"p".repeat(25)+digit+'"] .deck-card--post');
        const b = card?.querySelector<HTMLElement>('.deck-mention-post-menu > button');
        const h = card?.querySelector<HTMLElement>('.deck-card-header');
        if (!pane || !list || !card || !b || !h) return null;
        if (action === "anchor") card.querySelector<HTMLElement>(".deck-post-keyboard-open, .deck-post-reply-context:is(button)")?.focus();
        if (action === "reset") {
          (root!.activeElement as HTMLElement)?.blur();
          pane.scrollIntoView({ block: "nearest", inline: "nearest" });
          list.scrollLeft = 0;
        }
        const rect = (e: Element) => e.getBoundingClientRect();
        const edge = rect(list).left + list.clientLeft + list.clientWidth;
        const right = (selector: string) => { const el = card.querySelector(selector); return el ? Math.round(rect(el).right - edge) : null; };
        const pos = (selector: string) => { const el = card.querySelector(selector); if (!el) return null; const b = rect(el); return [Math.round(b.left-rect(list).left), Math.round(b.top-rect(list).top), Math.round(b.width), Math.round(b.height)]; };
        const btn = rect(b);
        const overlay = card.querySelector<HTMLElement>(".deck-mention-actions")!;
        const overlapsActions = Array.from(h.querySelectorAll(".deck-card-author-label, strong, .deck-post-edited, [data-deck-post-pinned], .deck-post-reply-context")).some(el => {
          const a = rect(el), o = rect(overlay);
          return a.left < o.right - 1 && a.right > o.left + 1 && a.top < o.bottom - 1 && a.bottom > o.top + 1;
        });
        return {overlapsActions, positions: {author:pos(".deck-card-author-label"), timestamp:pos(".deck-card-header strong"), edited:pos(".deck-post-edited"), reply:pos(".deck-post-reply-context"), body:pos(".deck-post-disclosure-content") || pos(".deck-card > p")}, scrollTop:list.scrollTop, scrollLeft:list.scrollLeft, row:[Math.round(rect(card).top-rect(list).top),Math.round(rect(card).height)], paneWidth: Math.round(rect(pane).width), client: list.clientWidth, scroll: list.scrollWidth,
          over: list.scrollWidth-list.clientWidth, pad: getComputedStyle(h).paddingInlineEnd,
          pin: right('[data-deck-post-pinned]'), edited: right('.deck-post-edited'), priority: right('[data-deck-post-priority]'), authorText: card.querySelector('.deck-card-author-label')?.textContent, reply: right('.deck-post-reply-indicator'),
          excerpt: card.querySelector('.deck-post-reply-source')?.textContent ?? null,
          hover: card.matches(':hover'), menuHovered: b.matches(':hover'), focus: root!.activeElement?.className ?? null,
          menu: !!root!.querySelector('[data-deck-post-actions-popup]'),
          target: [rect(card).left+38, rect(h).top+5], menuPoint: [btn.left+btn.width/2, btn.top+btn.height/2],
          table: Array.from(list.querySelectorAll<HTMLElement>('.deck-markdown-table-scroll'), e=>e.scrollWidth-e.clientWidth),
        };
      }});
      return s.result;
    }, { origin, paneId, digit, action });

    const records = [];
    for (const [pane, intendedWidth] of [["watch", 200], ["merged", 240], ["search", 350]] as const) {
      for (const digit of ["1", "3"]) {
        await page.mouse.move(3, 5);
        await expect.poll(() => sample(pane, digit, "reset")).toMatchObject({
          paneWidth: intendedWidth, over: 0, positions: { edited: expect.any(Array) },
          ...(digit === "1" ? { excerpt: root.message, pin: expect.any(Number) } : {}),
        });
        const rest = (await sample(pane, digit, "measure"))!;
        if (digit === "1" && pane !== "search") expect(rest.table.some(width => width > 0), pane).toBe(true);
        expect(rest.edited).toBeLessThanOrEqual(0);
        if (digit === "1") expect(rest.pin).toBeLessThanOrEqual(0);
        const expectStable = (state: typeof rest) => {
          expect(state.over).toBe(0);
          expect(state.positions).toEqual(rest.positions);
          expect(state.row).toEqual(rest.row);
          expect(state.scrollTop).toBe(rest.scrollTop);
          expect(state.scrollLeft).toBe(0);
          expect(state.overlapsActions).toBe(false);
        };
        await page.mouse.move(...rest.target as [number, number]);
        await expect.poll(async () => (await sample(pane, digit, "measure"))?.hover).toBe(true);
        const hover = (await sample(pane, digit, "measure"))!;
        expectStable(hover);
        await page.mouse.move(...hover.menuPoint as [number, number]);
        await expect.poll(async () => (await sample(pane, digit, "measure"))?.menuHovered, `menu hit area: ${pane}/${digit} ${JSON.stringify(hover.menuPoint)}`).toBe(true);
        await page.mouse.click(...hover.menuPoint as [number, number]);
        await page.mouse.move(3, 5);
        await expect.poll(async () => (await sample(pane, digit, "measure"))?.menu, `menu opens: ${pane}/${digit}`).toBe(true);
        expectStable((await sample(pane, digit, "measure"))!);
        await page.keyboard.press("Escape");
        await expect.poll(async () => (await sample(pane, digit, "measure"))?.menu).toBe(false);
        if (digit === "1") {
          await sample(pane, digit, "anchor");
          let focusedAction = false;
          for (let i = 0; i < 5 && !focusedAction; i++) {
            await page.keyboard.press("Tab");
            const focused = (await sample(pane, digit, "measure"))!;
            if (typeof focused.focus === "string" && focused.focus.includes("deck-favorite-button")) {
              focusedAction = true;
              expectStable(focused);
            }
          }
          expect(focusedAction).toBe(true);
        }
        records.push({ pane, digit, rest, hover });
      }
    }
    await info.attach("post-layout", { body: JSON.stringify(records, null, 2), contentType: "application/json" });
    expect(errors.map(error=>error.message)).toEqual([]);
  } finally {
    await context?.close();
    await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
    if (path.dirname(path.resolve(profile)) === tmpRoot && path.basename(profile).startsWith("deck-edited-posts-")) {
      await fs.rm(profile, { recursive: true, force: true });
    }
  }
});
