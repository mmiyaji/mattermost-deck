import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

for (const scenario of ["row-header", "row-grip", "tall", "single"] as const) {
  test("pane drag shows only available horizontal edges: " + scenario, async () => {
    const extension = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
    const context = await chromium.launchPersistentContext("", {
      channel: "chromium", headless: true, reducedMotion: "reduce", viewport: { width: 1780, height: 900 },
      args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension],
    });
    const team = { id: "t".repeat(26), name: "testteam", display_name: "Test Team" };
    const user = { id: "u".repeat(26), username: "tester", notify_props: {} };
    const channel = { id: "c".repeat(26), team_id: team.id, type: "O", name: "town-square", display_name: "Town Square" };
    const server = createServer((req, res) => {
      const p = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
      if (!p.startsWith("/api/v4/")) {
        res.setHeader("Content-Type", "text/html;charset=utf-8");
        res.end('<!doctype html><body class="app__body"><main id="root" class="app__content">Scroll edges QA</main></body>');
        return;
      }
      let data: unknown = [];
      if (p.endsWith("/system/ping")) data = { status: "OK" };
      else if (p.endsWith("/users/me")) data = user;
      else if (p.endsWith("/users/me/teams")) data = [team];
      else if (p.endsWith("/channels")) data = [channel];
      else if (p.includes("/channels/name/") || p.endsWith("/channels/" + channel.id)) data = channel;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(data));
    });
    try {
      await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
      const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
      const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
      await (await waitForInstalledOptions(context, worker)).close();
      await worker.evaluate(({ origin, scenario }) => {
        const rail = scenario === "tall" ? 504 : 760;
        const layout = [
          ...(scenario === "tall" ? [{ id: "tall", type: "diagnostics", width: 240, row: 0, fullHeight: true }] : []),
          ...Array.from({ length: scenario === "tall" ? 1 : 5 }, (_, i) => ({ id: "a" + i, type: "diagnostics", row: 0 })),
          ...(scenario === "single" ? [] : [{ id: "lower", type: "diagnostics", row: 1 }]),
        ];
        return chrome.storage.local.set({
          "mattermostDeck.serverUrl.v1": origin, "mattermostDeck.language.v1": "en",
          "mattermostDeck.drawerOpen.v1": 1, "mattermostDeck.layoutMode.v1": scenario === "single" ? "row" : "twoRows",
          "mattermostDeck.railWidth.v1": rail, "mattermostDeck.preferredRailWidth.v1": String(rail),
          "mattermostDeck.autoFitPaneWidths.v1": true, "mattermostDeck.layout.v1": layout,
        });
      }, { origin, scenario });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.goto(origin + "/testteam/channels/town-square");
      await page.bringToFront();
      const read = (selector = "") => worker.evaluate(async ({ origin, selector }) => {
        const tab = (await chrome.tabs.query({})).find(item => item.url?.startsWith(origin));
        if (tab?.id == null) return null;
        const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, args: [selector], func: selector => {
          const host = document.getElementById("mattermost-deck-root");
          const root = host && chrome.dom.openOrClosedShadowRoot(host);
          const deck = root?.querySelector<HTMLElement>(".deck-scroll-wrap");
          const rows = [...root?.querySelectorAll<HTMLElement>(".deck-row-scroll") ?? []];
          if (!root || !deck || !rows.length) return null;
          const rect = (el: HTMLElement) => {
            const { left, right, top, bottom } = el.getBoundingClientRect();
            return { left, right, top, bottom, y: (top + bottom) / 2, x: el.scrollLeft, max: el.scrollWidth - el.clientWidth };
          };
          const target = selector ? root.querySelector<HTMLElement>(selector) : null;
          let point = null;
          if (target) {
            const { left, right, y } = rect(target);
            const x = (left + right) / 2;
            if (target.contains(root.elementFromPoint(x, y))) point = { x, y };
          }
          const edges = [...root.querySelectorAll<HTMLElement>(".deck-drag-scroll-edges")].map(el => {
            const box = rect(el);
            const style = getComputedStyle(el);
            const left = getComputedStyle(el, "::before"), right = getComputedStyle(el, "::after");
            return { scope: el.dataset.scrollScope, top: box.top, bottom: box.bottom,
              left: left.content !== "none", right: right.content !== "none",
              inert: style.pointerEvents === "none" && style.position === "fixed" && el.getAttribute("aria-hidden") === "true",
              static: left.animationName === "none" && right.animationName === "none",
            };
          });
          return { point, deck: rect(deck), rows: rows.map(rect), edges, dragging: !!root.querySelector(".deck-drag-ghost") };
        } });
        return result ?? null;
      }, { origin, selector });
      const point = async (selector: string) => {
        await expect.poll(async () => !!(await read(selector))?.point, { message: selector }).toBe(true);
        return (await read(selector))!.point!;
      };
      const click = async (selector: string) => {
        const p = await point(selector);
        await page.mouse.click(p.x, p.y);
      };
      const grip = scenario === "row-grip";
      if (grip) {
        await click(".deck-views-wrap > button");
        await click("[data-view-pane-reorder]");
        await point("[data-pane-order-grip]");
        await page.keyboard.press("ArrowRight");
        await page.keyboard.press("ArrowLeft");
      }
      const source = await point('[data-pane-id="a0"] ' + (grip ? "[data-pane-order-grip]" : "[data-pane-settings-toggle]"));
      const initial = (await read())!;
      const row = scenario.startsWith("row-");
      const port = row ? initial.rows[0] : initial.deck;
      const scope = row ? "row" : "deck";
      expect(port.x).toBe(0);
      expect(port.max).toBeGreaterThan(60);
      expect(initial.edges).toEqual([]);
      await page.mouse.move(source.x, source.y);
      await page.mouse.down();
      await page.mouse.move(source.x + 2, source.y);
      expect((await read())?.edges).toEqual([]);
      await page.mouse.move(initial.rows[0].left + 75, initial.rows[0].y, { steps: 5 });
      const rightOnly = { scope, top: port.top, bottom: port.bottom, inert: true, static: true, left: false, right: true };
      await expect.poll(() => read()).toMatchObject({ dragging: true, edges: [rightOnly] });

      // Hold the mouse at the actual edge: at the far end only the reverse direction is available.
      await page.mouse.move(port.right - 12, initial.rows[0].y);
      await expect.poll(async () => {
        const state = (await read())!;
        const now = row ? state.rows[0] : state.deck;
        return { x: now.x, max: now.max, edges: state.edges };
      }).toMatchObject({ x: port.max, max: port.max, edges: [{ ...rightOnly, left: true, right: false }] });
      if (row) {
        // The destination row fits even with the placeholder. It should have no affordance.
        await page.mouse.move(initial.rows[1].left + 95, initial.rows[1].y);
        await expect.poll(() => read()).toMatchObject({ dragging: true, edges: [] });
        await page.mouse.move(initial.rows[0].left + 95, initial.rows[0].y);
        await expect.poll(async () => (await read())?.edges.length).toBe(1);
      }
      if (grip) await page.keyboard.press("Escape");
      if (scenario === "tall") {
        // Headless Chromium keeps background tabs focused. Exercise the
        // window-blur listener explicitly while the real mouse is still down.
        await page.evaluate(() => window.dispatchEvent(new FocusEvent("blur")));
        await expect.poll(() => read()).toMatchObject({ dragging: false, edges: [] });
      }
      await page.mouse.up();
      await expect.poll(() => read()).toMatchObject({ dragging: false, edges: [] });
      expect(errors).toEqual([]);
    } finally {
      await context.close();
      server.closeAllConnections();
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });
}
