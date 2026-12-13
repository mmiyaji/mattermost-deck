import { chromium, expect, test, type Page } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

const TITLE = ' [data-pane-settings-toggle]';
const INLINE_SEARCH = ' .deck-column-header .deck-pane-search-toggle';
const INLINE_FOCUS = ' .deck-column-header [data-pane-control="focus"]';
const INLINE_MEMBER = ' [data-pane-members-toggle]';
const QUICK_SEARCH = ' [data-pane-quick-action="search"]';
const QUICK_FOCUS = ' [data-pane-quick-action="focus"]';
const QUICK_MEMBER = ' [data-pane-members-menu]';
const SEARCH_INPUT = ' .deck-pane-search input';
const VIEWS = '[aria-controls="mattermost-deck-views-menu"]';
const WIDTH_MODE = '[data-pane-width-mode="%s"]';
const sampleText = "searchable resize fixture";
const pane = (id: string) => '[data-pane-id="' + id + '"]';
type Layout = {
  id: string; type: "channelWatch" | "diagnostics" | "saved" | "favorites"; width: number; row?: number; fullHeight?: boolean; autoWidthLock?: number;
};
type Context = Awaited<ReturnType<typeof chromium.launchPersistentContext>>;
type Command = "" | "flag" | "outerEnd" | "innerEnd" | "focus" | "scrollIntoView";

async function withFixture(layout: Layout[], mode: "row" | "twoRows", auto: boolean, run: (state: {
  page: Page; inspect: ReturnType<typeof inspection>; stored: () => Promise<Layout[]>;
  click: (selector: string, hover?: string) => Promise<void>; errors: string[];
}) => Promise<void>, { viewportWidth = 1780, railWidth = 940 } = {}) {
  const viewer = { id: "u".repeat(26), username: "tester", notify_props: {} };
  const team = { id: "t".repeat(26), name: "resize-qa", display_name: "Resize QA" };
  const channel = {
    id: "c".repeat(26), team_id: team.id, type: "O", name: "town-square",
    display_name: "A deliberately long title for the resize parity channel header",
  };
  const posts = [sampleText, "unmatched ordinary message"].map((message, i) => ({
    id: String(i).repeat(26), channel_id: channel.id, user_id: viewer.id, message, create_at: Date.now() - i * 60_000,
  }));
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (!url.pathname.startsWith("/api/v4/")) {
      res.setHeader("Content-Type", "text/html;charset=utf-8");
      res.end('<!doctype html><html lang="en"><body class="app__body"><main id="root" class="app__content">Isolated Mattermost resize fixture</main></body></html>');
      return;
    }
    const p = url.pathname.slice(7);
    let data: unknown = [];
    if (p === "/system/ping") data = { status: "OK" };
    else if (p === "/users/me") data = viewer;
    else if (p === "/users/ids") data = [viewer];
    else if (p === "/users/me/teams") data = [team];
    else if (p === "/channels/stats/member_count") data = { [channel.id]: 3 };
    else if (p === "/users" && url.searchParams.has("in_channel")) data = [viewer];
    else if (p.includes("/channels/name/") || p === "/channels/" + channel.id) data = channel;
    else if (p === "/channels/ids" || p.endsWith("/channels")) data = [channel];
    else if (p.startsWith("/config/client")) data = { CollapsedThreads: "disabled" };
    else if (p.endsWith("/posts")) data = p.includes(channel.id)
      ? { order: posts.map(post => post.id), posts: Object.fromEntries(posts.map(post => [post.id, post])) }
      : { order: [], posts: {} };
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(data));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const url = origin + "/resize-qa/channels/town-square";
  const tmp = path.resolve(os.tmpdir());
  const profile = await fs.mkdtemp(path.join(tmp, "deck-resize-parity-"));
  const extension = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
  let context: Context | undefined;
  try {
    context = await chromium.launchPersistentContext(profile, {
      channel: "chromium", headless: true, viewport: { width: viewportWidth, height: 900 },
      args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension],
    });
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    await (await waitForInstalledOptions(context, worker)).close();
    await worker.evaluate(({ origin, layout, mode, auto, team, channel, railWidth }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": origin, "mattermostDeck.language.v1": "en",
      "mattermostDeck.theme.v1": "mm-denim", "mattermostDeck.postDisplayStyle.v1": "mattermost",
      "mattermostDeck.drawerOpen.v1": 1, "mattermostDeck.layoutMode.v1": mode,
      "mattermostDeck.autoFitPaneWidths.v1": auto, "mattermostDeck.pollingIntervalSeconds.v1": 300,
      "mattermostDeck.railWidth.v1": railWidth, "mattermostDeck.preferredRailWidth.v1": String(railWidth),
      "mattermostDeck.layout.v1": layout.map(row => row.type === "channelWatch"
        ? { ...row, teamId: team.id, channelId: channel.id } : row),
    }), { origin, layout, mode, auto, team, channel, railWidth });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(url);
    await page.bringToFront();
    const inspect = inspection(worker, url);
    const click = async (selector: string, hover?: string) => {
      if (hover) {
        const zone = (await inspect(hover))?.target;
        if (!zone) throw new Error("Hover target not rendered: " + hover);
        await page.mouse.move(zone.x, zone.y);
      }
      await expect.poll(async () => (await inspect(selector, "scrollIntoView"))?.target?.hit,
        { message: "reachable by actual pointer: " + selector }).toBe(true);
      const target = (await inspect(selector))!.target!;
      await page.mouse.click(target.x, target.y);
    };
    const stored = () => worker.evaluate(async () => {
      const data = (await chrome.storage.local.get("mattermostDeck.layout.v1"))["mattermostDeck.layout.v1"];
      return data as Layout[];
    });
    await run({ page, inspect, stored, click, errors });
  } finally {
    await context?.close();
    await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
    if (path.dirname(path.resolve(profile)) === tmp && path.basename(profile).startsWith("deck-resize-parity-")) {
      await fs.rm(profile, { recursive: true, force: true });
    }
  }
}

function inspection(worker: ReturnType<Context["serviceWorkers"]>[number], url: string) {
  return (selector = "", command: Command = "") => worker.evaluate(async ({ url, selector, command }) => {
    const tab = (await chrome.tabs.query({})).find(tab => tab.url === url);
    if (tab?.id === undefined) return null;
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id }, args: [{ selector, command }], func: ({ selector, command }) => {
        const host = document.getElementById("mattermost-deck-root");
        const shadow = host && chrome.dom.openOrClosedShadowRoot(host);
        const shell = shadow?.querySelector(".deck-shell");
        const columns = shadow?.querySelector(".deck-columns");
        const scroll = shadow?.querySelector<HTMLElement>(".deck-scroll-wrap");
        if (!shadow || !shell || !columns || !scroll) return null;
        const target = selector ? shadow.querySelector<HTMLElement>(selector) : null;
        const rows = [...shadow.querySelectorAll<HTMLElement>(".deck-row-scroll")];
        if (command === "flag" && target) target.dataset.testResizeRetained = "yes";
        if (command === "outerEnd") scroll.scrollLeft = scroll.scrollWidth;
        if (command === "innerEnd" && rows[0]) rows[0].scrollLeft = rows[0].scrollWidth;
        if (command === "focus") target?.focus({ preventScroll: true });
        if (command === "scrollIntoView" && target?.getClientRects().length) {
          target.scrollIntoView({ block: "nearest", inline: "nearest" });
        }
        const box = target?.getBoundingClientRect();
        // Own the visible seam, not the center of an intentionally wider hitbox.
        const cue = target?.matches(".deck-column-resize") ? target.querySelector("span")?.getBoundingClientRect() : null;
        const clickBox = cue ?? box;
        const x = clickBox ? clickBox.left + clickBox.width / 2 : 0;
        // Use the middle of the visible header (rather than the full pane's body) for hover.
        const y = box ? box.top + Math.min(18, box.height / 2) : 0;
        const middleY = box ? box.top + box.height / 2 : 0;
        const inner = scroll.getBoundingClientRect();
        const tall = shadow.querySelector<HTMLElement>("[data-pane-full-height]");
        const tallBox = tall?.getBoundingClientRect();
        const right = shadow.querySelector(".deck-spanning-rows")?.getBoundingClientRect();
        const hit = !!target && !!box?.width && !!box?.height && !target.matches(":disabled")
          && target.contains(shadow.elementFromPoint(x, middleY));
        return {
          auto: columns.hasAttribute("data-auto-pane-widths"),
          focusedPane: columns.classList.contains("deck-columns--focus"),
          collapsed: shell.classList.contains("deck-shell--collapsed"),
          railWidth: Math.round(shell.getBoundingClientRect().width),
          handles: shadow.querySelectorAll(".deck-column-resize").length,
          paneIds: [...shadow.querySelectorAll<HTMLElement>("[data-pane-id]")].map(node => node.dataset.paneId).sort(),
          outer: { enabled: scroll.dataset.fullHeightScroll === "true", x: scroll.scrollLeft, max: scroll.scrollWidth - scroll.clientWidth },
          tall: tall && tallBox && {
            width: Math.round(tallBox.width), visible: tallBox.right > inner.left && tallBox.left < inner.right,
            marker: tall.dataset.testResizeRetained, body: !!tall.querySelector("[data-deck-post-id]"),
          },
          rightFullyVisible: right && right.right <= inner.right + 1,
          fullHeightColumnGap: right && tallBox ? Math.round(right.left - tallBox.right) : null,
          fullHeightRowGap: right && rows[0] && rows[1]
            ? Math.round(rows[1].getBoundingClientRect().top - rows[0].getBoundingClientRect().bottom) : null,
          rows: rows.map(row => ({
            scroll: row.scrollLeft, max: row.scrollWidth - row.clientWidth,
            widths: [...row.querySelectorAll(":scope > .deck-pane-frame")].map(frame => Math.round(frame.getBoundingClientRect().width)),
          })),
          target: target && box ? {
            x, y: target.matches(".deck-pane-frame") ? y : middleY,
            width: Math.round(box.width), height: Math.round(box.height), hit,
            marker: target.dataset.testResizeRetained,
            text: target.textContent?.trim(),
            pressed: target.getAttribute("aria-pressed"), expanded: target.getAttribute("aria-expanded"),
            focused: shadow.activeElement === target, value: target instanceof HTMLInputElement ? target.value : undefined,
          } : null,
        };
      },
    });
    return result ?? null;
  }, { url, selector, command });
}

test("manual pane drag and automatic window resize preserve pane widths, titles and local actions", async () => {
  await withFixture([{ id: "watch", type: "channelWatch", width: 320 }, { id: "side", type: "diagnostics", width: 255 }],
    "row", false, async ({ page, inspect, stored, click, errors }) => {
      const watch = pane("watch");
      const settings = watch + " .deck-pane-settings:not(.deck-pane-members)";
      const handle = watch + " .deck-column-resize";
      const members = watch + " .deck-pane-members";
      const widthState = async () => Object.fromEntries((await stored()).map(column => [column.id, column.width]));
      const width = async () => (await inspect(watch))?.target?.width;
      const geometry = (selector: string) => inspect(watch + selector).then(state => state?.target?.width);
      const setWidthMode = async (mode: "manual" | "auto") => {
        await click(VIEWS);
        await click(WIDTH_MODE.replace("%s", mode));
        await expect.poll(() => inspect()).toMatchObject({ auto: mode === "auto", handles: mode === "auto" ? 1 : 2 });
        await page.keyboard.press("Escape");
      };
      await expect.poll(() => inspect(watch), { timeout: 15_000 }).toMatchObject({
        auto: false, handles: 2, collapsed: false, railWidth: 940, target: { width: 320 },
      });
      await expect.poll(() => inspect(watch + INLINE_MEMBER)).toMatchObject({ target: { text: "3" } });
      const initialLabelWidth = await geometry(" .deck-title-with-icon > span:last-child");
      expect(initialLabelWidth).toBeGreaterThan(40);
      await inspect(watch, "flag");
      await click(watch + TITLE);
      await expect.poll(() => geometry(QUICK_SEARCH)).toBe(0);
      await expect.poll(() => geometry(QUICK_FOCUS)).toBe(0);
      await expect.poll(() => geometry(QUICK_MEMBER)).toBe(0);
      await page.keyboard.press("Escape");

      await expect.poll(async () => (await inspect(handle))?.target?.hit).toBe(true);
      const drag = (await inspect(handle))!.target!;
      await page.mouse.move(drag.x, drag.y);
      await page.mouse.down();
      await page.mouse.move(drag.x - 40, drag.y, { steps: 8 });
      await expect.poll(width).toBe(280);
      await expect.poll(() => geometry(INLINE_MEMBER)).toBe(0);
      expect(await widthState()).toEqual({ watch: 320, side: 255 });
      await page.mouse.up();
      await expect.poll(widthState).toEqual({ watch: 280, side: 255 });
      expect(await geometry(INLINE_SEARCH)).toBe(0);
      expect(await geometry(INLINE_FOCUS)).toBe(0);
      expect(await geometry(" .deck-title-with-icon > span:last-child")).toBeGreaterThan(initialLabelWidth!);
      await click(watch + TITLE);
      await expect.poll(() => inspect(watch + QUICK_MEMBER)).toMatchObject({ target: { text: "Members (3)", hit: true } });
      await click(watch + QUICK_MEMBER);
      await expect.poll(() => inspect(members)).toMatchObject({ target: { focused: true } });
      await page.keyboard.press("Escape");
      await expect.poll(() => inspect(watch + TITLE)).toMatchObject({ target: { focused: true, expanded: "false" } });

      await click(watch + TITLE);
      await click(watch + QUICK_SEARCH);
      await expect.poll(() => inspect(watch + SEARCH_INPUT)).toMatchObject({ target: { focused: true } });
      await page.keyboard.type(sampleText);
      await expect.poll(() => inspect(watch + " .deck-pane-search-count")).toMatchObject({ target: { text: "1 / 2" } });
      await page.keyboard.press("Escape");
      await expect.poll(() => inspect(watch + TITLE)).toMatchObject({ target: { focused: true } });

      await click(watch + TITLE);
      await click(watch + QUICK_FOCUS);
      await expect.poll(() => inspect(watch + INLINE_FOCUS)).toMatchObject({ focusedPane: true, target: { pressed: "true" } });
      await click(watch + INLINE_FOCUS, watch);
      await expect.poll(() => inspect(watch)).toMatchObject({ focusedPane: false, target: { width: 280 } });

      await inspect(handle, "focus");
      await page.keyboard.press("ArrowRight");
      await expect.poll(widthState).toEqual({ watch: 290, side: 255 });
      await expect.poll(async () => await geometry(INLINE_MEMBER) ?? 0).toBeGreaterThan(0);
      await page.keyboard.press("ArrowLeft");
      await page.keyboard.press("ArrowLeft");
      await expect.poll(widthState).toEqual({ watch: 270, side: 255 });

      await setWidthMode("auto");
      await expect.poll(async () => (await width()) ?? 0).toBeGreaterThan(350);
      await click(watch + INLINE_SEARCH, watch);
      await expect.poll(() => inspect(watch + SEARCH_INPUT)).toMatchObject({ target: { focused: true } });
      await page.keyboard.type(sampleText);
      await expect.poll(() => inspect(watch + SEARCH_INPUT)).toMatchObject({ target: { value: sampleText } });

      await page.setViewportSize({ width: 1160, height: 810 });
      await expect.poll(() => inspect(watch), { timeout: 10_000 }).toMatchObject({
        collapsed: false, auto: true, handles: 1,
        target: { marker: "yes" }, paneIds: ["side", "watch"],
      });
      await expect.poll(async () => (await inspect())?.railWidth ?? Infinity).toBeLessThan(550);
      await expect.poll(async () => (await width()) ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(280);
      await expect.poll(() => geometry(INLINE_SEARCH)).toBe(0);
      expect(await geometry(INLINE_FOCUS)).toBe(0);
      expect(await geometry(INLINE_MEMBER)).toBe(0);
      expect((await inspect(watch + SEARCH_INPUT))?.target?.value).toBe(sampleText);
      await click(watch + TITLE);
      await expect.poll(() => inspect(settings)).toMatchObject({ target: { focused: true } });
      expect((await inspect(watch + QUICK_SEARCH))?.target?.hit).toBe(true);
      expect((await inspect(watch + QUICK_FOCUS))?.target?.hit).toBe(true);
      const removeShortcut = settings + " [data-pane-remove-shortcut]";
      await page.keyboard.press("Tab");
      await expect.poll(() => inspect(removeShortcut)).toMatchObject({ target: { focused: true } });
      await page.keyboard.press("Tab");
      await expect.poll(() => inspect(watch + QUICK_SEARCH)).toMatchObject({ target: { focused: true } });

      await page.setViewportSize({ width: 1780, height: 900 });
      await expect.poll(() => inspect(watch)).toMatchObject({ railWidth: 940, auto: true, target: { marker: "yes" } });
      await expect.poll(async () => (await width()) ?? 0).toBeGreaterThan(350);
      await expect.poll(() => geometry(QUICK_SEARCH)).toBe(0);
      await expect.poll(() => inspect(settings)).toMatchObject({ target: { focused: true } });
      await page.keyboard.press("Escape");
      await expect.poll(() => inspect(watch + TITLE)).toMatchObject({ target: { expanded: "false", focused: true } });

      // A deliberate focus move to a still visible action must not be stolen on resize.
      await page.setViewportSize({ width: 1160, height: 810 });
      await expect.poll(async () => (await width()) ?? Infinity).toBeLessThanOrEqual(280);
      await click(watch + TITLE);
      await expect.poll(() => inspect(settings)).toMatchObject({ target: { focused: true } });
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      await expect.poll(() => inspect(watch + QUICK_SEARCH)).toMatchObject({ target: { focused: true } });
      await page.keyboard.press("Shift+Tab");
      await expect.poll(() => inspect(removeShortcut)).toMatchObject({ target: { focused: true } });
      await page.setViewportSize({ width: 1780, height: 900 });
      await expect.poll(async () => (await width()) ?? 0).toBeGreaterThan(350);
      await expect.poll(() => geometry(QUICK_SEARCH)).toBe(0);
      expect((await inspect(removeShortcut))?.target?.focused).toBe(true);
      await page.keyboard.press("Escape");
      await expect.poll(() => inspect(watch + TITLE)).toMatchObject({ target: { expanded: "false", focused: true } });
      expect((await inspect(watch + SEARCH_INPUT))?.target?.value).toBe(sampleText);
      await inspect(watch + SEARCH_INPUT, "focus");
      await page.keyboard.press("Escape");
      await expect.poll(() => inspect(watch + INLINE_SEARCH)).toMatchObject({ target: { focused: true } });
      expect(await widthState()).toEqual({ watch: 270, side: 255 });
      await setWidthMode("manual");
      await expect.poll(width).toBe(270);
      expect((await inspect(pane("side")))?.target?.width).toBe(255);
      expect(await widthState()).toEqual({ watch: 270, side: 255 });
      expect(errors).toEqual([]);
    });
});

test("auto width keeps a full-height pane and independently scrollable rows through a window resize", async () => {
  const layout: Layout[] = [
    { id: "tall", type: "channelWatch", width: 270, row: 0, fullHeight: true },
    ...[0, 1, 2].map(i => ({ id: "upper-" + i, type: "diagnostics" as const, width: 240, row: 0 })),
    ...[0, 1].map(i => ({ id: "lower-" + i, type: "diagnostics" as const, width: 240, row: 1 })),
  ];
  await withFixture(layout, "twoRows", true, async ({ page, inspect, stored, errors }) => {
    await expect.poll(() => inspect(), { timeout: 15_000 }).toMatchObject({
      railWidth: 940, auto: true, tall: { visible: true, body: true },
      outer: { enabled: false, x: 0, max: 0 }, rightFullyVisible: true,
    });
    const original = (await inspect())!;
    expect(original).toMatchObject({ fullHeightColumnGap: 6, fullHeightRowGap: 6 });
    expect(original.rows.flatMap(row => row.widths)).toEqual(Array(5).fill(original.tall?.width));
    await inspect(pane("tall"), "flag");
    await page.setViewportSize({ width: 1160, height: 810 });
    await expect.poll(() => inspect(), { timeout: 10_000 }).toMatchObject({
      collapsed: false, auto: true, paneIds: original.paneIds,
      tall: { width: 200, visible: true, marker: "yes", body: true },
      outer: { enabled: true, x: 0 },
    });
    const narrow = (await inspect())!;
    expect(narrow).toMatchObject({ fullHeightColumnGap: 6, fullHeightRowGap: 6 });
    expect(narrow.railWidth).toBeLessThan(550);
    expect(narrow.outer.max).toBeGreaterThan(200);
    expect(narrow.rows[0].max).toBeGreaterThan(100);
    expect(narrow.rows[1].scroll).toBe(0);
    await inspect("", "outerEnd");
    await expect.poll(() => inspect()).toMatchObject({
      outer: { x: narrow.outer.max }, tall: { visible: false, marker: "yes" }, rightFullyVisible: true,
    });
    await inspect("", "innerEnd");
    await expect.poll(() => inspect()).toMatchObject({
      outer: { x: narrow.outer.max },
      rows: [{ scroll: narrow.rows[0].max }, { scroll: 0 }],
    });

    await page.setViewportSize({ width: 1780, height: 900 });
    await expect.poll(() => inspect(), { timeout: 10_000 }).toMatchObject({
      railWidth: 940, auto: true, paneIds: original.paneIds,
      tall: { width: original.tall?.width, visible: true, marker: "yes", body: true },
      outer: { enabled: false, x: 0, max: 0 }, rightFullyVisible: true,
    });
    expect((await inspect())!.rows.map(row => row.widths)).toEqual(original.rows.map(row => row.widths));
    expect((await stored()).map(({ id, width, row, fullHeight }) => ({ id, width, row, fullHeight })))
      .toEqual(layout.map(({ id, width, row, fullHeight }) => ({ id, width, row, fullHeight })));
    expect(errors).toEqual([]);
  });
});


test("automatic widths can exceed 800px with a full-height lane, even after resize and reload", async () => {
  const layout: Layout[] = [
    { id: "tall", type: "channelWatch", width: 270, row: 0, fullHeight: true },
    { id: "first", type: "diagnostics", width: 240, row: 0 },
    { id: "second", type: "favorites", width: 250, row: 0 },
  ];
  await withFixture(layout, "twoRows", true, async ({ page, inspect, stored, click, errors }) => {
    const width = async () => (await inspect())?.tall?.width ?? 0;
    await expect.poll(width).toBeGreaterThan(800);
    const geometry = (await inspect())!;
    expect(geometry).toMatchObject({
      rows: [{ widths: [geometry.tall!.width, geometry.tall!.width] }, { widths: [] }],
      outer: { enabled: false, max: 0 }, rightFullyVisible: true,
    });
    const handle = pane("tall") + " .deck-column-resize";
    await expect.poll(async () => (await inspect(handle))?.target?.hit).toBe(true);
    const grip = (await inspect(handle))!.target!;
    await page.mouse.move(grip.x, grip.y);
    await page.mouse.down();
    await page.mouse.move(grip.x + 49, grip.y, { steps: 8 });
    // No persist until release; preview redistributes the available width.
    await expect.poll(width).toBeGreaterThan(geometry.tall!.width + 40);
    expect((await stored())[0].autoWidthLock).toBeUndefined();
    await page.mouse.up();
    await expect.poll(async () => (await stored())[0].autoWidthLock).toBeGreaterThan(800);
    const locked = (await stored())[0].autoWidthLock!;
    await page.reload();
    await expect.poll(width).toBe(locked);
    expect((await stored())[0].width).toBe(270);
    await inspect(handle, "focus");
    await page.keyboard.press("Home");
    await expect.poll(width).toBe(geometry.tall!.width);
    await expect.poll(async () => (await stored())[0].autoWidthLock).toBeUndefined();

    // Turning off full height restores its row without restoring the old cap.
    await click(pane("tall") + TITLE);
    await click("[data-pane-full-height-toggle]");
    await expect.poll(() => inspect()).toMatchObject({ tall: null });
    await expect.poll(async () => (await inspect())?.rows[0]?.widths.length).toBe(3);
    expect((await inspect())!.rows[0].widths.every(n => n > 800)).toBe(true);
    expect(errors).toEqual([]);
  }, { viewportWidth: 3440, railWidth: 2650 });
});
