import { test, expect, chromium } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

test("pane sizing and two-row layouts stay usable and persist", async ({}, testInfo) => {
  const user = { id: "u".repeat(26), username: "favoriteuser", first_name: "Favorite", last_name: "User", notify_props: {} };
  const team = { id: "t".repeat(26), name: "testteam", display_name: "Test team" };
  const channel = { id: "c".repeat(26), name: "town-square", display_name: "開発チームの共有チャンネル / Product discussions and release planning", team_id: team.id, type: "O" };
  let post = { id: "p".repeat(26), user_id: user.id, channel_id: channel.id, create_at: Date.now(), message: "Favorite UI fixture" };
  let deleted = false;
  let favoritesRequests = 0;
  let postReads = 0;
  const postReadPaths: string[] = [];
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (!url.pathname.startsWith("/api/")) {
      res.setHeader("Content-Type", "text/html");
      res.end('<html><body class="app__body"><div id="root"><div id="SidebarContainer">Test workspace</div><main class="app__content"><h1 class="channel-header">Town Square</h1></main></div></body></html>');
      return;
    }
    res.setHeader("Content-Type", "application/json");
    const p = url.pathname.replace("/api/v4", "");
    if (p.includes("/posts")) { postReads++; postReadPaths.push(p); }
    let data: unknown = [];
    if (p === "/system/ping") data = { status: "OK" };
    else if (p === "/users/me") data = user;
    else if (p === "/users/ids") data = [user];
    else if (p === "/users/me/teams") data = [team];
    else if (p.startsWith("/config/client")) data = { CollapsedThreads: "disabled" };
    else if (p.endsWith("/channels/members")) data = [{ user_id: user.id, channel_id: channel.id, last_viewed_at: 0 }];
    else if (p.endsWith("/channels")) data = [channel];
    else if (p.includes("/channels/name/") || p === `/channels/${channel.id}`) data = channel;
    else if (p.endsWith("/posts") || p.includes("/posts/flagged")) data = { order: deleted ? [] : [post.id], posts: deleted ? {} : { [post.id]: post } };
    else if (p === "/posts/ids") { favoritesRequests++; data = deleted ? [] : [post]; }
    else if (p.endsWith(`/members/${user.id}`)) data = { user_id: user.id, channel_id: channel.id, last_viewed_at: 0 };
    else if (p.includes("/threads")) data = { total: 0, threads: [] };
    res.end(JSON.stringify(data));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as { port: number };
  const origin = `http://127.0.0.1:${address.port}`;
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), "deck-favorites-ui-"));
  const extensionPath = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
  const context = await chromium.launchPersistentContext(profile, {
    channel: "chromium", headless: true, viewport: { width: 1600, height: 900 },
    args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
  });
  try {
    const sw = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    await (await waitForInstalledOptions(context, sw)).close();
    await sw.evaluate(({ origin, channel, team }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": origin, "mattermostDeck.language.v1": "en", "mattermostDeck.theme.v1": "light", "mattermostDeck.postClickAction.v1": "navigate",
      "mattermostDeck.preferredColumnWidth.v1": "300",
      "mattermostDeck.railWidth.v1": 900,
      "mattermostDeck.preferredRailWidth.v1": "900",
      "mattermostDeck.layout.v1": [{ id: "watch", type: "channelWatch", channelId: channel.id, teamId: team.id }, { id: "favorites", type: "favorites" }, { id: "watch2", type: "channelWatch", channelId: channel.id, teamId: team.id }, { id: "saved", type: "saved" }],
    }), { origin, channel, team });
    const page = await context.newPage();
    await page.goto(`${origin}/testteam/channels/town-square`);
    const inspect = (selector: string, click: boolean | "focus" | "compose-start" | "compose-end" | "text" = false) => sw.evaluate(async ({ origin, selector, click }) => {
      const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
      if (!tab?.id) return null;
      const [result] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: (selector, click) => {
        const host = document.getElementById("mattermost-deck-root");
        const root = host && (chrome as any).dom.openOrClosedShadowRoot(host);
        const el = (click === "text" ? [...root.querySelectorAll("button")].find((button: HTMLElement) => button.textContent?.trim() === selector || button.firstElementChild?.textContent === selector) : root?.querySelector(selector)) as HTMLElement | null;
        if (click === "focus") el?.focus();
        else if (click === "compose-start" || click === "compose-end") el?.dispatchEvent(new CompositionEvent(click === "compose-start" ? "compositionstart" : "compositionend", { bubbles: true }));
        else if (click) el?.click();
        const line = el && getComputedStyle(el, "::before");
        const resizeLine = line && line.content !== "none" && line.content !== "normal"
          ? { width: line.width, height: line.height, color: line.backgroundColor }
          : null;
        return el ? { inputValue: (el as HTMLInputElement).value, scrollTop: el.scrollTop, scrollHeight: el.scrollHeight, clientHeight: el.clientHeight, text: el.textContent, pressed: el.getAttribute("aria-pressed"), value: el.getAttribute("aria-valuenow"), expanded: el.getAttribute("aria-expanded"), borderStyle: getComputedStyle(el).borderTopStyle, background: getComputedStyle(el).backgroundColor, outline: getComputedStyle(el).outlineStyle, cursor: getComputedStyle(el).cursor, resizeLine, opacity: getComputedStyle(el).opacity, visibility: getComputedStyle(el).visibility, pointerEvents: getComputedStyle(el).pointerEvents, focused: el.getRootNode() instanceof ShadowRoot && (el.getRootNode() as ShadowRoot).activeElement === el, paddingLeft: getComputedStyle(el).paddingLeft, paddingRight: getComputedStyle(el).paddingRight, height: el.getBoundingClientRect().height, bottom: el.getBoundingClientRect().bottom, top: el.getBoundingClientRect().top, width: el.getBoundingClientRect().width, right: el.getBoundingClientRect().right, left: el.getBoundingClientRect().left } : null;
      }, args: [selector, click] });
      return result.result;
    }, { origin, selector, click });

    const pane = '.deck-column--channel';
    const handle = '.deck-column-motion .deck-column-resize';
    const watch = '[data-pane-id="watch"]';
    const searchButton = `${watch} .deck-pane-search-toggle`;
    const focusButton = `${watch} [data-pane-control="focus"]`;
    const settingsButton = `${watch} [data-pane-settings-toggle]`;
    await expect.poll(async () => (await inspect(pane))?.width).toBe(300);
    expect(await inspect('.deck-layout-tip')).toBeNull();
    const titleFocus = () => sw.evaluate(async origin => {
      const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
      if (!tab?.id) return null;
      const [{ result }] = await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>{
        const host = document.getElementById("mattermost-deck-root");
        const root = host && (chrome as any).dom.openOrClosedShadowRoot(host);
        const title = root?.querySelector('[data-pane-id="watch"] .deck-pane-title-trigger') as HTMLElement | null;
        const header = title?.closest(".deck-column-header");
        if (!title || !header) return null;
        const r = title.getBoundingClientRect();
        const css = getComputedStyle(title);
        return { x: r.left + 20, y: (r.top + r.bottom) / 2, spill: r.bottom - header.getBoundingClientRect().bottom,
          hasSubtitle: Boolean(header.querySelector("[data-pane-channel-subtitle]")),
          outlined: css.outlineStyle !== "none", offset: css.outlineOffset, keyboard: title.matches(":focus-visible") };
      }});
      return result;
    }, origin);
    await expect.poll(titleFocus).toMatchObject({ hasSubtitle: false });
    const titleBoundsBefore = (await titleFocus())!;
    await page.mouse.click(titleBoundsBefore.x, titleBoundsBefore.y);
    await expect.poll(titleFocus).toMatchObject({ outlined: false, hasSubtitle: false });
    await expect.poll(async () => (await inspect(settingsButton))?.expanded).toBe("true");
    await page.keyboard.press("Escape");
    await expect.poll(async () => (await inspect(settingsButton))?.expanded).toBe("false");
    await page.keyboard.press("Tab");
    await inspect(settingsButton, "focus");
    await expect.poll(titleFocus).toMatchObject({ outlined: true, offset: "-2px", keyboard: true });
    expect((await titleFocus())!.spill).toBeLessThanOrEqual(0);
    await page.mouse.move(8, 8);
    await page.mouse.move(titleBoundsBefore.x, titleBoundsBefore.y);
    await expect.poll(async () => (await inspect(".deck-pointer-tooltip"))?.text).toContain("Pane settings");
    const tooltipBox = (await inspect(".deck-pointer-tooltip"))!;
    const headerBox = (await inspect('[data-pane-id="watch"] .deck-column-header'))!;
    expect(tooltipBox.top).toBeGreaterThanOrEqual(headerBox.bottom);
    await page.mouse.move(8, 8);
    await expect.poll(() => inspect(".deck-pointer-tooltip")).toBeNull();
    await page.screenshot({path: testInfo.outputPath('title-keyboard-inset.png')});
    await inspect('[aria-controls="mattermost-deck-views-menu"]', true);
    await inspect('Stacked rows', 'text');
    await expect.poll(async () => !!(await inspect('.deck-columns--two-rows'))).toBe(true);
    expect(await inspect('.deck-layout-tip')).toBeNull();
    await page.reload();
    await expect.poll(async () => !!(await inspect('.deck-columns--two-rows'))).toBe(true);
    await inspect('[aria-controls="mattermost-deck-views-menu"]', true);
    await inspect('Single row', 'text');
    await inspect('[aria-controls="mattermost-deck-views-menu"]', true);
    expect(await inspect('.deck-layout-tip')).toBeNull();
    expect(await inspect('.deck-columns--two-rows')).toBeNull();
    // A focused title must not share its outline with the hover tools.
    await inspect(settingsButton, 'focus');
    await expect.poll(async () => (await inspect(searchButton))?.opacity).toBe('0');
    await page.screenshot({path:testInfo.outputPath('title-focus-without-tools.png')});
    expect(await inspect(watch + ' [data-pane-members-toggle]')).toBeNull();
    await page.keyboard.press('Tab');
    await expect.poll(() => inspect(searchButton), { message: 'Tab reaches and reveals search' }).toMatchObject({ focused: true, opacity: '1' });
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await inspect('[data-pane-id="watch"] .deck-pane-search-toggle'))?.expanded).toBe('true');
    await page.keyboard.press('Escape');
    // Rename through real pointer/keyboard input, without fetching posts again.
    await expect.poll(async () => (await inspect('[data-pane-id="watch"] h2'))?.text).toContain(channel.display_name);
    await page.waitForTimeout(600);
    const readsBeforeRename = postReads;
    const titleBounds = (await inspect(settingsButton))!;
    await page.mouse.click(titleBounds.left + 20, titleBounds.top + titleBounds.height / 2);
    await expect.poll(async () => (await inspect(settingsButton))?.expanded).toBe("true");
    await inspect('[data-pane-id="watch"] .deck-pane-rename-action', true);
    await expect.poll(async () => (await inspect('.deck-rename-dialog[open]'))?.text).toContain('Rename pane');
    expect((await inspect('[data-pane-id="watch"] .deck-column-actions'))?.visibility).toBe('hidden');
    await page.keyboard.insertText('  リリース確認  ');
    await page.screenshot({ path: testInfo.outputPath('rename-pane-dialog.png') });
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await inspect('[data-pane-id="watch"] h2'))?.text).toContain('リリース確認');
    await page.waitForTimeout(400);
    expect((await inspect('[data-pane-id="watch"] .deck-column-actions'))?.visibility).toBe('visible');
    expect(postReads).toBe(readsBeforeRename);
    await page.reload();
    await expect.poll(async () => (await inspect('[data-pane-id="watch"] h2'))?.text).toContain('リリース確認');
    // Escape leaves the persisted alias unchanged and returns focus to the title.
    await inspect(settingsButton, 'focus');
    await page.keyboard.press('F2');
    await expect.poll(async () => (await inspect('.deck-rename-dialog input'))?.inputValue).toBe('リリース確認');
    await page.keyboard.insertText('Discard this');
    await page.keyboard.press('Escape');
    expect((await inspect('[data-pane-id="watch"] h2'))?.text).toContain('リリース確認');
    const renamedBounds = (await inspect(settingsButton))!;
    await page.mouse.click(renamedBounds.left + 35, renamedBounds.top + 8, { button: 'right' });
    await expect.poll(async () => (await inspect('.deck-rename-dialog input'))?.inputValue).toBe('リリース確認');
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await inspect('[data-pane-id="watch"] h2'))?.text).toContain(channel.display_name);
    // Check actual rendered controls instead of just container scrollWidth.
    const geometry = () => sw.evaluate(async origin => {
      const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
      const [result] = await chrome.scripting.executeScript({ target: { tabId: tab!.id! }, func: () => {
        const root = (chrome as any).dom.openOrClosedShadowRoot(document.getElementById('mattermost-deck-root'));
        const panes = [...root.querySelectorAll('.deck-column-motion > .deck-column')] as HTMLElement[];
        return panes.map(pane => {
          const r = pane.getBoundingClientRect();
          const controls = [...pane.querySelectorAll('.deck-column-header button')] as HTMLElement[];
          const visible = controls.filter(c => c.getBoundingClientRect().width > 0);
          return { x: r.x, y: r.y, width: r.width, height: r.height, controls: visible.length,
            contained: visible.every(c => { const b = c.getBoundingClientRect(); return b.left >= r.left && b.right <= r.right && b.top >= r.top && b.bottom <= r.bottom; }) };
        });
      } });
      return result.result!;
    }, origin);
    const controlsToggle = pane + ' [data-pane-settings-toggle]';
    if ((await inspect(controlsToggle))?.expanded === 'false') await inspect(controlsToggle, true);
    await expect.poll(async () => (await geometry())[0].controls).toBe(3);
    await expect.poll(() => inspect(watch + ' [data-pane-members-menu]')).not.toBeNull();
    expect((await geometry()).every(p => p.contained)).toBe(true);

    await expect.poll(async () => (await inspect('[data-pane-id="watch"] h2'))?.text).toContain(channel.display_name);
    const compactHeader = await sw.evaluate(async origin => {
      const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
      const [result] = await chrome.scripting.executeScript({target:{tabId:tab!.id!},func:()=> {
        const root = (chrome as any).dom.openOrClosedShadowRoot(document.getElementById('mattermost-deck-root'));
        const pane = root.querySelector('.deck-column--channel');
        const heading = pane.querySelector('.deck-column-heading').getBoundingClientRect();
        const actions = pane.querySelector('.deck-column-actions').getBoundingClientRect();
        const actionHit = pane.querySelector('.deck-column-actions > .deck-icon-button').getBoundingClientRect();
        const title = pane.querySelector('.deck-column-heading h2').getBoundingClientRect();
        const buttons = [...pane.querySelectorAll('.deck-pane-settings .deck-pane-update-controls button')].map((b:any)=>b.getBoundingClientRect());
        const header = pane.querySelector('.deck-column-header').getBoundingClientRect();
        const topbar = root.querySelector('.deck-topbar').getBoundingClientRect();
        const scroller = root.querySelector('.deck-scroll-wrap');
        const frame = pane.closest('.deck-pane-frame').getBoundingClientRect();
        return { headerHeight:header.height,
          topbarHeight:topbar.height,
          panePadStart:Number.parseFloat(getComputedStyle(pane).paddingInlineStart),
          panePadEnd:Number.parseFloat(getComputedStyle(pane).paddingInlineEnd),
          topbarToPane:frame.top-topbar.bottom,
          configuredGap:Number.parseFloat(getComputedStyle(scroller).paddingTop),
          hasSubtitle:Boolean(pane.querySelector('[data-pane-channel-subtitle]')),
          actionHeight:actionHit.height,
          controlHeight:pane.querySelector('.deck-pane-settings .deck-pane-update-controls').getBoundingClientRect().height,
          actionsCentered:Math.abs((title.top+title.bottom)-(actions.top+actions.bottom))/2<1,
          titleContained:heading.right <= pane.querySelector(".deck-column-header").getBoundingClientRect().right, titleDescription:pane.querySelector(".deck-pane-title-trigger").getAttribute("aria-description"), buttonRows:new Set(buttons.map((b:any)=>Math.round(b.top))).size,
          buttonCount:buttons.length, minButtonWidth:Math.min(...buttons.map((b:any)=>b.width)) };
      }}); return result.result!;
    }, origin);
    console.log('minimum-width header/control geometry', compactHeader);
    expect(compactHeader.topbarHeight).toBeCloseTo(49, 0);
    expect(compactHeader.configuredGap).toBe(6);
    expect(compactHeader.panePadStart).toBe(8);
    expect(compactHeader.panePadEnd).toBe(12);
    expect(compactHeader.topbarToPane).toBeCloseTo(compactHeader.configuredGap, 0);
    expect(compactHeader.headerHeight).toBeLessThanOrEqual(40);
    expect(compactHeader.hasSubtitle).toBe(false);
    expect(compactHeader.actionHeight).toBeGreaterThanOrEqual(36);
    expect(compactHeader.actionsCentered).toBe(true);
    expect(compactHeader.titleContained).toBe(true);
    expect(compactHeader.titleDescription).toContain("Pane settings");
    expect(compactHeader.buttonCount).toBe(2);
    expect(compactHeader.buttonRows).toBe(1);
    expect(compactHeader.minButtonWidth).toBeGreaterThanOrEqual(28);
    await page.screenshot({path: testInfo.outputPath('minimum-width.png')});
    const headerHeading = '[data-pane-id="watch"] .deck-column-heading';
    await page.mouse.click(30, 30);
    await expect.poll(async () => (await inspect(searchButton))?.opacity).toBe('0');
    const quietHeading = (await inspect(headerHeading))!;
    const headerBounds = (await inspect('[data-pane-id="watch"] .deck-column-header'))!;
    expect(quietHeading.right).toBeLessThanOrEqual(headerBounds.right); // actions keep their own slot, so the heading never overlaps them
    await page.screenshot({path: testInfo.outputPath('header-quiet.png')});
    await page.mouse.move(quietHeading.left + 40, quietHeading.top + 100);
    await expect.poll(async () => (await inspect(searchButton))?.opacity).toBe('1');
    expect((await inspect(headerHeading))!.width).toBe(quietHeading.width);
    await page.screenshot({path: testInfo.outputPath('header-hover.png')});
    const searchToggle = (await inspect('[data-pane-id="watch"] .deck-pane-search-toggle'))!;
    await page.mouse.click(searchToggle.left + 14, searchToggle.top + 14);
    await expect.poll(async () => (await inspect('[data-pane-id="watch"] .deck-pane-search input'))?.width).toBeGreaterThan(0);
    const searchInput = `${watch} .deck-pane-search input`;
    await page.keyboard.type("Favorite");
    const expectQuietSearch = async () => {
      for (const selector of [searchButton, focusButton]) {
        await expect.poll(() => inspect(selector)).toMatchObject({ opacity: '0', pointerEvents: 'none' });
      }
      expect(await inspect(searchInput)).toMatchObject({ inputValue: 'Favorite' });
    };
    await page.mouse.move(30, 30);
    await expectQuietSearch();
    expect((await inspect(searchInput))?.focused).toBe(true);
    await page.mouse.click(30, 30);
    await expectQuietSearch();
    await inspect(searchInput, 'focus');
    await page.keyboard.press('Escape');
    await page.mouse.move(30, 30);
    expect(await inspect(searchButton)).toMatchObject({ opacity: '1', focused: true }); // Escape returns keyboard focus
    expect(await inspect(searchInput)).toBeNull();
    await page.keyboard.press('Tab');
    expect((await inspect(searchButton))!.opacity).toBe('1');
    await inspect(controlsToggle, 'focus');
    await page.keyboard.press('Enter'); // open the settings by keyboard
    await expect.poll(async () => (await inspect(settingsButton))?.expanded).toBe('true');
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await inspect(settingsButton))?.expanded).toBe('false');
    await page.mouse.click(30, 30);
    expect((await inspect(searchButton))!.opacity).toBe('0');
    const clickHeader = async (selector: string) => {
      const bounds = (await inspect(selector))!;
      await page.mouse.move(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2);
      await page.mouse.click(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2);
    };
    await clickHeader(settingsButton);
    await page.mouse.move(30, 30);
    await expect.poll(() => inspect(settingsButton)).toMatchObject({ expanded: 'true', opacity: '1' });
    expect(await inspect(searchButton)).toMatchObject({ opacity: '0', pointerEvents: 'none' });
    await clickHeader(settingsButton);
    await page.mouse.move(30, 30);
    await expect.poll(() => inspect(settingsButton)).toMatchObject({ expanded: 'false', opacity: '1' });

    const clearSearch = `${watch} .deck-pane-search-row button`;
    await clickHeader(searchButton);
    await page.keyboard.type("Favorite");
    await clickHeader(clearSearch);
    await expect.poll(() => inspect(searchInput)).toMatchObject({ inputValue: '', focused: true });
    await clickHeader(clearSearch);
    await page.mouse.move(30, 30);
    await expect.poll(() => inspect(searchInput)).toBeNull();
    await expect.poll(() => inspect(searchButton)).toMatchObject({ opacity: '0', pointerEvents: 'none' });

    await clickHeader(focusButton);
    await page.mouse.move(30, 30);
    await expect.poll(() => inspect(focusButton)).toMatchObject({ pressed: 'true', opacity: '1' });
    expect(await inspect(searchButton)).toMatchObject({ opacity: '0', pointerEvents: 'none' });
    await clickHeader(focusButton);
    await page.mouse.move(30, 30);
    await expect.poll(() => inspect(focusButton)).toMatchObject({ pressed: 'false', opacity: '0' });

    const touch = await context.newCDPSession(page);
    await touch.send('Emulation.setTouchEmulationEnabled', {enabled: true, maxTouchPoints: 1});
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
    expect((await inspect(searchButton))!.opacity).toBe('1');
    await touch.send('Emulation.setTouchEmulationEnabled', {enabled: false});
    await touch.detach();
    const railHandle = ".deck-resizer";
    const railGrip = (await inspect(railHandle))!;
    expect(railGrip).toMatchObject({ width: 14, cursor: "col-resize", resizeLine: null });
    const railX = (railGrip.left + railGrip.right) / 2 + 3;
    const railY = railGrip.top + 92;
    await page.mouse.move(railX, railY);
    await expect.poll(async () => (await inspect(".deck-pointer-tooltip"))?.text).toMatch(/drag/i);
    expect(await inspect(railHandle)).toMatchObject({ background: "rgba(0, 0, 0, 0)", resizeLine: null });
    await page.mouse.down();
    expect(await inspect(railHandle)).toMatchObject({ resizeLine: null });
    await page.mouse.move(railX + 24, railY, { steps: 4 });
    await expect.poll(() => inspect(railHandle)).toMatchObject({ resizeLine: { width: "2px", height: railGrip.height + "px" } });
    await page.mouse.move(railX, railY, { steps: 4 });
    await page.mouse.up();
    await page.mouse.move(12, 12);
    await expect.poll(() => inspect(railHandle)).toMatchObject({ value: railGrip.value, resizeLine: null });
    await expect.poll(() => inspect(".deck-pointer-tooltip")).toBeNull();
    const before = await inspect(handle);
    expect(before).toMatchObject({ width: 20, cursor: "col-resize", resizeLine: null });
    const idleGrip = (await inspect(handle + " > span"))!;
    expect(idleGrip).toMatchObject({ width: 2, height: 28, visibility: "visible" });
    const seamX = (idleGrip.left + idleGrip.right) / 2;
    await page.mouse.move(seamX, before!.top + 100);
    expect(await inspect(handle)).toMatchObject({ background: "rgba(0, 0, 0, 0)", outline: "none", resizeLine: null });
    await expect.poll(async () => (await inspect(handle + " > span"))?.background).not.toBe(idleGrip.background);
    const hoverGrip = (await inspect(handle + " > span"))!;
    expect(hoverGrip).toMatchObject({ width: 2, height: 28 });
    const widthGrip = (await inspect(handle + ' > span'))!;
    const firstPane = (await inspect('[data-pane-id="watch"]'))!;
    const nextPane = (await inspect('[data-pane-id="favorites"]'))!;
    expect(nextPane.left - firstPane.right).toBe(6);
    expect(Math.abs((widthGrip.left + widthGrip.right) / 2 - (firstPane.right + nextPane.left) / 2)).toBeLessThan(1);
    await expect.poll(async () => (await inspect(".deck-pointer-tooltip"))?.text).toContain("Double-click");
    await page.mouse.down();
    await expect.poll(() => inspect(".deck-pointer-tooltip")).toBeNull();
    expect(await inspect(handle)).toMatchObject({ resizeLine: null });
    await page.mouse.move(seamX + 100, before!.top + 100, {steps: 8});
    await expect.poll(() => inspect(handle)).toMatchObject({ resizeLine: { width: "2px", height: before!.height + "px", color: hoverGrip.background } });
    expect(await inspect(handle + " > span")).toMatchObject({ visibility: "hidden" });
    await page.mouse.up();
    await expect.poll(() => inspect(handle)).toMatchObject({ resizeLine: null });
    await expect.poll(async () => (await geometry())[0].width).toBe(400);
    expect((await geometry())[1].width).toBe(300);
    await page.reload();
    await expect.poll(async () => (await inspect(pane))?.width).toBe(400);
    await page.keyboard.press("Tab");
    await inspect(handle, 'focus');
    await expect.poll(() => inspect(handle + " > span")).toMatchObject({ outline: "solid" });
    expect(await inspect(handle)).toMatchObject({ resizeLine: null });
    await page.keyboard.press('ArrowLeft');
    await expect.poll(async () => (await inspect(pane))?.width).toBe(390);
    await page.keyboard.press('Home');
    await expect.poll(async () => (await inspect(pane))?.width).toBe(300);
    // Open Views through its real button and switch layout.
    await inspect('[aria-controls="mattermost-deck-views-menu"]', true);
    await expect.poll(async () => (await inspect('.deck-layout-mode'))?.text).toContain('Stacked rows');
    const modeLeft = (await inspect('.deck-layout-mode button:first-child'))!;
    const modeRight = (await inspect('.deck-layout-mode button:last-child'))!;
    expect(Math.abs(modeLeft.width - modeRight.width)).toBeLessThan(1);
    await inspect('.deck-layout-mode button:nth-child(2)', true);
    await expect.poll(async () => (await inspect('.deck-balance-rows'))?.width ?? 0).toBeGreaterThan(0);
    const balance = (await inspect('.deck-balance-rows'))!;
    expect(Math.abs(modeLeft.left - balance.left)).toBeLessThan(1);
    expect(Math.abs(modeRight.right - balance.right)).toBeLessThan(1);
    await expect.poll(async () => (await geometry())[2].y > (await geometry())[0].y + 100).toBe(true);
    const grid = await geometry();
    expect(grid[0].y).toBe(grid[1].y);
    expect(grid[2].y).toBe(grid[3].y);
    expect(grid[2].y - grid[0].y - grid[0].height).toBeCloseTo(6, 1);
    expect(Math.abs(grid[0].height - grid[2].height)).toBeLessThan(2);
    expect(grid.every(p => p.contained)).toBe(true);
    // Resize the row boundary with a real pointer and retain the ratio after reload.
    const divider = '.deck-row-resize';
    const boundary = (await inspect(divider))!;
    expect(boundary).toMatchObject({ height: 12, cursor: "row-resize", resizeLine: null });
    const rowGrip = (await inspect(divider + " > span"))!;
    expect(rowGrip).toMatchObject({ width: 28, height: 2 });
    expect((rowGrip.top + rowGrip.bottom) / 2 - (grid[0].y + grid[0].height)).toBeCloseTo(3, 1);
    const dragX = boundary.left + 40;
    const dragY = (rowGrip.top + rowGrip.bottom) / 2;
    await page.mouse.move(dragX, dragY);
    expect(await inspect(divider)).toMatchObject({ background: "rgba(0, 0, 0, 0)", resizeLine: null });
    await page.mouse.down();
    expect(await inspect(divider)).toMatchObject({ resizeLine: null });
    await page.mouse.move(dragX, dragY + (grid[0].height + grid[2].height) * 0.15, {steps: 8});
    await expect.poll(() => inspect(divider)).toMatchObject({ resizeLine: { height: "2px" } });
    await page.mouse.up();
    await expect.poll(() => inspect(divider)).toMatchObject({ resizeLine: null, value: '65' });
    const resized = await geometry();
    expect(resized[0].height / (resized[0].height + resized[2].height)).toBeCloseTo(0.65, 2);

    await page.reload();
    await expect.poll(async () => (await inspect('.deck-columns--two-rows'))?.width).toBeGreaterThan(0);
    await expect.poll(async () => (await geometry())?.length ?? 0).toBe(4);
    await expect.poll(async () => (await inspect(divider))?.value).toBe('65');
    await inspect(divider, 'focus');
    await page.keyboard.press('ArrowUp');
    await expect.poll(async () => (await inspect(divider))?.value).toBe('63');
    const resetBoundary = (await inspect(divider))!;
    await page.mouse.dblclick(resetBoundary.left + 40, resetBoundary.top + 6);
    await expect.poll(async () => (await inspect(divider))?.value).toBe('50');
    const equalBoundary = (await inspect(divider))!;
    await page.mouse.move(equalBoundary.left + 40, equalBoundary.top + 6);
    await page.mouse.down();
    await page.mouse.move(equalBoundary.left + 40, equalBoundary.top + 80);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect.poll(async () => (await inspect(divider))?.value).toBe('50');
    await inspect(divider, 'focus');
    await page.keyboard.press('Shift+ArrowDown');
    await expect.poll(async () => (await inspect(divider))?.value).toBe('60');

    await expect.poll(async () => (await inspect(pane + ' .deck-card--post'))?.text).toContain(post.message);
    await expect.poll(async () => (await inspect('.deck-column--saved .deck-card--post'))?.text).toContain(post.message);
    await page.screenshot({path: testInfo.outputPath('two-rows.png')});
    // In short rows, the overlay never moves the trigger or resizes the post viewport.
    const collapseToggle = '[data-pane-id="watch2"] [data-pane-settings-toggle]';
    const bodySelector = '[data-pane-id="watch2"] .deck-column-body';
    const closedToggle = (await inspect(collapseToggle))!;
    const originalBody = (await inspect(bodySelector))!;
    expect(closedToggle.expanded).toBe('false');
    await page.mouse.move(closedToggle.left + 14, closedToggle.top + 14);
    for (let cycle = 0; cycle < 3; cycle++) {
      await page.mouse.down(); await page.mouse.up();
      await expect.poll(async () => (await inspect(collapseToggle))?.expanded).toBe('true');
      expect((await inspect(collapseToggle))!.left).toBe(closedToggle.left);
      expect((await inspect(collapseToggle))!.top).toBe(closedToggle.top);
      const body = (await inspect(bodySelector))!;
      expect(body.clientHeight).toBe(originalBody.clientHeight);
      expect(body.scrollHeight).toBe(originalBody.scrollHeight);
      const overlay = (await inspect('[data-pane-id="watch2"] .deck-pane-settings:popover-open'))!;
      expect(overlay.top).toBeGreaterThanOrEqual(0);
      expect(overlay.bottom).toBeLessThanOrEqual(900);
      await page.mouse.down(); await page.mouse.up();
      await expect.poll(async () => (await inspect(collapseToggle))?.expanded).toBe('false');
      expect((await inspect(collapseToggle))!.left).toBe(closedToggle.left);
      expect((await inspect(collapseToggle))!.top).toBe(closedToggle.top);
    }
    await page.mouse.down(); await page.mouse.up();
    await expect.poll(async () => (await inspect(collapseToggle))?.expanded).toBe('true');
    const detachedOverlay = (await inspect('[data-pane-id="watch2"] .deck-pane-settings:popover-open'))!;
    await page.mouse.move(detachedOverlay.left + 35, detachedOverlay.top + 35);
    await page.mouse.wheel(0, 350);
    expect((await inspect(bodySelector))!.scrollTop).toBe(originalBody.scrollTop);
    expect((await inspect(collapseToggle))!.left).toBe(closedToggle.left);
    expect((await inspect(collapseToggle))!.top).toBe(closedToggle.top);
    expect((await inspect('[data-pane-id="watch2"] .deck-column'))!.scrollTop).toBe(0);
    await page.screenshot({path: testInfo.outputPath('fixed-collapse-header.png')});
    await page.mouse.click(closedToggle.left + 14, closedToggle.top + 14);
    await expect.poll(async () => (await inspect(collapseToggle))?.expanded).toBe('false');
    // The lower row can be resized independently, and cancellation never saves.
    const lowerHandle = '.deck-column-row:nth-child(2) .deck-column-resize';
    const low = (await inspect(lowerHandle))!;
    await page.mouse.move(low.left + 5, low.top + 80);
    await page.mouse.down();
    await page.mouse.move(low.left + 85, low.top + 80, {steps: 5});
    await page.keyboard.press('Escape');
    await page.mouse.up();
    expect((await geometry())[2].width).toBe(300);
    await inspect(lowerHandle, 'focus');
    await page.keyboard.press('End');
    // Keep the drag fixture at 480px within the expanded range.
    for (let step = 0; step < 8; step++) await page.keyboard.press('Shift+ArrowLeft');
    await expect.poll(async () => (await geometry())[2].width).toBe(480);
    expect((await geometry())[0].width).toBe(300);
    expect((await geometry())[1].x).toBe(grid[1].x);
    const lowerNeighborX = (await geometry())[3].x;
    await inspect(handle, 'focus');
    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => (await geometry())[0].width).toBe(310);
    expect((await geometry())[3].x).toBe(lowerNeighborX);
    await page.keyboard.press('Home');
    await inspect(lowerHandle, 'focus');
    await page.keyboard.press('Home');
    // Focus mode fills the rail and returns to the same two-row layout.
    await inspect('[data-pane-id="watch2"] .deck-pane-search-toggle', true);
    await expect.poll(async () => (await inspect('[data-pane-id="watch2"] .deck-pane-search-toggle'))?.expanded).toBe("true");
    await inspect(controlsToggle, true);
    await inspect(pane + ' [data-pane-control="focus"]', true);
    await expect.poll(async () => (await inspect('.deck-columns--focus'))?.width).toBeGreaterThan(800);
    // A search left open on the hidden pane cannot intercept Escape.
    await inspect(pane + ' .deck-column-header [data-pane-control="focus"][aria-pressed="true"]', 'focus');
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await inspect('.deck-columns--two-rows'))?.width).toBeGreaterThan(0);
    await inspect('[data-pane-id="watch2"] .deck-pane-search-toggle', true);

    await inspect('[aria-controls="mattermost-deck-views-menu"]', true);
    await inspect('.deck-save-current-set', true);
    await expect.poll(async () => (await inspect('.deck-save-view-dialog[open]'))?.text).toContain('Name this saved view');
    await page.keyboard.insertText('Two-row workspace');
    await page.keyboard.press('Enter');
    await expect.poll(() => inspect('.deck-save-view-dialog[open]')).toBeNull();
    await expect.poll(async () => {
      const data = await sw.evaluate(() => chrome.storage.local.get('mattermostDeck.savedViews.v1'));
      const stored = data['mattermostDeck.savedViews.v1'];
      const views = typeof stored === 'string' ? JSON.parse(stored) : stored;
      return {mode: views?.[0]?.layoutMode, split: views?.[0]?.rowSplit};
    }).toEqual({mode: 'twoRows', split: 60});
    await inspect('[aria-controls="mattermost-deck-views-menu"]', true);
    await inspect('.deck-layout-mode button:first-child', true);
    await expect.poll(async () => { const g = await geometry(); return g.length === 4 && g.every(p => p.y === g[0].y); }).toBe(true);
    await expect.poll(async () => (await inspect(handle))?.width).toBeGreaterThan(0);
    expect(await inspect(divider)).toBeNull();
    const rowEdge = (await inspect(pane))!;
    await page.mouse.move(rowEdge.right - 2, (rowEdge.top + rowEdge.bottom) / 2);
    await page.mouse.down();
    await page.mouse.move(rowEdge.right + 68, (rowEdge.top + rowEdge.bottom) / 2, {steps: 8});
    await page.mouse.up();
    await expect.poll(async () => (await inspect(pane))?.width).toBe(370);
    await inspect(pane + ' .deck-column-header [data-pane-control="focus"]', true);
    await expect.poll(async () => (await inspect('.deck-columns--focus'))?.width).toBeGreaterThan(800);
    // Loading a saved arrangement exits focus even if it contains the same pane ID.
    await inspect('[aria-controls="mattermost-deck-views-menu"]', true);
    await inspect('.deck-add-menu--views .deck-add-item--recent', true);
    await expect.poll(() => inspect('.deck-columns--focus')).toBeNull();
    await expect.poll(async () => (await inspect(divider))?.value).toBe('60');
    await expect.poll(async () => (await inspect('.deck-columns--two-rows'))?.width).toBeGreaterThan(0);

    await inspect('[aria-controls="mattermost-deck-views-menu"]', true);
    await page.screenshot({ path: testInfo.outputPath('layout-only-views.png') });
    expect(await inspect('.deck-menu-row--view')).toBeNull();
    expect((await inspect('#mattermost-deck-views-menu'))?.text).toContain('Reorder panes');
    await inspect('.deck-reset-row-heights', true);
    await expect.poll(async () => (await inspect(divider))?.value).toBe('50');
    await inspect('[aria-controls="mattermost-deck-views-menu"]', true);
    await page.reload();
    await expect.poll(async () => (await inspect(divider))?.value).toBe('50');

    // Both rows overflow: native horizontal wheel input must affect only the hovered row.
    for (let row = 1; row <= 2; row++) {
      for (let column = 1; column <= 2; column++) {
        await inspect('.deck-column-row:nth-child(' + row + ') .deck-pane-frame:nth-child(' + column + ') .deck-column-resize', 'focus');
        await page.keyboard.press('End');
        // Keep the drag fixture at 480px within the expanded range.
        for (let step = 0; step < 8; step++) await page.keyboard.press('Shift+ArrowLeft');
      }
    }
    const rowScroll = (action = '') => sw.evaluate(async ({origin, action}) => {
      const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
      const [result] = await chrome.scripting.executeScript({target:{tabId:tab!.id!},func:(action) => {
        const root = (chrome as any).dom.openOrClosedShadowRoot(document.getElementById('mattermost-deck-root'));
        const scrollers = [...root.querySelectorAll('.deck-row-scroll')] as HTMLElement[];
        if (action === 'end') scrollers.forEach(row => { row.scrollLeft = row.scrollWidth; });
        if (action === 'endOuter') root.querySelector('.deck-scroll-wrap').scrollLeft = root.querySelector('.deck-scroll-wrap').scrollWidth;
        if (action === 'resetOuter') root.querySelector('.deck-scroll-wrap').scrollLeft = 0;
        if (action === 'reset') scrollers.forEach(row => { row.scrollLeft = 0; });
        return { outer: root.querySelector('.deck-scroll-wrap').scrollLeft, rows: scrollers.map(row => ({
          left: row.scrollLeft, max: row.scrollWidth - row.clientWidth, x: row.getBoundingClientRect().left, y: row.getBoundingClientRect().top,
        })) };
      }, args:[action]});
      return result.result!;
    }, {origin, action});
    const scroll = await rowScroll('reset');
    expect(scroll.rows.every(row => row.max > 0)).toBe(true);
    const fixedBoundary = (await inspect(divider))!;
    await page.mouse.move(scroll.rows[0].x + 100, scroll.rows[0].y + 80);
    await page.mouse.wheel(180, 0);
    await expect.poll(async () => (await rowScroll()).rows[0].left).toBeGreaterThan(0);
    expect((await rowScroll()).rows[1].left).toBe(0);
    const topLeft = (await rowScroll()).rows[0].left;
    await page.mouse.move(scroll.rows[1].x + 100, scroll.rows[1].y + 80);
    await page.mouse.wheel(140, 0);
    await expect.poll(async () => (await rowScroll()).rows[1].left).toBeGreaterThan(0);
    expect((await rowScroll()).rows[0].left).toBe(topLeft);
    expect((await rowScroll()).outer).toBe(0);
    expect((await inspect(divider))!.left).toBe(fixedBoundary.left);
    await page.screenshot({path:testInfo.outputPath('independent-scroll.png')});
    await rowScroll('reset');

    const rowLayout = () => sw.evaluate(async origin => {
      const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
      const [result] = await chrome.scripting.executeScript({target:{tabId:tab!.id!},func:() => {
        const root = (chrome as any).dom.openOrClosedShadowRoot(document.getElementById('mattermost-deck-root'));
        return [...root.querySelectorAll('.deck-row-scroll')].map((row:any) => [...row.querySelectorAll('.deck-pane-frame')].map((pane:any) => pane.dataset.paneId));
      }}); return result.result as string[][];
    },origin);
    const order = () => sw.evaluate(async () => {
      const data = await chrome.storage.local.get('mattermostDeck.layout.v1');
      const raw = data['mattermostDeck.layout.v1'];
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return (Array.isArray(parsed) ? parsed : parsed.columns).map((p:any) => p.id);
    });
    await rowScroll('reset');
    await inspect('[data-pane-id="watch"] .deck-pane-search-toggle', true);
    await inspect('[data-pane-id="watch"] .deck-pane-search input', 'focus');
    await page.keyboard.type('Favorite');
    const paneIdentity = (save: boolean) => sw.evaluate(async ({origin, save}) => {
      const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
      const [result] = await chrome.scripting.executeScript({target:{tabId:tab!.id!},func:(save) => {
        const root = (chrome as any).dom.openOrClosedShadowRoot(document.getElementById('mattermost-deck-root'));
        const nodes = [...root.querySelectorAll('.deck-pane-frame')].map((frame: any) => ({id: frame.dataset.paneId, frame, body: frame.querySelector('.deck-column-body')}));
        if (save) root.__paneIdentity = nodes;
        return root.__paneIdentity.every((old: any) => nodes.some((node: any) => node.id === old.id && node.frame === old.frame && node.body === old.body));
      },args:[save]});
      return result.result;
    },{origin,save});
    await sw.evaluate(async origin => {
      const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
      await chrome.scripting.executeScript({target:{tabId:tab!.id!},func:() => {
        const root = (chrome as any).dom.openOrClosedShadowRoot(document.getElementById('mattermost-deck-root'));
        // This short feed doesn't need to scroll normally. Give it a real
        // overflow viewport to verify scroll restoration during reparenting.
        const body = root.querySelector('[data-pane-id="watch"] .deck-column-body') as HTMLElement;
        body.style.maxHeight = "62px";
        body.style.overflowY = "auto";
        body.scrollTop = 30;
      }});
    },origin);
    const scrollBeforeMove = (await inspect('[data-pane-id="watch"] .deck-column-body'))!.scrollTop;
    expect(scrollBeforeMove).toBeGreaterThan(0);
    await paneIdentity(true);
    const readsBeforeMove = postReads;
    const sourceTitle = (await inspect('[data-pane-id="watch"] h2'))!;
    const lowerTarget = (await inspect('[data-pane-id="watch2"]'))!;
    await page.mouse.move(sourceTitle.left + 35, sourceTitle.top + 8);
    await page.mouse.down();
    // The target's header/body are merge/swap zones. The 6px gap after it
    // is the insertion zone for this cross-row move.
    await page.mouse.move(lowerTarget.right + 3, lowerTarget.top + 30, {steps: 10});
    await expect.poll(() => inspect('.deck-column-row:nth-child(2) .deck-drop-placeholder')).toMatchObject({ borderStyle: 'dashed', width: 480 });
    const slot = (await inspect('.deck-drop-placeholder'))!;
    expect(slot.borderStyle).toBe('dashed');
    expect(slot.width).toBe(480);
    expect((await inspect('.deck-drag-ghost'))!.width).toBeGreaterThan(0);
    expect((await inspect('[data-pane-id="watch"]'))!.width).toBe(0);
    // A stationary pointer must not make the slot oscillate between neighbours.
    await page.waitForTimeout(250);
    expect((await inspect('.deck-drop-placeholder'))!.left).toBe(slot.left);
    expect((await inspect('.deck-drop-placeholder'))!.top).toBe(slot.top);
    await page.screenshot({path: testInfo.outputPath('drag-between-rows.png')});
    await sw.evaluate(() => chrome.storage.local.set({'mattermostDeck.theme.v1': 'dark'}));
    await expect.poll(async () => (await inspect('.deck-shell[data-theme="dark"]'))?.width).toBeGreaterThan(0);
    await page.screenshot({path: testInfo.outputPath('drag-between-rows-dark.png')});
    await sw.evaluate(() => chrome.storage.local.set({'mattermostDeck.theme.v1': 'light'}));
    await expect.poll(async () => (await inspect('.deck-shell[data-theme="light"]'))?.width).toBeGreaterThan(0);
    await page.mouse.up();
    await expect.poll(order).toEqual(['favorites', 'watch2', 'watch', 'saved']);
    expect(await rowLayout()).toEqual([['favorites'], ['watch2', 'watch', 'saved']]);
    expect(await paneIdentity(false)).toBe(true);
    expect((await inspect('[data-pane-id="watch"] .deck-column-body'))!.scrollTop).toBe(scrollBeforeMove);
    await sw.evaluate(async origin => {
      const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
      await chrome.scripting.executeScript({ target: { tabId: tab!.id! }, func: () => {
        const root = (chrome as any).dom.openOrClosedShadowRoot(document.getElementById("mattermost-deck-root"));
        const body = root.querySelector('[data-pane-id="watch"] .deck-column-body') as HTMLElement;
        body.style.removeProperty("max-height");
        body.style.removeProperty("overflow-y");
      } });
    }, origin);
    expect((await inspect('[data-pane-id="watch"] .deck-pane-search input'))!.inputValue).toBe('Favorite');
    await page.waitForTimeout(500);
    expect(postReadPaths.slice(readsBeforeMove)).toEqual([]);
    expect(postReads).toBe(readsBeforeMove);
    await expect.poll(async () => await inspect('.deck-pane-frame[style*="translate"]')).toBeNull();
    expect((await inspect('[data-pane-id="watch"]'))!.left).toBe(slot.left);
    expect((await inspect('[data-pane-id="watch"]'))!.top).toBe(slot.top);
    expect(await inspect('.deck-drop-placeholder')).toBeNull();
    expect(await inspect('.deck-drag-ghost')).toBeNull();
    await page.reload();
    await expect.poll(async () => (await geometry())?.length ?? 0).toBe(4);
    expect(await order()).toEqual(['favorites', 'watch2', 'watch', 'saved']);
    await inspect('[aria-controls="mattermost-deck-views-menu"]', true);
    await inspect('.deck-layout-mode button:first-child', true);
    // A layout change can persist before the physical row movement settles.
    await expect.poll(() => inspect('.deck-columns--two-rows')).toBeNull();
    await expect.poll(() => inspect('.deck-pane-frame[style*="translate"]')).toBeNull();
    const firstTitle = (await inspect('[data-pane-id="favorites"] h2'))!;
    const secondPane = (await inspect('[data-pane-id="watch2"]'))!;
    await page.mouse.move(firstTitle.left + firstTitle.width / 2, firstTitle.top + firstTitle.height / 2);
    await page.mouse.down();
    await page.mouse.move(secondPane.left + secondPane.width * 0.75, secondPane.top + 35, {steps: 10});
    await expect.poll(async () => (await inspect('[data-pane-id="watch2"][data-drop-side="after"]'))?.width).toBeGreaterThan(0);
    await page.mouse.up();
    await expect.poll(order).toEqual(['watch2', 'favorites', 'watch', 'saved']);
    await expect.poll(async () => await inspect('.deck-pane-frame[style*="translate"]')).toBeNull();
    const cancelTitle = (await inspect('[data-pane-id="watch2"] h2'))!;
    const cancelTarget = (await inspect('[data-pane-id="favorites"]'))!;
    await page.mouse.move(cancelTitle.left + 30, cancelTitle.top + 8);
    await page.mouse.down();
    await page.mouse.move(cancelTarget.left + 270, cancelTarget.top + 30, {steps: 10});
    await page.keyboard.press('Escape');
    await page.mouse.up();
    expect(await order()).toEqual(['watch2', 'favorites', 'watch', 'saved']);
    expect(await inspect('.deck-columns--dragging')).toBeNull();
    expect(await inspect('.deck-drop-placeholder')).toBeNull();
    expect(await inspect('.deck-drag-ghost')).toBeNull();
    // Escape must also cancel immediately when the host app takes keyboard focus.
    const escapedTitle = (await inspect('[data-pane-id="watch2"] h2'))!;
    await page.mouse.move(escapedTitle.left + 30, escapedTitle.top + 8);
    await page.mouse.down();
    await page.mouse.move(cancelTarget.left + 270, cancelTarget.top + 30, {steps: 10});
    await expect.poll(async () => (await inspect('.deck-drop-placeholder'))?.width).toBeGreaterThan(0);
    await page.evaluate(() => { document.body.tabIndex = -1; document.body.focus({preventScroll: true}); });
    await page.keyboard.press('Escape');
    expect(await inspect('.deck-drop-placeholder')).toBeNull();
    expect(await inspect('.deck-drag-ghost')).toBeNull();
    expect(await inspect('.deck-columns--dragging')).toBeNull();
    await page.mouse.move(cancelTarget.left + 200, cancelTarget.top + 40);
    await page.mouse.up();
    expect(await order()).toEqual(['watch2', 'favorites', 'watch', 'saved']);
    // Releasing outside the deck cancels instead of accepting the last hovered slot.
    const outsideTitle = (await inspect('[data-pane-id="watch2"] h2'))!;
    await page.mouse.move(outsideTitle.left + 30, outsideTitle.top + 8);
    await page.mouse.down();
    await page.mouse.move(cancelTarget.left + 270, cancelTarget.top + 30, {steps: 10});
    await page.mouse.move(30, 30, {steps: 5});
    await expect.poll(async () => (await inspect('.deck-drag-ghost--outside'))?.opacity).toBe('0.5');
    await page.mouse.up();
    expect(await order()).toEqual(['watch2', 'favorites', 'watch', 'saved']);
    expect(await inspect('.deck-drop-placeholder')).toBeNull();
    expect(await inspect('.deck-drag-ghost')).toBeNull();
    expect((await inspect('[data-pane-id="watch2"]'))!.width).toBe(480);
    // After cancellations, a reverse move still commits and leaves React's DOM usable.
    const reverseTitle = (await inspect('[data-pane-id="favorites"] h2'))!;
    const reverseTarget = (await inspect('[data-pane-id="watch2"]'))!;
    await page.mouse.move(reverseTitle.left + 25, reverseTitle.top + 8);
    await page.mouse.down();
    await page.mouse.move(reverseTarget.left + 80, reverseTarget.top + 30, {steps: 10});
    await page.mouse.up();
    await expect.poll(order).toEqual(['favorites', 'watch2', 'watch', 'saved']);
    await page.reload();
    await expect.poll(async () => (await geometry())?.length ?? 0).toBe(4);
    expect(await order()).toEqual(['favorites', 'watch2', 'watch', 'saved']);
    // Add controls belong to the scroll content, never a permanently reserved strip.
    const viewport = (await inspect('.deck-scroll-wrap'))!;
    expect((await inspect('.deck-column-add-button'))!.left).toBeGreaterThan(viewport.right);
    await rowScroll('endOuter');
    const rowAdd = (await inspect('.deck-column-add-button'))!;
    expect(rowAdd.right).toBeLessThanOrEqual(viewport.right);
    await page.mouse.click(rowAdd.left + 18, rowAdd.top + 18);
    await expect.poll(async () => (await inspect('.deck-add-menu--tail'))?.width).toBeGreaterThan(0);
    await rowScroll('resetOuter');
    await expect.poll(async () => await inspect('.deck-add-menu--tail')).toBeNull();
    await inspect('[aria-controls="mattermost-deck-views-menu"]', true);
    await inspect('.deck-layout-mode button:last-child', true);
    expect(await rowLayout()).toEqual([['favorites'], ['watch2', 'watch', 'saved']]);
    await page.screenshot({path: testInfo.outputPath('independent-row-counts.png')});
    await inspect('.deck-balance-rows', true);
    await expect.poll(rowLayout).toEqual([['favorites', 'watch2'], ['watch', 'saved']]);
    await rowScroll('reset');
    expect((await inspect('.deck-columns--two-rows'))!.paddingRight).toBe('0px');
    for (const row of [1, 2]) {
      const scroller = (await inspect('.deck-column-row:nth-child(' + row + ') .deck-row-scroll'))!;
      const add = (await inspect('.deck-column-row:nth-child(' + row + ') .deck-column-add-button'))!;
      expect(add.left).toBeGreaterThanOrEqual(scroller.right);
    }
    await page.screenshot({path: testInfo.outputPath('add-button-hidden.png')});
    await rowScroll('end');
    for (const row of [1, 2]) {
      const scroller = (await inspect('.deck-column-row:nth-child(' + row + ') .deck-row-scroll'))!;
      const add = (await inspect('.deck-column-row:nth-child(' + row + ') .deck-column-add-button'))!;
      expect(add.right).toBeLessThanOrEqual(scroller.right);
    }
    await page.screenshot({path: testInfo.outputPath('add-button-at-end.png')});
    const lowerAddSelector = '.deck-column-row:nth-child(2) .deck-column-add-button';
    const lowerAdd = (await inspect(lowerAddSelector))!;
    await page.mouse.move(lowerAdd.left + 18, lowerAdd.top + 18);
    await expect.poll(async () => (await inspect(".deck-pointer-tooltip"))?.text).toBe("Add pane to the right");
    await expect.poll(async () => (await inspect(lowerAddSelector + "[data-deck-tooltip]:not([title])"))?.width).toBeGreaterThan(0);
    await page.screenshot({path: testInfo.outputPath('add-pane-unified-tooltip.png')});
    await page.mouse.click(lowerAdd.left + 18, lowerAdd.top + 18);
    await expect.poll(() => inspect(".deck-pointer-tooltip")).toBeNull();
    await expect.poll(async () => (await inspect('.deck-add-menu--tail'))?.width).toBeGreaterThan(0);
    expect((await inspect('.deck-column-row:first-child .deck-column-add-button'))!.expanded).toBe('false');
    expect((await inspect('.deck-column-row:nth-child(2) .deck-column-add-button'))!.expanded).toBe('true');
    await inspect('.deck-add-menu--tail .deck-add-item', true);
    await expect.poll(async () => (await order()).length).toBe(5);
    expect((await rowLayout()).map(row => row.length)).toEqual([2, 3]);
    // Use a viewport that puts the width-responsive header into compact mode.
    await page.setViewportSize({width: 900, height: 900});
    await expect.poll(() => inspect('.deck-topbar--collapsed')).not.toBeNull();
    await inspect('.deck-actions-wrap > button', true);
    await expect.poll(async () => (await inspect('.deck-add-menu--compact'))?.width).toBeGreaterThan(0);
    const overlap = await sw.evaluate(async origin => {
      const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
      const [result] = await chrome.scripting.executeScript({target:{tabId:tab!.id!},func:() => {
        const root = (chrome as any).dom.openOrClosedShadowRoot(document.getElementById('mattermost-deck-root'));
        const menu = root.querySelector('.deck-add-menu--compact').getBoundingClientRect();
        const divider = root.querySelector('.deck-row-resize').getBoundingClientRect();
        const left = Math.max(menu.left, divider.left), right = Math.min(menu.right, divider.right);
        const top = Math.max(menu.top, divider.top), bottom = Math.min(menu.bottom, divider.bottom);
        const target = root.elementFromPoint((left+right)/2, (top+bottom)/2);
        return {width:right-left,height:bottom-top,menuReceivesPointer:!!target?.closest('.deck-add-menu--compact')};
      }}); return result.result!;
    },origin);
    expect(overlap.width).toBeGreaterThan(0);
    expect(overlap.height).toBeGreaterThan(0);
    expect(overlap.menuReceivesPointer).toBe(true);
    const compactMenuText = (await inspect('.deck-add-menu--compact'))!.text!;
    expect(compactMenuText.indexOf('Views')).toBeLessThan(compactMenuText.indexOf('Add pane'));
    await page.screenshot({path:testInfo.outputPath('menu-over-row-divider.png')});
    await inspect('.deck-actions-wrap > button', true);
    await page.setViewportSize({width:1600,height:900});
    // Wait for the rail's resize transition before reading drag coordinates.
    await expect.poll(async () => Math.round((await inspect('.deck-shell'))?.width ?? 0)).toBe(900);
    const dragToRow = async (id: string, row: number, cancel = false) => {
      await rowScroll('reset');
      const title = (await inspect('[data-pane-id="' + id + '"] h2'))!;
      const destination = (await inspect('.deck-column-row:nth-child(' + (row + 1) + ') .deck-row-scroll'))!;
      await page.mouse.move(title.left + 30, title.top + 8);
      await page.mouse.down();
      await page.mouse.move(destination.left + 50, destination.top + 35, {steps:10});
      if (cancel) await page.keyboard.press('Escape');
      await page.mouse.up();
      await expect.poll(async () => await inspect('.deck-pane-frame[style*="translate"]')).toBeNull();
    };
    await dragToRow('favorites', 1);
    await expect.poll(async () => (await rowLayout()).map(row => row.length)).toEqual([1,4]);
    await dragToRow('watch2', 1);
    await expect.poll(async () => (await rowLayout()).map(row => row.length)).toEqual([0,5]);
    await dragToRow('watch2', 0, true);
    expect((await rowLayout()).map(row => row.length)).toEqual([0,5]);
    await dragToRow('watch2', 0);
    await expect.poll(async () => (await rowLayout()).map(row => row.length)).toEqual([1,4]);
    await page.reload();
    await expect.poll(async () => (await rowLayout())?.map(row => row.length)).toEqual([1,4]);
    await page.screenshot({path:testInfo.outputPath('row-placement-restored.png')});
    await inspect('[aria-controls="mattermost-deck-views-menu"]', true);
    await inspect('[aria-controls="mattermost-deck-views-menu"]', true);
    await inspect('[data-pane-id="watch2"] [data-pane-settings-toggle]', 'focus');
    await page.keyboard.press('F2');
    await expect.poll(async () => !!(await inspect('.deck-rename-dialog[open]'))).toBe(true);
    await page.keyboard.insertText('Review queue');
    await page.keyboard.press('Enter');
    await inspect('[aria-controls="mattermost-deck-views-menu"]', true);
    await expect.poll(async () => (await inspect('[data-pane-id="watch2"] h2'))?.text).toContain('Review queue');
    await inspect('.deck-save-current-set', true);
    await expect.poll(async () => (await inspect('.deck-save-view-dialog[open]'))?.text).toContain('Name this saved view');
    await page.keyboard.insertText('Uneven rows');
    await page.keyboard.press('Enter');
    await expect.poll(() => inspect('.deck-save-view-dialog[open]')).toBeNull();
    await inspect('[aria-controls="mattermost-deck-views-menu"]', true);
    await inspect('.deck-balance-rows', true);
    await expect.poll(async () => (await rowLayout()).map(row => row.length)).toEqual([3,2]);
    await inspect('[aria-controls="mattermost-deck-views-menu"]', true);
    await inspect('[data-pane-id="watch2"] [data-pane-settings-toggle]', 'focus');
    await page.keyboard.press('F2');
    await expect.poll(async () => (await inspect('.deck-rename-dialog input'))?.inputValue).toBe('Review queue');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Enter');
    await inspect('[aria-controls="mattermost-deck-views-menu"]', true);
    await inspect('Uneven rows', 'text');
    await expect.poll(async () => (await inspect('[data-pane-id="watch2"] h2'))?.text).toContain('Review queue');
    await expect.poll(async () => (await rowLayout()).map(row => row.length)).toEqual([1,4]);
    await rowScroll('reset');
    await inspect('[data-pane-id="favorites"] [data-pane-settings-toggle]', true);
    await inspect('[data-pane-id="favorites"] [data-pane-control="focus"]', true);
    await expect.poll(async () => (await inspect('[data-pane-id="favorites"]'))?.width).toBeGreaterThan(800);
    await inspect('[data-pane-id="favorites"] .deck-column-header [data-pane-control="focus"][aria-pressed="true"]', true);
    await expect.poll(async () => (await rowLayout()).map(row => row.length)).toEqual([1,4]);
    await rowScroll('end');
    await inspect('.deck-column-row:first-child .deck-column-add-button', true);
    await inspect('.deck-add-menu--tail .deck-add-item', true);
    await expect.poll(async () => (await rowLayout()).map(row => row.length)).toEqual([2,4]);
    const finalRows = await rowLayout();
    expect(await order()).toEqual(finalRows.flat());

    // Adding rows keeps the previous layout, and each extra row has an
    // independent resize control rather than squeezing its neighbors.
    for (const count of [3, 4]) {
      await inspect('.deck-row-add-button', true);
      await expect.poll(() => inspect('.deck-add-menu--tail')).not.toBeNull();
      await inspect('.deck-add-menu--tail .deck-add-item', true);
      await expect.poll(async () => (await rowLayout()).length).toBe(count);
    }
    await inspect('.deck-column-row:first-child .deck-row-resize--individual', 'focus');
    const goToTop = () => sw.evaluate(async origin => {
      const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
      await chrome.scripting.executeScript({ target: { tabId: tab!.id! }, func: () => {
        const host = document.getElementById("mattermost-deck-root");
        const root = host && (chrome as any).dom.openOrClosedShadowRoot(host);
        root.querySelector(".deck-scroll-wrap").scrollTop = 0;
      } });
    }, origin);
    await page.waitForTimeout(450);
    await goToTop();
    const sizes = async () => await Promise.all([1,2,3,4].map(async n => {
      const view = await inspect(`.deck-column-row:nth-child(${n})`);
      return view ? Math.round(view.bottom - view.top) : 0;
    }));
    const initial = await sizes();
    const individualDivider = '.deck-column-row:first-child .deck-row-resize--individual';
    const grip = (await inspect(individualDivider))!;
    await page.mouse.move(grip.left + 48, grip.top + 6);
    await expect.poll(async () => (await inspect(".deck-pointer-tooltip"))?.text).toContain("Double-click or press Home");
    expect(await inspect(individualDivider)).toMatchObject({ background: "rgba(0, 0, 0, 0)", resizeLine: null });
    await page.mouse.down();
    await page.mouse.move(grip.left + 48, grip.top + 110, { steps: 8 });
    await expect.poll(() => inspect(individualDivider)).toMatchObject({ resizeLine: { height: "2px" } });
    await page.mouse.up();
    const enlarged = [initial[0] + 104, ...initial.slice(1)];
    await expect.poll(sizes).toEqual(enlarged);
    await page.reload();
    await expect.poll(async () => (await rowLayout())?.length).toBe(4);
    await expect.poll(sizes).toEqual(enlarged);
    await page.screenshot({path:testInfo.outputPath('four-rows-with-individual-heights.png')});

    await sw.evaluate(async () => {
      // An older install is eligible for both notices in a multi-pane
      // manual layout. Dismiss the newer one to exercise the older notice.
      await chrome.storage.local.remove("mattermostDeck.postDisplayDefault.v1");
      await chrome.storage.local.set({
        "mattermostDeck.featureUpdateOrigin.v1": "1.4.4",
        "mattermostDeck.featureUpdateDismissed.v1:auto-pane-width": true,
        "mattermostDeck.postDisplayStyle.v1": "compact",
        "mattermostDeck.reversedPostOrder.v1": "false",
        "mattermostDeck.releaseNotice.v1": { version: "1.5.0", previousVersion: "1.4.4", seen: false },
      });
    });
    const update = ".deck-feature-update";
    await expect.poll(async () => (await inspect(update))?.text).toContain("Try it");
    await expect.poll(() => inspect('.deck-shell[data-post-style="compact"]')).not.toBeNull();
    expect(await inspect(".deck-pointer-tooltip")).toBeNull();
    const barGeometry = (await inspect(update))!;
    await page.mouse.move(barGeometry.left + 32, (barGeometry.top + barGeometry.bottom)/2);
    await expect.poll(async () => (await inspect(".deck-pointer-tooltip"))?.text).toContain("Mattermost-style avatars and grouping, with the newest at the bottom");
    expect((await inspect(update))!.bottom).toBe(barGeometry.bottom);
    await page.mouse.move(12, 12);
    await expect.poll(() => inspect(".deck-pointer-tooltip")).toBeNull();
    await inspect(update + " .deck-layout-tip-dismiss", "focus");
    await page.keyboard.press("Shift+Tab");
    await expect.poll(async () => (await inspect(".deck-pointer-tooltip"))?.text).toContain("newest at the bottom");
    await page.keyboard.press("Escape");
    await expect.poll(() => inspect(".deck-pointer-tooltip")).toBeNull();
    await inspect(update + " .deck-layout-tip-try", true);
    await expect.poll(async () => (await inspect(update))?.text).toContain("Undo");
    await expect.poll(() => inspect('.deck-shell[data-post-style="mattermost"]')).not.toBeNull();
    await page.reload();
    await expect.poll(async () => (await inspect(update))?.text).toContain("Undo");
    await inspect(update + " .deck-layout-tip-try", true);
    await expect.poll(() => inspect('.deck-shell[data-post-style="compact"]')).not.toBeNull();
    await inspect(update + " .deck-layout-tip-dismiss", true);
    await page.reload();
    await expect.poll(() => inspect('.deck-shell[data-post-style="compact"]')).not.toBeNull();
    await expect.poll(() => inspect(update)).toBeNull();
    expect(await sw.evaluate(async () => (await chrome.storage.local.get("mattermostDeck.reversedPostOrder.v1"))["mattermostDeck.reversedPostOrder.v1"])).toBe("false");
  } finally {
    await context.close();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await fs.rm(profile, { recursive: true, force: true });
  }
});
