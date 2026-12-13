import { chromium, expect, test, type Page } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

test("Deck survives browser window changes, physical scrolling, clicks and drag resizing", async ({}, info) => {
  test.setTimeout(120_000);
  const user = { id: "u".repeat(26), username: "tester" };
  const team = { id: "t".repeat(26), name: "testteam", display_name: "Deck test" };
  const channels = ["one", "two", "three"].map((name, i) => ({ name, display_name: name, id: String(i + 1).repeat(26), team_id: team.id, type: "O" }));
  const now = Date.now() - 100_000;
  const posts = (channelId: string) => Array.from({ length: 65 }, (_, i) => ({
    id: channelId.slice(0, 1) + String(i).padStart(25, "0"), channel_id: channelId, user_id: user.id,
    message: `Browser-window verification post ${i}.\nSecond line.\nThird line.`, create_at: now - i * 4 * 60_000,
  }));
  const server = createServer((req, res) => {
    const pathname = new URL(req.url ?? "/", "http://localhost").pathname;
    if (!pathname.startsWith("/api/v4/")) {
      res.setHeader("Content-Type", "text/html");
      res.end(`<!doctype html><html lang="en"><head><style>body{margin:0}.announcement-bar{position:relative;display:flex;width:100vw;align-items:center;justify-content:center;height:40px}.announcement-bar__close{position:absolute;right:0}</style></head>
        <body class="app__body"><main id="root" class="channel-view app__content"><div class="announcement-bar">
        Native Mattermost notice <button class="announcement-bar__close" onclick="this.parentElement.remove()">Close native notice</button>
        </div>Window QA</main></body></html>`);
      return;
    }
    let data: unknown = [];
    if (pathname.endsWith("/users/me")) data = user;
    else if (pathname.endsWith("/users/ids")) data = [user];
    else if (pathname.endsWith("/users/me/teams")) data = [team];
    else if (pathname.endsWith("/system/ping")) data = { status: "OK" };
    else if (pathname.endsWith("/channels/members")) data = channels.map(channel => ({ channel_id: channel.id, user_id: user.id, last_viewed_at: now }));
    else if (/\/channels\/[^/]+\/posts$/.test(pathname)) {
      const rows = posts(pathname.split("/").at(-2)!);
      data = { order: rows.map(post => post.id), posts: Object.fromEntries(rows.map(post => [post.id, post])) };
    } else if (pathname.endsWith("/channels") || pathname.endsWith("/channels/ids")) data = channels;
    else if (pathname.includes("/channels/name/")) data = channels.find(channel => pathname.endsWith(channel.name));
    else if (/\/channels\/[^/]+$/.test(pathname)) data = channels.find(channel => pathname.endsWith(channel.id));
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(data));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const pageUrl = base + "/testteam/channels/one";
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), "deck-window-check-"));
  const ext = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
  let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
  const errors: string[] = [];
  try {
    context = await chromium.launchPersistentContext(profile, {
      channel: "chromium", headless: true, viewport: null,
      args: ["--window-size=1600,920", "--disable-extensions-except=" + ext, "--load-extension=" + ext],
    });
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    const settings = await waitForInstalledOptions(context, worker);
    await worker.evaluate(({ base, team, channels }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": base, "mattermostDeck.language.v1": "en",
      "mattermostDeck.postDisplayStyle.v1": "mattermost", "mattermostDeck.reversedPostOrder.v1": "true",
      "mattermostDeck.pollingIntervalSeconds.v1": "300", "mattermostDeck.drawerOpen.v1": 1,
      "mattermostDeck.preferredRailWidth.v1": "620", "mattermostDeck.postClickAction.v1": "ask",
      "mattermostDeck.layout.v1": channels.map((channel, i) => ({ id: "pane" + i, type: "channelWatch", teamId: team.id, channelId: channel.id, width: 320 })),
    }), { base, team, channels });
    const page = await context.newPage();
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(pageUrl);
    await settings.close();
    await page.bringToFront();
    const cdp = await context.newCDPSession(page);
    const { windowId } = await cdp.send("Browser.getWindowForTarget");
    const read = (tab: Page, selector = "") => worker.evaluate(async ({ url, selector }) => {
      const tab = (await chrome.tabs.query({})).find(tab => tab.url === url);
      if (tab?.id == null) return null;
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id }, args: [selector], func: (selector: string) => {
          const host = document.getElementById("mattermost-deck-root");
          const root = host && chrome.dom.openOrClosedShadowRoot(host);
          const pane = root?.querySelector<HTMLElement>('[data-pane-id="pane0"]');
          const list = pane?.querySelector<HTMLElement>(".deck-list-viewport");
          if (!pane || !list || !root) return null;
          const hit = (node: HTMLElement) => {
            // The touch target overlaps the neighboring pane; test its
            // rendered cue, not the center of the larger invisible region.
            const cue = node.matches(".deck-column-resize") ? node.querySelector(":scope > span") : null;
            const rect = (cue ?? node).getBoundingClientRect();
            const x = rect.left + rect.width / 2;
            const y = rect.top + rect.height / 2;
            return rect.width && rect.height && node.contains(root.elementFromPoint(x, y)) ? { x, y } : undefined;
          };
          const point = selector ? [...root.querySelectorAll<HTMLElement>(selector)].map(hit).find(Boolean) : undefined;
          const box = list.getBoundingClientRect();
          const rail = root.querySelector(".deck-resizer");
          const gripRect = rail?.firstElementChild?.getBoundingClientRect();
          const hostEdge = host?.getBoundingClientRect().left ?? 0;
          const nativeEdge = document.querySelector("#root")?.getBoundingClientRect().right ?? 0;
          const gripY = gripRect ? gripRect.top + gripRect.height / 2 : 0;
          const hitsRail = (x: number, y: number) =>
            document.elementFromPoint(x, y) === host && root.elementFromPoint(x, y) === rail;
          const split = gripRect && {
            x: hostEdge, y: gripY,
            gripOffset: Math.abs(gripRect.left + gripRect.width / 2 - hostEdge),
            nativeOffset: Math.abs(nativeEdge - hostEdge),
            hostNearGrip: hitsRail(hostEdge - 4, gripY),
            onSeam: hitsRail(hostEdge, gripY),
            deckNearGrip: hitsRail(hostEdge + 4, gripY),
            nativeEdgeOutside: hitsRail(hostEdge - 9, gripY),
            nativeTop: hitsRail(hostEdge - 4, 28),
            nativeBottom: hitsRail(hostEdge - 4, window.innerHeight - 20),
            deckTop: hitsRail(hostEdge + 4, 28),
            hasKeyboardFocus: root.activeElement === rail,
          };
          const dialog = root.querySelector(".deck-post-open-dialog[open]");
          const shellRect = root.querySelector(".deck-shell")?.getBoundingClientRect();
          const dialogRect = dialog?.getBoundingClientRect();
          const backdrop = dialog && getComputedStyle(dialog, "::backdrop").clipPath;
          const dialogPlacement = shellRect && dialogRect && backdrop ? {
            centered: Math.abs((dialogRect.left + dialogRect.right) - (shellRect.left + shellRect.right)) < 2 &&
              Math.abs((dialogRect.top + dialogRect.bottom) - (shellRect.top + shellRect.bottom)) < 2,
            inside: dialogRect.left >= shellRect.left + 11 && dialogRect.right <= shellRect.right - 11,
            offWindowCenter: Math.abs(dialogRect.left + dialogRect.right - window.innerWidth) > 40,
            scopedBackdrop: backdrop.startsWith("inset(") && backdrop !== "inset(50%)",
            cancelFocused: root.activeElement === dialog?.querySelector("button:first-child"),
          } : null;
          return { panes: root.querySelectorAll("[data-pane-id]").length,
            rail: Number(rail?.getAttribute("aria-valuenow")), paneWidth: Math.round(pane.getBoundingClientRect().width),
            viewport: { x: box.x + 60, y: box.y + Math.min(200, box.height / 2), top: list.scrollTop },
            horizontal: Math.max(0, ...[...root.querySelectorAll(".deck-scroll-wrap, .deck-row-scroll")].map(node => node.scrollLeft)),
            postCount: list.querySelectorAll("[data-deck-post-id]").length,
            search: Boolean(pane.querySelector(".deck-pane-search-row input")),
            dialog: !!dialog, dialogPlacement,
            point, pointActive: Boolean(point), split,
          };
        },
      });
      return result;
    }, { url: tab.url(), selector });
    const waitForPosts = (tab: Page) => expect.poll(async () => (await read(tab))?.postCount ?? 0, { timeout: 25_000 }).toBeGreaterThan(2);
    const mouseClick = async (tab: Page, selector: string) => {
      await expect.poll(async () => (await read(tab, selector))?.pointActive, { message: "Click target is visible: " + selector }).toBe(true);
      const { x, y } = (await read(tab, selector))!.point!;
      await tab.mouse.click(x, y);
    };
    const dragAt = async ({ x, y }: { x: number; y: number }, dx: number) => {
      await page.mouse.move(x, y);
      await page.mouse.down();
      try { await page.mouse.move(x + dx, y, { steps: 6 }); }
      finally { await page.mouse.up(); }
    };
    const drag = async (selector: string, dx: number) => {
      await expect.poll(async () => (await read(page, selector))?.pointActive).toBe(true);
      await dragAt((await read(page, selector))!.point!, dx);
    };
    const checkSplitter = async (tab = page) => {
      await expect.poll(async () => (await read(tab))?.split).toMatchObject({
        hostNearGrip: true, onSeam: true, deckNearGrip: true, nativeEdgeOutside: false,
        nativeTop: false, nativeBottom: false, deckTop: true,
      });
      const split = (await read(tab))!.split!;
      expect(split.gripOffset).toBeLessThan(0.5);
      expect(split.nativeOffset).toBeLessThan(1);
      return split;
    };
    await waitForPosts(page);
    const nativeBanner = page.locator("#root > .announcement-bar");
    const nativeClose = nativeBanner.getByRole("button", { name: "Close native notice" });
    const nativeBannerFits = () => nativeClose.evaluate(button => {
      const b = button.getBoundingClientRect();
      const host = document.getElementById("mattermost-deck-root")?.getBoundingClientRect();
      return !!host && b.right <= host.left + 1 &&
        button.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)) &&
        button.contains(document.elementFromPoint(Math.min(host.left, b.right) - 1, b.y + b.height / 2));
    });
    await expect.poll(nativeBannerFits).toBe(true);
    const before = (await read(page))!;
    const wide = await checkSplitter();
    await dragAt({ x: wide.x - 4, y: wide.y }, -35);
    await expect.poll(async () => (await read(page))?.rail).toBe(before.rail + 35);
    expect((await checkSplitter()).hasKeyboardFocus).toBe(true);
    await page.keyboard.press("ArrowLeft");
    await expect.poll(async () => (await read(page))?.rail).toBe(before.rail + 67);
    await page.keyboard.press("ArrowRight");
    await expect.poll(async () => (await read(page))?.rail).toBe(before.rail + 35);
    const touchPoint = await checkSplitter();
    await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
    try {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: touchPoint.x + 4, y: touchPoint.y }] });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: touchPoint.x - 24, y: touchPoint.y }] });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await expect.poll(async () => (await read(page))?.rail).toBe(before.rail + 63);
    } finally {
      await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false });
    }
    const afterTouch = await checkSplitter();
    await dragAt({ x: afterTouch.x + 4, y: afterTouch.y }, 28);
    await expect.poll(async () => (await read(page))?.rail).toBe(before.rail + 35);
    await expect.poll(nativeBannerFits).toBe(true);
    await nativeClose.click();
    await expect(nativeBanner).toHaveCount(0);
    expect((await read(page))?.panes).toBe(before.panes);
    await drag('[data-pane-id="pane0"] .deck-column-resize', 45);
    await expect.poll(async () => (await read(page))?.paneWidth ?? 0).toBeGreaterThan(before.paneWidth + 30);
    const list = (await read(page))!.viewport;
    expect(list.top).toBeGreaterThan(200);
    await page.mouse.move(list.x, list.y);
    await page.mouse.wheel(0, -320);
    await expect.poll(async () => (await read(page))?.viewport.top ?? Infinity).toBeLessThan(list.top - 150);
    await page.mouse.wheel(380, 0);
    await expect.poll(async () => (await read(page))?.horizontal ?? 0).toBeGreaterThan(200);
    await page.mouse.wheel(-700, 0);
    await expect.poll(async () => (await read(page))?.horizontal).toBe(0);
    const search = '[data-pane-id="pane0"] .deck-pane-search-toggle';
    await mouseClick(page, search);
    await expect.poll(async () => (await read(page))?.search).toBe(true);
    await page.keyboard.type("verification");
    await page.keyboard.press("Escape");
    await expect.poll(async () => (await read(page))?.search).toBe(false);
    const changeWindow = async (bounds: NonNullable<Parameters<typeof cdp.send<"Browser.setWindowBounds">>[1]>["bounds"]) => {
      await cdp.send("Browser.setWindowBounds", { windowId, bounds });
      await expect.poll(async () => (await cdp.send("Browser.getWindowBounds", { windowId })).bounds).toMatchObject({ ...bounds });
    };
    // Sample before Deck's ordinary window resize handler, not just after
    // the browser and extension settle. The native view must never overlap
    // or leave a gap while CSS sees the new viewport but JS still has the old
    // requested rail width. Briefly hold the event to make this deterministic.
    await page.evaluate(() => {
      const beforeDeckResizeHandler = (event: Event) => {
        if (window.innerWidth >= 1000) return;
        event.stopImmediatePropagation();
        if (sampling) return;
        sampling = true;
        let maximumDifference = 0;
        let sampledFrames = 0;
        const sampleSeam = () => {
          const nativeRight = document.querySelector("#root")?.getBoundingClientRect().right;
          const deckLeft = document.getElementById("mattermost-deck-root")?.getBoundingClientRect().left;
          maximumDifference = Math.max(maximumDifference,
            nativeRight === undefined || deckLeft === undefined ? Infinity : Math.abs(nativeRight - deckLeft),
          );
          if (++sampledFrames < 3) {
            requestAnimationFrame(sampleSeam);
            return;
          }
          document.documentElement.dataset.deckSeamBeforeResizeHandler = String(maximumDifference);
          window.removeEventListener("resize", beforeDeckResizeHandler, true);
          window.dispatchEvent(new Event("resize"));
        };
        sampleSeam();
      };
      let sampling = false;
      window.addEventListener("resize", beforeDeckResizeHandler, true);
    });
    await changeWindow({ width: 980, height: 730 });
    await expect.poll(async () => page.evaluate(() => innerWidth)).toBeLessThan(1000);
    await expect.poll(async () => page.evaluate(() => document.documentElement.dataset.deckSeamBeforeResizeHandler)).toBeDefined();
    expect(await page.evaluate(() => Number(document.documentElement.dataset.deckSeamBeforeResizeHandler))).toBeLessThan(1);
    await checkSplitter();
    await changeWindow({ windowState: "maximized" });
    await changeWindow({ windowState: "normal" });
    await changeWindow({ width: 1600, height: 920 });
    await waitForPosts(page);
    await expect.poll(async () => (await read(page))?.rail).toBe(before.rail + 35);
    await checkSplitter();
    await mouseClick(page, '[data-pane-id="pane0"] .deck-post-disclosure-body:not(.deck-post-disclosure-probe)');
    const inDeck = { centered: true, inside: true, offWindowCenter: true, scopedBackdrop: true, cancelFocused: true };
    await expect.poll(async () => (await read(page))?.dialogPlacement).toEqual(inDeck);
    await changeWindow({ width: 1240, height: 760 });
    await expect.poll(async () => (await read(page))?.dialogPlacement).toEqual(inDeck);
    await page.keyboard.press("Escape");
    await expect.poll(async () => (await read(page))?.dialog).toBe(false);
    expect(page.url()).toBe(pageUrl);
    await changeWindow({ width: 1600, height: 920 });
    const secondReady = context.waitForEvent("page");
    const secondId = await worker.evaluate(async url => (await chrome.windows.create({ url, type: "normal", focused: true, width: 1240, height: 800 }))?.id, pageUrl + "?window=second");
    const second = await secondReady;
    second.on("pageerror", error => errors.push(error.message));
    await waitForPosts(second);
    await checkSplitter(second);
    const secondCdp = await context.newCDPSession(second);
    const ownWindow = (await secondCdp.send("Browser.getWindowForTarget")).windowId;
    expect(ownWindow).not.toBe(windowId);
    expect(secondId).toBeDefined();
    await second.bringToFront();
    const secondList = (await read(second))!.viewport;
    await second.mouse.move(secondList.x, secondList.y); // Hover shows the pane controls.
    await mouseClick(second, '[data-pane-id="pane0"] [data-pane-settings-toggle]');
    await expect.poll(async () => (await read(second, ".deck-pane-settings:popover-open"))?.pointActive).toBe(true);
    await page.bringToFront();
    const mainList = (await read(page))!.viewport;
    await page.mouse.move(mainList.x, mainList.y);
    await mouseClick(page, search);
    await expect.poll(async () => (await read(page))?.search).toBe(true);
    await second.close();
    await expect.poll(async () => (await read(page))?.panes).toBe(before.panes);
    expect(errors).toEqual([]);
    await page.screenshot({ path: info.outputPath("after-window-operations.png") });
  } finally {
    await context?.close();
    await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
    await fs.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});
