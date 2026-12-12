import { test, expect, chromium, type BrowserContext, type Response, type Worker } from "@playwright/test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

const baseUrl = process.env.MATTERMOST_BASE_URL ?? "http://127.0.0.1:8066";

test("favorites persist, sync across tabs, use cached posts offline, and reconcile edits and deletion", async ({}, testInfo) => {
  test.setTimeout(180_000);
  const state = JSON.parse(await fs.readFile(process.env.MM95_STATE_FILE ?? "e2e/mm95-state.json", "utf8"));
  const api = async (method: string, endpoint: string, body?: unknown) => {
    const response = await fetch(`${baseUrl}/api/v4${endpoint}`, {
      method, headers: { Authorization: `Bearer ${state.adminUser.token}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    expect(response.ok).toBe(true);
    return response.json();
  };
  const channel = await api("GET", `/teams/${state.team.id}/channels/name/town-square`);
  const marker = `favorite-fixture-${Date.now()}`;
  const post = await api("POST", "/posts", { channel_id: channel.id, message: marker });
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), "deck-favorites-"));
  let context: BrowserContext | undefined;
  let worker: Worker;
  const launch = async () => {
    context = await chromium.launchPersistentContext(profile, {
      channel: "chromium", headless: true, viewport: { width: 1920, height: 1080 },
      args: [`--disable-extensions-except=${path.resolve("dist")}`, `--load-extension=${path.resolve("dist")}`],
    });
    worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
  };
  // Use Chrome's supported closed-shadow-root API in the content script world
  // so the shipped DOM and click handlers are exercised without opening it.
  const deck = async (tabUrl: string, action: "read" | "star" | "refresh" | "remove" | "openControls" | "closeControls" | "search" | "focusSearch", pane = "favorites") => {
    return worker.evaluate(async ({ tabUrl, action, pane, marker }) => {
      const tabs = await chrome.tabs.query({});
      const tab = tabs.find(t => t.url === tabUrl);
      if (!tab?.id) return null;
      const results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        injectImmediately: true,
        func: (action, pane, marker) => {
          const host = document.getElementById("mattermost-deck-root");
          const dom = chrome as typeof chrome & { dom: { openOrClosedShadowRoot: (el: Element) => ShadowRoot | null } };
          const root = host && dom.dom.openOrClosedShadowRoot(host);
          const section = root?.querySelector(pane === "favorites" ? ".deck-column--favorites" : '.deck-column--channel');
          const card = Array.from(section?.querySelectorAll(".deck-post-item") ?? []).find(el => el.textContent?.includes(marker));
          const star = card?.querySelector<HTMLButtonElement>(".deck-favorite-button");
          const starEnabled = Boolean(star && !star.disabled);
          const starPressed = star?.getAttribute("aria-pressed");
          const ready = Boolean(section) && !section!.textContent?.includes("Loading Mattermost data...");
          let clicked = false;
          if (action === "star") {
            if (star && starEnabled) { star.click(); clicked = true; }
          } else if (action === "search") {
            (section?.querySelector('.deck-pane-search-toggle') as HTMLElement | null)?.click();
          } else if (action === "focusSearch") {
            (section?.querySelector('.deck-pane-search input') as HTMLElement | null)?.focus();
          } else if (action === "openControls" || action === "closeControls") {
            const toggle = section?.querySelector<HTMLButtonElement>("[data-pane-settings-toggle]");
            if (toggle && (toggle.getAttribute("aria-expanded") === "true") !== (action === "openControls")) toggle.click();
          } else if (action === "refresh") {
            const button = section?.querySelector<HTMLButtonElement>('button[data-pane-control="refresh"]');
            if (button && !button.disabled) { button.click(); clicked = true; }
          } else if (action === "remove") {
            (section?.querySelector(".deck-favorites-unavailable button") as HTMLElement | null)?.click();
          }
          return { ready, starEnabled, starPressed, clicked, text: section?.textContent ?? "", searchValue: (section?.querySelector(".deck-pane-search input") as HTMLInputElement | null)?.value, searchOpen: section?.querySelector('.deck-pane-search-toggle')?.getAttribute("aria-expanded"), controls: section?.querySelector('[data-pane-settings-toggle]')?.getAttribute("aria-expanded"), count: section?.querySelectorAll(".deck-card--post").length ?? 0,
            error: root?.querySelector('[role="alert"]')?.textContent ?? "" };
        }, args: [action, pane, marker],
      });
      return results[0]?.result ?? null;
    }, { tabUrl, action, pane, marker });
  };
  try {
    await launch();
    await worker!.evaluate(({ baseUrl, channel, team }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": baseUrl,
      "mattermostDeck.language.v1": "en",
      "mattermostDeck.layout.v1": [
        { id: "favorite-watch", type: "channelWatch", channelId: channel.id, teamId: team.id },
        { id: "favorite-pane", type: "favorites" },
      ],
    }), { baseUrl, channel, team: state.team });
    // Installation opens Options asynchronously; only navigate after that document finishes.
    const page = await waitForInstalledOptions(context!, worker!);
    await page.goto(`${baseUrl}/landing#/login`);
    const browserChoice = page.getByText("View in Browser");
    const login = page.locator('input[name="loginId"], #input_loginId').first();
    await Promise.race([browserChoice.waitFor({ timeout: 15_000 }).catch(() => undefined), login.waitFor({ timeout: 15_000 }).catch(() => undefined)]);
    if (await browserChoice.isVisible()) await browserChoice.click();
    await login.fill(state.memberUser.username);
    await page.locator('input[name="password-input"]').fill(state.memberUser.password);
    await page.getByRole("button", { name: /log in/i }).click();
    await page.waitForURL(/\/channels\//);
    // The account may belong to other teams; pin the fixture team after login.
    await page.goto(`${baseUrl}/${state.team.name}/channels/town-square`);
    await page.waitForURL(`${baseUrl}/${state.team.name}/channels/town-square`);
    const url = page.url();
    const waitForPane = async (targetUrl: string, pane = "favorites") => {
      await expect.poll(async () => (await deck(targetUrl, "read", pane))?.ready, {
        timeout: 30_000, message: `${pane} finishes starting`,
      }).toBe(true);
    };
    const clickStar = async (targetUrl: string, pane: string, wasPressed: string) => {
      await expect.poll(async () => {
        const row = await deck(targetUrl, "read", pane);
        return [row?.starEnabled, row?.starPressed];
      }, { timeout: 15_000, message: `favorite control is ready with pressed=${wasPressed}` }).toEqual([true, wasPressed]);
      expect((await deck(targetUrl, "star", pane))?.clicked).toBe(true);
    };
    await waitForPane(url, "channel");
    await waitForPane(url);
    await expect.poll(async () => (await deck(url, "read", "channel"))?.text, { timeout: 15_000 }).toContain(marker);
    await clickStar(url, "channel", "false");
    await expect.poll(async () => (await deck(url, "read"))?.text, { timeout: 15_000 }).toContain(marker);
    expect(page.url()).toBe(url);

    const second = await context!.newPage();
    const secondUrl = `${url}?favorites-second-tab=1`;
    await second.goto(secondUrl);
    await waitForPane(second.url());
    await expect.poll(async () => (await deck(second.url(), "read"))?.text, {
      timeout: 10_000, message: "fresh tab restores the already-favorited post after startup",
    }).toContain(marker);
    await clickStar(second.url(), "favorites", "true");
    await expect.poll(async () => (await deck(url, "read"))?.count, {
      timeout: 10_000, message: "first tab sees the other tab's removal",
    }).toBe(0);
    await page.bringToFront();
    await clickStar(url, "channel", "false");
    await expect.poll(async () => (await deck(url, "read"))?.count, { timeout: 10_000 }).toBe(1);
    await expect.poll(async () => (await deck(second.url(), "read"))?.text, {
      timeout: 10_000, message: "second tab sees the first tab's re-add",
    }).toContain(marker);
    // Membership is durable before its optional body cache finishes. Wait for
    // the actual body transaction before testing offline browser restoration.
    await expect.poll(() => worker.evaluate(id => new Promise<boolean>((resolve, reject) => {
      const open = indexedDB.open("mattermostDeck.favoriteBodies");
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const database = open.result, transaction = database.transaction("bodies", "readonly");
        const request = transaction.objectStore("bodies").getAll();
        request.onsuccess = () => resolve(request.result.some(value => value.entry?.post?.id === id));
        request.onerror = () => reject(request.error);
        transaction.oncomplete = () => database.close();
      };
    }), post.id)).toBe(true);
    await context!.close();
    await launch();
    await worker!.evaluate(async () => {
      // Registration no longer contains checkedAt/body fields. Age the cache
      // itself so the restored pane displays it while attempting a refresh.
      await new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("mattermostDeck.favoriteBodies");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const database = open.result, transaction = database.transaction(["bodies", "metadata"], "readwrite");
          const checkedAt = Date.now() - 6 * 60_000;
          for (const name of ["bodies", "metadata"]) {
            const cursor = transaction.objectStore(name).openCursor();
            cursor.onsuccess = () => {
              const row = cursor.result;
              if (!row) return;
              const value = row.value;
              if (name === "bodies") value.entry = { ...value.entry, checkedAt, requestStartedAt: checkedAt };
              else Object.assign(value, { checkedAt, requestStartedAt: checkedAt });
              row.update(value); row.continue();
            };
          }
          transaction.oncomplete = () => { database.close(); resolve(); };
          transaction.onabort = () => { database.close(); reject(transaction.error); };
        };
      });
    });
    const restored = await context!.newPage();
    // Load both panes first, then simulate a connection drop without blocking
    // the Mattermost page itself or touching production network settings.
    await restored.goto(url);
    await waitForPane(url);
    await waitForPane(url, "channel");
    await expect.poll(async () => (await deck(url, "read"))?.text, { timeout: 15_000, message: "favorites restore after restart" }).toContain(marker);
    await expect.poll(async () => (await deck(url, "read", "channel"))?.text, { timeout: 15_000, message: "channel history restores after restart" }).toContain(marker);
    let channelFailures = 0;
    const channelPostsUrl = (url: URL) => url.pathname === "/api/v4/channels/" + channel.id + "/posts";
    await restored.route(channelPostsUrl, async route => {
      await route.abort("internetdisconnected");
      channelFailures++;
    });
    await restored.route("**/api/v4/posts/ids", route => route.abort("internetdisconnected"));
    // Force the stale favorite lookup so the test does not merely read a fresh cache.
    await deck(url, "openControls");
    await expect.poll(async () => (await deck(url, "read"))?.controls).toBe("true");
    let favoriteFailures = 0;
    restored.on("requestfailed", request => { if (request.url().endsWith("/api/v4/posts/ids")) favoriteFailures++; });
    await expect.poll(async () => {
      if (favoriteFailures === 0) await deck(url, "refresh");
      return favoriteFailures;
    }, { timeout: 20_000, intervals: [1_200], message: "favorite refresh reaches the offline route" }).toBeGreaterThan(0);
    await deck(url, "openControls", "channel");
    await expect.poll(async () => (await deck(url, "read", "channel"))?.controls).toBe("true");
    // A refresh within the one-second read coalescing window can reuse the
    // previous result. Require an actual failed network request, not a click.
    await expect.poll(async () => {
      if (channelFailures === 0) await deck(url, "refresh", "channel");
      return channelFailures;
    }, { timeout: 20_000, intervals: [1_200] }).toBeGreaterThan(0);
    await deck(url, "closeControls", "channel");
    await expect.poll(async () => ({
      favorite: (await deck(url, "read"))?.text?.includes(marker),
      channel: (await deck(url, "read", "channel"))?.text?.includes(marker),
      error: (await deck(url, "read"))?.error,
    })).toEqual({ favorite: true, channel: true, error: "" });
    await restored.screenshot({ path: testInfo.outputPath("favorites-disconnected.png"), fullPage: true });
    await restored.unroute(channelPostsUrl);
    await restored.unroute("**/api/v4/posts/ids");
    // Opening Channel settings already closed the Favorites popover.
    await expect.poll(async () => (await deck(url, "read"))?.controls).toBe("false");
    await deck(url, "openControls");
    await expect.poll(async () => (await deck(url, "read"))?.controls).toBe("true");
    await api("PUT", `/posts/${post.id}/patch`, { message: `${marker} edited` });
    await deck(url, "refresh");
    await expect.poll(async () => (await deck(url, "read"))?.text).toContain(`${marker} edited`);
    const keepOffline = restored.getByRole("button", { name: /No, keep it as.*Offline/i });
    if (await keepOffline.isVisible()) await keepOffline.click();
    await expect(keepOffline).toBeHidden();
    const dismissOnboarding = restored.getByText(/No thanks, I.*figure it out myself/i);
    if (await dismissOnboarding.isVisible()) await dismissOnboarding.click();
    await expect(dismissOnboarding).toBeHidden();
    await expect(restored.locator(".modal-backdrop:visible")).toHaveCount(0);
    await restored.screenshot({ path: testInfo.outputPath("favorites.png"), fullPage: true });
    await deck(url, "search");
    await expect.poll(async () => (await deck(url, "read"))?.searchOpen).toBe("true");
    await deck(url, "focusSearch");
    const composerValues = () => restored.locator("textarea").evaluateAll(elements => elements.map(el => (el as HTMLTextAreaElement).value));
    const originalComposerValues = await composerValues();
    expect(originalComposerValues.length).toBeGreaterThan(0);
    await restored.keyboard.type("no-matching-loaded-post");
    await expect.poll(async () => (await deck(url, "read"))?.searchValue).toBe("no-matching-loaded-post");
    expect(await composerValues()).toEqual(originalComposerValues);
    await expect.poll(async () => (await deck(url, "read"))?.count).toBe(0);
    await expect.poll(async () => (await deck(url, "read", "channel"))?.text).toContain(marker);
    await restored.keyboard.press("Control+A");
    await restored.keyboard.type("edited");
    await expect.poll(async () => (await deck(url, "read"))?.searchValue).toBe("edited");
    await restored.keyboard.press("Enter");
    expect(await composerValues()).toEqual(originalComposerValues);
    await expect.poll(async () => (await deck(url, "read"))?.count).toBe(1);
    await deck(url, "closeControls");
    await expect.poll(async () => (await deck(url, "read"))?.controls).toBe("false");
    await restored.screenshot({ path: testInfo.outputPath("pane-search.png"), fullPage: true });
    await restored.keyboard.press("Escape");
    await expect.poll(async () => (await deck(url, "read"))?.searchOpen).toBe("false");
    await deck(url, "openControls");
    await expect.poll(async () => (await deck(url, "read"))?.controls).toBe("true");
    await api("DELETE", `/posts/${post.id}`);
    await restored.bringToFront();
    // A refresh click can be ignored while a lookup is in flight. Require a
    // fresh response for the removed post, not just a click or a cache hit.
    let confirmedDeletion = false;
    const inspectDeletion = async (response: Response) => {
      const request = response.request();
      if (request.method() !== "POST" || new URL(response.url()).pathname !== "/api/v4/posts/ids") return;
      if (!(request.postDataJSON() as string[] | null)?.includes(post.id)) return;
      if (response.status() === 404) { confirmedDeletion = true; return; }
      if (!response.ok()) return;
      const posts = await response.json().catch(() => null) as { id: string; delete_at?: number }[] | null;
      if (Array.isArray(posts) && !posts.some(row => row.id === post.id && !row.delete_at)) confirmedDeletion = true;
    };
    restored.on("response", inspectDeletion);
    try {
      await expect.poll(async () => {
        if (!confirmedDeletion) await deck(url, "refresh");
        return confirmedDeletion;
      }, { timeout: 5_000, message: "favorite refresh receives a fresh deleted-post response" }).toBe(true);
    } finally {
      restored.off("response", inspectDeletion);
    }
    await expect.poll(async () => (await deck(url, "read"))?.count).toBe(0);
    await expect.poll(async () => (await deck(url, "read"))?.text).toContain("unavailable");
    await deck(url, "remove");
    await expect.poll(async () => (await deck(url, "read"))?.text).toContain("Use ☆");
  } finally {
    await context?.close();
    await fs.rm(profile, { recursive: true, force: true });
    await api("DELETE", `/posts/${post.id}`).catch(() => undefined);
  }
});
