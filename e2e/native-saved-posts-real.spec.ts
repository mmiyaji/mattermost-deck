import { chromium, expect, test } from "@playwright/test";
import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

const fixturePath = process.env.MM_NATIVE_SAVED_STATE;
const fixtureOrigin = process.env.MM_NATIVE_SAVED_ORIGIN;
test("native Saved round trip in a dedicated real Mattermost account", async () => {
  test.skip(!fixturePath || !fixtureOrigin, "Requires an explicitly selected local synthetic Mattermost fixture");
  test.setTimeout(120_000);
  const base = new URL(fixtureOrigin!);
  if (base.protocol !== "http:" || base.hostname !== "127.0.0.1" || base.pathname !== "/") throw new Error("Local Mattermost fixture only");
  const state = JSON.parse(await fs.readFile(fixturePath!, "utf8")) as {
    baseUrl: string; mattermostVersion: string; adminUser: { username: string; password: string };
  };
  if (new URL(state.baseUrl).origin !== base.origin) throw new Error("Fixture account does not belong to selected server");
  const ping = await fetch(`${base.origin}/api/v4/system/ping`);
  expect(ping.ok && !!ping.headers.get("x-version-id")?.startsWith(state.mattermostVersion + ".")).toBe(true);
  const login = await fetch(`${base.origin}/api/v4/users/login`, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ login_id: state.adminUser.username, password: state.adminUser.password }) });
  const adminToken = login.headers.get("Token");
  if (!login.ok || !adminToken) throw new Error(`Fixture admin login HTTP ${login.status}`);
  type Resource = { id: string; name: string; username?: string };
  const admin = async <T = Resource>(method: string, route: string, body?: unknown): Promise<T> => {
    const response = await fetch(`${base.origin}/api/v4${route}`, { method, redirect: "error",
      headers: { Authorization: `Bearer ${adminToken}`, "Content-Type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    if (!response.ok) throw new Error(`Fixture ${method} ${route.split("/").at(1)} HTTP ${response.status}`);
    return await response.json() as T;
  };
  const suffix = randomBytes(6).toString("hex");
  const username = `decksaved${suffix}`;
  const password = `DeckSynthetic-${randomBytes(12).toString("hex")}!aA`;
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), "deck-native-save-live-"));
  let team: Resource | undefined, user: Resource | undefined;
  let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
  try {
    user = await admin<Resource>("POST", "/users", { username, email: `${username}@example.test`, password });
    team = await admin<Resource>("POST", "/teams", { name: `decksaved${suffix}`, display_name: "Deck native Saved QA", type: "I" });
    expect(user.username).toBe(username);
    expect(team.name).toBe(username);
    await admin("POST", `/teams/${team.id}/members`, { team_id: team.id, user_id: user.id });
    const channel = await admin("POST", "/channels", { team_id: team.id, name: "deck-saved-smoke", display_name: "Deck Saved Smoke", type: "P" });
    await admin("POST", `/channels/${channel.id}/members`, { user_id: user.id });
    const root = await admin("POST", "/posts", { channel_id: channel.id, message: "Synthetic Saved smoke parent" });
    const reply = await admin("POST", "/posts", { channel_id: channel.id, message: "Synthetic exact reply to bookmark", root_id: root.id });
    const extension = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
    context = await chromium.launchPersistentContext(profile, { channel: "chromium", headless: true, viewport: { width: 1440, height: 850 },
      args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension] });
    const sw = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    const options = await waitForInstalledOptions(context, sw);
    const member = await fetch(`${base.origin}/api/v4/users/login`, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ login_id: username, password }) });
    const token = member.headers.get("Token");
    if (!member.ok || !token) throw new Error(`Synthetic account login HTTP ${member.status}`);
    await sw.evaluate(({ origin, teamId, token }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": origin, "mattermostDeck.language.v1": "en", "mattermostDeck.theme.v1": "mm-denim",
      "mattermostDeck.drawerOpen.v1": 1, "mattermostDeck.railWidth.v1": 820, "mattermostDeck.pollingIntervalSeconds.v1": 3600,
      "mattermostDeck.wsPat.v1": token, "mattermostDeck.persistPat.v1": "true",
      "mattermostDeck.layout.v1": [
        { id: "watch", type: "search", teamId, query: "bookmark", width: 350 },
        { id: "saved", type: "saved", width: 300 },
      ],
    }), { origin: base.origin, teamId: team.id, token });
    const page = await context.newPage();
    await page.addInitScript(() => window.addEventListener("mattermost-deck-ws-status", event => {
      document.documentElement.dataset.fixtureWs = String((event as CustomEvent).detail);
    }));
    const destination = `${base.origin}/${team.name}/channels/${channel.name}`;
    await page.goto(`${base.origin}/landing#/login`);
    const browserChoice = page.getByRole("link", { name: "View in Browser", exact: true });
    const loginId = page.locator('input[name="loginId"]');
    const deckHost = page.locator("#mattermost-deck-root");
    const gate = () => Promise.race([
      browserChoice.waitFor({ state: "visible", timeout: 20_000 }), loginId.waitFor({ state: "visible", timeout: 20_000 }),
      deckHost.waitFor({ state: "attached", timeout: 20_000 }),
    ]);
    await gate();
    if (await browserChoice.isVisible()) {
      await browserChoice.click();
      await Promise.race([loginId.waitFor({ state: "visible", timeout: 20_000 }), deckHost.waitFor({ state: "attached", timeout: 20_000 })]);
    }
    if (await loginId.isVisible()) {
      await loginId.fill(username);
      await page.locator('input[name="password-input"]').fill(password);
      await page.getByRole("button", { name: /log in/i }).click();
      await page.waitForURL(/channels|messages|select_team|onboarding/, { timeout: 20_000 });
    }
    await page.goto(destination);
    await page.bringToFront();
    await options.close();
    const view = (selector: string, click = false) => sw.evaluate(async ({ url, selector, click }) => {
      const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(url));
      if (tab?.id === undefined) return null;
      const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, args: [{ selector, click }], func: ({ selector, click }) => {
        const host = document.getElementById("mattermost-deck-root");
        const root = host && chrome.dom.openOrClosedShadowRoot(host);
        const node = root?.querySelector<HTMLElement>(selector);
        if (!node) return null;
        if (click) { node.focus({ preventScroll: true }); node.click(); }
        return { text: node.textContent, status: node.dataset.deckNativeSaveStatus };
      } });
      return result ?? null;
    }, { url: destination, selector, click });
    // At first use the private category is absent (native's specific 404).
    const saved = `[data-pane-id="saved"] [data-deck-post-id="${reply.id}"]`;
    const watchedMenu = `[data-pane-id="watch"] [data-deck-post-menu="${reply.id}"]`;
    const watchedSave = `[data-pane-id="watch"] [data-deck-native-save="${reply.id}"]`;
    await expect(deckHost).toBeAttached({ timeout: 20_000 });
    await expect(page.locator("html")).toHaveAttribute("data-fixture-ws", "connected", { timeout: 15_000 });
    await expect.poll(() => view(watchedMenu), { timeout: 25_000 }).not.toBeNull();
    await view(watchedMenu, true);
    await expect.poll(() => view(watchedSave)).toMatchObject({ status: "unsaved" });
    await view(watchedSave, true);
    await expect.poll(() => view(saved)).not.toBeNull();
    await expect.poll(() => view(watchedSave)).toMatchObject({ status: "saved" });
    const flagged = await context.request.get(`${base.origin}/api/v4/users/me/posts/flagged?page=0&per_page=20`,
      { headers: { Authorization: `Bearer ${token}` } });
    expect((await flagged.json()).order).toEqual([reply.id]);

    const csrf = (await context.cookies(base.origin)).find(cookie => cookie.name === "MMCSRF");
    expect(csrf).toBeDefined();
    const nativeUnsave = await context.request.post(`${base.origin}/api/v4/users/${user.id}/preferences/delete`, {
      headers: { "X-CSRF-Token": csrf!.value, "X-Requested-With": "XMLHttpRequest" },
      data: [{ user_id: user.id, category: "flagged_post", name: reply.id }],
    });
    expect(nativeUnsave.ok(), `Native unsave HTTP ${nativeUnsave.status()}`).toBe(true);
    await expect.poll(() => view(saved)).toBeNull();
    await expect.poll(() => view(watchedSave)).toMatchObject({ status: "unsaved" });
    await view(watchedSave, true);
    await expect.poll(() => view(saved)).not.toBeNull();
    await expect.poll(() => view(watchedSave)).toMatchObject({ status: "saved" });
    await view(watchedSave, true);
    await expect.poll(() => view(saved)).toBeNull();
    await expect.poll(() => view(watchedSave)).toMatchObject({ status: "unsaved" });
    const remaining = await context.request.get(`${base.origin}/api/v4/users/me/posts/flagged?page=0&per_page=20`,
      { headers: { Authorization: `Bearer ${token}` } });
    expect((await remaining.json()).order).toEqual([]);
    console.log(`${state.mattermostVersion}: exact native reply saved and unsaved from Deck; native unsave reached both Deck views over WS.`);
  } finally {
    await context?.close();
    if (team?.name === username) await admin("DELETE", `/teams/${team.id}`).catch(() => { console.warn("Synthetic Saved team cleanup failed"); });
    if (user?.username === username) await admin("DELETE", `/users/${user.id}`).catch(() => { console.warn("Synthetic Saved user cleanup failed"); });
    if (path.dirname(path.resolve(profile)) === path.resolve(os.tmpdir()) && path.basename(profile).startsWith("deck-native-save-live-")) {
      await fs.rm(profile, { recursive: true, force: true });
    }
  }
});
