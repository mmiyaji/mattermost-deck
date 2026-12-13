import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

for (const auto of [true, false]) {
  test("a clamped tall pane resizes from its visible edge in " + (auto ? "automatic" : "manual") + " width mode", async () => {
    const extension = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
    const context = await chromium.launchPersistentContext("", {
      channel: "chromium", headless: true, viewport: { width: 1780, height: 900 },
      args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension],
    });
    const team = { id: "t".repeat(26), name: "testteam", display_name: "Test Team" };
    const user = { id: "u".repeat(26), username: "tester", notify_props: {} };
    const channel = { id: "c".repeat(26), team_id: team.id, type: "O", name: "town-square", display_name: "Town Square" };
    const server = createServer((req, res) => {
      const p = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
      if (!p.startsWith("/api/v4/")) {
        res.setHeader("Content-Type", "text/html;charset=utf-8");
        res.end('<!doctype html><body class="app__body"><main id="root" class="app__content">Tall resize QA</main></body>');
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
      await worker.evaluate(({ origin, auto }) => chrome.storage.local.set({
        "mattermostDeck.serverUrl.v1": origin, "mattermostDeck.language.v1": "en",
        "mattermostDeck.drawerOpen.v1": 1, "mattermostDeck.layoutMode.v1": "twoRows",
        "mattermostDeck.railWidth.v1": 940, "mattermostDeck.preferredRailWidth.v1": "940",
        "mattermostDeck.autoFitPaneWidths.v1": auto,
        "mattermostDeck.layout.v1": [
          // This test exercises a saved width hitting the visible cap. Unlocked
          // automatic panes share their row instead of using their manual width.
          { id: "tall", type: "diagnostics", width: 700, ...(auto ? { autoWidthLock: 700 } : {}), row: 0, fullHeight: true },
          { id: "upper", type: "diagnostics", width: 240, row: 0 },
          { id: "lower", type: "diagnostics", width: 240, row: 1 },
        ],
      }), { origin, auto });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.goto(origin + "/testteam/channels/town-square");
      await page.bringToFront();
      const read = () => worker.evaluate(async ({ origin, auto }) => {
        const tab = (await chrome.tabs.query({})).find(item => item.url?.startsWith(origin));
        if (tab?.id == null) return null;
        const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => {
          const host = document.getElementById("mattermost-deck-root");
          const root = host && chrome.dom.openOrClosedShadowRoot(host);
          const pane = root?.querySelector("[data-pane-full-height]");
          const grip = pane?.querySelector(".deck-column-resize");
          const cue = grip?.querySelector("span");
          if (!root || !pane || !grip || !cue) return null;
          // The invisible handle extends beyond the gap. Aim at its rendered cue,
          // whose center follows the configured space between panes.
          const box = cue.getBoundingClientRect();
          const x = Math.round(box.left + box.width / 2), y = Math.round(box.top + box.height / 2);
          return { x, y, width: Math.round(pane.getBoundingClientRect().width),
            railWidth: root.querySelector(".deck-shell")?.getBoundingClientRect().width,
            viewportResizing: host!.hasAttribute("data-deck-viewport-resizing"),
            hit: [-1, 0, 1].every(offset => grip.contains(root.elementFromPoint(x + offset, y))),
            now: Number(grip.getAttribute("aria-valuenow")) };
        } });
        const layout = (await chrome.storage.local.get("mattermostDeck.layout.v1"))["mattermostDeck.layout.v1"] as { id: string; width: number; autoWidthLock?: number }[];
        return result && { ...result, saved: layout.find(pane => pane.id === "tall")?.[auto ? "autoWidthLock" : "width"] };
      }, { origin, auto });
      await expect.poll(read).toMatchObject({ width: 700, hit: true });
      const wideRail = (await read())!.railWidth;
      await page.setViewportSize({ width: 1160, height: 810 });
      await expect.poll(async () => (await read())?.width ?? 700).toBeLessThan(550);
      const { x, y, width } = (await read())!;
      expect(width).toBeGreaterThan(320);
      await page.mouse.click(x, y);
      await expect.poll(read).toMatchObject({ width, saved: 700 });
      await page.keyboard.press("End");
      await expect.poll(read).toMatchObject({ width, now: width, saved: 700 });
      const drag = async (delta: number) => {
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + delta, y, { steps: 4 });
      };
      await drag(-20);
      await expect.poll(read).toMatchObject({ width: width - 20, x: x - 20, saved: 700 });
      await page.keyboard.press("Escape");
      await page.mouse.up();
      await expect.poll(read).toMatchObject({ width, x, now: width, saved: 700 });

      // Return to the origin or push past the CSS cap: neither should overwrite the wider preference.
      await drag(-50);
      await page.mouse.move(x, y + 10);
      await page.mouse.up();
      await expect.poll(read).toMatchObject({ width, saved: 700 });
      await drag(12);
      await page.mouse.up();
      await page.keyboard.press("ArrowRight");
      await expect.poll(read).toMatchObject({ width, saved: 700, now: width });
      await page.setViewportSize({ width: 1780, height: 900 });
      await expect.poll(read).toMatchObject({ width: 700, saved: 700, now: 700 });
      await page.setViewportSize({ width: 1160, height: 810 });
      await expect.poll(read).toMatchObject({ width, x, hit: true, now: width });

      await drag(-100);
      const resized = width - 100;
      await expect.poll(read).toMatchObject({ width: resized, x: x - 100, now: resized, saved: 700 });
      await page.mouse.up();
      await expect.poll(read).toMatchObject({ width: resized, saved: resized });
      await page.setViewportSize({ width: 1780, height: 900 });
      // This pane keeps its saved width at either size. Wait for the rail
      // itself to widen before asking End to use its newly available space.
      await expect.poll(read).toMatchObject({ width: resized, saved: resized, now: resized, railWidth: wideRail, viewportResizing: false });

      // End grows to the visible maximum without hiding an extra preferred width.
      // Shrinking the window then clamps that saved width for the arrow-key check.
      await page.keyboard.press("End");
      await expect.poll(async () => (await read())?.saved ?? 0).toBeGreaterThan(width);
      const afterEnd = (await read())!;
      expect(afterEnd.saved).toBe(afterEnd.width);
      expect(afterEnd.width).toBeLessThanOrEqual(800);
      await page.setViewportSize({ width: 1160, height: 810 });
      await expect.poll(read).toMatchObject({ width, now: width, saved: afterEnd.width });
      await page.keyboard.press("ArrowLeft");
      await expect.poll(read).toMatchObject({ width: width - 10, now: width - 10, saved: width - 10 });
      // Start below the cap, then grow beyond it. The actual preview is the
      // committed width, including when the wider layout now enables scrolling.
      for (const [windowWidth, delta] of [[1160, 175], [1350, 235]]) {
        await worker.evaluate(async (auto) => {
          const key = "mattermostDeck.layout.v1";
          const current = (await chrome.storage.local.get(key))[key] as Array<{ id: string; width: number }>;
          await chrome.storage.local.set({ [key]: current.map(pane => pane.id === "tall" ? { ...pane, [auto ? "autoWidthLock" : "width"]: 300 } : pane) });
        }, auto);
        await page.setViewportSize({ width: windowWidth, height: 810 });
        await page.reload();
        await expect.poll(read).toMatchObject({ width: 300, saved: 300, hit: true });
        const at = (await read())!;
        await page.mouse.move(at.x, at.y);
        await page.mouse.down();
        await page.mouse.move(at.x + delta, at.y, { steps: 8 });
        await expect.poll(async () => (await read())?.width ?? 0).toBeGreaterThan(400);
        const preview = (await read())!.width;
        expect(preview).toBeLessThan(300 + delta);
        expect((await read())?.saved).toBe(300);
        await page.mouse.up();
        await expect.poll(read).toMatchObject({ width: preview, saved: preview, now: preview });
      }
      expect(errors).toEqual([]);
    } finally {
      await context.close();
      server.closeAllConnections();
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });
}
