import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

test("search filters use native syntax, preserve quoted text, and wait for Apply", async () => {
  const user = { id: "u".repeat(26), username: "tester" };
  const author = { id: "a".repeat(26), username: "mika-header", first_name: "Mika", last_name: "Tanaka" };
  const team = { id: "t".repeat(26), name: "testteam", display_name: "Test Team" };
  const channel = { id: "c".repeat(26), name: "town-square", team_id: team.id, display_name: "QA discussion", type: "O" };
  const post = { id: "p".repeat(26), channel_id: channel.id, user_id: author.id, message: "Release update", create_at: Date.now() };
  const originalQuery = '"from:literal" release';
  const expectedTerms = '"from:literal" *release*';
  const searchRequests: string[] = [];

  const server = createServer(async (request, response) => {
    const route = new URL(request.url ?? "/", "http://localhost").pathname;
    if (!route.startsWith("/api/v4/")) {
      response.setHeader("Content-Type", "text/html; charset=utf-8");
      response.end('<!doctype html><html><body class="app__body"><main id="root" class="app__content"><h1>Workspace</h1></main></body></html>');
      return;
    }
    let data: unknown = [];
    if (route === "/api/v4/users/me") data = user;
    else if (route === "/api/v4/users/ids") data = [user, author];
    else if (route === "/api/v4/users/me/teams") data = [team];
    else if (route === "/api/v4/system/ping") data = { status: "OK" };
    else if (route.endsWith("/posts/search")) {
      let body = "";
      for await (const chunk of request) body += chunk.toString();
      searchRequests.push((JSON.parse(body) as { terms: string }).terms);
      data = { order: [post.id], posts: { [post.id]: post } };
    } else if (route.endsWith("/channels/" + channel.id) || route.endsWith("/channels/name/" + channel.name)) data = channel;
    else if (route.endsWith("/channels") || route.endsWith("/channels/ids")) data = [channel];
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify(data));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const tempRoot = path.resolve(os.tmpdir());
  const profile = await fs.mkdtemp(path.join(tempRoot, "deck-search-filters-"));
  const extension = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
  let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;

  try {
    context = await chromium.launchPersistentContext(profile, {
      channel: "chromium", headless: true, viewport: { width: 1360, height: 900 },
      args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension],
    });
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    const options = await waitForInstalledOptions(context, worker);
    await worker.evaluate(({ origin, teamId, query }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": origin,
      "mattermostDeck.language.v1": "en",
      "mattermostDeck.pollingIntervalSeconds.v1": 3600,
      "mattermostDeck.layout.v1": [{ id: "filters", type: "search", teamId, query, width: 350 }],
    }), { origin, teamId: team.id, query: originalQuery });
    const page = await context.newPage();
    await page.goto(origin + "/testteam/channels/town-square");
    await options.close();
    await page.bringToFront();
    await expect.poll(() => searchRequests).toContain(expectedTerms);

    const interact = (selector: string, action: "read" | "click" | "focus" | "date" = "read", value = "") => worker.evaluate(async ({ origin, selector, action, value }) => {
      const tab = (await chrome.tabs.query({})).find((tab) => tab.url?.startsWith(origin));
      if (tab?.id === undefined) return null;
      const [call] = await chrome.scripting.executeScript({
        target: { tabId: tab.id }, args: [selector, action, value],
        func: (selector, action, value) => {
          const host = document.querySelector<HTMLElement>("#mattermost-deck-root");
          const root = host && chrome.dom.openOrClosedShadowRoot(host);
          const element = root?.querySelector<HTMLElement>('[data-pane-id="filters"] ' + selector);
          if (!element) return null;
          if (action === "click") {
            if (element instanceof HTMLButtonElement && element.disabled) return null;
            element.click();
          } else if (action === "focus") {
            element.focus();
          } else if (action === "date" && element instanceof HTMLInputElement) {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(element, value);
            element.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
            element.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
          }
          return element instanceof HTMLInputElement && action === "read" ? element.value : true;
        },
      });
      return call?.result ?? null;
    }, { origin, selector, action, value });
    async function click(selector: string) {
      await expect.poll(() => interact(selector, "click")).toBe(true);
    }
    const searchInput = '.deck-pane-settings input.deck-input:not([data-deck-search-filter-input])';
    const filterInput = "[data-deck-search-filter-input]";

    await click("[data-pane-settings-toggle]");
    await expect.poll(() => interact(searchInput)).toBe(originalQuery);
    expect(await interact("[data-deck-search-filter-chip]")).toBeNull();
    const requestCount = searchRequests.length;
    await click('[data-deck-search-filter-add="from"]');
    expect(await interact('.deck-search-filter-editor-actions .deck-button--secondary', 'focus')).toBe(true);
    await page.keyboard.press('Escape');
    await expect.poll(() => interact(filterInput)).toBeNull();
    await expect.poll(() => interact(searchInput)).toBe(originalQuery);
    await click('[data-deck-search-filter-add="from"]');
    await expect.poll(() => interact('[data-deck-search-filter-option="mika-header"]')).toBe(true);
    await page.keyboard.insertText("mika");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect.poll(() => interact(searchInput)).toBe(originalQuery + " from:mika-header");
    await click('[data-deck-search-filter-add="in"]');
    await click('[data-deck-search-filter-option="town-square"]');
    await expect.poll(() => interact(searchInput)).toBe(originalQuery + " from:mika-header in:town-square");
    await click('[data-deck-search-filter-add="after"]');
    expect(await interact(filterInput, "date", "2024-01-02")).toBe(true);
    await click("[data-deck-search-filter-apply]");
    await click('[data-deck-search-filter-add="before"]');
    expect(await interact(filterInput, "date", "2024-02-03")).toBe(true);
    await click("[data-deck-search-filter-apply]");
    await click('[data-deck-search-filter-remove="from"]');
    const suffix = " in:town-square after:2024-01-02 before:2024-02-03";
    await expect.poll(() => interact(searchInput)).toBe(originalQuery + suffix);
    expect(searchRequests).toHaveLength(requestCount);
    await click(".deck-pane-settings .deck-inline-actions > button.deck-load-more");
    await expect.poll(() => searchRequests.at(-1)).toBe(expectedTerms + suffix);
    await click("[data-pane-settings-toggle]");
    await expect.poll(() => interact(searchInput)).toBe(originalQuery + suffix);
    expect(await interact('[data-deck-search-filter-remove="from"]')).toBeNull();
    expect(await interact('[data-deck-search-filter-remove="in"]')).toBe(true);
  } finally {
    await context?.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (path.dirname(path.resolve(profile)) === tempRoot && path.basename(profile).startsWith("deck-search-filters-")) {
      await fs.rm(profile, { recursive: true, force: true });
    }
  }
});
