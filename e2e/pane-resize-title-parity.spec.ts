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
  page: Page; inspect: ReturnType<typeof inspection>; stored: () => Promise<Layout[]>; openAppearance: () => Promise<Page>;
  click: (selector: string, hover?: string) => Promise<void>; errors: string[];
}) => Promise<void>, { viewportWidth = 1780, railWidth = 940, theme = "mm-denim", paneGap = 6 } = {}) {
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
    await worker.evaluate(({ origin, layout, mode, auto, team, channel, railWidth, theme, paneGap }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": origin, "mattermostDeck.language.v1": "en",
      "mattermostDeck.theme.v1": theme, "mattermostDeck.postDisplayStyle.v1": "mattermost",
      "mattermostDeck.paneGap.v1": String(paneGap),
      "mattermostDeck.drawerOpen.v1": 1, "mattermostDeck.layoutMode.v1": mode,
      "mattermostDeck.autoFitPaneWidths.v1": auto, "mattermostDeck.pollingIntervalSeconds.v1": 300,
      "mattermostDeck.railWidth.v1": railWidth, "mattermostDeck.preferredRailWidth.v1": String(railWidth),
      "mattermostDeck.layout.v1": layout.map(row => row.type === "channelWatch"
        ? { ...row, teamId: team.id, channelId: channel.id } : row),
    }), { origin, layout, mode, auto, team, channel, railWidth, theme, paneGap });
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
    const openAppearance = async () => {
      const options = await context!.newPage();
      await options.goto("chrome-extension://" + new URL(worker.url()).host + "/options.html?section=appearance");
      await expect(options.getByTestId("options-nav-appearance")).toHaveAttribute("aria-current", "page");
      return options;
    };
    await run({ page, inspect, stored, click, errors, openAppearance });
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
        const toolPane = target?.closest(".deck-column-actions")?.closest(".deck-column");
        const toolPaneBox = toolPane?.getBoundingClientRect();
        const titleBox = toolPane?.querySelector(".deck-column-heading h2")?.getBoundingClientRect();
        const toolSurface = toolPane && target ? getComputedStyle(target, "::before") : null;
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
          topbarHeight: shadow.querySelector(".deck-topbar")?.getBoundingClientRect().height,
          topbarBottomPadding: getComputedStyle(shadow.querySelector(".deck-topbar")!).paddingBottom,
          paneHeaderTool: toolPaneBox && titleBox && box?.width ? {
            topInset: Math.round(box.top - toolPaneBox.top),
            titleCenterDelta: Math.abs(box.top + box.height / 2 - titleBox.top - titleBox.height / 2),
            hover: target!.matches(":hover"),
            focusVisible: target!.matches(":focus-visible"),
            surface: toolSurface && {
              width: toolSurface.width, height: toolSurface.height,
              background: toolSurface.backgroundColor, pointerEvents: toolSurface.pointerEvents,
              outline: toolSurface.outlineStyle,
              topInset: Math.round(box.top - toolPaneBox.top + (box.height - parseFloat(toolSurface.height)) / 2),
              rightInset: Math.round(toolPaneBox.right - box.right + (box.width - parseFloat(toolSurface.width)) / 2),
            },
          } : null,
          verticalWorkspaceOverflow: scroll.scrollHeight - scroll.clientHeight,
          handles: shadow.querySelectorAll(".deck-column-resize").length,
          widthGuides: [...shadow.querySelectorAll<HTMLElement>(".deck-width-guide:not([hidden])")].map(guide => ({
            id: guide.closest<HTMLElement>(".deck-pane-frame")?.dataset.paneId,
            kind: guide.dataset.widthGuide,
            text: guide.querySelector(".deck-width-guide-chip")?.textContent,
            hint: guide.querySelector(".deck-width-guide-hint")?.textContent ?? null,
            width: Math.round(guide.closest(".deck-pane-frame")!.getBoundingClientRect().width),
            headerHeight: guide.parentElement!.getBoundingClientRect().height,
            pointerEvents: getComputedStyle(guide).pointerEvents,
            fade: getComputedStyle(guide, "::before").backgroundImage,
            backdropFilter: getComputedStyle(guide, "::before").backdropFilter,
            line: getComputedStyle(guide.querySelector(".deck-width-guide-axis")!).borderTopStyle,
          })),
          paneIds: [...shadow.querySelectorAll<HTMLElement>("[data-pane-id]")].map(node => node.dataset.paneId).sort(),
          outer: { enabled: scroll.dataset.fullHeightScroll === "true", x: scroll.scrollLeft, max: scroll.scrollWidth - scroll.clientWidth },
          tall: tall && tallBox && {
            width: Math.round(tallBox.width), visible: tallBox.right > inner.left && tallBox.left < inner.right,
            marker: tall.dataset.testResizeRetained, body: !!tall.querySelector("[data-deck-post-id]"),
          },
          rightFullyVisible: right && right.right <= inner.right + 1,
          tallInsets: tallBox && rows.length ? {
            left: Math.round(tallBox.left - inner.left),
            top: Math.round(tallBox.top - inner.top),
            bottom: Math.round(inner.top + scroll.clientHeight - tallBox.bottom),
            right: inner.left + scroll.clientWidth - rows[0].getBoundingClientRect().right,
            rightRowsStart: rows[0].getBoundingClientRect().left - inner.left,
          } : null,
          fullHeightColumnGap: right && tallBox ? Math.round(right.left - tallBox.right) : null,
          fullHeightRowGap: right && rows[0] && rows[1]
            ? Math.round(rows[1].getBoundingClientRect().top - rows[0].getBoundingClientRect().bottom) : null,
          rows: rows.map(row => {
            const panes = [...row.querySelectorAll(":scope > .deck-pane-frame")].map(frame => frame.getBoundingClientRect());
            return {
              scroll: row.scrollLeft, max: row.scrollWidth - row.clientWidth,
              widths: panes.map(frame => Math.round(frame.width)),
              trailingGap: panes.length ? row.getBoundingClientRect().right - panes.at(-1)!.right : null,
            };
          }),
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
        auto: false, handles: 2, collapsed: false, railWidth: 940, topbarHeight: 49, topbarBottomPadding: "3px", target: { width: 320 },
      });
      for (const action of [INLINE_SEARCH, INLINE_FOCUS]) {
        await expect.poll(() => inspect(watch + action)).toMatchObject({ paneHeaderTool: { topInset: 3 } });
        // The unresolved loading title can carry a setup line. Wait for its
        // actual channel title to take the final one-line alignment.
        await expect.poll(async () => (await inspect(watch + action))?.paneHeaderTool?.titleCenterDelta ?? Infinity).toBeLessThan(1);
      }
      expect(await geometry(INLINE_MEMBER)).toBeUndefined();
      const initialLabelWidth = await geometry(" .deck-title-with-icon > span:last-child");
      expect(initialLabelWidth).toBeGreaterThan(40);
      await inspect(watch, "flag");
      await click(watch + TITLE);
      await expect.poll(() => geometry(QUICK_SEARCH)).toBe(0);
      await expect.poll(() => geometry(QUICK_FOCUS)).toBe(0);
      await expect.poll(() => inspect(watch + QUICK_MEMBER)).toMatchObject({ target: { text: "Members (3)", hit: true } });
      await page.keyboard.press("Escape");

      await expect.poll(async () => (await inspect(handle))?.target?.hit).toBe(true);
      const drag = (await inspect(handle))!.target!;
      await page.mouse.move(drag.x, drag.y);
      await page.mouse.down();
      await page.mouse.move(drag.x - 40, drag.y, { steps: 8 });
      await expect.poll(width).toBe(280);
      expect(await geometry(INLINE_MEMBER)).toBeUndefined();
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
      expect(await geometry(INLINE_MEMBER)).toBeUndefined();
      await page.keyboard.press("ArrowLeft");
      await page.keyboard.press("ArrowLeft");
      await expect.poll(widthState).toEqual({ watch: 270, side: 255 });

      await setWidthMode("auto");
      await expect.poll(async () => (await width()) ?? 0).toBeGreaterThan(350);
      for (const action of [INLINE_SEARCH, INLINE_FOCUS]) {
        await expect.poll(() => inspect(watch + action)).toMatchObject({ paneHeaderTool: { topInset: 3 } });
      }
      expect((await inspect(watch + INLINE_FOCUS))?.paneHeaderTool?.titleCenterDelta).toBeLessThan(1);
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
      expect(await geometry(INLINE_MEMBER)).toBeUndefined();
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

test("pane header tools have the same hover size and equal corner insets across pane widths", async () => {
  await withFixture([
    { id: "wide", type: "channelWatch", width: 360 },
    { id: "narrow", type: "channelWatch", width: 320 },
  ], "row", false, async ({ page, inspect }) => {
    let hoverColor: string | undefined;
    for (const id of ["wide", "narrow"]) {
      await expect.poll(() => inspect(pane(id)), { timeout: 15_000 }).toMatchObject({
        target: { width: id === "wide" ? 360 : 320 },
      });
      const frame = (await inspect(pane(id)))!.target!;
      // Enter the pane first: the hidden controls do not receive pointer events until it is hovered.
      await page.mouse.move(frame.x, frame.y);
      const centers: number[] = [];
      for (const action of [INLINE_FOCUS, INLINE_SEARCH]) {
        const selector = pane(id) + action;
        const target = (await inspect(selector))!.target!;
        centers.push(target.x);
        await page.mouse.move(target.x, target.y);
        await expect.poll(() => inspect(selector)).toMatchObject({
          target: { hit: true },
          paneHeaderTool: { hover: true,
            surface: { width: "28px", height: "28px", pointerEvents: "none", topInset: 7,
              ...(action === INLINE_FOCUS ? { rightInset: 7 } : {}) } },
        });
        expect((await inspect(selector))?.target).toMatchObject({ width: 36, height: 36 });
        expect((await inspect(selector))?.paneHeaderTool?.titleCenterDelta).toBeLessThan(1);
        const color = (await inspect(selector))!.paneHeaderTool!.surface!.background;
        expect(color).not.toBe("rgba(0, 0, 0, 0)");
        hoverColor ??= color;
        expect(color).toBe(hoverColor);
      }
      // The 36px hit areas are adjacent; the 28px painted surfaces leave 8px of air.
      expect(centers[0] - centers[1]).toBe(36);
    }
    await page.mouse.move(5, 5);
    await page.keyboard.press("Tab");
    const focus = pane("wide") + INLINE_FOCUS;
    await inspect(focus, "focus");
    await expect.poll(() => inspect(focus)).toMatchObject({
      paneHeaderTool: { focusVisible: true, surface: { width: "28px", height: "28px", outline: "solid" } },
    });
  });
});

for (const gap of [2, 4, 12, 15]) {
  test(`the ${gap}px pane gap also frames the tall workspace and both ends of its outer scroll`, async () => {
    const layout: Layout[] = [
      { id: "tall", type: "channelWatch", width: 270, row: 0, fullHeight: true },
      { id: "upper", type: "diagnostics", width: 240, row: 0 },
      { id: "lower", type: "saved", width: 240, row: 1 },
    ];
    await withFixture(layout, "twoRows", true, async ({ page, inspect, stored, errors }) => {
      const grip = pane("tall") + " .deck-column-resize";
      const wide = {
        fullHeightColumnGap: gap, fullHeightRowGap: gap, outer: { enabled: false, max: 0 },
        tallInsets: { left: gap, right: gap, top: gap, bottom: gap }, target: { hit: true },
      };
      await expect.poll(() => inspect(grip), { timeout: 15_000 }).toMatchObject(wide);
      const { x, y } = (await inspect(grip))!.target!;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 24, y, { steps: 5 });
      await expect.poll(async () => {
        const guides = (await inspect())?.widthGuides ?? [];
        return guides.filter(guide => guide.text?.endsWith(" " + guide.width + " px")).map(guide => guide.id).sort();
      }).toEqual(["lower", "tall", "upper"]);
      await page.keyboard.press("Escape");
      await page.mouse.up();
      await expect.poll(() => inspect(grip)).toMatchObject({ ...wide, widthGuides: [] });
      expect((await stored())[0].autoWidthLock).toBeUndefined();

      await page.setViewportSize({ width: 1160, height: 810 });
      await expect.poll(() => inspect()).toMatchObject({
        outer: { enabled: true, x: 0 }, tallInsets: { left: gap, top: gap, bottom: gap },
        fullHeightColumnGap: gap, fullHeightRowGap: gap,
      });
      const last = (await inspect("", "outerEnd"))!;
      expect(last.tall?.visible).toBe(false);
      expect(last.outer.x).toBe(last.outer.max);
      // A fractional auto track can meet an integer scrollLeft. Compare both
      // painted edges and also require the exact total (no extra end padding).
      const { rightRowsStart, right } = last.tallInsets!;
      expect(rightRowsStart + right).toBe(2 * gap);
      expect(Math.round(rightRowsStart)).toBe(gap);
      expect(-Math.round(-right)).toBe(gap);
      await page.setViewportSize({ width: 1780, height: 900 });
      await expect.poll(() => inspect(grip)).toMatchObject(wide);
      expect(errors).toEqual([]);
    }, { paneGap: gap });
  });
}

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
    expect(original.rows[0].widths).toEqual(Array(3).fill(original.tall?.width));
    const shortRow = original.rows[1];
    expect(shortRow.widths[0]).toBeGreaterThan(original.tall!.width);
    expect(Math.abs(shortRow.widths[0] - shortRow.widths[1])).toBeLessThanOrEqual(1);
    expect(Math.abs(shortRow.trailingGap!)).toBeLessThan(1);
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


test("Deck header keeps its height when a taller workspace loads into a short window", async () => {
  const layout: Layout[] = [
    { id: "tall", type: "channelWatch", width: 270, row: 0, fullHeight: true },
    { id: "upper", type: "diagnostics", width: 240, row: 0 },
    { id: "middle", type: "favorites", width: 245, row: 1 },
    { id: "lower", type: "diagnostics", width: 250, row: 2 },
  ];
  await withFixture(layout, "twoRows", true, async ({ page, inspect, errors }) => {
    await expect.poll(() => inspect()).toMatchObject({ tall: { body: true }, rows: [{ widths: [expect.any(Number)] }, { widths: [expect.any(Number)] }, { widths: [expect.any(Number)] }] });
    const header = (await inspect())!.topbarHeight!;
    expect(header).toBe(49);
    expect((await inspect())?.topbarBottomPadding).toBe("3px");
    await page.setViewportSize({ width: 1780, height: 460 });
    await expect.poll(async () => (await inspect())?.verticalWorkspaceOverflow).toBeGreaterThan(100);
    expect(Math.abs((await inspect())!.topbarHeight! - header)).toBeLessThan(1);
    await page.reload();
    await expect.poll(() => inspect(), { timeout: 15_000 }).toMatchObject({ tall: { body: true }, topbarHeight: header });
    expect(errors).toEqual([]);
  });
});

test("automatic widths can exceed 800px with a full-height lane, even after resize and reload", async () => {
  const layout: Layout[] = [
    { id: "tall", type: "channelWatch", width: 270, row: 0, fullHeight: true },
    { id: "first", type: "diagnostics", width: 240, row: 0 },
    { id: "second", type: "favorites", width: 250, row: 0 },
    { id: "below", type: "diagnostics", width: 280, row: 1 },
  ];
  await withFixture(layout, "twoRows", true, async ({ page, inspect, stored, click, errors }) => {
    const width = async () => (await inspect())?.tall?.width ?? 0;
    await expect.poll(width).toBeGreaterThan(800);
    const geometry = (await inspect())!;
    expect(geometry).toMatchObject({
      rows: [{ widths: [geometry.tall!.width, geometry.tall!.width] }, { max: 0 }],
      outer: { enabled: false, max: 0 }, rightFullyVisible: true,
    });
    expect(geometry.rows[1].widths[0]).toBeGreaterThan(geometry.tall!.width * 2);
    expect(Math.abs(geometry.rows[1].trailingGap!)).toBeLessThan(1);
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
    await expect.poll(width, { timeout: 15_000, message: "restores the locked wide pane after the extension loads" }).toBe(locked);
    expect((await stored())[0].width).toBe(270);
    await expect.poll(async () => (await inspect())?.rows[1]?.trailingGap).toBeCloseTo(0, 0);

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


test("a fixed pane in a shorter full-height row keeps its chosen width", async () => {
  const layout: Layout[] = [
    { id: "tall", type: "channelWatch", width: 270, row: 0, fullHeight: true },
    { id: "upper-a", type: "diagnostics", width: 240, row: 0 },
    { id: "upper-b", type: "favorites", width: 250, row: 0 },
    { id: "below", type: "diagnostics", width: 280, autoWidthLock: 310, row: 1 },
  ];
  await withFixture(layout, "twoRows", true, async ({ page, inspect, stored, errors }) => {
    await expect.poll(async () => (await inspect())?.rows[1]).toMatchObject({ widths: [310], max: 0 });
    expect((await inspect())!.rows[1].trailingGap).toBeGreaterThan(200);
    await page.setViewportSize({ width: 1680, height: 900 });
    await expect.poll(async () => (await inspect())?.rows[1]).toMatchObject({ widths: [310] });
    await page.reload();
    await expect.poll(async () => (await inspect())?.rows[1]).toMatchObject({ widths: [310] });
    expect((await stored()).find(column => column.id === "below")).toMatchObject({ width: 280, autoWidthLock: 310 });
    expect(errors).toEqual([]);
  });
});

test("the resize guide distinguishes active, automatic and fixed widths and honors Appearance settings", async ({}, testInfo) => {
  const layout: Layout[] = [
    { id: "watch", type: "channelWatch", width: 320 },
    { id: "auto", type: "diagnostics", width: 240 },
    { id: "fixed", type: "saved", width: 260, autoWidthLock: 220 },
  ];
  await withFixture(layout, "row", true, async ({ page, inspect, click, stored, errors, openAppearance }) => {
    const handle = pane("watch") + " .deck-column-resize";
    const guides = async () => (await inspect())?.widthGuides ?? [];
    const drag = async (delta: number) => {
      await expect.poll(async () => (await inspect(handle))?.target?.hit).toBe(true);
      const grip = (await inspect(handle))!.target!;
      await page.mouse.move(grip.x, grip.y);
      await page.mouse.down();
      await page.mouse.move(grip.x + delta, grip.y, { steps: 8 });
    };

    await expect.poll(() => inspect()).toMatchObject({ auto: true, handles: 2, widthGuides: [] });
    const h = (await inspect(pane("watch") + " .deck-column-header"))!.target!.height;
    await drag(43);
    await expect.poll(guides).toHaveLength(3);
    await expect.poll(async () => (await guides()).find(guide => guide.id === "watch")?.text)
      .toBe("Fixed " + (await inspect(pane("watch")))!.target!.width + " px");
    for (const guide of await guides()) {
      expect(guide.pointerEvents).toBe("none");
      expect(guide.fade).toMatch(/^linear-gradient\(/);
      expect(guide.backdropFilter).toBe("none");
      expect(guide.line).toBe(guide.id === "auto" ? "dashed" : "solid");
      const prefix = guide.id === "auto" ? "Auto " : "Fixed ";
      expect(guide.text).toBe(prefix + guide.width + " px");
    }
    expect((await guides()).find(g => g.id === "watch")).toMatchObject({
      kind: "active", hint: "Release to lock the left pane’s width", headerHeight: expect.any(Number),
    });
    expect((await inspect(pane("watch") + " .deck-column-header"))!.target!.height).toBe(h);
    expect((await stored())[0].autoWidthLock).toBeUndefined();
    await page.screenshot({ path: testInfo.outputPath("deck-pane-width-guide.png") });
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await expect.poll(guides).toEqual([]);
    expect((await stored())[0].autoWidthLock).toBeUndefined();

    await page.emulateMedia({ forcedColors: "active" });
    await drag(30);
    await expect.poll(guides).toHaveLength(3);
    for (const guide of await guides()) expect(guide.fade).toBe("none");
    await page.mouse.up();
    await expect.poll(async () => (await stored())[0].autoWidthLock).toBeGreaterThan(0);
    await expect.poll(guides).toEqual([]);
    await page.emulateMedia({ forcedColors: "none" });

    await click(VIEWS);
    await click(WIDTH_MODE.replace("%s", "manual"));
    await page.keyboard.press("Escape");
    await expect.poll(() => inspect()).toMatchObject({ auto: false });
    await drag(-20);
    await expect.poll(guides).toMatchObject([{ id: "watch", kind: "active", hint: null, text: /^\d+ px$/ }]);
    await page.mouse.up();
    await expect.poll(guides).toEqual([]);

    const options = await openAppearance();
    const toggle = options.getByTestId("pane-resize-guide");
    await expect(toggle).toBeChecked();
    await toggle.uncheck();
    await expect(options.getByTestId("options-save-footer")).toHaveAttribute("data-state", "saved");
    await options.reload();
    await expect(toggle).not.toBeChecked();
    await options.close();
    await page.bringToFront();

    const beforeOffDrag = (await stored())[0].width;
    await drag(15);
    await expect.poll(async () => (await inspect(pane("watch")))?.target?.width).toBe(beforeOffDrag + 15);
    expect(await guides()).toEqual([]);
    await page.mouse.up();
    await expect.poll(guides).toEqual([]);
    expect(errors).toEqual([]);
  }, { theme: "dark" });
});
