import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

for (const style of ["mattermost", "compact"] as const) {
  test(style + " full-height pane preserves rows, widths, state and the reorder transaction", async ({}, testInfo) => {
    const user = { id: "u".repeat(26), username: "demo", notify_props: {} };
    const team = { id: "t".repeat(26), name: "testteam", display_name: "Test team" };
    const channel = { id: "c".repeat(26), name: "town-square", display_name: "Release", team_id: team.id, type: "O" };
    const post = { id: "p".repeat(26), user_id: user.id, channel_id: channel.id, create_at: Date.now(), message: "Preview fixture" };
    let postReads = 0;
    const server = createServer((req, res) => {
      const route = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
      if (!route.startsWith("/api/v4/")) {
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.end('<!doctype html><html><body class="app__body"><div id="root"><main class="app__content">Test workspace</main></div></body></html>');
        return;
      }
      let data: unknown = [];
      if (route.endsWith("/users/me")) data = user;
      else if (route.endsWith("/users/ids")) data = [user];
      else if (route.endsWith("/users/me/teams")) data = [team];
      else if (route.endsWith("/system/ping")) data = { status: "OK" };
      else if (route.endsWith("/channels")) data = [channel];
      else if (route.endsWith("/channels/" + channel.id) || route.includes("/channels/name/")) data = channel;
      else if (route.endsWith("/posts")) { postReads++; data = { order: [post.id], posts: { [post.id]: post } }; }
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(data));
    });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
    const tmp = path.resolve(os.tmpdir());
    const profile = await fs.mkdtemp(path.join(tmp, "deck-full-height-"));
    const extension = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
    let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
    try {
      context = await chromium.launchPersistentContext(profile, {
        channel: "chromium", headless: true, viewport: { width: 1600, height: 900 }, hasTouch: style === "compact",
        args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension],
      });
      const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
      const options = await waitForInstalledOptions(context, worker);
      const bottomRow = style === "compact" ? 2 : 1;
      await worker.evaluate(({ origin, teamId, channelId, style, bottomRow }) => chrome.storage.local.set({
        "mattermostDeck.serverUrl.v1": origin, "mattermostDeck.language.v1": "en",
        "mattermostDeck.theme.v1": "light", "mattermostDeck.postDisplayStyle.v1": style,
        "mattermostDeck.drawerOpen.v1": 1, "mattermostDeck.pollingIntervalSeconds.v1": 3600,
        "mattermostDeck.railWidth.v1": 832, "mattermostDeck.preferredRailWidth.v1": "832",
        "mattermostDeck.layoutMode.v1": "twoRows", "mattermostDeck.autoFitPaneWidths.v1": true,
        "mattermostDeck.layout.v1": [
          { id: "span", type: "channelWatch", teamId, channelId, customTitle: "Release", row: 0, width: 288 },
          { id: "mention", type: "mentions", customTitle: "Mentions with a deliberately long title", row: 0, width: 240 },
          { id: "saved", type: "saved", customTitle: "Saved messages", row: 0, width: 320 },
          ...(bottomRow === 2 ? [{ id: "middle", type: "favorites", customTitle: "Favorites", row: 1, width: 270 }] : []),
          { id: "search", type: "search", teamId, query: "release", customTitle: "Search", row: bottomRow, width: 265 },
        ],
      }), { origin, teamId: team.id, channelId: channel.id, style, bottomRow });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.goto(origin + "/testteam/channels/town-square");
      await options.close();
      await page.bringToFront();

      const status = (selector?: string, action?: "point" | "focus" | "mark") => worker.evaluate(async ({ origin, selector, action }) => {
        const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
        if (tab?.id === undefined) return null;
        const [{ result }] = await chrome.scripting.executeScript({
          target: { tabId: tab.id }, args: [selector ?? "", action ?? ""],
          func: (selector, action) => {
            const host = document.querySelector<HTMLElement>("#mattermost-deck-root");
            const root = host && chrome.dom.openOrClosedShadowRoot(host);
            const grid = root?.querySelector<HTMLElement>(".deck-columns");
            if (!root || !grid) return null;
            const rows = [...grid.querySelectorAll(".deck-column-row")];
            const chosen = selector ? root.querySelector<HTMLElement>(selector) : null;
            if (chosen && action === "mark") chosen.dataset.spanProof = "stable";
            if (chosen && action === "focus") chosen.focus({ preventScroll: true });
            // Layout state commits before the pane's FLIP animation finishes.
            // Do not scroll to its old position or resolve a hit while it is moving.
            const movingPane = !!chosen?.closest<HTMLElement>(".deck-pane-frame")?.style.transform;
            if (chosen && action === "point" && !movingPane) {
              chosen.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
            }
            const box = chosen?.getBoundingClientRect();
            const hit = box && root.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
            const panes = Object.fromEntries([...grid.querySelectorAll<HTMLElement>(".deck-pane-frame")].map(frame => {
              const rect = frame.getBoundingClientRect(), row = frame.closest(".deck-column-row");
              return [frame.dataset.paneId!, { row: row ? rows.indexOf(row) : null, top: rect.top, bottom: rect.bottom,
                left: rect.left, right: rect.right, width: Math.round(rect.width),
                marked: frame.dataset.spanProof === "stable", resize: !!frame.querySelector(".deck-column-resize"),
                full: frame.hasAttribute("data-pane-full-height"), indicator: !!frame.querySelector("[data-pane-full-height-indicator]"),
                description: frame.querySelector("[data-pane-settings-toggle]")?.getAttribute("aria-description") }];
            }));
            const controls = [...grid.querySelectorAll<HTMLElement>(".deck-pane-order-full-height")].map(button => {
              const {x,y,right} = button.getBoundingClientRect();
              const pane = button.parentElement!;
              const bounds = pane.getBoundingClientRect();
              const heading = pane.querySelector(".deck-column-heading")!.getBoundingClientRect();
              const grip = pane.querySelector<HTMLElement>(".deck-pane-order-grip")!;
              const title = pane.querySelector<HTMLElement>(".deck-title-with-icon > span:last-child");
              const icon = [...button.querySelectorAll("svg")].filter(svg => svg.getClientRects().length);
              const label = pane.querySelector(".deck-pane-order-handle")!.getBoundingClientRect();
              const style = getComputedStyle(button);
              const canvas = document.createElement("canvas").getContext("2d")!;
              canvas.fillStyle = style.getPropertyValue("--deck-button-bg").trim();
              const expectedAccent = canvas.fillStyle;
              canvas.fillStyle = style.backgroundColor;
              const accentFill = expectedAccent === canvas.fillStyle;
              canvas.fillStyle = style.borderTopColor;
              return { topInset: y - bounds.top, rightInset: bounds.right - right,
                id: pane.dataset.paneId, width: bounds.width, actionWidth: right - x,
                headerGrabbable: root.elementFromPoint(heading.left + 5, heading.top + 10) === grip,
                titleFits: !!title && title.clientWidth > 0 && title.scrollWidth <= title.clientWidth + 1,
                name: button.getAttribute("aria-label"), textVisible: !!button.querySelector("span")?.getClientRects().length,
                icons: icon.map(svg => svg.querySelector("path")?.getAttribute("d")),
                tooltip: button.dataset.deckTooltip,
                clearOfTitle: heading.right <= x + 1,
                gripCentered: Math.abs((bounds.left + bounds.right) / 2 - (label.left + label.right) / 2) < 1,
                active: button.hasAttribute("data-pane-order-full-height-active"), accentFill, accentEdge: expectedAccent === canvas.fillStyle,
                hint: button.getAttribute("aria-description") };
            });
            const content = grid.closest(".deck-scroll-wrap")!.getBoundingClientRect();
            const points = [
              ...(panes.mention && panes.search ? [{x: (panes.mention.right + panes.search.left) / 2, y: panes.search.top + 25}] : []),
              {x: content.left + 2, y: content.top + 2},
              {x: content.right - 2, y: content.top + 2},
            ];
            const interiorBlank = points.find(({x,y}) => x > content.left && x < content.right && y > content.top && y < content.bottom &&
              root.elementFromPoint(x,y)?.matches(".deck-scroll-wrap,.deck-columns,.deck-spanning-rows,.deck-column-row,.deck-row-scroll,.deck-full-height-slot"));
            const swapHint = root.querySelector(".deck-pane-full-height-swap-hint");
            const swapVacancy = root.querySelector(".deck-pane-full-height-swap-vacancy");
            const swapVisual = swapHint && swapVacancy ? (() => {
              const rect = swapHint.getBoundingClientRect();
              const target = swapHint.parentElement!.getBoundingClientRect();
              const label = swapHint.querySelector("span")!.getBoundingClientRect();
              const vacancy = swapVacancy.getBoundingClientRect();
              const slot = swapVacancy.parentElement!.getBoundingClientRect();
              const style = getComputedStyle(swapHint);
              const ctx = document.createElement("canvas").getContext("2d")!;
              ctx.fillStyle = style.backgroundColor;
              ctx.fillRect(0, 0, 1, 1);
              const alpha = ctx.getImageData(0, 0, 1, 1).data[3];
              const atCenter = root.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
              const centerDistance = (a: DOMRect, b: DOMRect) =>
                Math.hypot((a.left + a.right - b.left - b.right) / 2, (a.top + a.bottom - b.top - b.bottom) / 2);
              return {
                fillsTarget: Math.abs(rect.width - target.width) < 6 && Math.abs(rect.height - target.height) < 6,
                tinted: alpha >= 200 && alpha < 255, strongBorder: style.borderTopWidth === "2px" && style.borderTopStyle === "solid",
                centeredLabel: centerDistance(label, rect) < 1, centeredVacancy: centerDistance(vacancy, slot) < 1,
                transparentToPointer: style.pointerEvents === "none" && !swapHint.contains(atCenter),
              };
            })() : null;
            return { panes, controls, interiorBlank, tip: root.querySelector('[role="tooltip"]')?.textContent,
              split: grid.classList.contains("deck-columns--full-height"), auto: grid.hasAttribute("data-auto-pane-widths"),
              reorder: grid.hasAttribute("data-pane-reordering"), rowCount: rows.length,
              active: chosen && root.activeElement === chosen,
              dropHint: root.querySelector(".deck-full-height-drop-hint")?.textContent ?? null,
              swapHint: swapHint?.textContent ?? null, swapVisual,
              swapTarget: root.querySelector("[data-pane-full-height-swap-target]")?.getAttribute("data-pane-id") ?? null,
              swapVacancy: swapVacancy?.querySelector("strong")?.textContent ?? null,
              swapVacancyHint: swapVacancy?.querySelector("span")?.textContent ?? null,
              point: !movingPane && chosen && box?.width && box.height && hit && chosen.contains(hit) ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : null };
          },
        });
        return result ?? null;
      }, { origin, selector, action });
      const pane = (id: string) => '[data-pane-id="' + id + '"]';
      const click = async (selector: string) => {
        let point: {x: number; y: number} | null = null;
        await expect.poll(async () => {
          const first = (await status(selector, "point"))?.point;
          const verified = (await status(selector))?.point;
          point = first && verified && Math.hypot(first.x - verified.x, first.y - verified.y) < 1 ? verified : null;
          return point;
        }, { message: "Visible pointer target: " + selector }).not.toBeNull();
        if (!point) throw Error("No click point for " + selector);
        const xy = point as {x: number; y: number};
        await page.mouse.click(xy.x, xy.y);
      };
      await expect.poll(status, {timeout: 12_000}).toMatchObject({ split: false, auto: true, rowCount: bottomRow + 1,
        panes: { span: { row: 0, resize: true }, mention: { row: 0, resize: true }, saved: { row: 0, resize: false }, search: { row: bottomRow } } });
      await status(pane("span"), "mark");
      await click(pane("span") + " [data-pane-settings-toggle]");
      await click("[data-pane-full-height-toggle]");
      await expect.poll(status).toMatchObject({ split:true, panes: {
        span:{ row:null, full:true, marked:true, resize:true, indicator:false,
          description:expect.stringContaining("Use full height") },
        mention:{ row:0, resize:true }, saved:{ row:0, resize:false }, search:{ row:bottomRow, resize:false } } });
      const fitted = (await status())!.panes;
      expect(fitted.span.width).toBe(fitted.mention.width);
      expect(fitted.mention.width).toBe(fitted.saved.width);
      expect(fitted.search.width).toBeGreaterThan(fitted.span.width);
      expect(Math.abs(fitted.search.right - fitted.saved.right)).toBeLessThan(1);
      expect(fitted.span.right).toBeLessThan(fitted.mention.left);
      expect(Math.abs(fitted.span.top - fitted.mention.top)).toBeLessThanOrEqual(1);
      expect(Math.abs(fitted.span.bottom - fitted.search.bottom)).toBeLessThanOrEqual(1);
      await page.screenshot({ path: testInfo.outputPath(style + "-layout.png") });

      await click(pane("span") + " [data-pane-settings-toggle]");
      const settingsButton = "[data-pane-full-height-toggle]";
      await expect.poll(async () => (await status(settingsButton, "point"))?.point).not.toBeNull();
      await page.screenshot({ path: testInfo.outputPath(style + "-settings.png") });
      await click(".deck-pane-reorder-entry");
      await expect.poll(status).toMatchObject({ reorder:true, split:true });
      const snapshot = (await status())!;
      expect(snapshot.controls.length).toBeGreaterThan(1);
      for (const button of snapshot.controls) {
        expect(button).toMatchObject({ topInset: 10, rightInset: 10, clearOfTitle: true, gripCentered: true,
          accentEdge: true, hint: expect.stringContaining("far-left") });
        expect(button.accentFill).toBe(button.active);
      }
      expect(snapshot.controls.filter(button => button.active)).toHaveLength(1);
      // Actual fitted width, not the saved 320px: the title keeps the space
      // formerly occupied by the long action. A wider pane keeps its label.
      const compactSwap = snapshot.controls.find(button => button.id === "saved")!;
      expect(compactSwap.width).toBeLessThanOrEqual(280);
      expect(compactSwap).toMatchObject({ name: "Swap with full-height pane", textVisible: false,
        titleFits: true, headerGrabbable: true, tooltip: compactSwap.hint, active: false });
      expect(compactSwap.actionWidth).toBeLessThanOrEqual(36);
      expect(compactSwap.icons).toHaveLength(1);
      expect(snapshot.controls.find(button => button.id === "span")).toMatchObject({
        name: "Return to original row", textVisible: false, active: true });
      const mentionHeight = pane("mention") + " [data-pane-order-full-height]";
      if (style === "mattermost") {
        const at = (await status(mentionHeight,"point"))!.point!;
        await page.mouse.move(at.x, at.y);
        await expect.poll(status).toMatchObject({tip: expect.stringContaining("far-left full-height column")});
      }
      await page.screenshot({ path: testInfo.outputPath(style + "-reorder.png") });
      const beforeDraftReads = postReads;
      await status(mentionHeight, "focus");
      await page.keyboard.press("Space");
      await expect.poll(status).toMatchObject({ reorder:true, split:true,
        panes:{span:{row:0, marked:true, full:false},mention:{row:null, full:true}} });
      const compactReturn = (await status())!.controls.find(button => button.id === "mention")!;
      expect(compactReturn).toMatchObject({ name: "Return to original row", textVisible: false,
        tooltip: compactReturn.hint, active: true, accentFill: true });
      expect(compactReturn.icons).toHaveLength(1);
      expect(compactReturn.icons).not.toEqual(compactSwap.icons);
      if (style === "compact") {
        const blank = (await status())!.interiorBlank;
        expect(blank).toBeDefined();
        await page.touchscreen.tap(blank!.x, blank!.y);
      } else {
        await page.mouse.click(20, 220);
      }
      await expect.poll(status).toMatchObject({ reorder:false, panes:{mention:{row:null, full:true}} });

      await click(pane("mention") + " [data-pane-settings-toggle]");
      await click(".deck-pane-reorder-entry");
      await click(pane("span") + " [data-pane-order-full-height]");
      await expect.poll(status).toMatchObject({reorder:true,panes:{span:{row:null,full:true}}});
      await page.keyboard.press("Escape");
      await expect.poll(status).toMatchObject({reorder:false,panes:{mention:{row:null,full:true}}});

      await click(pane("mention") + " [data-pane-settings-toggle]");
      await click(".deck-pane-reorder-entry");
      await click(pane("span") + " [data-pane-order-full-height]");
      await status(pane("span") + " [data-pane-order-grip]", "focus");
      await page.keyboard.press("Enter");
      await expect.poll(status).toMatchObject({ reorder:false, panes:{span:{row:null, marked:true, full:true},mention:{row:0}} });

      await click(pane("span") + " [data-pane-settings-toggle]");
      await click(".deck-pane-reorder-entry");
      const grip = pane("span") + " [data-pane-order-grip]";
      let originPoint: { x: number; y: number } | null = null;
      await expect.poll(async () => {
        originPoint = (await status(grip, "point"))?.point ?? null;
        return originPoint;
      }).not.toBeNull();
      const source = originPoint as unknown as { x: number; y: number };
      const bounds = (await status())!.panes.search;
      const target = { x: bounds.left + Math.min(bounds.width / 3, 70), y: (bounds.top + bounds.bottom) / 2 };
      const touch = style === "compact" ? await context.newCDPSession(page) : null;
      type Point = { x: number; y: number };
      const start = async (point: Point) => {
        if (touch) await touch.send("Input.dispatchTouchEvent", {type:"touchStart",touchPoints:[point]});
        else { await page.mouse.move(point.x, point.y); await page.mouse.down(); }
      };
      const move = async (point: Point) => {
        if (touch) await touch.send("Input.dispatchTouchEvent", {type:"touchMove",touchPoints:[point]});
        else await page.mouse.move(point.x, point.y, {steps:5});
      };
      const end = async () => {
        if (touch) await touch.send("Input.dispatchTouchEvent", {type:"touchEnd",touchPoints:[]});
        else await page.mouse.up();
      };
      const expectedSwapVisual = {
        fillsTarget: true, tinted: true, strongBorder: true,
        centeredLabel: true, centeredVacancy: true, transparentToPointer: true,
      };
      try {
        const ordinary = (await status(pane("search") + " [data-pane-order-grip]", "point"))!.point!;
        expect(ordinary).not.toBeNull();
        await start(ordinary);
        await move(source);
        await expect.poll(status).toMatchObject({ swapHint:"Drop here to swap panes.", swapTarget:"span", swapVacancy:"Release",
          swapVacancyHint:"Current full-height pane moves here", swapVisual: expectedSwapVisual,
          panes:{span:{row:null,full:true,marked:true},search:{row:bottomRow,full:false}} });
        await page.screenshot({ path: testInfo.outputPath(style + "-swap-preview-reorder.png") });
        await move({x:20,y:240});
        await expect.poll(status).toMatchObject({ swapHint:null, swapTarget:null, swapVacancy:null, swapVacancyHint:null, swapVisual:null });
        await end();
        await expect.poll(status).toMatchObject({ reorder:true, panes:{span:{row:null,full:true},search:{row:bottomRow,full:false}} });

        await start(ordinary);
        await move(source);
        await expect.poll(status).toMatchObject({ swapTarget:"span" });
        await end();
        await expect.poll(status).toMatchObject({ reorder:true, split:true, swapHint:null, swapTarget:null, swapVacancy:null,
          panes:{span:{row:bottomRow,full:false,marked:true},search:{row:null,full:true}} });
        await page.keyboard.press("Escape");
        await expect.poll(status).toMatchObject({ reorder:false, panes:{span:{row:null,full:true,marked:true},search:{row:bottomRow,full:false}} });
        await click(pane("span") + " [data-pane-settings-toggle]");
        await click(".deck-pane-reorder-entry");

        // A valid hover is only a preview. Leaving the right-hand rows before
        // release must not use the old destination or alter the draft.
        await start(source);
        await move(target);
        await expect.poll(status).toMatchObject({dropHint:"Drop here to return to normal height.",
          panes:{span:{row:null,full:true,marked:true}}});
        await move({ x: 20, y: 240 });
        await expect.poll(status).toMatchObject({dropHint:null,panes:{span:{row:null,full:true}}});
        await end();
        await expect.poll(status).toMatchObject({reorder:true,panes:{span:{row:null,full:true}}});

        await start(source);
        await move(target);
        await expect.poll(status).toMatchObject({dropHint:"Drop here to return to normal height."});
        await end();
        await expect.poll(status).toMatchObject({reorder:true,split:false,dropHint:null,
          panes:{span:{row:bottomRow,full:false,marked:true}}});
      } finally {
        await touch?.detach();
      }
      await page.keyboard.press("Escape");
      await expect.poll(status).toMatchObject({reorder:false,split:true,panes:{span:{row:null,full:true,marked:true}}});

      // Keyboard users can return to the original row from the same grip.
      await click(pane("span") + " [data-pane-settings-toggle]");
      await click(".deck-pane-reorder-entry");
      await status(grip,"focus");
      await page.keyboard.press("ArrowRight");
      await expect.poll(status).toMatchObject({reorder:true,split:false,panes:{span:{row:0,full:false,marked:true}}});
      const compactSet = (await status())!.controls.find(button => button.id === "saved")!;
      expect(compactSet).toMatchObject({ name: "Make full height", textVisible: false, active: false,
        tooltip: compactSet.hint });
      expect(compactSet.icons).toHaveLength(1);
      expect(compactSet.icons).not.toEqual(compactSwap.icons);
      expect(compactSet.icons).not.toEqual(compactReturn.icons);
      await page.keyboard.press("Escape");
      await expect.poll(status).toMatchObject({reorder:false,split:true,panes:{span:{row:null,full:true,marked:true}}});

      // A normal title drag uses the same preview and exact row slot but
      // commits directly on drop, without entering the draft reorder mode.
      const directSwap = async (id: string, tallId: string, cancelled = false) => {
        const selector = pane(id) + " [data-pane-reorder-trigger]";
        await expect.poll(async () => (await status(selector, "point"))?.point).not.toBeNull();
        const box = (await status())!.panes[tallId];
        const at = (await status(selector))!.point!;
        expect(at).not.toBeNull();
        await page.mouse.move(at.x, at.y);
        await page.mouse.down();
        await page.mouse.move((box.left + box.right) / 2, (box.top + box.bottom) / 2, { steps: 8 });
        await expect.poll(status).toMatchObject({ reorder: false, swapTarget: tallId,
          swapHint: "Drop here to swap panes.", swapVacancyHint:"Current full-height pane moves here", swapVisual: expectedSwapVisual,
          panes: { [tallId]: { full: true }, [id]: { full: false } } });
        if (cancelled) {
          await page.screenshot({ path: testInfo.outputPath(style + "-swap-preview-direct.png") });
          await page.keyboard.press("Escape");
          await expect.poll(status).toMatchObject({ swapHint:null, swapTarget:null, swapVacancy:null, swapVacancyHint:null, swapVisual:null });
        }
        await page.mouse.up();
      };
      await directSwap("search", "span", true);
      await expect.poll(status).toMatchObject({ reorder: false, swapHint: null, panes: {
        span: { full: true, marked: true }, search: { row: bottomRow, full: false },
      } });
      await directSwap("search", "span");
      await expect.poll(status).toMatchObject({ reorder: false, swapHint: null, split: true, panes: {
        span: { row: bottomRow, full: false, marked: true }, search: { row: null, full: true },
      } });
      const persistedSwap = () => worker.evaluate(async () => {
        const raw = (await chrome.storage.local.get("mattermostDeck.layout.v1"))["mattermostDeck.layout.v1"];
        return typeof raw === "string" ? JSON.parse(raw) : raw;
      });
      await expect.poll(persistedSwap).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: "search", fullHeight: true }), expect.objectContaining({ id: "span", row: bottomRow }),
      ]));
      await directSwap("span", "search");
      await expect.poll(status).toMatchObject({ reorder: false, swapHint: null, panes: {
        span: { row: null, full: true, marked: true }, search: { row: bottomRow, full: false },
      } });

      await click(pane("span") + " [data-pane-settings-toggle]");
      await click(".deck-pane-reorder-entry");
      await click(pane("search") + " [data-pane-order-full-height]");
      await status(pane("search") + " [data-pane-order-grip]", "focus");
      await page.keyboard.press("Space");
      // Swapping back into full height remembers the pane's now-current bottom row.
      await expect.poll(status).toMatchObject({ reorder:false, panes:{span:{row:bottomRow, marked:true},search:{row:null, full:true}} });
      expect(postReads).toBe(beforeDraftReads);
      await page.reload();
      await expect.poll(status).toMatchObject({ split:true, panes:{search:{row:null,full:true,resize:true}} });

      await page.setViewportSize({width:690,height:840});
      await expect.poll(status).toMatchObject({ split:true, panes:{search:{row:null,full:true}} });
      await page.setViewportSize({width:1600,height:900});
      await expect.poll(status).toMatchObject({ split:true, panes:{search:{row:null,full:true}} });
      await click(pane("search") + " [data-pane-settings-toggle]");
      await click("[data-pane-full-height-toggle]");
      await expect.poll(status).toMatchObject({ split:false, panes:{search:{row:bottomRow,full:false},span:{row:bottomRow}} });
      expect(errors).toEqual([]);
    } finally {
      await context?.close();
      await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
      if (path.dirname(path.resolve(profile)) === tmp && path.basename(profile).startsWith("deck-full-height-")) {
        await fs.rm(profile, { recursive: true, force: true });
      }
    }
  });
}
