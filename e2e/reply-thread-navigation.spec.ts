import { test, expect, chromium } from "@playwright/test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const baseUrl = process.env.MATTERMOST_BASE_URL ?? "http://127.0.0.1:8066";
const stateFile = process.env.MM95_STATE_FILE ?? path.resolve("e2e/mm95-state.json");
const DEFAULT_TEAM_NAME = "testteam";

interface E2EState {
  baseUrl: string;
  teamName: string;
  adminUser: {
    id?: string;
    email?: string;
    username: string;
    password: string;
    token?: string;
  };
  memberUser: {
    id?: string;
    email?: string;
    username: string;
    password: string;
    token: string;
  };
}

async function readState(): Promise<E2EState> {
  return JSON.parse(await fs.readFile(stateFile, "utf8")) as E2EState;
}

async function apiGet<T>(token: string, pathname: string): Promise<T> {
  const res = await fetch(`${baseUrl}/api/v4${pathname}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error(`GET ${pathname} failed with ${res.status}`);
  }
  return (await res.json()) as T;
}

async function apiCall<T>(method: string, pathname: string, body?: unknown, token?: string): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`${baseUrl}/api/v4${pathname}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`${method} ${pathname} failed with ${res.status}: ${text}`);
  }
  return (await res.json()) as T;
}

async function apiPost<T>(token: string, pathname: string, body: unknown): Promise<T> {
  const res = await fetch(`${baseUrl}/api/v4${pathname}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`POST ${pathname} failed with ${res.status}: ${text}`);
  }
  return (await res.json()) as T;
}

async function apiDelete(token: string, pathname: string): Promise<void> {
  await fetch(`${baseUrl}/api/v4${pathname}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  }).catch(() => undefined);
}

async function loginApi(username: string, password: string): Promise<string> {
  const res = await fetch(`${baseUrl}/api/v4/users/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ login_id: username, password }),
  });
  if (!res.ok) {
    throw new Error(`Login failed with ${res.status}`);
  }
  const token = res.headers.get("Token");
  if (!token) {
    throw new Error("Missing API token");
  }
  return token;
}

async function ensureMm95State(state: E2EState): Promise<E2EState> {
  try {
    await loginApi(state.memberUser.username, state.memberUser.password);
    return state;
  } catch {
    // Recreate the lightweight test setup when the container has been reset.
  }

  let adminToken: string;
  try {
    adminToken = await loginApi(
      state.adminUser.username,
      state.adminUser.password,
    );
  } catch {
    await apiCall("POST", "/users", {
      email:
        state.adminUser.email ??
        `${state.adminUser.username}@mattermost-deck.invalid`,
      username: state.adminUser.username,
      password: state.adminUser.password,
      allow_marketing: false,
    });
    adminToken = await loginApi(
      state.adminUser.username,
      state.adminUser.password,
    );
  }

  await apiCall("PUT", "/config/patch", {
    ServiceSettings: { SiteURL: baseUrl },
  }, adminToken).catch(() => undefined);

  const teams = await apiGet<Array<{ id: string; name: string }>>(adminToken, "/teams");
  let team = teams.find((entry) => entry.name === (state.teamName || DEFAULT_TEAM_NAME));
  if (!team) {
    team = await apiCall<{ id: string; name: string }>("POST", "/teams", {
      name: state.teamName || DEFAULT_TEAM_NAME,
      display_name: "Test Team",
      type: "O",
    }, adminToken);
  }

  let memberId = state.memberUser.id;
  try {
    const member = await apiCall<{ id: string }>("GET", `/users/username/${state.memberUser.username}`, undefined, adminToken);
    memberId = member.id;
  } catch {
    const member = await apiCall<{ id: string }>("POST", "/users", {
      email:
        state.memberUser.email ??
        `${state.memberUser.username}@mattermost-deck.invalid`,
      username: state.memberUser.username,
      password: state.memberUser.password,
      allow_marketing: false,
    }, adminToken);
    memberId = member.id;
  }

  await apiCall("POST", `/teams/${team.id}/members`, {
    team_id: team.id,
    user_id: memberId,
  }, adminToken).catch(() => undefined);

  const memberToken = await loginApi(
    state.memberUser.username,
    state.memberUser.password,
  );
  const nextState: E2EState = {
    ...state,
    baseUrl,
    teamName: team.name,
    adminUser: {
      ...state.adminUser,
      token: adminToken,
    },
    memberUser: {
      ...state.memberUser,
      id: memberId,
      token: memberToken,
    },
  };
  await fs.writeFile(stateFile, JSON.stringify(nextState, null, 2), "utf8");
  return nextState;
}

async function login(page: import("@playwright/test").Page, username: string, password: string) {
  await page.goto(`${baseUrl}/landing#/login`);
  const browserChoice = page.getByText("View in Browser");
  const loginId = page.locator('input[name="loginId"]');

  await Promise.race([
    browserChoice.waitFor({ state: "visible", timeout: 15_000 }).catch(() => undefined),
    loginId.waitFor({ state: "visible", timeout: 15_000 }).catch(() => undefined),
  ]);
  if (await browserChoice.isVisible().catch(() => false)) {
    await page.locator("a.btn.btn-tertiary.btn-lg").click();
  }

  await loginId.waitFor({ state: "visible", timeout: 30_000 });
  await loginId.fill(username);
  await page.locator('input[name="password-input"]').fill(password);
  await page.getByRole("button", { name: /log in/i }).click();
  await page.waitForURL(/channels|messages/, { timeout: 30_000 });
}

for (const style of ["standard", "mattermost"] as const) test("post clicks open Mattermost in " + style + " style", async () => {
  const initialState = await readState();
  const state = await ensureMm95State(initialState);
  const token = await loginApi(state.memberUser.username, state.memberUser.password);
  const extensionPath = path.resolve("./dist");

  const teams = await apiGet<Array<{ id: string; name: string }>>(token, "/users/me/teams");
  const team = teams.find((entry) => entry.name === state.teamName);
  expect(team).toBeTruthy();

  const channels = await apiGet<Array<{ id: string; name: string }>>(token, `/users/me/teams/${team!.id}/channels`);
  const townSquare = channels.find((entry) => entry.name === "town-square");
  expect(townSquare).toBeTruthy();

  const parentMessage = `Deck reply thread root ${Date.now()}`;
  const replyMessage = `Deck reply thread child ${Date.now()}`;
  const parent = await apiPost<{ id: string }>(token, "/posts", {
    channel_id: townSquare!.id,
    message: parentMessage,
  });
  const reply = await apiPost<{ id: string; root_id?: string }>(token, "/posts", {
    channel_id: townSquare!.id,
    root_id: parent.id,
    message: replyMessage,
  });

  const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "mattermost-deck-reply-nav-"));
  const context = await chromium.launchPersistentContext(userDataDir, {
    channel: "chromium",
    headless: true,
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
    ],
  });

  try {
    const [existingSw] = context.serviceWorkers();
    const sw = existingSw ?? await context.waitForEvent("serviceworker", { timeout: 15_000 });
    await sw.evaluate(({ serverUrl, style, teamId, channelId }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": serverUrl,
      "mattermostDeck.language.v1": "en",
      "mattermostDeck.postDisplayStyle.v1": style,
      "mattermostDeck.postClickAction.v1": "ask",
      "mattermostDeck.layout.v1": [
        { id: "nav-top", type: "channelWatch", teamId, channelId, row: 0 },
        { id: "nav-bottom", type: "channelWatch", teamId, channelId, row: 1 },
      ],
      "mattermostDeck.layoutMode.v1": "twoRows",
    }), { serverUrl: baseUrl, style, teamId: team!.id, channelId: townSquare!.id });
    if (process.env.MM_DECK_VIRTUAL_LIST === "1") {
      await sw.evaluate(() => chrome.storage.local.set({ "mattermostDeck.virtualPostListExperiment.v1": true }));
    }
    const page = await context.newPage();
    await page.setViewportSize({ width: 1600, height: 1080 });
    await login(page, state.memberUser.username, state.memberUser.password);
    await page.goto(baseUrl + "/" + state.teamName + "/channels/town-square");
    const postPoint = (paneId: string, postId: string, focus = false) => sw.evaluate(async ({ url, paneId, postId, focus }) => {
      const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(url));
      if (!tab?.id) return null;
      const [result] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: (paneId, postId, focus) => {
        const host = document.getElementById("mattermost-deck-root");
        const root = host && (chrome as unknown as { dom: { openOrClosedShadowRoot(el: Element): ShadowRoot } }).dom.openOrClosedShadowRoot(host);
        const card = root?.querySelector('[data-pane-id="' + paneId + '"] [data-deck-post-id="' + postId + '"] .deck-card--clickable');
        if (!card) return null;
        const control = card.querySelector<HTMLElement>(".deck-post-keyboard-open") ?? (card.matches("[role=button]") ? card as HTMLElement : null);
        if (!control) return null;
        if (focus) control.focus();
        // The display: contents child has no hit box. Use the visible wrapper.
        const body = card.querySelector(".deck-post-disclosure-body:not([aria-hidden]), p");
        if (!body) return null;
        const rect = body.getBoundingClientRect();
        const x = rect.left + 12;
        const y = rect.top + rect.height / 2;
        const hit = root?.elementFromPoint(x, y);
        return hit && card.contains(hit) ? { x, y, tabIndex: control.tabIndex, style: root?.querySelector(".deck-shell")?.getAttribute("data-post-style") } : null;
      }, args: [paneId, postId, focus] });
      return result.result;
    }, { url: baseUrl, paneId, postId, focus });
    const dialogPoint = (observeClick = false) => sw.evaluate(async ({ url, observeClick }) => {
      const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(url));
      if (!tab?.id) return null;
      const [result] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, args: [observeClick], func: (observeClick) => {
        const host = document.getElementById("mattermost-deck-root");
        const root = host && (chrome as unknown as { dom: { openOrClosedShadowRoot(el: Element): ShadowRoot } }).dom.openOrClosedShadowRoot(host);
        const button = root?.querySelector<HTMLButtonElement>(".deck-post-open-dialog[open] .deck-post-open-actions button:last-child");
        if (!button) return null;
        if (observeClick) {
          button.addEventListener("click", event => {
            button.dataset.qaClickDetail = String(event.detail);
          }, { capture: true, once: true });
        }
        const rect = button.getBoundingClientRect();
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, focused: root?.activeElement === button, clickDetail: button.dataset.qaClickDetail };
      } });
      return result.result;
    }, { url: baseUrl, observeClick });
    for (const [paneId, id, accept, route, message] of [
      ["nav-top", parent.id, false, "/channels/town-square", parentMessage],
      ["nav-top", parent.id, true, "/channels/town-square/" + parent.id, parentMessage],
      ["nav-bottom", reply.id, true, "/pl/" + reply.id, replyMessage],
    ] as const) {
      await expect.poll(() => postPoint(paneId, id), { timeout: 15_000, message: paneId + ": clickable " + (accept ? "accept" : "cancel") }).toMatchObject({ style, x: expect.any(Number), y: expect.any(Number) });
      const point = (await postPoint(paneId, id))!;
      const keyboard = paneId === "nav-bottom";
      if (keyboard) {
        expect(point.tabIndex).toBeGreaterThanOrEqual(0);
        await postPoint(paneId, id, true);
        await page.keyboard.press("Enter");
      } else {
        await page.mouse.click(point.x, point.y);
      }
      await expect.poll(() => dialogPoint(), { timeout: 3_000 }).toMatchObject({ x: expect.any(Number), y: expect.any(Number) });
      const screenshot = process.env.DECK_POST_CONFIRM_SCREENSHOT;
      if (screenshot && style === "mattermost" && accept && paneId === "nav-top") {
        await page.screenshot({ path: screenshot });
      }
      if (keyboard && !accept) {
        await page.keyboard.press("Escape");
      } else if (keyboard) {
        await page.keyboard.press("Tab");
        await expect.poll(() => dialogPoint()).toMatchObject({ focused: true });
        await page.keyboard.press("Enter");
      } else if (accept) {
        const button = (await dialogPoint())!;
        await page.mouse.click(button.x, button.y);
      } else {
        const button = (await dialogPoint(true))!;
        // Playwright's clickCount:2 emits a normal first click too. Here the
        // first click was on the post; only dispatch the second click to Open.
        const cdp = await page.context().newCDPSession(page);
        await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: button.x, y: button.y, button: "left", clickCount: 2 });
        await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: button.x, y: button.y, button: "left", clickCount: 2 });
        await cdp.detach();
        await expect.poll(() => dialogPoint()).toMatchObject({ clickDetail: "2" });
        await expect(page).toHaveURL(new RegExp(route + "$"));
        await page.keyboard.press("Escape");
      }
      await expect.poll(() => dialogPoint()).toBeNull();
      await expect(page).toHaveURL(new RegExp(route + "$"), { timeout: 15_000 });
      if (accept) await expect(page.getByText(message, { exact: true }).first()).toBeVisible({ timeout: 15_000 });
    }
    await sw.evaluate(() => chrome.storage.local.set({ "mattermostDeck.postClickAction.v1": "navigate" }));
    await page.reload();
    await expect.poll(() => postPoint("nav-top", parent.id), { timeout: 15_000 }).toMatchObject({ style, x: expect.any(Number), y: expect.any(Number) });
    const directPoint = (await postPoint("nav-top", parent.id))!;
    await page.mouse.click(directPoint.x, directPoint.y);
    await expect(page).toHaveURL(new RegExp("/channels/town-square/" + parent.id + "$"), { timeout: 15_000 });
    await expect.poll(() => dialogPoint()).toBeNull();
  } finally {
    await context.close();
    await fs.rm(userDataDir, { recursive: true, force: true });
    await apiDelete(token, `/posts/${reply.id}`).catch(() => undefined);
    await apiDelete(token, `/posts/${parent.id}`).catch(() => undefined);
  }
});
