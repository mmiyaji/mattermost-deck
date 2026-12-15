import { chromium, expect, test, type Page } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

async function chooseStyle(options: Page, value: string) {
  const group = options.getByRole("radiogroup", { name: "Post display", exact: true });
  const radio = group.getByRole("radio", { name: value, exact: true });
  await radio.check();
  await expect(radio).toBeChecked();
  await expect(options.getByTestId("options-save-footer")).toHaveAttribute("data-state", "saved");
}

async function chooseAvatar(options: Page, value: string, expected?: string[]) {
  const group = options.getByRole("radiogroup", { name: "Post author avatar" });
  if (expected) {
    await expect(group.getByRole("radio")).toHaveCount(expected.length);
    for (const name of expected) await expect(group.getByRole("radio", { name, exact: true })).toBeVisible();
  }
  const radio = group.getByRole("radio", { name: value, exact: true });
  await radio.check();
  await expect(radio).toBeChecked();
  await expect(options.getByTestId("options-save-footer")).toHaveAttribute("data-state", "saved");
}

test("post avatar settings persist independently without shifting posts on hover", async () => {
  test.setTimeout(120_000);
  const owner = { id: "u".repeat(26), username: "testerwithareallylongusername" };
  const other = { id: "m".repeat(26), username: "mika" };
  const team = { id: "t".repeat(26), name: "testteam", display_name: "Header QA" };
  const channel = { id: "c".repeat(26), team_id: team.id, name: "town-square", display_name: "Off-Topic QA", type: "O" };
  const now = new Date().setUTCHours(10, 55, 0, 0);
  const post = (digit: string, user_id: string, offset: number, message: string) => ({
    id: "p".repeat(25) + digit, channel_id: channel.id, user_id, create_at: now + offset,
    update_at: now, edit_at: 0, file_ids: [], is_pinned: false, message,
  });
  const root = post("0", other.id, -900_000, "Root preview with enough text to elide.");
  const table = post("4", other.id, -800_000, "| FirstLongHeader | SecondLongHeader | ThirdLongHeader | FourthLongHeader |\n| --- | --- | --- | --- |\n| ABCDEFGHIJKLMNOP | ABCDEFGHIJKLMNOP | ABCDEFGHIJKLMNOP | ABCDEFGHIJKLMNOP |");
  const reply = { ...post("1", owner.id, -600_000, "Edited pinned reply.\n\n" + table.message), edit_at: now, is_pinned: true, root_id: root.id,
    metadata: { priority: { priority: "important" } } };
  const standalone = { ...post("3", owner.id, -300_000, "Edited top-level post."), edit_at: now };
  const grouped = { ...reply, id: "p".repeat(25) + "2", create_at: reply.create_at + 15_000,
    edit_at: 0, is_pinned: false, metadata: undefined, message: "Grouped reply." };
  const notice = { ...post("5", other.id, -400_000, "mika joined the channel."), type: "system_join_channel" };
  const posts = [standalone, notice, grouped, reply, root];
  let avatarRequests = 0;
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const p = url.pathname;
    if (!p.startsWith("/api/v4/")) {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end('<!doctype html><html lang="ja"><body class="app__body"><main id="root" class="app__content"><h1>Mattermost fixture</h1></main></body></html>');
      return;
    }
    if (/^\/api\/v4\/users\/[^/]+\/image$/.test(p)) {
      avatarRequests++;
      res.setHeader("Content-Type", "image/svg+xml");
      res.end('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="teal"/></svg>');
      return;
    }
    let result: unknown = [];
    if (p === "/api/v4/users/me") result = owner;
    else if (p === "/api/v4/users/ids") result = [owner, other];
    else if (p === "/api/v4/users/me/teams") result = [team];
    else if (p === "/api/v4/system/ping") result = { status: "OK" };
    else if (p === "/api/v4/channels/" + channel.id + "/posts" || p.endsWith("/posts/search")) {
      const rows = Number(url.searchParams.get("page") ?? 0) > 0 ? [] : posts;
      result = { order: rows.map(post => post.id), posts: Object.fromEntries(rows.map(post => [post.id, post])) };
    } else if (p.startsWith("/api/v4/posts/")) {
      result = posts.find(post => p === "/api/v4/posts/" + post.id) ?? [];
    } else if (p.endsWith("/channels/name/town-square") || p.endsWith("/channels/" + channel.id)) result = channel;
    else if (p.endsWith("/channels/ids") || p.endsWith("/channels")) result = [channel];
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(result));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const tmpRoot = path.resolve(os.tmpdir());
  const profile = await fs.mkdtemp(path.join(tmpRoot, "deck-avatar-options-"));
  const extension = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
  let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
  try {
    context = await chromium.launchPersistentContext(profile, {
      channel: "chromium", headless: true, timezoneId: "UTC", viewport: { width: 1400, height: 900 },
      args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension],
    });
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    const options = await waitForInstalledOptions(context, worker);
    await worker.evaluate(({ origin, team, channel }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": origin, "mattermostDeck.language.v1": "en",
      "mattermostDeck.postDisplayStyle.v1": "mattermost", "mattermostDeck.fontScalePercent.v1": "120", "mattermostDeck.theme.v1": "light",
      "mattermostDeck.postClockPreference.v1": "12h",
      "mattermostDeck.drawerOpen.v1": 1, "mattermostDeck.reversedPostOrder.v1": "true", "mattermostDeck.railWidth.v1": 950,
      "mattermostDeck.pollingIntervalSeconds.v1": 3600,
      "mattermostDeck.layout.v1": [
        { id: "watch", type: "channelWatch", teamId: team.id, channelId: channel.id, width: 200 },
        { id: "merged", type: "mergedWatch", teamId: team.id, channelIds: [channel.id], width: 350 },
      ],
    }), { origin, team, channel });

    const appearanceUrl = new URL(options.url());
    appearanceUrl.searchParams.set("section", "appearance");
    await options.goto(appearanceUrl.href);
    const preview = options.getByTestId("appearance-preview-deck");
    const samples = preview.locator(".options-preview-post");
    const sample = samples.first();
    const previewAvatar = preview.locator(".options-preview-avatar");
    const avatarGroup = options.getByRole("radiogroup", { name: "Post author avatar" });
    await expect(options.getByTestId("options-nav-appearance")).toHaveAttribute("aria-current", "page");
    await expect(sample).toHaveAttribute("data-post-avatar", "normal");
    await expect(previewAvatar).toHaveCount(4);
    await expect(avatarGroup).toHaveAccessibleDescription(/Default: Normal/);
    const optionLayout = () => avatarGroup.locator("label > span").evaluateAll(labels => labels.map(label => {
      const range = document.createRange();
      range.selectNodeContents(label);
      const text = range.getBoundingClientRect(), frame = label.getBoundingClientRect();
      return { width: frame.width, centerError: Math.abs((text.left + text.right - frame.left - frame.right) / 2) };
    }));
    const initialLayout = await optionLayout();
    expect(initialLayout).toHaveLength(3);
    expect(initialLayout.every(option => option.centerError <= 0.5)).toBe(true);
    const selected = avatarGroup.getByRole("radio", { name: "Normal" });
    await expect(selected).toBeChecked();
    await selected.press("ArrowRight");
    await expect(avatarGroup.getByRole("radio", { name: "Small" })).toBeChecked();
    await expect(sample).toHaveAttribute("data-post-avatar", "small");
    expect(await optionLayout()).toEqual(initialLayout);
    const resetAvatar = options.locator("button").filter({ has: options.locator("#post-avatar-default") });
    await resetAvatar.focus();
    await resetAvatar.press("Enter");
    await expect(resetAvatar).toBeDisabled();
    await expect(selected).toBeChecked();
    await expect(selected).toBeFocused();
    await chooseAvatar(options, "Hide", ["Normal", "Small", "Hide"]);
    await expect(previewAvatar).toHaveCount(0);

    const page = await context.newPage();
    const errors: Error[] = [];
    page.on("pageerror", error => errors.push(error));
    const route = origin + "/testteam/channels/town-square";
    await page.goto(route);
    const live = () => worker.evaluate(async ({route, reply, grouped, notice, standalone}) => {
      const tab = (await chrome.tabs.query({})).find(t => t.url === route);
      if (tab?.id === undefined) return null;
      const [response] = await chrome.scripting.executeScript({
        target: { tabId: tab.id }, args: [reply, grouped, notice, standalone],
        func: (reply, grouped, notice, standalone) => {
          const host = document.getElementById("mattermost-deck-root");
          const root = host && chrome.dom.openOrClosedShadowRoot(host);
          const shell = root?.querySelector<HTMLElement>(".deck-shell");
          if (!shell) return null;
          return {
            style: shell.dataset.postStyle,
            panes: ["watch", "merged"].map(id => {
              const pane = root?.querySelector('[data-pane-id="' + id + '"]');
              const card = (postId: string) => pane?.querySelector<HTMLElement>('[data-deck-post-id="' + postId + '"] .deck-card--post');
              const target = card(reply), group = card(grouped), system = card(notice);
              const avatar = target?.querySelector("img.deck-card-avatar");
              const systemIcon = system?.querySelector(".deck-post-system-icon");
              const line = card(standalone)?.querySelector(".deck-post-compact-line");
              const targetBox = target?.getBoundingClientRect();
              const action = target?.querySelector(".deck-mention-actions");
              const body = target?.querySelector(".deck-post-disclosure-body, .deck-post-compact-body, p");
              const hit = body?.getBoundingClientRect();
              const measure = (element?: Element | null) => {
                const b = element?.getBoundingClientRect();
                return b ? [b.x, b.y, b.width, b.height].map(n => Math.round(n * 10) / 10) : null;
              };
              const avatarLayout = {
                row: measure(target),
                author: measure(target?.querySelector(".deck-card-author-label, .deck-post-compact-author")),
                time: measure(target?.querySelector(".deck-card-header strong, .deck-post-compact-time")),
                edited: measure(target?.querySelector(".deck-post-edited")),
                reply: measure(target?.querySelector(".deck-post-reply-indicator")),
                avatar: measure(avatar),
                body: measure(body),
              };
              const time = group?.querySelector(".deck-grouped-post-time");
              const groupedBody = group?.querySelector(".deck-post-disclosure-body, p");
              const timeRange = document.createRange();
              if (time) timeRange.selectNodeContents(time);
              const timeInk = time && timeRange.getBoundingClientRect();
              const clockFitsGutter = timeInk && groupedBody && group
                ? timeInk.right <= groupedBody.getBoundingClientRect().left + 0.5
                  && timeInk.bottom <= group.getBoundingClientRect().bottom + 0.5
                : null;
              const list = pane?.querySelector(".deck-list-viewport");
              const viewport = list?.getBoundingClientRect();
              const visibleTop = hit && viewport ? Math.max(hit.top, viewport.top) : 0;
              const visibleBottom = hit && viewport ? Math.min(hit.bottom, viewport.bottom, innerHeight) : 0;
              return {
                mode: target?.dataset.deckPostAvatar,
                hover: !!target?.matches(":hover"),
                actionsVisible: !!action && getComputedStyle(action).opacity === "1",
                hit: hit && targetBox && visibleBottom - visibleTop > 2
                  ? [Math.ceil(Math.max(hit.left, targetBox.left) + 12), Math.round(visibleTop + Math.min(12, (visibleBottom - visibleTop) / 2))]
                  : null,
                avatarLayout,
                images: pane?.querySelectorAll(".deck-card--post img.deck-card-avatar").length,
                size: avatar?.getBoundingClientRect().width ?? 0,
                padding: target ? parseFloat(getComputedStyle(target).paddingInlineStart) : 0,
                lineHeight: line?.getBoundingClientRect().height ?? 0,
                author: target?.querySelector(".deck-card-author-label, .deck-post-compact-author")?.textContent,
                visibleIds: Array.from(list?.querySelectorAll("[data-deck-post-id]") ?? [], element => element.getAttribute("data-deck-post-id")),
                feedText: list?.textContent?.slice(0, 400),
                grouped: !!group?.classList.contains("deck-card--post-grouped"),
                groupedTime: time?.textContent, clockFitsGutter,
                groupedClockPosition: time && getComputedStyle(time).position,
                replyMark: !!target?.querySelector(".deck-post-reply-indicator"),
                systemSize: systemIcon?.getBoundingClientRect().width ?? 0,
                systemPosition: systemIcon && getComputedStyle(systemIcon).position,
                systemPadding: system ? parseFloat(getComputedStyle(system).paddingInlineStart) : 0,
                over: list && list.scrollWidth - list.clientWidth,
              };
            }),
          };
        },
      });
      return response.result;
    }, { route, reply: reply.id, grouped: grouped.id, notice: notice.id, standalone: standalone.id });
    const stable = async (style: string, mode: string, extra: object = {}) => {
      try {
        await expect.poll(live, { timeout: 12_000 }).toMatchObject({
          style, panes: Array.from({ length: 2 }, () => ({ mode, over: 0, replyMark: true, ...extra })),
        });
      } catch (error) {
        await page.bringToFront();
        const snapshot = await live();
        await test.info().attach("avatar-state", { body: JSON.stringify(snapshot), contentType: "application/json" });
        await test.info().attach("avatar-feed", { body: await page.screenshot(), contentType: "image/png" });
        throw error;
      }
    };
    await stable("mattermost", "none", {
      images: 0, size: 0, padding: 9, author: expect.stringContaining(owner.username),
      grouped: true, groupedTime: expect.any(String), groupedClockPosition: "static",
      systemSize: 16, systemPosition: "static", systemPadding: 9,
    });
    const verifyHover = async (style: string, mode: string) => {
      await page.bringToFront();
      for (const pane of [0, 1]) {
        await page.mouse.move(2, 4);
        await stable(style, mode, { hover: false });
        const before = (await live())!.panes[pane];
        expect(before.actionsVisible).toBe(false);
        expect(before.hit).not.toBeNull();
        expect(before.avatarLayout.edited).not.toBeNull();
        // Real pointer entry crosses the virtual scrollport before reaching the card.
        // A single headless jump can be routed to the old viewport hit layer after a style switch.
        await page.mouse.move(before.hit![0], before.hit![1], { steps: 8 });
        await expect.poll(async () => {
          const after = (await live())?.panes[pane];
          return after && { hover: after.hover, actionsVisible: after.actionsVisible, over: after.over, layout: after.avatarLayout };
        }, { message: style + "/" + mode + " pane " + pane }).toEqual({
          hover: true, actionsVisible: true, over: 0, layout: before.avatarLayout,
        });
        await page.mouse.move(2, 4);
        await expect.poll(async () => {
          const after = (await live())?.panes[pane];
          return after && { hover: after.hover, actionsVisible: after.actionsVisible, layout: after.avatarLayout };
        }).toEqual({ hover: false, actionsVisible: false, layout: before.avatarLayout });
      }
      await options.bringToFront();
    };
    const systemSize = (await live())!.panes[0].systemSize;
    expect(systemSize).toBe(16);
    expect(avatarRequests).toBe(0);
    await verifyHover("mattermost", "none");

    await options.bringToFront();
    await chooseAvatar(options, "Small");
    await expect(sample).toHaveAttribute("data-post-avatar", "small");
    await expect(previewAvatar).toHaveCount(4);
    await stable("mattermost", "small", { systemSize, size: expect.any(Number), groupedClockPosition: "absolute", groupedTime: /10:45\s*AM/, clockFitsGutter: true });
    const small = (await live())!.panes[0];
    expect(small.size).toBeGreaterThan(12);
    expect(small.padding).toBeGreaterThan(9);
    await verifyHover("mattermost", "small");
    await options.locator("#post-avatar-default").click();
    await expect(avatarGroup.getByRole("radio", { name: "Normal" })).toBeChecked();
    await stable("mattermost", "normal", { systemSize });
    expect((await live())!.panes[0].size).toBeGreaterThan(small.size);
    expect((await live())!.panes[0].padding).toBeGreaterThan(small.padding);
    await verifyHover("mattermost", "normal");
    await chooseAvatar(options, "Hide");
    await stable("mattermost", "none", { images: 0 });

    await chooseStyle(options, "Cards");
    await expect(sample).toHaveAttribute("data-post-avatar", "small");
    await stable("standard", "small", { size: 16, systemSize: 16, systemPosition: "static" });
    await verifyHover("standard", "small");
    await chooseAvatar(options, "Hide", ["Small", "Hide"]);
    await expect(previewAvatar).toHaveCount(0);
    await stable("standard", "none", { images: 0 });
    await verifyHover("standard", "none");

    await chooseStyle(options, "Compact");
    await expect(sample).toHaveAttribute("data-post-avatar", "none");
    await stable("compact", "none", { images: 0 });
    const noneLines = (await live())!.panes.map(pane => pane.lineHeight);
    expect(noneLines.every(height => height > 0)).toBe(true);
    await verifyHover("compact", "none");
    await chooseAvatar(options, "Small", ["Hide", "Small"]);
    await expect(previewAvatar).toHaveCount(4);
    await stable("compact", "small");
    const compact = (await live())!.panes;
    expect(compact.every(pane => pane.size > 0 && pane.size < 16)).toBe(true);
    expect(compact.map(pane => pane.lineHeight)).toEqual(noneLines);
    await verifyHover("compact", "small");

    await options.reload();
    await expect(sample).toHaveAttribute("data-post-avatar", "small");
    await page.bringToFront();
    await page.reload({ waitUntil: "domcontentloaded" });
    await stable("compact", "small");
    await options.bringToFront();
    await chooseStyle(options, "Mattermost-style");
    await expect(sample).toHaveAttribute("data-post-avatar", "none");
    await stable("mattermost", "none", { images: 0 });
    await chooseStyle(options, "Cards");
    await expect(sample).toHaveAttribute("data-post-avatar", "none");
    await stable("standard", "none", { images: 0 });
    await chooseStyle(options, "Compact");
    await expect(sample).toHaveAttribute("data-post-avatar", "small");
    await stable("compact", "small");
    expect(errors.map(error => error.message)).toEqual([]);
  } finally {
    await context?.close();
    await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
    if (path.dirname(path.resolve(profile)) === tmpRoot && path.basename(profile).startsWith("deck-avatar-options-")) {
      await fs.rm(profile, { recursive: true, force: true });
    }
  }
});
