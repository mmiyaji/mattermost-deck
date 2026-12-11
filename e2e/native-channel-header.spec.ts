import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

test("channel header preserves one line and requests channel details only when needed", async ({}, info) => {
  const user = { id: "u".repeat(26), username: "qauser" };
  const team = { id: "t".repeat(26), name: "deckqa", display_name: "Deck QA" };
  const first = { id: "a".repeat(26), name: "town-square", display_name: "A long title for the Deck channel header", team_id: team.id, type: "O", purpose: "Read-only fixture channel", header: "**Pinned notes** for Deck QA <i>literal</i>" };
  const second = { id: "b".repeat(26), name: "private-qa", display_name: "Private QA", team_id: team.id, type: "P" };
  const members = Array.from({ length: 31 }, (_, index) => ({
    id: "m" + String(index).padStart(25, "0"), username: "member" + index, nickname: "Fixture " + index,
  }));
  const viewerNickname = "The signed-in viewer with a particularly long display name";
  members[1] = { ...user, nickname: viewerNickname };
  members[2] = { ...members[2], username: "invalid/route" };
  const post = { id: "p".repeat(26), channel_id: first.id, user_id: user.id, message: "**Pinned** *verification* `code`\n" + "`".repeat(3) + "\n  @all :smile:\n  " + "x".repeat(180) + "\n" + "`".repeat(3), create_at: Date.now() - 1000 };
  const timeline = Array.from({ length: 48 }, (_, index) => ({
    ...post, id: "w" + String(index).padStart(25, "0"),
    message: "Timeline post " + index + ": first line\nSecond line\nThird line",
    create_at: post.create_at - index * 60_000,
  }));
  const timelinePosts = Object.fromEntries(timeline.map(row => [row.id, row]));
  const requestBatches: string[][] = [];
  const rosterAvatarReads = new Set<string>();
  const rosterQueries: { channel: string | null; page: string | null; size: string | null }[] = [];
  let denyCount = false;
  let denyRoster = false;
  let pins = 0;
  let holdNextPins = false;
  let releasePins: (() => void) | undefined;
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const p = url.pathname.replace(/^\/api\/v4/, "");
    if (!url.pathname.startsWith("/api/v4/")) {
      res.setHeader("Content-Type", "text/html");
      res.end('<!doctype html><html><body class="app__body"><main id="root" class="app__content">Synthetic channel fixture</main></body></html>');
      return;
    }
    const image = /^[/]users[/]([a-z0-9]{26})[/]image$/.exec(p);
    if (image) {
      const id = image[1];
      if (id !== user.id) rosterAvatarReads.add(id);
      if (id === members[2].id) {
        res.statusCode = 404;
        res.end();
      } else {
        res.setHeader("Content-Type", "image/gif");
        res.end(Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64"));
      }
      return;
    }
    let data: unknown = [];
    if (p === "/system/ping") data = { status: "OK" };
    else if (p === "/users/me") data = user;
    else if (p === "/users/ids") data = [user];
    else if (p === "/users/me/teams") data = [team];
    else if (p.startsWith("/config/client")) data = { CollapsedThreads: "disabled", TeammateNameDisplay: "username" };
    else if (p.endsWith("/preferences")) data = [{ user_id: user.id, category: "display_settings", name: "name_format", value: "nickname_full_name" }];
    else if (p === "/channels/stats/member_count") {
      let body = "";
      for await (const chunk of req) body += chunk;
      requestBatches.push(JSON.parse(body));
      if (denyCount) { res.statusCode = 403; data = {}; }
      else data = { [first.id]: 31, [second.id]: 0 };
    } else if (p === "/users" && url.searchParams.has("in_channel")) {
      const channel = url.searchParams.get("in_channel");
      const page = url.searchParams.get("page");
      const size = url.searchParams.get("per_page");
      rosterQueries.push({ channel, page, size });
      if (denyRoster) { res.statusCode = 403; data = {}; }
      else data = channel === first.id ? members.slice(Number(page) * Number(size), (Number(page) + 1) * Number(size)) : [];
    } else if (p.endsWith("/pinned")) {
      pins++;
      if (holdNextPins) {
        holdNextPins = false;
        await new Promise<void>(resolve => { releasePins = resolve; });
      }
      data = p.includes(first.id) ? { order: [post.id], posts: { [post.id]: post } } : { order: [], posts: {} };
    } else if (p.endsWith("/channels/members")) data = [first, second].map(channel => ({ channel_id: channel.id, user_id: user.id }));
    else if (p === "/channels/ids" || p.endsWith("/channels")) data = [first, second];
    else if (p.includes("/channels/name/") || p === "/channels/" + first.id) data = first;
    else if (p === "/channels/" + second.id) data = second;
    else if (p === "/channels/" + first.id + "/posts") data = { order: timeline.map(row => row.id), posts: timelinePosts };
    else if (p.endsWith("/posts")) data = { order: [], posts: {} };
    else if (p.endsWith("/members/" + user.id)) data = { user_id: user.id, channel_id: first.id, last_viewed_at: 0 };
    else if (p.includes("/threads")) data = { total: 0, threads: [] };
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(data));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const url = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), "deck-native-header-test-"));
  const ext = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
  let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
  try {
    context = await chromium.launchPersistentContext(profile, {
      channel: "chromium", headless: true, viewport: { width: 1440, height: 900 },
      args: ["--disable-extensions-except=" + ext, "--load-extension=" + ext],
    });
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    await (await waitForInstalledOptions(context, worker)).close();
    await worker.evaluate(({ url, team, first, second }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": url, "mattermostDeck.language.v1": "en",
      "mattermostDeck.theme.v1": "dark", "mattermostDeck.postDisplayStyle.v1": "mattermost",
      "mattermostDeck.pollingIntervalSeconds.v1": "300", "mattermostDeck.drawerOpen.v1": 1,
      "mattermostDeck.preferredRailWidth.v1": "820",
      "mattermostDeck.layout.v1": [first, first, second].map((channel, index) => ({
        id: "pane" + index, type: "channelWatch", teamId: team.id, channelId: channel.id, width: index === 2 ? 340 : 200,
      })),
    }), { url, team, first, second });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(url + "/deckqa/channels/town-square");
    const find = (selector: string, action?: "focus" | "click") => worker.evaluate(async ({ url, selector, action }) => {
      const tab = (await chrome.tabs.query({})).find(tab => tab.url?.startsWith(url + "/deckqa/"));
      if (!tab?.id) return null;
      const [script] = await chrome.scripting.executeScript({
        target: { tabId: tab.id }, args: [selector, action ?? ""],
        func: (selector, action) => {
          const host = document.getElementById("mattermost-deck-root");
          const root = host && chrome.dom.openOrClosedShadowRoot(host);
          const element = root?.querySelector<HTMLElement>(selector);
          if (!root || !element) return null;
          if (action === "focus") element.focus();
          if (action === "click") element.click();
          const rect = element.getBoundingClientRect();
          return {
            text: element.textContent?.trim(), label: element.getAttribute("aria-label"), expanded: element.getAttribute("aria-expanded"),
            description: element.getAttribute("aria-description"), checked: element.getAttribute("aria-checked"),
            href: element.getAttribute("href"), imageWidth: element instanceof HTMLImageElement ? element.naturalWidth : undefined,
            inert: element.inert, scrollTop: element.scrollTop,
            latestGap: element.scrollHeight - element.clientHeight - element.scrollTop,
            primaryButton: element.matches(".deck-button:not(.deck-button--secondary)"),
            focused: root.activeElement === element, left: rect.left, top: rect.top, width: rect.width, height: rect.height,
            bottom: rect.bottom, right: rect.right, clipped: element.scrollWidth > element.clientWidth,
          };
        },
      });
      return script.result;
    }, { url, selector, action });
    const pane0 = '[data-pane-id="pane0"]';
    const pane1 = '[data-pane-id="pane1"]';
    const pane2 = '[data-pane-id="pane2"]';
    const title = pane0 + " [data-pane-settings-toggle]";
    const member = pane0 + " [data-pane-members-toggle]";
    const settings = pane0 + " .deck-pane-settings:not(.deck-pane-members)";
    const roster = pane0 + " .deck-pane-members";
    const click = async (selector: string) => {
      const point = (await find(selector))!;
      await page.mouse.click(point.left + point.width / 2, point.top + point.height / 2);
    };
    await expect.poll(() => find(member), { timeout: 15_000 }).toMatchObject({ text: "31", label: "Members (31)" });
    await expect.poll(async () => (await find(pane1 + " [data-pane-members-toggle]"))?.text).toBe("31");
    await expect.poll(async () => (await find(pane2 + " [data-pane-members-toggle]"))?.text).toBe("0");
    expect(requestBatches).toEqual([[first.id, second.id]]);
    expect(rosterQueries).toEqual([]);
    expect([...rosterAvatarReads]).toEqual([]);
    expect(pins).toBe(0);
    const narrowLabel = (await find(pane0 + " .deck-title-with-icon > span:last-child"))!;
    expect(narrowLabel.clipped).toBe(true);
    expect(narrowLabel.width).toBeGreaterThanOrEqual(40);
    const wideTitle = await find(pane2 + " .deck-title-with-icon > span:last-child");
    expect(wideTitle).toMatchObject({ text: second.display_name, clipped: false });
    expect((await find(pane2))?.width).toBe(340);
    const box = (await find(pane0))!;
    expect(box.width).toBe(200);
    expect((await find(member))!.right).toBeLessThanOrEqual((await find(pane0 + " .deck-pane-search-toggle"))!.left);
    expect((await find(pane0 + " [data-pane-control=focus]"))!.right).toBeLessThanOrEqual(box.right);
    await page.screenshot({ path: info.outputPath("200px-normal-dark.png") });

    await find(title, "focus");
    await page.keyboard.press("Space");
    await expect.poll(async () => (await find(title))?.expanded).toBe("true");
    expect((await find(settings))!.top).toBeGreaterThan((await find(pane0 + " .deck-column-header"))!.bottom);
    await page.screenshot({ path: info.outputPath("200px-settings-dark.png") });
    const pausedIcon = " [data-pane-refresh-paused]";
    const periodic = settings + " [data-pane-control=pause]";
    expect(await find(pane0 + pausedIcon)).toBeNull();
    await find(periodic, "click");
    await expect.poll(() => find(periodic)).toMatchObject({ checked: "false" });
    await expect.poll(() => find(pane0 + pausedIcon)).not.toBeNull();
    expect((await find(title))?.description).toContain("Periodic refresh paused");
    expect(await find(pane1 + pausedIcon)).toBeNull();
    expect((await find(pane0 + pausedIcon))!.right).toBeLessThanOrEqual((await find(member))!.left);
    expect((await find(title))!.height).toBeLessThanOrEqual((await find(pane0 + " .deck-channel-heading-line"))!.height);
    await page.screenshot({ path: info.outputPath("200px-refresh-paused-dark.png") });
    await find(periodic, "click");
    await expect.poll(() => find(pane0 + pausedIcon)).toBeNull();
    await page.keyboard.press("Escape");
    await expect.poll(() => find(title)).toMatchObject({ expanded: "false", focused: true });
    // Scroll the channel feed with the popover closed so the wheel reaches the list.
    const timelineViewport = pane0 + " .deck-channel-feed .deck-list-viewport";
    await expect.poll(() => find(timelineViewport + " [data-deck-post-id='" + timeline[0].id + "']")).not.toBeNull();
    await expect.poll(async () => Math.abs((await find(timelineViewport))?.latestGap ?? Infinity)).toBeLessThanOrEqual(2);
    const timelineBox = (await find(timelineViewport))!;
    await page.mouse.move(timelineBox.left + timelineBox.width / 2, timelineBox.top + timelineBox.height / 2);
    await page.mouse.wheel(0, -520);
    await expect.poll(async () => (await find(timelineViewport))?.latestGap ?? 0).toBeGreaterThan(100);
    const initialScroll = (await find(timelineViewport))!.scrollTop;
    expect(initialScroll).toBeGreaterThan(0);
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await find(title))?.expanded).toBe("true");
    await find(pane0 + " [data-channel-info]", "click");
    await expect.poll(async () => (await find(pane0 + " .deck-channel-info-body"))?.text).toContain(first.purpose);
    const clipboard = (mode: "install" | "deny" | "read") => worker.evaluate(async ({ url, mode }) => {
      const tab = (await chrome.tabs.query({})).find(tab => tab.url?.startsWith(url + "/deckqa/"));
      if (!tab?.id) return null;
      const [response] = await chrome.scripting.executeScript({
        target: { tabId: tab.id }, args: [mode], func: mode => {
          // Use an extension-world stub, not the workstation's real clipboard.
          const win = globalThis as typeof globalThis & { __headerTestClipboard?: string };
          if (mode === "read") return win.__headerTestClipboard ?? null;
          Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
            writeText: async (value: string) => {
              if (mode === "deny") throw Error("fixture: clipboard denied");
              win.__headerTestClipboard = value;
            },
          } });
          return null;
        },
      });
      return response.result;
    }, { url, mode });
    await clipboard("install");
    await find(pane0 + " .deck-channel-info-body button", "click");
    await expect.poll(() => clipboard("read")).toBe(url + "/deckqa/channels/" + first.name);
    await clipboard("deny");
    await find(pane0 + " .deck-channel-info-body button", "click");
    await expect.poll(() => find(pane0 + " .deck-channel-copy-fallback")).not.toBeNull();
    expect(pins).toBe(0);
    expect((await find(pane0 + " .deck-channel-info-body dd strong"))?.text).toBe("Pinned notes");
    expect((await find(pane0 + " .deck-channel-info-body"))?.text).toContain("<i>literal</i>");
    expect(await find(pane0 + " .deck-channel-info-body dd i")).toBeNull();
    const pinTrigger = pane0 + " [data-channel-pins]";
    const pinView = pane0 + " .deck-column-body [data-channel-pins-view]";
    await find(pinTrigger, "focus");
    await page.keyboard.press("Enter");
    const pinCard = pinView + " [data-deck-post-id='" + post.id + "']";
    const pinBody = pinCard + " .deck-post-disclosure-content";
    await expect.poll(async () => (await find(pinCard + " .deck-card-author-label"))?.text).toBe("qauser");
    expect((await find(pinCard + " .deck-card-header > strong"))?.text).toMatch(/\d{1,2}:\d{2}/);
    expect((await find(pinBody + " strong"))?.text).toBe("Pinned");
    const toggle = pinCard + " .deck-post-disclosure-toggle";
    await expect.poll(() => find(toggle)).toMatchObject({ expanded: "false" });
    await find(toggle, "click");
    await expect.poll(() => find(toggle)).toMatchObject({ expanded: "true" });
    expect((await find(pinBody + " em"))?.text).toBe("verification");
    expect((await find(pinBody + " > code"))?.text).toBe("code");
    expect((await find(pinBody + " pre > code"))?.text).toContain("@all :smile:");
    expect(await find(pinBody + " pre mark")).toBeNull();
    expect((await find(pinView + " .deck-list-viewport"))?.clipped).toBe(false);
    await find(pinView + " [data-channel-pins-back]", "focus");
    await expect.poll(() => find(pinView + " [data-channel-pins-back]")).toMatchObject({ focused: true, primaryButton: true });
    expect(await find(settings)).toBeNull();
    expect(await find(pane1 + " [data-channel-pins-view]")).toBeNull();
    expect((await find(pane0 + " .deck-channel-feed"))?.inert).toBe(true);
    expect(await find(pinCard + " .deck-post-keyboard-open")).not.toBeNull();
    expect((await find(pinView))!.top).toBeGreaterThanOrEqual((await find(pane0 + " .deck-column-header"))!.bottom);
    expect((await find(pinView))!.right).toBeLessThanOrEqual((await find(pane0))!.right);
    expect(pins).toBe(1);
    await page.screenshot({ path: info.outputPath("200px-pins-in-body-dark.png") });
    await page.keyboard.press("Escape");
    await expect.poll(() => find(pinView)).toBeNull();
    await expect.poll(() => find(title)).toMatchObject({ expanded: "false", focused: true });
    await expect.poll(async () => Math.abs(((await find(timelineViewport))?.scrollTop ?? 0) - initialScroll)).toBeLessThanOrEqual(2);
    expect((await find(pane0 + " .deck-channel-feed"))?.inert).toBe(false);

    await find(member, "focus");
    await page.keyboard.press("Space");
    await expect.poll(async () => (await find(roster))?.text).toContain("Fixture 0");
    expect(await find(settings)).toBeNull();
    expect(rosterQueries).toEqual([{ channel: first.id, page: "0", size: "30" }]);
    const viewerRow = roster + " .deck-channel-member-row:nth-child(2)";
    const viewerName = await find(viewerRow + " .deck-channel-member-name-line > strong");
    const viewerMarker = await find(viewerRow + " .deck-channel-member-self");
    expect(viewerName).toMatchObject({ text: viewerNickname, clipped: true });
    expect(viewerMarker).toMatchObject({ text: "me", clipped: false });
    expect(viewerMarker!.left).toBeGreaterThan(viewerName!.right);
    expect(viewerMarker!.right).toBeLessThanOrEqual((await find(viewerRow))!.right);
    expect(viewerMarker!.bottom).toBeLessThanOrEqual(viewerName!.bottom + 1);
    expect(await find(roster + " .deck-channel-member-row:not(:nth-child(2)) .deck-channel-member-self")).toBeNull();
    const visibleAvatar = roster + " .deck-channel-member-row:first-child .deck-channel-member-avatar";
    await expect.poll(() => find(visibleAvatar + " img")).toMatchObject({ imageWidth: 1 });
    await expect.poll(() => find(visibleAvatar)).toMatchObject({ text: "" });
    await expect.poll(() => rosterAvatarReads.has(members[2].id)).toBe(true);
    const missingAvatar = roster + " .deck-channel-member-row:nth-child(3) .deck-channel-member-avatar";
    await expect.poll(() => find(missingAvatar + " img")).toBeNull();
    expect((await find(missingAvatar))?.text).toBe("F");
    expect(rosterAvatarReads.has(members[29].id)).toBe(false);
    await page.screenshot({ path: info.outputPath("200px-roster-dark.png") });
    const dmLink = roster + " .deck-channel-member-actions a";
    const firstMember = roster + " .deck-channel-member-row:first-child button";
    expect(await find(roster + " .deck-channel-member-row:nth-child(2) button")).toBeNull();
    expect(await find(roster + " .deck-channel-member-row:nth-child(3) button")).toBeNull();
    expect(await find(dmLink)).toBeNull();
    await find(firstMember, "focus");
    await page.keyboard.press("Enter");
    await expect.poll(() => find(firstMember)).toMatchObject({ expanded: "true" });
    await expect.poll(() => find(dmLink)).toMatchObject({
      text: "Open DM in Mattermost", href: url + "/deckqa/messages/@member0",
    });
    expect(rosterQueries).toHaveLength(1);
    expect(page.url()).toBe(url + "/deckqa/channels/town-square");
    await page.screenshot({ path: info.outputPath("200px-roster-dm-action-dark.png") });
    await find(firstMember, "click");
    await expect.poll(() => find(dmLink)).toBeNull();
    await find(roster + " .deck-channel-pagination button:last-child", "click");
    await expect.poll(async () => (await find(roster))?.text).toContain("Fixture 30");
    expect(rosterQueries.at(-1)).toEqual({ channel: first.id, page: "1", size: "30" });
    await expect.poll(() => rosterAvatarReads.has(members[30].id)).toBe(true);
    await page.keyboard.press("Escape");
    await expect.poll(() => find(member)).toMatchObject({ expanded: "false", focused: true });
    await click(title);
    await expect.poll(async () => (await find(title))?.expanded).toBe("true");
    await find(settings + " .deck-pane-remove", "click");
    await expect.poll(() => find(".deck-pane-remove-dialog[open]")).not.toBeNull();
    await page.keyboard.press("Escape");
    await expect.poll(() => find(".deck-pane-remove-dialog[open]")).toBeNull();
    expect(await find(pane0)).not.toBeNull();

    denyCount = true;
    await page.keyboard.press("Escape");
    await expect.poll(() => find(title)).toMatchObject({ expanded: "false" });
    await click(title);
    const refresh = settings + " [data-pane-control=refresh]";
    await expect.poll(() => find(refresh)).not.toBeNull();
    await click(refresh);
    await expect.poll(() => requestBatches.length).toBe(2);
    await expect.poll(() => find(member)).toMatchObject({ text: "", label: "Members" });
    await expect.poll(() => find(pane1 + " [data-pane-members-toggle]")).toMatchObject({ text: "", label: "Members" });
    if (await find(settings)) await click(title);
    await expect.poll(() => find(title)).toMatchObject({ expanded: "false" });
    denyRoster = true;
    await click(member);
    await expect.poll(async () => (await find(roster))?.text).toContain("Could not load");
    expect((await find(roster))?.text).not.toContain("Fixture");
    expect(requestBatches).toEqual([[first.id, second.id], [first.id]]);

    // A pending read cannot outlive its target or reopen on the replacement channel.
    await page.keyboard.press("Escape");
    await expect.poll(() => find(roster)).toBeNull();
    await click(title);
    await expect.poll(() => find(pinTrigger)).not.toBeNull();
    const pinFocusFrame = (action: "hold" | "release") => worker.evaluate(async ({ url, action }) => {
      const tab = (await chrome.tabs.query({})).find(tab => tab.url?.startsWith(url + "/deckqa/"));
      if (tab?.id === undefined) throw new Error("Missing isolated pin fixture");
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id }, args: [action], func: action => {
          const app = window as Window & { testPinnedBackFocusFrame?: FrameRequestCallback };
          if (action === "release") {
            const callback = app.testPinnedBackFocusFrame;
            delete app.testPinnedBackFocusFrame;
            callback?.(performance.now());
            return Boolean(callback);
          }
          const request = window.requestAnimationFrame.bind(window);
          window.requestAnimationFrame = callback => request(time => {
            if (callback.toString().includes("back.current?.focus")) {
              app.testPinnedBackFocusFrame = callback;
              return;
            }
            callback(time);
          });
          return true;
        },
      });
      return result;
    }, { url, action });
    await pinFocusFrame("hold");
    holdNextPins = true;
    await find(pinTrigger, "click");
    await expect.poll(() => Boolean(releasePins)).toBe(true);
    expect(await find(pinView)).not.toBeNull();
    await click(title);
    const channelPicker = settings + " .deck-pane-targets > .deck-field:last-child .mm-custom-select-button";
    await expect.poll(() => find(channelPicker)).not.toBeNull();
    // A callback from opening pins must not steal focus from these newly opened settings.
    await pinFocusFrame("release");
    await expect.poll(() => find(channelPicker)).not.toBeNull();
    await find(channelPicker, "click");
    const replacement = settings + ' .deck-pane-targets > .deck-field:last-child [role=option][aria-selected="false"]';
    await expect.poll(async () => (await find(replacement))?.text).toContain(second.display_name);
    await find(replacement, "click");
    await expect.poll(() => find(pinView)).toBeNull();
    await expect.poll(async () => (await find(title))?.text).toContain(second.display_name);
    const pendingResponse = page.waitForResponse(response => response.url().endsWith("/channels/" + first.id + "/pinned"));
    releasePins?.();
    await pendingResponse;
    expect(await find(pinView)).toBeNull();
    expect(pins).toBe(2);
    expect(errors).toEqual([]);
  } finally {
    releasePins?.();
    await context?.close();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await fs.rm(profile, { recursive: true, force: true });
  }
});
