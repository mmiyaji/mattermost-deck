import { chromium, expect, test, type Page } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

async function select(page: Page, id: string, option: string | RegExp, filter?: string) {
  await page.locator('button[aria-labelledby="' + id + '-label"]').click();
  const list = page.getByRole("listbox");
  if (filter) await page.getByRole("searchbox").fill(filter);
  await list.getByRole("option", { name: option, exact: typeof option === "string" }).click();
}

test("Appearance preview matches the draft clock and Deck palette, with scoped live Mattermost display settings", async () => {
  const account = {
    id: "u".repeat(26), username: "viewer", timezone: { useAutomaticTimezone: "false", manualTimezone: "Asia/Tokyo" },
  };
  const team = { id: "t".repeat(26), name: "preview", display_name: "Preview" };
  const channel = { id: "c".repeat(26), team_id: team.id, name: "town-square", display_name: "Town Square", type: "O" };
  const post = { id: "p".repeat(26), user_id: account.id, channel_id: channel.id, create_at: Date.UTC(2024, 0, 18, 16, 30), message: "Start\nStatus\nNotes\nCheck\nReady" };
  const densePost = { ...post, id: "d".repeat(26), create_at: post.create_at - 1000, message: "*a* ".repeat(56).trim() };
  let preferencesReads = 0;
  let otherDeploymentCalls = 0;
  const server = createServer((req, res) => {
    const resource = new URL(req.url ?? "/", "http://localhost").pathname;
    if (resource.startsWith("/other/")) otherDeploymentCalls++;
    const action = resource.replace(/^\/workspace\/api\/v4/, "");
    if (!resource.startsWith("/workspace/api/v4/")) {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end('<!doctype html><html lang="en" style="--sidebar-teambar-bg:#34516a;--center-channel-bg:#faf1e2;--center-channel-color:#203b4a"><body class="app__body"><main id="root" class="app__content"><h1>Mattermost preview fixture</h1></main></body></html>');
      return;
    }
    let result: unknown = [];
    if (action === "/users/me") result = account;
    else if (action === "/users/ids") result = [account];
    else if (action === "/users/me/teams") result = [team];
    else if (action === "/system/ping") result = { status: "OK" };
    else if (action === "/users/" + account.id + "/preferences") {
      preferencesReads++;
      result = [{ user_id: account.id, category: "display_settings", name: "use_military_time", value: "false" }];
    } else if (action === "/channels/" + channel.id + "/posts") {
      result = { order: [post.id, densePost.id], posts: { [post.id]: post, [densePost.id]: densePost } };
    } else if (action.endsWith("/channels/name/town-square") || action.endsWith("/channels/" + channel.id)) result = channel;
    else if (action.endsWith("/channels") || action.endsWith("/channels/ids")) result = [channel];
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(result));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const configured = origin + "/workspace";
  const route = configured + "/preview/channels/town-square";
  const profileDir = await fs.mkdtemp(path.join(os.tmpdir(), "deck-appearance-preview-"));
  const extension = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
  let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
  try {
    context = await chromium.launchPersistentContext(profileDir, {
      channel: "chromium", headless: true, colorScheme: "dark", timezoneId: "UTC", viewport: { width: 1320, height: 920 },
      args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension],
    });
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    const options = await waitForInstalledOptions(context, worker);
    await worker.evaluate(({ configured, team, channel }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": configured,
      "mattermostDeck.language.v1": "en",
      "mattermostDeck.theme.v1": "mattermost",
      "mattermostDeck.optionsTheme.v1": "dark",
      "mattermostDeck.postDisplayStyle.v1": "mattermost",
      "mattermostDeck.pollingIntervalSeconds.v1": "300",
      "mattermostDeck.layout.v1": [{ id: "appearance-preview-channel", type: "channelWatch", teamId: team.id, channelId: channel.id, width: 400 }],
    }), { configured, team, channel });
    const appearanceUrl = new URL(options.url());
    appearanceUrl.searchParams.set("section", "appearance");
    await options.goto(appearanceUrl.href);
    await expect(options.getByTestId("options-nav-appearance")).toHaveAttribute("aria-current", "page");
    const preview = options.getByTestId("appearance-preview-deck");
    const pane = preview.getByTestId("appearance-preview-pane").first();
    const times = pane.locator(".options-preview-post-meta > strong");
    const hint = options.getByTestId("appearance-preview-theme-fallback");
    await expect(times).toHaveText(["04:30", "16:30"]);
    await expect(preview).toHaveCSS("background-color", "rgb(31, 47, 74)");
    await expect(hint).toBeVisible();
    await expect(hint).toContainText("Open the configured Mattermost site");
    const optionsTheme = await options.locator("body").getAttribute("data-theme");

    const source = await context.newPage();
    await source.goto(route);
    await source.bringToFront();
    // Wait until the content script has applied the user preference, not
    // merely until the server has received the preference request.
    await expect.poll(() => worker.evaluate(async route => {
      const tab = (await chrome.tabs.query({})).find(tab => tab.url === route);
      if (tab?.id === undefined) return "";
      const [response] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          const host = document.getElementById("mattermost-deck-root");
          const root = host && chrome.dom.openOrClosedShadowRoot(host);
          return root?.querySelector(".deck-topbar")?.textContent ?? "";
        },
      });
      return response.result;
    }, route), { timeout: 12_000 }).toContain("@viewer");
    await options.bringToFront();
    // Enter Appearance with the host ready; Chromium headless does not
    // reliably emit tab focus/visibility transition events for bringToFront.
    await options.getByTestId("options-nav-conn").click();
    await options.getByTestId("options-nav-appearance").click();
    await expect(times).toHaveText(["1:30 PM", "1:30 AM"]);
    await expect(preview).toHaveCSS("background-color", "rgb(52, 81, 106)");
    await expect(pane).toHaveCSS("background-color", "rgb(250, 241, 226)");
    await expect(pane).toHaveCSS("color", "rgb(32, 59, 74)");
    await expect(hint).toHaveCount(0);
    const liveFoldState = (id = post.id) => worker.evaluate(async ({ route, id }) => {
      const tab = (await chrome.tabs.query({})).find(tab => tab.url === route);
      if (tab?.id === undefined) return null;
      const [response] = await chrome.scripting.executeScript({
        target: { tabId: tab.id }, args: [id],
        func: id => {
          const host = document.getElementById("mattermost-deck-root");
          const root = host && chrome.dom.openOrClosedShadowRoot(host);
          const post = root?.querySelector('[data-deck-post-id="' + id + '"]');
          const body = post?.querySelector(".deck-post-disclosure-body");
          return body && {
            lines: getComputedStyle(body).getPropertyValue("--deck-post-fold-lines").trim(),
            hasToggle: !!post?.querySelector(".deck-post-disclosure-toggle"),
            unclipped: !body.parentElement?.hasAttribute("data-deck-preview-clipped")
              && getComputedStyle(body).maxBlockSize === "none",
            content: post?.querySelector(".deck-post-disclosure-content")?.textContent,
          };
        },
      });
      return response.result;
    }, { route, id });
    const lines = options.getByTestId("appearance-post-fold-lines");
    const footer = options.getByTestId("options-save-footer");
    await expect(options.getByTestId("options-save")).toHaveCount(0);
    await expect(lines).toHaveValue("6");
    await expect(lines).toHaveAccessibleDescription(/Default: 6 lines/);
    await expect.poll(liveFoldState).toMatchObject({ lines: "6", hasToggle: false, content: post.message });
    // Many Markdown runs can exceed the initial render budget while still
    // fitting. Do not show a false disclosure at the budget boundary.
    await expect.poll(() => liveFoldState(densePost.id)).toMatchObject({
      lines: "6", hasToggle: false, content: "a ".repeat(56).trim(),
    });
    await lines.press("Home");
    await expect(lines).toHaveValue("3");
    const sample = options.getByTestId("appearance-preview-fold-body");
    await expect(sample).toBeVisible();
    await expect(sample).toHaveAttribute("data-expanded", "false");
    await expect(footer).toHaveAttribute("data-state", "saved");
    await expect.poll(liveFoldState).toMatchObject({ lines: "3", hasToggle: true, content: post.message });
    await options.reload();
    await expect(lines).toHaveValue("3");
    await lines.press("End");
    await expect(lines).toHaveValue("21");
    await expect(lines).toHaveAttribute("aria-valuetext", "Don’t collapse");
    await expect(sample).toHaveAttribute("data-expanded", "true");
    await expect(options.getByTestId("appearance-preview-fold").getByRole("button", { name: /show more|show less/i })).toHaveCount(0);
    await expect.poll(liveFoldState).toMatchObject({ lines: "21", hasToggle: false, unclipped: true, content: post.message });
    await expect.poll(() => liveFoldState(densePost.id)).toMatchObject({
      lines: "21", hasToggle: false, unclipped: true, content: "a ".repeat(56).trim(),
    });
    await expect(footer).toHaveAttribute("data-state", "saved");
    await options.reload();
    await expect(lines).toHaveValue("21");
    await lines.press("ArrowLeft");
    await expect(lines).toHaveValue("20");
    await expect(sample).toBeVisible();
    await expect.poll(() => sample.evaluate(node => node.getBoundingClientRect().height / parseFloat(getComputedStyle(node).lineHeight)))
      .toBeCloseTo(20, 0);
    await options.getByTestId("appearance-preview-fold").getByRole("button", { name: "Show more" }).click();
    await expect(sample).toHaveAttribute("data-expanded", "true");
    // Cards use the same width-aware folding for ordinary long text, not
    // the old fixed-character snippet (search and Compact stay separate).
    const styles = options.getByRole("radiogroup", { name: "Post display", exact: true });
    await styles.getByRole("radio", { name: "Cards", exact: true }).check();
    await lines.press("Home");
    await expect.poll(liveFoldState).toMatchObject({ lines: "3", hasToggle: true, content: post.message });
    await lines.press("End");
    await expect.poll(liveFoldState).toMatchObject({ lines: "21", hasToggle: false, unclipped: true, content: post.message });
    await styles.getByRole("radio", { name: "Compact", exact: true }).check();
    await expect(options.getByTestId("appearance-post-fold-lines-retained")).toContainText(/does not apply to the Compact feed/);
    await expect(options.getByTestId("appearance-post-fold-lines-retained")).toContainText("Don’t collapse");
    await expect(lines).toHaveCount(0);
    await expect(options.getByRole("button", { name: "Long post example" })).toHaveCount(0);
    const compact = pane.locator(".deck-post-compact-line").first();
    await expect(compact).toHaveCSS("-webkit-line-clamp", "3");
    await expect(compact).toContainText("@sample:");
    expect(await compact.evaluate(el => {
      const start = document.createRange();
      const body = el.querySelector(".deck-post-compact-body")!.firstChild!;
      start.setStart(body, 0);
      start.setEnd(body, 1);
      const author = el.querySelector(".deck-post-compact-author")!.getBoundingClientRect();
      return Math.abs(start.getBoundingClientRect().top - author.top);
    })).toBeLessThanOrEqual(1);
    await styles.getByRole("radio", { name: "Mattermost-style", exact: true }).check();
    await expect(lines).toHaveValue("21");
    await expect(times).toHaveText(["1:30 PM", "1:30 AM"]);

    const afterLive = preferencesReads;

    await options.getByTestId("appearance-post-details").locator("summary").click();
    await select(options, "clock-display", "24-hour (16:00)");
    await expect(times).toHaveText(["13:30", "01:30"]);
    const newYorkTimes = (hour12: boolean) => {
      const date = new Date();
      const formatter = new Intl.DateTimeFormat("en", {
        timeZone: "America/New_York", hour: hour12 ? "numeric" : "2-digit", minute: "2-digit",
        hourCycle: hour12 ? "h12" : "h23",
      });
      return [4, 16].map(hour => formatter.format(
        Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), hour, 30),
      ).replace(/[\u00a0\u202f]/g, " "));
    };
    await select(options, "timezone-display", /New York/, "New York");
    await expect(times).toHaveText(newYorkTimes(false));
    await select(options, "clock-display", "12-hour (4:00 PM)");
    await expect(times).toHaveText(newYorkTimes(true));
    await expect(footer).toHaveAttribute("data-state", "saved");

    await select(options, "theme", "Light");
    await expect(preview).toHaveAttribute("data-theme", "light");
    await expect(preview).toHaveCSS("background-color", "rgb(238, 243, 249)");
    await expect(pane).toHaveCSS("background-color", "rgb(255, 255, 255)");
    await select(options, "theme", "Dracula");
    await expect(preview).toHaveCSS("background-color", "rgb(33, 34, 44)");
    await expect(pane).toHaveCSS("background-color", "rgb(40, 42, 54)");
    await select(options, "theme", "System");
    await expect(preview).toHaveCSS("background-color", "rgb(31, 47, 74)");
    await options.emulateMedia({ colorScheme: "light" });
    await expect(preview).toHaveCSS("background-color", "rgb(238, 243, 249)");
    await expect(options.locator("body")).toHaveAttribute("data-theme", optionsTheme ?? "dark");

    expect(preferencesReads).toBe(afterLive);
    await options.getByTestId("appearance-undo").click();
    await expect(preview).toHaveCSS("background-color", "rgb(33, 34, 44)");
    await select(options, "theme", "Mattermost (auto)");
    await select(options, "clock-display", "Follow Mattermost");
    await select(options, "timezone-display", "Follow Mattermost");
    await expect(times).toHaveText(["1:30 PM", "1:30 AM"]);
    await options.getByTestId("options-nav-conn").click();
    await options.locator("#mattermost-server-url").fill(origin + "/other");
    await options.getByTestId("options-nav-appearance").click();
    // Never use the previous deployment's active tab or shared-origin cache.
    await expect(times).toHaveText(["04:30", "16:30"]);
    await expect(hint).toBeVisible();
    await expect(preview).toHaveCSS("background-color", "rgb(31, 47, 74)");
    expect(otherDeploymentCalls).toBe(0);
  } finally {
    await context?.close();
    await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
    const resolved = path.resolve(profileDir);
    if (path.dirname(resolved) === path.resolve(os.tmpdir()) && path.basename(resolved).startsWith("deck-appearance-preview-")) {
      await fs.rm(resolved, { recursive: true, force: true }).catch(() => {});
    }
  }
});
