import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

test("post highlight switches and keywords are independent and update the open Deck", async ({}, info) => {
  const user = { id: "u".repeat(26), username: "alice" };
  const team = { id: "t".repeat(26), name: "testteam", display_name: "Test team" };
  const channel = { id: "c".repeat(26), team_id: team.id, name: "town-square", display_name: "Town Square", type: "O" };
  const post = {
    id: "p".repeat(26), user_id: user.id, channel_id: channel.id, create_at: Date.now(),
    message: "@alice @all @here @channel deploy incident ticket",
  };
  const server = createServer((req, res) => {
    const route = new URL(req.url ?? "/", "http://localhost").pathname;
    if (!route.startsWith("/api/v4/")) {
      res.setHeader("Content-Type", "text/html");
      res.end('<!doctype html><html><body class="app__body"><main id="root" class="app__content">Highlight fixture</main></body></html>');
      return;
    }
    let body: unknown = [];
    if (route.endsWith("/users/me")) body = user;
    else if (route.endsWith("/users/ids")) body = [user];
    else if (route.endsWith("/users/me/teams")) body = [team];
    else if (route.endsWith("/system/ping")) body = { status: "OK" };
    else if (route.endsWith("/channels")) body = [channel];
    else if (route.includes("/channels/name/") || route.endsWith("/channels/" + channel.id)) body = channel;
    else if (route.endsWith("/posts")) body = { order: [post.id], posts: { [post.id]: post } };
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(body));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "deck-highlight-options-"));
  const extension = path.resolve("dist");
  const context = await chromium.launchPersistentContext(dir, { channel: "chromium", headless: true,
    viewport: { width: 1200, height: 870 }, args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension] });
  try {
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    const options = await waitForInstalledOptions(context, worker);
    await worker.evaluate(({ origin, team, channel }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": origin,
      "mattermostDeck.language.v1": "en",
      "mattermostDeck.theme.v1": "light",
      "mattermostDeck.highlightKeywords.v1": "deploy,incident",
      "mattermostDeck.layout.v1": [{ id: "watch", type: "channelWatch", teamId: team.id, channelId: channel.id }],
    }), { origin, team, channel });

    const content = await context.newPage();
    const target = origin + "/testteam/channels/town-square";
    await content.goto(target);
    const marks = () => worker.evaluate(async ({ target, id }) => {
      const tab = (await chrome.tabs.query({})).find(tab => tab.url === target);
      if (tab?.id === undefined) return null;
      const [result] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, args: [id], func: id => {
        const host = document.getElementById("mattermost-deck-root");
        const root = host && chrome.dom.openOrClosedShadowRoot(host);
        const row = root?.querySelector('[data-pane-id="watch"] [data-deck-post-id="' + id + '"]');
        return row ? Array.from(row.querySelectorAll("mark.search-highlight"), element => element.textContent) : null;
      }});
      return result.result;
    }, { target, id: post.id });
    await expect.poll(marks, { timeout: 15000 }).toEqual(["@alice", "@all", "@here", "@channel", "deploy", "incident"]);

    const showOptions = async () => {
      await options.reload();
      await expect(options.locator(".options-app")).toHaveAttribute("data-loaded", "true");
      await options.getByTestId("options-nav-behavior").click();
      await expect(options.getByRole("heading", { name: "Post highlights" })).toBeVisible();
    };
    await showOptions();
    const own = options.getByRole("switch", { name: "Mentions of you" });
    const broadcast = options.getByRole("switch", { name: /^Broadcast mentions/ });
    const previewMarks = options.locator(".options-highlight-preview mark");
    const input = options.getByRole("textbox", { name: "Additional keywords" });
    const save = options.getByTestId("options-save");
    const chips = options.getByRole("list", { name: "Additional keywords" });
    await expect(own).toBeChecked();
    await expect(broadcast).toBeChecked();
    await expect(chips.getByRole("listitem")).toHaveCount(2);
    await expect(previewMarks).toHaveText(["@you", "@all", "deploy"]);
    await broadcast.click();
    await expect(own).toBeChecked();
    await expect(previewMarks).toHaveText(["@you", "deploy"]);
    await options.getByRole("button", { name: "Remove “incident”" }).click();
    await input.fill("ticket");
    await expect(save).toBeEnabled();
    await save.click(); // Save an unsubmitted word too.
    await expect(save).toBeDisabled();
    await expect.poll(marks).toEqual(["@alice", "deploy", "ticket"]);

    await showOptions();
    await expect(own).toBeChecked();
    await expect(broadcast).not.toBeChecked();
    await expect(chips.getByRole("listitem")).toHaveCount(2);
    await expect(chips).toContainText("ticket");
    await own.click();
    await broadcast.click();
    await expect(previewMarks).toHaveText(["@all", "deploy"]);
    await input.fill("incident、urgent");
    await input.press("Enter");
    await expect(input).toHaveValue("");
    await expect(chips.getByRole("listitem")).toHaveCount(4);
    await save.click();
    await expect(save).toBeDisabled();
    await expect.poll(marks).toEqual(["@all", "@here", "@channel", "deploy", "incident", "ticket"]);

    await broadcast.click();
    await save.click();
    await expect(save).toBeDisabled();
    await expect.poll(marks).toEqual(["deploy", "incident", "ticket"]);

    await options.setViewportSize({ width: 420, height: 820 });
    const controls = options.locator(".options-post-highlight");
    await expect(controls).toBeVisible();
    expect(await controls.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await controls.screenshot({ path: info.outputPath("highlight-options-420.png") });
    await expect(options.getByText("Normally, no change is needed", { exact: false })).toBeVisible();
  } finally {
    await context.close();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await fs.rm(dir, { recursive: true, force: true });
  }
});
