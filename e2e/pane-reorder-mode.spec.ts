import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

test("pane reordering supports both launchers, drag and outside-click confirmation", async ({}, info) => {
  const user = { id: "u".repeat(26), username: "qauser", notify_props: {} };
  const partner = { id: "p".repeat(26), username: "partner" };
  const team = { id: "t".repeat(26), name: "deckqa", display_name: "Deck QA" };
  const channel = { id: "a".repeat(26), name: "town-square", display_name: "Town Square", team_id: team.id, type: "O" };
  const dm = { id: "d".repeat(26), name: [user.id, partner.id].sort().join("__"), display_name: "Partner", type: "D", team_id: "" };
  const start = [
    { id: "mentions", type: "mentions", width: 200, row: 0 },
    { id: "channel", type: "channelWatch", teamId: team.id, channelId: channel.id, width: 200, row: 0 },
    { id: "favorites", type: "favorites", width: 200, row: 0 },
    { id: "search", type: "search", teamId: team.id, query: "release scheduling", width: 200, row: 1 },
    { id: "diagnostics", type: "diagnostics", width: 200, row: 1 },
  ];
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (!url.pathname.startsWith("/api/v4/")) {
      res.setHeader("Content-Type", "text/html;charset=utf-8");
      res.end('<!doctype html><body class="app__body"><main id="root" class="app__content">Synthetic Deck test</main><button id="host-action" style="position:fixed;top:24px;left:16px" onclick="this.dataset.clicked=\'true\'">Host action</button>');
      return;
    }
    const p = url.pathname.slice(7);
    let result: unknown = [];
    if (p === "/system/ping") result = { status: "OK" };
    else if (p === "/users/me") result = user;
    else if (p === "/users/ids") result = [user, partner];
    else if (p === "/users/me/teams") result = [team];
    else if (p === "/users/me/channels") result = [dm];
    else if (p === "/channels/stats/member_count") result = { [channel.id]: 3 };
    else if (p === "/channels/" + channel.id || p.includes("/channels/name/")) result = channel;
    else if (p === "/channels/" + dm.id) result = dm;
    else if (p === "/channels/ids" || p.endsWith("/channels")) result = [channel];
    else if (p.includes("/posts")) result = { order: [], posts: {} };
    else if (p.includes("/threads")) result = { total: 0, threads: [] };
    else if (p.startsWith("/config/client")) result = { CollapsedThreads: "disabled" };
    else if (p.endsWith("/members/" + user.id)) result = { user_id: user.id, channel_id: channel.id, last_viewed_at: 0 };
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(result));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), "deck-reorder-mode-"));
  const ext = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
  const context = await chromium.launchPersistentContext(profile, {
    channel: "chromium", headless: true, hasTouch: true, viewport: { width: 1730, height: 980 },
    args: ["--disable-extensions-except=" + ext, "--load-extension=" + ext],
  });
  try {
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    await (await waitForInstalledOptions(context, worker)).close();
    await worker.evaluate(({ origin, start }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": origin, "mattermostDeck.language.v1": "en", "mattermostDeck.theme.v1": "mm-denim",
      "mattermostDeck.drawerOpen.v1": 1, "mattermostDeck.railWidth.v1": 1180, "mattermostDeck.layoutMode.v1": "twoRows",
      "mattermostDeck.layout.v1": start, "mattermostDeck.pollingIntervalSeconds.v1": 3600,
    }), { origin, start });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(origin + "/deckqa/channels/town-square");

    const inspect = (selector = "") => worker.evaluate(async ({ origin, selector }) => {
      const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin + "/deckqa/"));
      if (!tab?.id) return null;
      const [script] = await chrome.scripting.executeScript({
        target: { tabId: tab.id }, args: [selector], func: selector => {
          const host = document.getElementById("mattermost-deck-root");
          const root = host && chrome.dom.openOrClosedShadowRoot(host);
          const rail = root?.querySelector(".deck-shell");
          const top = root?.querySelector(".deck-topbar");
          if (!root || !rail || !top) return null;
          const rows = [...root.querySelectorAll(".deck-row-scroll")].map(row =>
            [...row.querySelectorAll<HTMLElement>(":scope > .deck-pane-frame")].map(frame => frame.dataset.paneId));
          const element = selector ? root.querySelector(selector) : null;
          const box = element?.getBoundingClientRect();
          const grip = element?.matches("[data-pane-order-grip]") ? element : null;
          const reorderSection = element?.matches('[data-pane-control="reorder"]') ? element.parentElement : null;
          const management = reorderSection?.closest('[data-pane-settings-section="management"]');
          const removeFooter = management?.nextElementSibling;
          const coveredCorners = grip && box
            ? [0.08, 0.92].flatMap(x => [0.08, 0.92].map(y => {
                const target = root.elementFromPoint(box.x + box.width * x, box.y + box.height * y);
                return grip.contains(target) || (x === 0.92 && y === 0.08 &&
                  !!target?.closest("[data-pane-order-full-height]") &&
                  target.closest(".deck-pane-frame") === grip.closest(".deck-pane-frame"));
              }))
            : null;
          const canvas = document.createElement("canvas").getContext("2d")!;
          canvas.fillStyle = getComputedStyle(top).borderBottomColor;
          canvas.fillRect(0, 0, 1, 1);
          const pixel = [...canvas.getImageData(0, 0, 1, 1).data];
          const done = root.querySelector("[data-pane-order-done]");
          const cancel = root.querySelector("[data-pane-order-cancel]");
          const navButtons = done && cancel && {
            shared: done.classList.contains("deck-button") && cancel.classList.contains("deck-button"),
            neutral: cancel.classList.contains("deck-button--secondary"),
            distinct: getComputedStyle(done).backgroundColor !== getComputedStyle(cancel).backgroundColor,
            sameHeight: done.getBoundingClientRect().height === cancel.getBoundingClientRect().height,
          };
          const layoutAction = element?.matches(".deck-layout-action") && box ? (() => {
            const row = getComputedStyle(element);
            const icon = element.querySelector(":scope > svg");
            const label = element.querySelector(":scope > span");
            const iconBox = icon?.getBoundingClientRect();
            const labelBox = label?.getBoundingClientRect();
            return iconBox && labelBox ? {
              alignment: row.justifyContent, iconStart: iconBox.x - box.x, labelStart: labelBox.x - box.x,
              iconSize: iconBox.width, gap: Math.round(labelBox.x - iconBox.right),
              height: box.height, radius: row.borderRadius, rightBorder: row.borderRightWidth,
              font: row.fontSize, foreground: row.color, surface: row.backgroundColor, border: row.borderColor,
              hasChevron: !!element.querySelector(".deck-chevron"), childCount: element.children.length,
              hovered: element.matches(":hover"),
              transitioning: element.getAnimations().some(animation => animation.playState === "running"),
            } : null;
          })() : null;
          const widths = [...root.querySelectorAll(".deck-row-scroll")].map(row =>
            [...row.querySelectorAll(":scope > .deck-pane-frame")].map(frame => frame.getBoundingClientRect().width));
          const scroll = root.querySelector(".deck-scroll-wrap");
          const widthModeIcon = element?.matches("[data-pane-width-mode]") ? (() => {
            const icon = element.querySelector(":scope > .deck-view-menu-icon");
            const label = element.querySelector(":scope > span");
            return icon && label ? {
              path: icon.querySelector("path")?.getAttribute("d"),
              decorative: icon.getAttribute("aria-hidden") === "true",
              gap: label.getBoundingClientRect().left - icon.getBoundingClientRect().right,
            } : null;
          })() : null;
          const sourceGrips = [...root.querySelectorAll<HTMLButtonElement>("[data-pane-order-source]")];
          const dragGhost = root.querySelector(".deck-drag-ghost");
          return { rows, widths, navButtons,
            moveSources: sourceGrips.map(grip => ({ id: grip.closest<HTMLElement>(".deck-pane-frame")?.dataset.paneId,
              label: grip.textContent?.trim(), border: getComputedStyle(grip).borderTopStyle })),
            dragGhostText: dragGhost?.textContent,
            dragOutside: dragGhost?.classList.contains("deck-drag-ghost--outside") ?? false,
            dropSides: [...root.querySelectorAll<HTMLElement>("[data-drop-side]")]
              .map(pane => [pane.dataset.paneId, pane.dataset.dropSide]),
            vacancyBefore: root.querySelector<HTMLElement>(".deck-drop-placeholder")?.nextElementSibling?.getAttribute("data-pane-id"), layoutAction, gripCount: root.querySelectorAll("[data-pane-order-grip]").length,
            autoWidth: root.querySelector(".deck-columns")?.hasAttribute("data-auto-pane-widths"),
            resizeHandles: root.querySelectorAll(".deck-column-resize").length,
            viewsAutoIndicator: !!root.querySelector(".deck-views-wrap [data-views-auto-width] > .deck-view-menu-icon"),
            widthModeIcon,
            locks: [...root.querySelectorAll<HTMLElement>("[data-pane-width-locked]")].map(pane => pane.dataset.paneId).sort(),
            previews: [...root.querySelectorAll<HTMLElement>("[data-pane-width-preview]")].map(pane => pane.dataset.paneId),
            overflowX: scroll ? scroll.scrollWidth - scroll.clientWidth : 0,
            scrollLeft: scroll?.scrollLeft ?? 0,
            mode: root.querySelector(".deck-columns")?.hasAttribute("data-pane-reordering"),
            dividerMatches: getComputedStyle(rail).borderLeftColor === getComputedStyle(top).borderBottomColor,
            divider: pixel, focused: !!element && root.activeElement === element,
            exists: !!element, pressed: element?.getAttribute("aria-pressed") ?? null,
            text: element?.textContent?.trim() ?? null,
            coveredCorners, paneInert: grip?.closest(".deck-pane-frame")?.querySelector(":scope > .deck-column")?.hasAttribute("inert") ?? false,
            entryStyle: element?.matches('[data-pane-control="reorder"]') ? {
              shared: element.classList.contains("deck-channel-details-action"),
              grouped: !!management?.querySelector(".deck-pane-rename-action"),
              dividerOnButton: getComputedStyle(element).borderBlockStartWidth,
              hasChevron: !!element.querySelector(".deck-chevron"), leadingIcon: element.firstElementChild?.tagName,
              before: box && reorderSection && Math.round(box.top - reorderSection.getBoundingClientRect().top
                - parseFloat(getComputedStyle(reorderSection).borderBlockStartWidth)),
              after: box && removeFooter?.matches(".deck-pane-settings-footer")
                ? Math.round(removeFooter.getBoundingClientRect().top - box.bottom) : null,
            } : null,
            target: box && { x: box.x, y: box.y, w: box.width, h: box.height, disabled: element?.matches(":disabled") ?? false } };
        },
      });
      return script.result ?? null;
    }, { origin, selector });
    const original = [["mentions", "channel", "favorites"], ["search", "diagnostics"]];
    const reordered = [["channel", "mentions", "favorites"], ["search", "diagnostics"]];
    const title = '[data-pane-id="mentions"] [data-pane-settings-toggle]';
    const entry = '[data-pane-id="mentions"] [data-pane-control="reorder"]';
    const pane = '[data-pane-id="mentions"].deck-pane-frame';
    const grip = pane + " [data-pane-order-grip]";
    const pos = async (selector: string) => {
      await expect.poll(async () => {
        const target = (await inspect(selector))?.target;
        return target && !target.disabled ? target.w : 0;
      }, { message: selector }).toBeGreaterThan(0);
      return (await inspect(selector))!.target!;
    };
    const click = async (selector: string) => {
      const b = await pos(selector);
      await page.mouse.click(b.x + b.w / 2, b.y + b.h / 2);
    };
    const confirmWithoutReplay = async (confirm: () => Promise<void>) => {
      // Test the settled new positions, then sample every visual frame after
      // the real click. A transient replay must fail even if the final order is valid.
      await page.waitForTimeout(250);
      await worker.evaluate(async origin => {
        const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin + "/deckqa/"));
        if (tab?.id === undefined) throw new Error("Missing isolated pane fixture");
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => {
          const host = document.getElementById("mattermost-deck-root");
          const shadow = host && chrome.dom.openOrClosedShadowRoot(host);
          const frames = [...shadow?.querySelectorAll(".deck-pane-frame") ?? []];
          if (frames.length < 2) throw new Error("Missing pane frames");
          const baseline = frames.map(f => f.getBoundingClientRect());
          const start = performance.now();
          const attr = "data-fixture-reorder-confirm-motion";
          let peak = 0, samples = 0;
          document.documentElement.removeAttribute(attr);
          const sample = () => {
            for (const [i, frame] of frames.entries()) {
              const rect = frame.getBoundingClientRect();
              peak = Math.max(peak, Math.abs(rect.x - baseline[i].x), Math.abs(rect.y - baseline[i].y));
            }
            samples++;
            if (performance.now() - start < 600) requestAnimationFrame(sample);
            else document.documentElement.setAttribute(attr, JSON.stringify({ peak, samples }));
          };
          requestAnimationFrame(sample);
        } });
      }, origin);
      await confirm();
      const documentRoot = page.locator("html");
      await expect(documentRoot).toHaveAttribute("data-fixture-reorder-confirm-motion", /"samples"/);
      const evidence = JSON.parse((await documentRoot.getAttribute("data-fixture-reorder-confirm-motion"))!);
      expect(evidence.samples).toBeGreaterThan(5);
      expect(evidence.peak, "confirm must not replay pane motion").toBeLessThan(1);
    };
    const enter = async () => {
      await click(title);
      await expect.poll(() => inspect(entry)).toMatchObject({
        entryStyle: { shared: true, grouped: true, dividerOnButton: "0px", hasChevron: false, leadingIcon: "svg", before: 0, after: 5 },
      });
      await click(entry);
      await expect.poll(() => inspect(grip)).toMatchObject({
        mode: true, gripCount: 5, focused: true, coveredCorners: [true, true, true, true], paneInert: true,
      });
      const frame = await pos(pane);
      const overlay = await pos(grip);
      expect(frame.w - overlay.w).toBeLessThanOrEqual(4);
      expect(frame.h - overlay.h).toBeLessThanOrEqual(4);
    };
    await expect.poll(() => inspect(), {timeout: 15_000}).toMatchObject({ rows: original, dividerMatches: true });
    const rgb = (await inspect())!.divider;
    expect(rgb).toEqual([0, 0, 0, 0]);
    expect((await inspect())?.gripCount).toBe(0);
    const readOrder = async () => (await inspect())?.rows;
    await enter();
    const mentionsSource = [{ id: "mentions", label: "Move source", border: "solid" }];
    await expect.poll(() => inspect()).toMatchObject({ moveSources: [] });
    // Focus and tapping a handle do not select a move source.
    await click(grip);
    await expect.poll(() => inspect()).toMatchObject({ moveSources: [] });
    await page.screenshot({ path: info.outputPath("pane-move-no-source.png") });
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => inspect()).toMatchObject({ rows: reordered, moveSources: mentionsSource });
    await page.keyboard.press("Escape");
    await expect.poll(() => inspect(title)).toMatchObject({ rows: original, mode: false, focused: true, moveSources: [] });
    await enter();
    const a = await pos(grip);
    const b = await pos('[data-pane-id="channel"]');
    const hostActionBox = (await page.locator("#host-action").boundingBox())!;
    const outside = { x: hostActionBox.x + hostActionBox.width / 2, y: hostActionBox.y + hostActionBox.height / 2 };
    const destination = { x: b.x + b.w * .8, y: b.y + 20 };
    // Taking a valid preview out of Deck and releasing there must not arm a move.
    await page.mouse.move(a.x + a.w * .08, a.y + a.h * .88);
    await page.mouse.down();
    await page.mouse.move(destination.x, destination.y, { steps: 14 });
    await expect.poll(() => inspect()).toMatchObject({ moveSources: mentionsSource, dropSides: [["channel", "after"]] });
    await page.mouse.move(outside.x, outside.y);
    await expect.poll(() => inspect()).toMatchObject({ dragOutside: true, dropSides: [], vacancyBefore: "mentions" });
    await page.mouse.up();
    await expect.poll(() => inspect()).toMatchObject({ rows: original, mode: true, dropSides: [], dragOutside: false });
    // Grab the bottom-left of a pane, nowhere near the visible center handle.
    await page.mouse.move(a.x + a.w * 0.08, a.y + a.h * 0.88);
    await page.mouse.down();
    await page.mouse.move(b.x + b.w * 0.8, b.y + 20, { steps: 18 });
    await expect.poll(async () => Boolean((await inspect(".deck-drop-placeholder"))?.target?.w)).toBe(true);
    await expect.poll(async () => (await inspect())?.dragGhostText).toMatch(/^Move source: /);
    await page.mouse.move(outside.x, outside.y);
    await expect.poll(() => inspect()).toMatchObject({ dragOutside: true, dropSides: [], vacancyBefore: "mentions" });
    await page.mouse.move(destination.x, destination.y);
    await expect.poll(() => inspect()).toMatchObject({ dragOutside: false, dropSides: [["channel", "after"]] });
    await page.mouse.move(outside.x, outside.y);
    await expect.poll(() => inspect()).toMatchObject({ dragOutside: true, dropSides: [] });
    // Release immediately on re-entry, before a queued move frame is guaranteed.
    await page.mouse.move(destination.x, destination.y);
    await page.mouse.up();
    await expect.poll(() => inspect(grip)).toMatchObject({ rows: reordered, focused: true, moveSources: mentionsSource });
    await confirmWithoutReplay(() => click("[data-pane-order-done]"));
    await expect.poll(() => inspect()).toMatchObject({ rows: reordered, mode: false });
    await page.reload();
    await expect.poll(readOrder).toEqual(reordered);
    await enter();
    await page.keyboard.press("ArrowDown");
    await expect.poll(readOrder).toEqual([["channel", "favorites"], ["search", "mentions", "diagnostics"]]);
    await click("[data-pane-order-cancel]");
    await expect.poll(readOrder).toEqual(reordered);
    await enter();
    const touch = await context.newCDPSession(page);
    const source = await pos(grip);
    const before = await pos('.deck-pane-frame[data-pane-id="channel"]');
    const sx = source.x + source.w * .91, sy = source.y + source.h * .85;
    const ex = before.x + before.w * .16, ey = before.y + before.h * .25;
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: sx, y: sy }] });
    for (let step = 1; step <= 14; step++) {
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchMove", touchPoints: [{ x: sx + (ex - sx) * step / 14, y: sy + (ey - sy) * step / 14 }],
      });
    }
    await expect.poll(async () => Boolean((await inspect(".deck-drop-placeholder"))?.target?.w)).toBe(true);
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect.poll(() => inspect(grip)).toMatchObject({ rows: original, focused: true });
    await page.keyboard.press("Escape");
    await expect.poll(() => inspect(title)).toMatchObject({ rows: reordered, mode: false, gripCount: 0, focused: true });
    await touch.detach();

    const views = ".deck-views-wrap > button";
    const viewEntry = "[data-view-pane-reorder]";
    const enterFromViews = async (launcher = views) => {
      await click(launcher);
      const fitEntry = ".deck-fit-pane-widths";
      await expect.poll(async () => (await inspect(fitEntry))?.layoutAction).toBeTruthy();
      const fitStyle = (await inspect(fitEntry))?.layoutAction;
      expect(fitStyle).toMatchObject({
        alignment: "flex-start", iconSize: 16, gap: 8, hasChevron: false, childCount: 2,
      });
      expect((await inspect(viewEntry))?.layoutAction).toEqual(fitStyle);
      if (launcher === views) {
        const hover = async (selector: string) => {
          const rect = await pos(selector);
          await page.mouse.move(rect.x + rect.w / 2, rect.y + rect.h / 2);
        };
        await hover(fitEntry);
        await expect.poll(async () => {
          const state = (await inspect(fitEntry))?.layoutAction;
          return Boolean(state?.hovered && !state.transitioning && state.surface !== fitStyle!.surface);
        }).toBe(true);
        const fitHover = (await inspect(fitEntry))?.layoutAction;
        await hover(viewEntry);
        await expect.poll(async () => (await inspect(viewEntry))?.layoutAction).toEqual(fitHover);
      }
      await click(viewEntry);
      await expect.poll(() => inspect()).toMatchObject({
        mode: true, gripCount: 5, navButtons: { shared: true, neutral: true, distinct: true, sameHeight: true },
      });
    };
    await enterFromViews();
    await expect.poll(() => inspect('[data-pane-id="channel"] [data-pane-order-grip]')).toMatchObject({ focused: true });
    await page.keyboard.press("ArrowRight");
    await expect.poll(readOrder).toEqual(original);
    // A second click on a pane never ends the mode.
    await click(grip);
    await expect.poll(() => inspect()).toMatchObject({ rows: original, mode: true, moveSources: [{ id: "channel", label: "Move source", border: "solid" }] });
    await confirmWithoutReplay(() => click(".deck-topbar h1"));
    await expect.poll(() => inspect(views)).toMatchObject({ rows: original, mode: false, focused: true });
    await page.reload();
    await expect.poll(readOrder).toEqual(original);

    // Delay only the first frame callback that hands keyboard focus to the pane.
    // Network, rendering of the grips, real keyboard events and the order are not intercepted.
    await worker.evaluate(async origin => {
      const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin + "/deckqa/"));
      if (tab?.id === undefined) throw new Error("Missing isolated pane fixture");
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => {
        const original = window.requestAnimationFrame.bind(window);
        window.requestAnimationFrame = callback => original(timestamp => {
          if (callback.toString().includes("data-pane-order-grip")) {
            document.documentElement.setAttribute("data-fixture-reorder-focus-frame-delayed", "true");
            window.setTimeout(() => callback(timestamp), 1250);
            return;
          }
          callback(timestamp);
        });
      } });
    }, origin);
    await enterFromViews();
    expect((await inspect(grip))?.focused).toBe(true);
    await page.keyboard.press("ArrowRight");
    await expect.poll(readOrder).toEqual(reordered);
    const hostAction = page.locator("#host-action");
    await confirmWithoutReplay(() => hostAction.click());
    await expect.poll(() => inspect(views)).toMatchObject({ rows: reordered, mode: false, focused: true });
    expect(await hostAction.getAttribute("data-clicked")).toBeNull();
    await hostAction.click();
    await expect(hostAction).toHaveAttribute("data-clicked", "true");
    await page.reload();
    await expect.poll(readOrder).toEqual(reordered);

    // The collapsed header exposes the same Views section under More actions.
    await worker.evaluate(() => chrome.storage.local.set({ "mattermostDeck.railWidth.v1": 510 }));
    await page.reload();
    await expect.poll(() => inspect(".deck-topbar--collapsed")).toMatchObject({ target: expect.anything() });
    await expect.poll(readOrder).toEqual(reordered);
    const actions = ".deck-actions-wrap > button";
    await enterFromViews(actions);
    await click("[data-pane-order-cancel]");
    await expect.poll(() => inspect(actions)).toMatchObject({ rows: reordered, mode: false, focused: true });
    await enterFromViews(actions);
    await expect.poll(() => inspect('[data-pane-id="channel"] [data-pane-order-grip]')).toMatchObject({ focused: true });
    await page.keyboard.press("ArrowRight");
    await expect.poll(readOrder).toEqual(original);
    await confirmWithoutReplay(() => click("[data-pane-order-done]"));
    await expect.poll(() => inspect(actions)).toMatchObject({ rows: original, mode: false, focused: true });
    const auto = '[data-pane-width-mode="auto"]';
    const manual = '[data-pane-width-mode="manual"]';
    const widthActions = [".deck-fit-pane-widths", ".deck-reset-pane-widths"];
    const checkWidthMode = async (autoEnabled: boolean) => {
      const icon = { decorative: true, gap: 6, path: expect.any(String) };
      await expect.poll(() => inspect(auto)).toMatchObject({ pressed: String(autoEnabled), target: { disabled: false }, widthModeIcon: icon });
      await expect.poll(() => inspect(manual)).toMatchObject({ pressed: String(!autoEnabled), target: { disabled: false }, widthModeIcon: icon });
      expect((await inspect(auto))?.widthModeIcon?.path).not.toBe((await inspect(manual))?.widthModeIcon?.path);
      await expect.poll(() => inspect(".deck-pane-width-hint")).toMatchObject({
        text: expect.stringContaining(autoEnabled ? "restore previous widths" : "Drag a pane edge"),
      });
      for (const action of widthActions) {
        if (autoEnabled) await expect.poll(() => inspect(action)).toMatchObject({ exists: false });
        else await expect.poll(() => inspect(action)).toMatchObject({ target: { disabled: false } });
      }
      // The auto-width choice does not affect actions for the rows.
      await expect.poll(() => inspect(".deck-balance-rows")).toMatchObject({ target: { disabled: false } });
    };
    await click(actions);
    await checkWidthMode(false);
    await click(auto);
    await checkWidthMode(true);
    await expect.poll(() => inspect()).toMatchObject({ autoWidth: true, resizeHandles: 3 });
    await page.keyboard.press("Tab");
    await expect.poll(() => inspect(manual)).toMatchObject({ focused: true });
    await page.keyboard.press("Space");
    await checkWidthMode(false);
    await expect.poll(() => inspect()).toMatchObject({ autoWidth: false, resizeHandles: 5 });
    // Auto-fit keeps manual widths in storage, while each row fills its share.
    await worker.evaluate(() => chrome.storage.local.set({ "mattermostDeck.railWidth.v1": 1180 }));
    await page.reload();
    await expect.poll(() => inspect()).toMatchObject({ rows: original, autoWidth: false, resizeHandles: 5, viewsAutoIndicator: false });
    await click(views);
    await checkWidthMode(false);
    await click(auto);
    await checkWidthMode(true);
    await expect.poll(async () => {
      const state = await inspect();
      return { auto: state?.autoWidth, handles: state?.resizeHandles, widths: state?.widths };
    }).toMatchObject({ auto: true, handles: 3 });
    await expect.poll(() => inspect()).toMatchObject({ viewsAutoIndicator: true });
    const measure = async () => (await inspect())!.widths;
    const wide = await measure();
    expect(wide[0][0]).toBeGreaterThan(220);
    expect(wide[1][0]).toBeGreaterThan(wide[0][0]);
    expect(Math.max(...wide[0]) - Math.min(...wide[0])).toBeLessThan(1);
    expect(Math.max(...wide[1]) - Math.min(...wide[1])).toBeLessThan(1);

    await page.keyboard.press("Escape");
    const widthHandle = (id: string) => '[data-pane-id="' + id + '"] .deck-column-resize';
    // The handle overlaps the next pane for hit slop; its visible grip, not
    // the unpainted box midpoint, stays centered in every supported gap.
    const widthCue = (id: string) => widthHandle(id) + " > span";
    const dragLock = async (id: string, dx: number) => {
      const b = await pos(widthCue(id));
      await page.mouse.move(b.x + b.w / 2, b.y + b.h / 2);
      await page.mouse.down();
      await page.mouse.move(b.x + b.w / 2 + dx, b.y + b.h / 2, { steps: 7 });
      await expect.poll(async () => (await inspect())?.previews).toContain(id);
      await page.mouse.up();
      await expect.poll(async () => (await inspect())?.locks).toContain(id);
    };
    await dragLock("mentions", 42);
    const locked = await measure();
    expect(locked[0][0]).toBeGreaterThan(wide[0][0] + 39);
    expect(locked[0][1]).toBeLessThan(wide[0][1]);
    expect(Math.abs(locked[0][1] - locked[0][2])).toBeLessThan(1);
    expect(locked[1]).toEqual(wide[1]);
    await page.reload();
    await expect.poll(() => inspect()).toMatchObject({ autoWidth: true, locks: ["mentions"] });
    await expect.poll(measure).toEqual(locked);
    const lockedHandle = await pos(widthCue("mentions"));
    await page.mouse.dblclick(lockedHandle.x + lockedHandle.w / 2, lockedHandle.y + lockedHandle.h / 2);
    await expect.poll(() => inspect()).toMatchObject({ autoWidth: true, locks: [] });
    await expect.poll(measure).toEqual(wide);

    await dragLock("mentions", 42);
    await dragLock("channel", 22);
    await expect.poll(() => inspect()).toMatchObject({ autoWidth: true, locks: ["channel", "mentions"] });
    await click(views);
    await click(".deck-save-current-set");
    await click("#deck-save-view-name");
    await page.keyboard.type("Auto-fit test");
    await page.keyboard.press("Enter");
    await expect.poll(async () => worker.evaluate(async () => {
      const saved = (await chrome.storage.local.get("mattermostDeck.savedViews.v1"))["mattermostDeck.savedViews.v1"];
      const views = typeof saved === "string" ? JSON.parse(saved) : saved;
      return views?.find((v: { name: string }) => v.name === "Auto-fit test")?.autoFitPaneWidths;
    })).toBe(true);

    await click(views);
    await click(manual);
    await checkWidthMode(false);
    await expect.poll(measure).toEqual([[200, 200, 200], [200, 200]]);
    await click(auto);
    await expect.poll(() => inspect()).toMatchObject({ autoWidth: true, locks: [] });
    await expect.poll(measure).toEqual(wide);
    await click(".deck-saved-set-load");
    await expect.poll(() => inspect()).toMatchObject({ autoWidth: true, resizeHandles: 3, locks: ["channel", "mentions"] });
    await page.reload();
    await expect.poll(() => inspect()).toMatchObject({ autoWidth: true, resizeHandles: 3, locks: ["channel", "mentions"] });
    await click(views);
    await click(manual);
    await click(auto);
    await expect.poll(() => inspect()).toMatchObject({ autoWidth: true, locks: [] });
    await page.keyboard.press("Escape");

    await click(views);
    await click(".deck-views-wrap .deck-layout-mode > button:first-child");
    await expect.poll(() => inspect()).toMatchObject({ autoWidth: true, resizeHandles: 4 });
    await expect.poll(() => inspect(".deck-balance-rows")).toMatchObject({ exists: false });
    await expect.poll(() => inspect(".deck-reset-row-heights")).toMatchObject({ exists: false });
    await expect.poll(async () => (await measure())[0].length).toBe(5);
    await page.setViewportSize({ width: 1200, height: 980 });
    await expect.poll(() => inspect()).toMatchObject({ autoWidth: true, resizeHandles: 4 });
    await expect.poll(async () => Math.min(...(await measure())[0])).toBe(200);
    await expect.poll(async () => (await inspect())?.overflowX ?? 0).toBeGreaterThan(0);
    // Stationary pointers should still drive real autoscroll at a free edge.
    // At a detached or non-moving edge there is no reason to spin the RAF.
    await page.keyboard.press("Escape");
    await click((await inspect(".deck-topbar--collapsed"))?.target ? actions : views);
    await click("[data-view-pane-reorder]");
    await expect.poll(() => inspect()).toMatchObject({ mode: true });
    const scroller = await pos(".deck-scroll-wrap");
    const startGrip = await pos('[data-pane-id="mentions"] [data-pane-order-grip]');
    const y = startGrip.y + startGrip.h / 2;
    await page.mouse.move(startGrip.x + startGrip.w / 2, y);
    await page.mouse.down();
    // Arm the drag away from either edge. Capture the baseline before moving
    // into the right edge: a stepped path may already have reached the end
    // before the first asynchronous inspection runs.
    await page.mouse.move(scroller.x + scroller.w / 2, y);
    const beforeHold = (await inspect())!;
    expect(beforeHold.overflowX - beforeHold.scrollLeft).toBeGreaterThan(20);
    await page.mouse.move(scroller.x + scroller.w - 14, y);
    await expect.poll(async () => (await inspect())?.scrollLeft ?? 0).toBeGreaterThan(beforeHold.scrollLeft + 5);
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await expect.poll(() => inspect()).toMatchObject({ mode: false });
    expect(errors).toEqual([]);
  } finally {
    await context.close();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await fs.rm(profile, { recursive: true, force: true }).catch(() => {});
  }
});
