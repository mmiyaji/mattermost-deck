import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

test("mouse drags from pane header space and team labels without repurposing header controls", async () => {
  const viewer = { id: "u".repeat(26), username: "deckqa", notify_props: {} };
  const team = { id: "t".repeat(26), name: "qa", display_name: "Deck QA" };
  const channel = { id: "c".repeat(26), name: "general", display_name: "General", type: "O", team_id: team.id };
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const p = url.pathname;
    if (!p.startsWith("/api/v4/")) {
      res.setHeader("Content-Type", "text/html;charset=utf-8");
      res.end('<!doctype html><body class="app__body"><main id="root" class="app__content">Deck QA fixture</main></body>');
      return;
    }
    let data: unknown = [];
    if (p.endsWith("/system/ping")) data = { status: "OK" };
    else if (p.endsWith("/users/me")) data = viewer;
    else if (p.endsWith("/users/ids")) data = [viewer];
    else if (p.endsWith("/users/me/teams")) data = [team];
    else if (p.endsWith("/channels") || p.endsWith("/channels/ids")) data = [channel];
    else if (p.includes("/channels/name/") || p.endsWith("/channels/" + channel.id)) data = channel;
    else if (p.includes("/posts")) data = { order: [], posts: {} };
    else if (p.includes("/config/client")) data = { CollapsedThreads: "disabled" };
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(data));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const tmp = path.resolve(os.tmpdir());
  const profile = await fs.mkdtemp(path.join(tmp, "deck-header-drag-"));
  const extension = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
  let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
  try {
    context = await chromium.launchPersistentContext(profile, {
      channel: "chromium", headless: true, viewport: { width: 1480, height: 800 },
      args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension],
    });
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    const options = await waitForInstalledOptions(context, worker);
    await worker.evaluate(({ origin, teamId, channelId }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": origin, "mattermostDeck.theme.v1": "mm-denim",
      "mattermostDeck.language.v1": "en", "mattermostDeck.drawerOpen.v1": 1, "mattermostDeck.railWidth.v1": 780,
      "mattermostDeck.preferredRailWidth.v1": "780", "mattermostDeck.layoutMode.v1": "row",
      "mattermostDeck.layout.v1": [
        { id: "a", type: "search", teamId, query: "QA", customTitle: "A", width: 320 },
        { id: "b", type: "channelWatch", teamId, channelId, customTitle: "B", width: 320 },
      ],
    }), { origin, teamId: team.id, channelId: channel.id });
    const page = await context.newPage();
    await page.goto(origin + "/qa/channels/general");
    await options.close();
    await page.bringToFront();
    const read = (focusAction = false) => worker.evaluate(async ({ origin, focusAction }) => {
      const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
      if (tab?.id == null) return null;
      return (await chrome.scripting.executeScript({ target: { tabId: tab.id }, args: [focusAction], func: focusAction => {
        const host = document.getElementById("mattermost-deck-root");
        const root = host && chrome.dom.openOrClosedShadowRoot(host);
        const columns = root?.querySelector(".deck-columns");
        const a = root?.querySelector('[data-pane-id="a"]');
        const b = root?.querySelector('[data-pane-id="b"]');
        const header = a?.querySelector(".deck-column-header");
        if (!root || !columns || !a || !b || !header) return null;
        const box = header.getBoundingClientRect();
        const title = header.querySelector("[data-pane-settings-toggle]");
        const action = header.querySelector<HTMLButtonElement>('[data-pane-control="focus"]');
        if (focusAction) action?.focus({ preventScroll: true });
        const subtitle = header.querySelector(".deck-column-heading p");
        const point = (element?: Element | null) => {
          const r = element?.getBoundingClientRect();
          return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2, cursor: getComputedStyle(element!).cursor } : null;
        };
        let blank: { x: number; y: number; cursor: string } | null = null;
        // Identify an actual hit-tested blank point, not the rectangle of h2,
        // a hidden action, a tooltip/subtitle or merely a CSS selector.
        const y = title ? title.getBoundingClientRect().top + 6 : box.top + 8;
        for (let x = (title?.getBoundingClientRect().right ?? box.left) + 12; x < box.right - 10; x += 4) {
          const hit = root.elementFromPoint(x, y);
          if (hit && header.contains(hit) &&
            !hit.closest("h2, button, a, input, p, [data-deck-tooltip], .deck-badge")) {
            blank = { x, y, cursor: getComputedStyle(hit).cursor };
            break;
          }
        }
        const other = b.getBoundingClientRect();
        const own = a.getBoundingClientRect();
        const actionPoint = point(action);
        const subtitlePoint = point(subtitle);
        return {
          panes: [...root.querySelectorAll<HTMLElement>(".deck-row-scroll > .deck-pane-frame")].map(el => el.dataset.paneId),
          blank, orderMode: columns.hasAttribute("data-pane-reordering"),
          drag: Boolean(root.querySelector(".deck-drag-ghost")), dragCursor: getComputedStyle(columns).cursor,
          focusedPane: columns.classList.contains("deck-columns--focus"), settings: !!root.querySelector(".deck-pane-settings:popover-open"),
          title: point(title), action: actionPoint, subtitle: subtitlePoint,
          subtitleHit: Boolean(subtitlePoint && subtitle?.contains(root.elementFromPoint(subtitlePoint.x, subtitlePoint.y))),
          subtitleLabel: subtitle?.textContent,
          subtitleTooltip: subtitle?.getAttribute("data-deck-tooltip"),
          actionHit: Boolean(actionPoint && action?.contains(root.elementFromPoint(actionPoint.x, actionPoint.y))),
          towardRight: { x: other.x + other.width * 0.78, y: other.y + 44 },
          towardLeft: { x: other.x + other.width * 0.2, y: other.y + 44 },
          ownWidth: own.width,
        };
      } }))[0]?.result ?? null;
    }, { origin, focusAction });
    const navigate = ({ x, y }: { x: number; y: number }) => page.mouse.move(x, y);
    const click = ({ x, y }: { x: number; y: number }) => page.mouse.click(x, y);
    await expect.poll(() => read(), { timeout: 15_000 }).toMatchObject({
      panes: ["a", "b"], orderMode: false, blank: expect.any(Object), settings: false, ownWidth: 320,
    });
    const start = (await read())!;
    expect(start.blank!.cursor).toBe("grab");
    expect(start.title!.cursor).toBe("grab");
    expect(start.subtitle!.cursor).toBe("grab");
    expect(start).toMatchObject({ subtitleHit: true, subtitleLabel: "Deck QA", subtitleTooltip: "Deck QA" });

    await click(start.blank!);
    await navigate(start.blank!);
    await page.mouse.down();
    await page.mouse.move(start.blank!.x + 3, start.blank!.y);
    expect((await read())?.drag).toBe(false);
    await page.mouse.up();
    expect(await read()).toMatchObject({ panes: ["a", "b"], settings: false });

    await click(start.subtitle!);
    await navigate(start.subtitle!);
    await page.mouse.down();
    await page.mouse.move(start.subtitle!.x + 3, start.subtitle!.y);
    expect((await read())?.drag).toBe(false);
    await page.mouse.up();
    expect(await read()).toMatchObject({ panes: ["a", "b"], settings: false });

    await click(start.title!);
    await expect.poll(() => read()).toMatchObject({ settings: true, panes: ["a", "b"] });
    await page.keyboard.press("Escape");
    await expect.poll(() => read()).toMatchObject({ settings: false });

    // Keyboard focus on the actual control reveals it even when Escape left
    // the title focus-visible. Its CSS rectangle alone is not hit-test evidence.
    const action = (await read(true))!.action!;
    expect(action.cursor).toBe("pointer");
    await navigate(action);
    await expect.poll(() => read()).toMatchObject({ actionHit: true });
    await page.mouse.down();
    await page.mouse.move(start.towardRight.x, start.towardRight.y, { steps: 12 });
    expect((await read())?.drag).toBe(false);
    await page.mouse.up();
    expect(await read()).toMatchObject({ panes: ["a", "b"], focusedPane: false });

    await click(action);
    await expect.poll(() => read()).toMatchObject({ focusedPane: true });
    expect((await read())?.title?.cursor).not.toBe("grab");
    await page.keyboard.press("Escape");
    await expect.poll(() => read()).toMatchObject({ focusedPane: false, panes: ["a", "b"] });

    const ready = (await read())!;
    await navigate(ready.blank!);
    await page.mouse.down();
    await page.mouse.move(ready.blank!.x + 12, ready.blank!.y);
    await expect.poll(() => read()).toMatchObject({ drag: true, dragCursor: "grabbing", orderMode: false });
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await expect.poll(() => read()).toMatchObject({ panes: ["a", "b"], drag: false });

    const teamRow = (await read())!;
    await navigate(teamRow.subtitle!);
    await page.mouse.down();
    await page.mouse.move(teamRow.towardRight.x, teamRow.towardRight.y, { steps: 12 });
    await expect.poll(() => read()).toMatchObject({ drag: true, dragCursor: "grabbing", orderMode: false });
    await page.mouse.up();
    await expect.poll(() => read()).toMatchObject({ panes: ["b", "a"], orderMode: false, settings: false });
    await page.reload();
    await expect.poll(() => read(), { timeout: 15_000 }).toMatchObject({ panes: ["b", "a"] });

    const after = (await read())!;
    await navigate(after.title!);
    await page.mouse.down();
    await page.mouse.move(after.towardLeft.x, after.towardLeft.y, { steps: 16 });
    await expect.poll(() => read()).toMatchObject({ drag: true });
    await page.mouse.up();
    await expect.poll(() => read()).toMatchObject({ panes: ["a", "b"], settings: false });
  } finally {
    await context?.close();
    await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
    if (path.dirname(path.resolve(profile)) === tmp && path.basename(profile).startsWith("deck-header-drag-")) {
      await fs.rm(profile, { recursive: true, force: true });
    }
  }
});
