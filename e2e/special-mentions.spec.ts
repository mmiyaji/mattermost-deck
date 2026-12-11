import { test, expect, chromium } from "@playwright/test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

const baseUrl = process.env.MATTERMOST_BASE_URL ?? "http://127.0.0.1:8066";
const stateFile =
  process.env.MM95_STATE_FILE ??
  process.env.CAB_MATTERMOST_E2E_STATE_FILE ??
  path.resolve("e2e/mm95-state.json");

interface E2EState {
  team: { id: string; name: string };
  adminUser: { token: string };
  memberUser: { id: string; username: string; password: string; token: string };
}

async function readState(): Promise<E2EState> {
  const state = JSON.parse(await fs.readFile(stateFile, "utf8")) as {
    team: E2EState["team"];
    adminUser?: E2EState["adminUser"];
    bridgeUser?: E2EState["adminUser"];
    memberUser: E2EState["memberUser"];
  };
  const adminUser = state.adminUser ?? state.bridgeUser;
  if (!adminUser) {
    throw new Error("E2E state is missing adminUser or bridgeUser");
  }
  return {
    team: state.team,
    adminUser,
    memberUser: state.memberUser,
  };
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

async function apiPut<T>(token: string, pathname: string, body: unknown): Promise<T> {
  const res = await fetch(`${baseUrl}/api/v4${pathname}`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`PUT ${pathname} failed with ${res.status}: ${text}`);
  }
  return (await res.json()) as T;
}

async function apiDelete(token: string, pathname: string): Promise<void> {
  await fetch(`${baseUrl}/api/v4${pathname}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  }).catch(() => undefined);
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
    await browserChoice.click();
  }

  await loginId.waitFor({ state: "visible", timeout: 30_000 });
  await loginId.fill(username);
  await page.locator('input[name="password-input"]').fill(password);
  await page.getByRole("button", { name: /log in/i }).click();
  await page.waitForURL(/channels|messages/, { timeout: 30_000 });
}

async function debugRequest<T>(
  page: import("@playwright/test").Page,
  action: string,
  payload?: Record<string, unknown>,
): Promise<T> {
  return await page.evaluate(({ action, payload }) => {
    return new Promise<T>((resolve) => {
      const id = `deck-debug-${Math.random().toString(36).slice(2)}`;
      const handleResponse = (event: Event) => {
        const customEvent = event as CustomEvent<{ id?: string; result?: T }>;
        if (customEvent.detail?.id !== id) {
          return;
        }
        window.removeEventListener("mattermost-deck-debug-response", handleResponse as EventListener);
        resolve(customEvent.detail?.result as T);
      };
      window.addEventListener("mattermost-deck-debug-response", handleResponse as EventListener);
      window.dispatchEvent(new CustomEvent("mattermost-deck-debug-request", {
        detail: { id, action, payload },
      }));
    });
  }, { action, payload });
}

test("mentions column includes @here posts on initial load", async () => {
  test.setTimeout(150_000);
  const state = await readState();
  const extensionPath = path.resolve("./dist");
  const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "mattermost-deck-special-mentions-"));
  const presenceUserDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "mattermost-deck-special-presence-"));
  let postId = "";
  let channelId = "";
  let context: import("@playwright/test").BrowserContext | null = null;
  let presenceContext: import("@playwright/test").BrowserContext | null = null;
  const previousStatus = await apiGet<{ status: string }>(
    state.memberUser.token,
    `/users/${state.memberUser.id}/status`,
  );

  const marker = `special-mention-${Date.now()}`;
  const column = { id: "mentions-bootstrap", type: "mentions" } as const;

  try {
    const targetChannel = await apiPost<{ id: string }>(
      state.adminUser.token,
      "/channels",
      {
        team_id: state.team.id,
        name: `special-mention-${Date.now()}`,
        display_name: `Special mention ${Date.now()}`,
        type: "O",
      },
    );
    channelId = targetChannel.id;
    await apiPost(state.adminUser.token, `/channels/${channelId}/members`, {
      user_id: state.memberUser.id,
    });

    presenceContext = await chromium.launchPersistentContext(presenceUserDataDir, {
      channel: "chromium",
      headless: true,
    });
    const presencePage = presenceContext.pages()[0] ?? await presenceContext.newPage();
    await login(presencePage, state.memberUser.username, state.memberUser.password);
    await apiPut(state.memberUser.token, `/users/${state.memberUser.id}/status`, {
      user_id: state.memberUser.id,
      status: "online",
    });
    await expect.poll(
      async () => (
        await apiGet<{ status: string }>(
          state.memberUser.token,
          `/users/${state.memberUser.id}/status`,
        )
      ).status,
      { timeout: 10_000 },
    ).toBe("online");

    const nativeMember = () => apiGet<{ mention_count: number; last_viewed_at: number }>(
      state.memberUser.token, `/channels/${channelId}/members/${state.memberUser.id}`,
    );
    // Adding the test member can itself create an unread system mention.
    // Read that setup message before posting the @here under test.
    await apiPost(state.memberUser.token, "/channels/members/me/view", {
      channel_id: channelId,
      collapsed_threads_supported: true,
    });
    await expect.poll(async () => (await nativeMember()).mention_count, { timeout: 10_000 }).toBe(0);
    const before = await nativeMember();
    const createAt = Math.max(before.last_viewed_at, Date.now()) + 1;
    const created = await apiPost<{ id: string; create_at: number }>(state.adminUser.token, "/posts", {
      // Keep the presence browser on another channel. Posting into its active
      // channel marks the message viewed before Deck can exercise bootstrap.
      channel_id: channelId,
      create_at: createAt,
      message: `Deck mentions bootstrap check @here ${marker}`,
    });
    postId = created.id;
    expect(created.create_at).toBe(createAt);
    await expect.poll(async () => {
      const member = await nativeMember();
      return { mentions: member.mention_count, unread: member.last_viewed_at < created.create_at };
    }, { timeout: 10_000, message: "Mattermost records this unread @here before Deck starts" })
      .toEqual({ mentions: 1, unread: true });

    context = await chromium.launchPersistentContext(userDataDir, {
      channel: "chromium",
      headless: true,
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`,
      ],
    });
    const [existingSw] = context.serviceWorkers();
    const sw = existingSw ?? await context.waitForEvent("serviceworker", { timeout: 15_000 });
    await (await waitForInstalledOptions(context, sw)).close();
    await sw.evaluate(({ serverUrl, pane }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": serverUrl,
      "mattermostDeck.layout.v1": [pane],
    }), { serverUrl: baseUrl, pane: column });

    const page = await context.newPage();
    await page.addInitScript(() => {
      window.localStorage.setItem("mattermostDeck.debugLogs", "1");
    });
    await login(page, state.memberUser.username, state.memberUser.password);

    await expect(page.locator("#mattermost-deck-root")).toBeAttached({ timeout: 20_000 });
    // Host authentication may be ready before the async persisted layout is
    // mounted. Require the exact preconfigured pane, not any default pane.
    await expect.poll(async () => {
      const state = await debugRequest<{
        stateStatus: string;
        columns: Array<{ id: string; type: string }>;
      }>(page, "getState");
      return { status: state?.stateStatus, columns: state?.columns };
    }, { timeout: 20_000, message: "Authenticated Deck has mounted the configured mentions pane" })
      .toMatchObject({ status: "ready", columns: expect.arrayContaining([expect.objectContaining(column)]) });

    await expect.poll(async () => {
      return await debugRequest<{
        postIds?: string[];
        postMessages?: string[];
        displayedPostIds?: string[];
      } | null>(page, "getColumnState", { id: column.id });
    }, { timeout: 60_000 }).toMatchObject({
      postIds: expect.arrayContaining([postId]),
      postMessages: expect.arrayContaining([expect.stringContaining(marker)]),
      displayedPostIds: expect.arrayContaining([postId]),
    });
  } finally {
    await context?.close().catch(() => undefined);
    await presenceContext?.close().catch(() => undefined);
    await fs.rm(userDataDir, { recursive: true, force: true });
    await fs.rm(presenceUserDataDir, { recursive: true, force: true });
    if (postId) {
      await apiDelete(state.adminUser.token, `/posts/${postId}`);
    }
    if (channelId) {
      await apiDelete(state.adminUser.token, `/channels/${channelId}`);
    }
    await apiPut(state.memberUser.token, `/users/${state.memberUser.id}/status`, {
      user_id: state.memberUser.id,
      status: previousStatus.status,
    }).catch(() => undefined);
  }
});
