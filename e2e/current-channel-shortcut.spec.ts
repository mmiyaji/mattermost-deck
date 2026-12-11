import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";
const ja = JSON.parse(await fs.readFile(new URL("../src/ui/locales/ja.json", import.meta.url), "utf8")) as { deck: { selectTeam: string; watchCurrentChannel: string; addChannelWatch: string }; select: { clearSelection: string } };

test("empty channel panes prioritize a resolved route, and Views switches rows without the retired hint", async ({}, testInfo) => {
  test.setTimeout(180_000);
  const user = { id: "u".repeat(26), username: "tester", notify_props: {} };
  const teams = [
    { id: "a".repeat(26), name: "alpha", display_name: "Alpha" },
    { id: "b".repeat(26), name: "beta", display_name: "Beta" },
  ];
  const channels = teams.map((team, i) => ({
    id: String(i + 1).repeat(26), name: "town-square", display_name: "Town Square", team_id: team.id, type: "O",
  }));
  const extraTeams = Array.from({ length: 16 }, (_, i) => ({
    id: ("team" + i).padEnd(26, "x"), name: "other-" + i, display_name: "Other team " + i,
  }));
  const postsRequested: string[] = [];
  let betaLookups = 0;
  let releaseBeta = () => {};
  const betaDelay = new Promise<void>(resolve => { releaseBeta = resolve; });
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (!url.pathname.startsWith("/api/v4/")) {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end('<html><body class="app__body"><div id="root"><main class="app__content"><h1>Mattermost test workspace</h1></main></div></body></html>');
      return;
    }
    const pathname = url.pathname.slice("/api/v4".length);
    let data: unknown = [];
    if (pathname === "/users/me") data = user;
    else if (pathname === "/users/me/teams") data = [...teams, ...extraTeams];
    else if (pathname === "/system/ping") data = { status: "OK" };
    else if (pathname.startsWith("/config/client")) data = { CollapsedThreads: "disabled" };
    else if (pathname === "/users/ids") data = [user];
    else if (pathname.endsWith("/channels/name/town-square")) {
      const index = pathname.includes(teams[1].id) ? 1 : 0;
      if (index === 1) { betaLookups++; await betaDelay; }
      data = channels[index];
    } else if (pathname.endsWith("/channels")) {
      data = channels.filter(channel => pathname.includes(channel.team_id));
    } else if (/^\/channels\/[^/]+\/posts$/.test(pathname)) {
      const channelId = pathname.split("/")[2];
      postsRequested.push(channelId);
      const post = { id: "p".repeat(26), channel_id: channelId, user_id: user.id, message: "Beta fixture message", create_at: Date.now() };
      data = { order: [post.id], posts: { [post.id]: post } };
    } else if (pathname.startsWith("/channels/")) {
      data = channels.find(channel => pathname.split("/")[2] === channel.id) ?? {};
    }
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(data));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), "deck-current-channel-"));
  const extension = path.resolve("dist");
  const context = await chromium.launchPersistentContext(profile, {
    channel: "chromium", headless: true, viewport: { width: 1800, height: 900 },
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  try {
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    await (await waitForInstalledOptions(context, worker)).close();
    await worker.evaluate(({ origin, teamId }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": origin, "mattermostDeck.language.v1": "ja",
      "mattermostDeck.theme.v1": "mm-denim",
      "mattermostDeck.pollingIntervalSeconds.v1": 3600, "mattermostDeck.preferredRailWidth.v1": 960,
      "mattermostDeck.layout.v1": [
        { id: "watch", type: "channelWatch" },
        { id: "manual", type: "channelWatch", teamId },
        { id: "dm", type: "dmWatch" },
      ],
    }), { origin, teamId: teams[0].id });
    const storedPane = (paneId: string) => worker.evaluate(async id => {
      const layout = (await chrome.storage.local.get("mattermostDeck.layout.v1"))["mattermostDeck.layout.v1"];
      return (layout as { id: string; teamId?: string; channelId?: string }[]).find(column => column.id === id);
    }, paneId);
    const page = await context.newPage();
    const alpha = `${origin}/alpha/channels/town-square`;
    const go = async (route: string) => page.evaluate(route => {
      history.pushState({}, "", route);
      window.dispatchEvent(new PopStateEvent("popstate"));
    }, route);
    const read = (command?: "focus" | "race" | "views" | "row" | "stack" | "openWatch" | "openManual" | "openDm" | "openTeamList" | "openChannelList" | "chooseBeta" | "flushTeamSelectionFrames" | "openWatchTeam") => worker.evaluate(async ({ origin, command, selectTeamLabel }) => {
      const tab = (await chrome.tabs.query({})).find(tab => tab.url?.startsWith(origin));
      if (tab?.id === undefined) return null;
      const [result] = await chrome.scripting.executeScript({
        target: { tabId: tab.id }, injectImmediately: true, args: [{ command: command ?? null, selectTeamLabel }], func: ({ command, selectTeamLabel }) => {
          const host = document.getElementById("mattermost-deck-root");
          if (!host) return null;
          const root = (chrome as typeof chrome & { dom: { openOrClosedShadowRoot(el: Element): ShadowRoot | null } }).dom.openOrClosedShadowRoot(host);
          if (!root) return null;
          const pane = (id: string) => root.querySelector(`[data-pane-id="${id}"]`);
          const watch = pane("watch");
          const shortcut = watch?.querySelector<HTMLButtonElement>(".deck-watch-current");
          if (command === "focus") shortcut?.focus();
          if (command === "openWatch" || command === "openManual" || command === "openDm") {
            const target = pane(command === "openWatch" ? "watch" : command === "openManual" ? "manual" : "dm");
            target?.querySelector<HTMLButtonElement>("[data-pane-settings-toggle]")?.click();
          }
          const manualTargets = pane("manual")?.querySelector(".deck-pane-targets");
          const [teamButton, channelButton] = Array.from(manualTargets?.querySelectorAll<HTMLButtonElement>('button[role="combobox"]') ?? []);
          if (command === "openTeamList") teamButton?.click();
          if (command === "openChannelList") channelButton?.click();
          if (command === "openWatchTeam") watch?.querySelector<HTMLButtonElement>('.deck-pane-targets [role="combobox"]')?.click();
          const focusFrames = window as Window & { __deckTeamSelectionFrames?: FrameRequestCallback[] };
          if (command === "chooseBeta") {
            // Model the browser delaying the next paint until the adjacent
            // chooser is already open. Keep the override scoped to this click.
            const requestFrame = window.requestAnimationFrame;
            const pending: FrameRequestCallback[] = [];
            focusFrames.__deckTeamSelectionFrames = pending;
            try {
              window.requestAnimationFrame = callback => pending.push(callback);
              Array.from(manualTargets?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])
                .find(option => option.textContent?.trim() === "Beta")
                ?.click();
            } finally {
              window.requestAnimationFrame = requestFrame;
            }
          }
          if (command === "flushTeamSelectionFrames") {
            const pending = focusFrames.__deckTeamSelectionFrames ?? [];
            delete focusFrames.__deckTeamSelectionFrames;
            for (const callback of pending) callback(performance.now());
          }
          const targetRect = manualTargets?.getBoundingClientRect();
          const targetMenu = manualTargets?.querySelector(".mm-custom-select-menu");
          const menuRect = targetMenu?.getBoundingClientRect();
          const targetMenuFullWidth = Boolean(targetRect && menuRect && targetRect.width > 0 &&
            Math.abs(targetRect.left - menuRect.left) < 1 && Math.abs(targetRect.right - menuRect.right) < 1 &&
            menuRect.top >= Math.max(teamButton?.getBoundingClientRect().bottom ?? 0, channelButton?.getBoundingClientRect().bottom ?? 0));
          const buttonPosition = (button?: HTMLButtonElement) => {
            if (!targetRect || !button) return null;
            const rect = button.getBoundingClientRect();
            return [Math.round(rect.left - targetRect.left), Math.round(rect.top - targetRect.top), Math.round(rect.width)];
          };
          if (command === "race") {
            // Click the stale button in the exact task where the host URL changes.
            history.pushState({}, "", "/beta/channels/town-square");
            shortcut?.click();
            window.dispatchEvent(new PopStateEvent("popstate"));
          }
          if (command === "views") root.querySelector<HTMLButtonElement>('[aria-controls="mattermost-deck-views-menu"]')?.click();
          if (command === "row") root.querySelector<HTMLButtonElement>(".deck-layout-mode button:first-child")?.click();
          if (command === "stack") root.querySelector<HTMLButtonElement>(".deck-layout-mode button:last-child")?.click();
          const target = watch?.querySelector(".deck-watch-current-target");
          const controls = watch?.querySelector(".deck-controls");
          const buttonBox = shortcut?.getBoundingClientRect();
          const sectionBox = shortcut?.parentElement?.getBoundingClientRect();
          const buttonStyle = shortcut && getComputedStyle(shortcut);
          const hintCard = watch?.querySelector(".deck-pane-settings:popover-open");
          const hintStyle = hintCard && getComputedStyle(hintCard);
          const sample = document.createElement("canvas").getContext("2d");
          const luminance = (color: string) => {
            if (!sample) return 0;
            sample.clearRect(0, 0, 1, 1);
            sample.fillStyle = color;
            sample.fillRect(0, 0, 1, 1);
            const channels = Array.from(sample.getImageData(0, 0, 1, 1).data).slice(0, 3).map(value => {
              const c = value / 255;
              return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
            });
            return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
          };
          const colors = hintStyle && [luminance(hintStyle.color), luminance(hintStyle.backgroundColor)];
          const watchList = watch?.querySelector("[role=listbox]");
          const watchOption = [...watchList?.querySelectorAll("[role=option]") ?? []].find(option => option.textContent?.trim() === "Alpha");
          const optionRect = watchOption?.getBoundingClientRect();
          const menuBox = watchList?.closest(".mm-custom-select-menu")?.getBoundingClientRect();
          return {
            watchOptionCenter: optionRect ? { x: Math.round((optionRect.left + optionRect.right) / 2), y: Math.round((optionRect.top + optionRect.bottom) / 2) } : null,
            watchMenuPadding: menuBox ? [menuBox.left + 3, menuBox.top + 3] as const : null,
            watchMenuScroll: Math.max(watchList?.closest(".mm-custom-select-menu")?.scrollTop ?? 0, watch?.querySelector(".deck-pane-settings")?.scrollTop ?? 0),
            watchClearFocused: root.activeElement?.classList.contains("mm-custom-select-clear-action") ?? false,
            shortcut: shortcut?.textContent ?? null,
            target: target?.textContent ?? null,
            separateAction: Boolean(shortcut && target && buttonBox && sectionBox &&
              target.id === shortcut.getAttribute("aria-describedby") &&
              target.getBoundingClientRect().bottom < buttonBox.top && buttonBox.width < sectionBox.width &&
              buttonBox.height >= 36 && shortcut.querySelector("svg") &&
              buttonStyle?.cursor === "pointer"),
            buttonCenter: buttonBox ? [buttonBox.x + buttonBox.width / 2, buttonBox.y + buttonBox.height / 2] as const : null,
            buttonBackground: buttonStyle?.backgroundColor ?? null,
            focusOutline: buttonStyle?.outlineStyle ?? null,
            availableBeforeBrowse: Boolean(shortcut && controls && shortcut.getBoundingClientRect().bottom <= controls.getBoundingClientRect().top),
            focusedControl: root.activeElement?.getAttribute("aria-expanded"),
            manualShortcut: pane("manual")?.querySelector(".deck-watch-current")?.textContent ?? null,
            browse: controls?.textContent?.includes(selectTeamLabel) ?? false,
            targetFieldPositions: [buttonPosition(teamButton), buttonPosition(channelButton)],
            teamListOpen: teamButton?.getAttribute("aria-expanded") === "true",
            channelListOpen: channelButton?.getAttribute("aria-expanded") === "true",
            targetMenuFullWidth,
            targetOptions: Array.from(targetMenu?.querySelectorAll("[role=option]") ?? []).map(option => option.textContent?.trim()),
            duplicateCurrentChoice: !!targetMenu?.querySelector(".mm-custom-select-current"),
            clearChoice: targetMenu?.querySelector("button.mm-custom-select-clear-action")?.textContent?.trim() ?? null,
            hasFilterIcon: !!targetMenu?.querySelector(".mm-custom-select-filter-icon"),
            selectedManualTeam: teamButton?.textContent?.trim(),
            channelFilterFocused: root.activeElement?.matches(".mm-custom-select-search-input") === true &&
              root.activeElement.closest(".mm-custom-select")?.contains(channelButton ?? null) === true,
            manualChannelEnabled: channelButton ? !channelButton.disabled : null,
            manualTeam: pane("manual")?.querySelector(".deck-controls")?.textContent?.includes("Alpha") ?? false,
            dmShortcut: Boolean(pane("dm")?.querySelector(".deck-watch-current")),
            count: root.querySelectorAll("[data-pane-id]").length,
            watchText: watch?.textContent ?? "",
            watchHeading: watch?.querySelector("h2")?.textContent ?? null,
            watchTeam: watch?.querySelector('.deck-pane-targets [role="combobox"]')?.textContent?.trim(),
            watchChannelDisabled: watch?.querySelectorAll<HTMLButtonElement>('.deck-pane-targets [role="combobox"]')[1]?.disabled,
            hintContrast: colors ? (Math.max(...colors) + 0.05) / (Math.min(...colors) + 0.05) : null,
            hint: Boolean(root.querySelector(".deck-layout-tip")),
            layoutMenu: Boolean(root.querySelector(".deck-layout-mode")),
            twoRows: Boolean(root.querySelector(".deck-columns--two-rows")),
          };
        },
      });
      return result.result;
    }, { origin, command, selectTeamLabel: ja.deck.selectTeam });
    const pollOptions = { timeout: 20_000 };
    await page.goto(alpha, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#mattermost-deck-root")).toBeAttached({ timeout: 20_000 });
    await expect.poll(read, pollOptions).toMatchObject({ count: 3, shortcut: null });
    await read("openWatch");
    await expect.poll(async () => (await read())?.target, pollOptions).toBe("Alpha / Town Square");
    expect(await read()).toMatchObject({ availableBeforeBrowse: true, browse: true, count: 3, hint: false, separateAction: true, shortcut: ja.deck.watchCurrentChannel });
    await read("race");
    await expect.poll(() => betaLookups, pollOptions).toBeGreaterThan(0);
    await expect.poll(async () => (await read())?.shortcut, pollOptions).toBeNull();
    expect(await read()).toMatchObject({ browse: true, count: 3 });
    expect((await storedPane("manual"))?.teamId).toBe(teams[0].id);
    expect(postsRequested).toEqual([]);
    releaseBeta();
    await expect.poll(async () => (await read())?.target, pollOptions).toBe("Beta / Town Square");
    await read("openManual");
    await expect.poll(read, pollOptions).toMatchObject({ shortcut: null, manualShortcut: null, manualTeam: true });
    const beforeTeamSelection = (await read())?.targetFieldPositions;
    expect(beforeTeamSelection?.[0]?.[1]).toBe(beforeTeamSelection?.[1]?.[1]);
    await read("openTeamList");
    await expect.poll(read, pollOptions).toMatchObject({ teamListOpen: true, targetMenuFullWidth: true, targetFieldPositions: beforeTeamSelection, targetOptions: ["Alpha", "Beta", ...extraTeams.map(team => team.display_name)], duplicateCurrentChoice: false, clearChoice: ja.select.clearSelection, hasFilterIcon: true });
    await read("chooseBeta");
    await expect.poll(read, pollOptions).toMatchObject({ teamListOpen: false, selectedManualTeam: "Beta", manualChannelEnabled: true, targetFieldPositions: beforeTeamSelection });
    await read("openChannelList");
    await expect.poll(read, pollOptions).toMatchObject({ channelListOpen: true, channelFilterFocused: true });
    await read("flushTeamSelectionFrames");
    await expect.poll(read, pollOptions).toMatchObject({ channelListOpen: true, channelFilterFocused: true, targetMenuFullWidth: true, targetFieldPositions: beforeTeamSelection });
    await read("openDm");
    expect(await read()).toMatchObject({ dmShortcut: false });
    await read("views");
    await expect.poll(async () => (await read())?.layoutMenu, pollOptions).toBe(true);
    await read("stack");
    await expect.poll(read, pollOptions).toMatchObject({ twoRows: true, hint: false });

    // Return to a single row and reload the same browser profile.
    await read("row");
    await expect.poll(async () => (await read())?.twoRows, pollOptions).toBe(false);
    await expect.poll(async () => worker.evaluate(async () =>
      (await chrome.storage.local.get("mattermostDeck.layoutMode.v1"))["mattermostDeck.layoutMode.v1"]), pollOptions).toBe("row");
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect.poll(read, pollOptions).toMatchObject({ count: 3, shortcut: null });
    await read("openWatch");
    await expect.poll(async () => (await read())?.target, pollOptions).toBe("Beta / Town Square");
    const afterReload = await read();
    expect(afterReload).toMatchObject({ twoRows: false, hint: false, availableBeforeBrowse: true, separateAction: true });
    expect(afterReload?.hintContrast).toBeGreaterThanOrEqual(4.5);
    await page.screenshot({ path: testInfo.outputPath("current-channel-ja.png"), animations: "disabled" });
    await page.mouse.move(...afterReload!.buttonCenter!);
    await expect.poll(async () => (await read())?.buttonBackground, pollOptions).not.toBe(afterReload?.buttonBackground);
    await page.mouse.move(100, 100);
    await page.keyboard.press("Tab");
    await read("focus");
    await expect.poll(async () => (await read())?.focusOutline, pollOptions).toBe("solid");
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await read())?.watchText, pollOptions).toContain("Beta fixture message");
    expect(postsRequested).toContain(channels[1].id);
    expect(postsRequested).not.toContain(channels[0].id);
    expect(await read()).toMatchObject({ count: 3, shortcut: null, focusedControl: "false" });
    expect((await storedPane("manual"))?.teamId).toBe(teams[1].id);

    await read("openWatch");
    await read("openWatchTeam");
    await expect.poll(async () => (await read())?.watchOptionCenter).not.toBeNull();
    // Clicking menu padding shouldn't commit or close the list.
    await page.mouse.click(...(await read())!.watchMenuPadding!);
    await expect.poll(async () => (await read())?.watchOptionCenter).not.toBeNull();
    const storedWatch = () => storedPane("watch");
    const beforeSwipe = await storedWatch();
    const touch = await context.newCDPSession(page);
    await touch.send("Emulation.setTouchEmulationEnabled", { enabled: true });
    const { x, y } = (await read())!.watchOptionCenter!;
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let step = 1; step <= 8; step++) {
      await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - step * 12 }] });
    }
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect.poll(async () => (await read())?.watchMenuScroll).toBeGreaterThan(0);
    expect(await read()).toMatchObject({ watchTeam: "Beta", watchChannelDisabled: false });
    expect(await storedWatch()).toEqual(beforeSwipe);

    // Reopen at the first option; a deliberate touch tap is still actionable.
    await read("openWatchTeam");
    await read("openWatchTeam");
    await expect.poll(async () => (await read())?.watchOptionCenter).not.toBeNull();
    const point = (await read())!.watchOptionCenter!;
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect.poll(read).toMatchObject({ watchTeam: "Alpha", watchHeading: ja.deck.addChannelWatch });
    await expect.poll(storedWatch).toMatchObject({ teamId: teams[0].id });
    expect((await storedWatch())?.channelId).toBeUndefined();
    await touch.send("Emulation.setTouchEmulationEnabled", { enabled: false });
    await touch.detach();

    // Tab from the filter to the clear control, then activate with Enter.
    await read("openWatchTeam");
    await expect.poll(async () => (await read())?.watchOptionCenter).not.toBeNull();
    await page.keyboard.press("Tab");
    await expect.poll(async () => (await read())?.watchClearFocused).toBe(true);
    await page.keyboard.press("Enter");
    await expect.poll(read, pollOptions).toMatchObject({ watchHeading: ja.deck.addChannelWatch, watchTeam: ja.deck.selectTeam, watchChannelDisabled: true });
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect.poll(read, pollOptions).toMatchObject({ watchHeading: ja.deck.addChannelWatch });

    await go(`/beta/messages/@tester`);
    await expect.poll(async () => (await read())?.dmShortcut, pollOptions).toBe(false);
  } finally {
    releaseBeta();
    await context.close();
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await fs.rm(profile, { recursive: true, force: true });
  }
});
