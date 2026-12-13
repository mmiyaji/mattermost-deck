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
  memberUser: { username: string; password: string; token: string };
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

function normaliseColor(value: string | null | undefined): string {
  if (!value) {
    return "";
  }
  const trimmed = value.trim().toLowerCase();
  const hex = trimmed.match(/^#([0-9a-f]{6})$/i);
  if (hex) {
    const [, digits] = hex;
    const red = Number.parseInt(digits.slice(0, 2), 16);
    const green = Number.parseInt(digits.slice(2, 4), 16);
    const blue = Number.parseInt(digits.slice(4, 6), 16);
    return `rgb(${red}, ${green}, ${blue})`;
  }
  return trimmed;
}

test("highlight keywords are rendered with Mattermost mention colors", async () => {
  const state = await readState();
  const extensionPath = path.resolve("./dist");
  const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "mattermost-deck-highlight-"));
  const ignoredKeyword = `deploy-${Date.now()}`;
  const keyword = `urgent-${Date.now()}`;
  let postId = "";

  const channels = await apiGet<Array<{ id: string; name: string }>>(
    state.memberUser.token,
    `/users/me/teams/${state.team.id}/channels`,
  );
  const townSquare = channels.find((channel) => channel.name === "town-square");
  expect(townSquare).toBeTruthy();

  const created = await apiPost<{ id: string }>(state.memberUser.token, "/posts", {
    channel_id: townSquare!.id,
    message: `@${state.memberUser.username} Deck keyword highlight check ${keyword}`,
  });
  postId = created.id;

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
    await sw.evaluate(({ serverUrl, ignoredKeyword, keyword }) => {
      return new Promise<void>((resolve) => {
        chrome.storage.local.set({
          "mattermostDeck.serverUrl.v1": serverUrl,
          "mattermostDeck.highlightKeywords.v1": `${ignoredKeyword}、${keyword}`,
        }, () => resolve());
      });
    }, { serverUrl: baseUrl, ignoredKeyword, keyword });

    await waitForInstalledOptions(context, sw);
    const page = await context.newPage();
    await page.addInitScript(() => {
      window.localStorage.setItem("mattermostDeck.debugLogs", "1");
    });
    await login(page, state.memberUser.username, state.memberUser.password);

    await expect(page.locator("#mattermost-deck-root")).toBeAttached({ timeout: 20_000 });
    await expect
      .poll(async () => {
        const result = await debugRequest<{ stateStatus?: string }>(page, "getState");
        return result?.stateStatus ?? "missing";
      }, { timeout: 60_000 })
      .toBe("ready");

    const columnId = await debugRequest<string>(page, "addColumn", { type: "channelWatch" });
    await debugRequest(page, "updateColumn", {
      id: columnId,
      patch: { teamId: state.team.id, channelId: townSquare!.id },
    });

    await expect
      .poll(async () => {
        return await debugRequest<string[]>(page, "getHighlightTexts");
      }, { timeout: 30_000 })
      .toContain(keyword);

    const mentionHighlightStyle = await page.evaluate(() => {
      const rootStyle = window.getComputedStyle(document.documentElement);
      const probe = document.createElement("span");
      probe.className = "mention--highlight";
      probe.style.position = "fixed";
      probe.style.left = "-9999px";
      probe.textContent = "@mention";
      document.body.appendChild(probe);
      const style = window.getComputedStyle(probe);
      const cssColor = rootStyle.getPropertyValue("--mention-highlight-link").trim();
      const cssBackground = rootStyle.getPropertyValue("--mention-highlight-bg").trim();
      const resolved = {
        color: cssColor || style.color,
        backgroundColor: cssBackground || style.backgroundColor,
      };
      probe.remove();
      return resolved;
    });

    const highlightStyle = await debugRequest<{
      color: string;
      backgroundColor: string;
      boxShadow: string;
    } | null>(page, "getHighlightStyle");

    expect(mentionHighlightStyle).not.toBeNull();
    expect(highlightStyle).not.toBeNull();
    expect(normaliseColor(highlightStyle?.color)).toBe(normaliseColor(mentionHighlightStyle?.color));
    expect(normaliseColor(highlightStyle?.backgroundColor)).toBe(normaliseColor(mentionHighlightStyle?.backgroundColor));
    expect(highlightStyle?.boxShadow).not.toBe("none");

    const readWeights = () => sw.evaluate(async ({ origin, columnId, postId, mention, keyword }) => {
      const tab = (await chrome.tabs.query({})).find(item => item.url?.startsWith(origin));
      if (tab?.id === undefined) return null;
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id }, args: [columnId, postId, mention, keyword], func: (columnId, postId, mention, keyword) => {
          const host = document.getElementById("mattermost-deck-root");
          const root = host && chrome.dom.openOrClosedShadowRoot(host);
          const post = root?.querySelector('[data-pane-id="' + columnId + '"] [data-deck-post-id="' + postId + '"]');
          const marks = [...post?.querySelectorAll<HTMLElement>("mark.search-highlight") ?? []];
          const describe = (term: string) => {
            const el = marks.find(mark => mark.textContent === term);
            return el && { actual: getComputedStyle(el).fontWeight, parent: getComputedStyle(el.parentElement!).fontWeight };
          };
          return { mention: describe(mention), keyword: describe(keyword) };
        },
      });
      return result;
    }, { origin: baseUrl, columnId, postId, mention: "@" + state.memberUser.username, keyword });
    // The same keyword can already be visible in the first-use Watch pane.
    // Wait for the specific post in the newly added pane before reading its styles.
    await expect.poll(async () => {
      const weights = await readWeights();
      return { mention: weights?.mention, keyword: weights?.keyword };
    }, { timeout: 15_000 }).toMatchObject({
      mention: { actual: expect.any(String), parent: expect.any(String) },
      keyword: { actual: "700" },
    });
    const weights = await readWeights();
    expect(weights?.mention).toBeDefined();
    expect(weights?.mention?.actual).toBe(weights?.mention?.parent);
  } finally {
    await context.close();
    await fs.rm(userDataDir, { recursive: true, force: true });
    if (postId) {
      await apiDelete(state.memberUser.token, `/posts/${postId}`);
    }
  }
});
