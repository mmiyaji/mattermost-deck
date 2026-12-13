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

// Valid 24 x 16 RGBA PNG, with matching IDAT checksum.
const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAABgAAAAQCAYAAAAMJL+VAAAB2UlEQVR42hXNoW6YQAAA0H1JzcwZDAaDwWAwGMwZzBkqLk1IGkQxZ5ggS0iqqqqqqqqq9hH7oe0hnn4/HtLffz8JVNQ0tHT0DIxMRGYSC5mVjZ3CwcnFj4dHAYGKmoaWjp6BkYnITGIhs7KxUzg4uR7v4ElAoKKmoaWjZ2BkIjKTWMisbOwUDk6upzt4FhCoqGlo6egZGJmIzCQWMisbO4WDk+v5Dl4EBCpqGlo6egZGJiIziYXMysZO4eDkermDIiBQUdPQ0tEzMDIRmUksZFY2dgoHJ1e5g18CAhU1DS0dPQMjE5GZxEJmZWOncHBy/bqD3wICFTUNLR09AyMTkZnEQmZlY6dwcHL9voNXAYGKmoaWjp6BkYnITGIhs7KxUzg4uV7v4E1AoKKmoaWjZ2BkIjKTWMisbOwUDk6utzt4FxCoqGlo6egZGJmIzCQWMisbO4WDk+v9Dj4EBCpqGlo6egZGJiIziYXMysZO4eDk+riDTwGBipqGlo6egZGJyExiIbOysVM4OLk+7+BLQKCipqGlo2dgZCIyk1jIrGzsFA5Orq87+BYQqKhpaOnoGRiZiMwkFjIrGzuFg5Pr+w7+CAhU1DS0dPQMjExEZhILmZWNncLBycV/btwWfQrVnA4AAAAASUVORK5CYII=";

const RUN_ID = Date.now();
const TEST_CHANNEL_NAME = `e2e-imgtest-${RUN_ID}`;
const TEST_CHANNEL_DISPLAY = `E2E Image ${RUN_ID}`;

interface E2EState {
  team: { id: string; name: string; display_name?: string };
  memberUser: { id: string; username: string; password: string; token: string };
}

async function apiGet<T>(token: string, pathname: string): Promise<T> {
  const res = await fetch(`${baseUrl}/api/v4${pathname}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error(`GET ${pathname} failed: ${res.status}`);
  }
  return res.json() as Promise<T>;
}

async function apiPost<T>(token: string, pathname: string, body: unknown): Promise<T> {
  const res = await fetch(`${baseUrl}/api/v4${pathname}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`POST ${pathname} failed: ${res.status}: ${text}`);
  }
  return res.json() as Promise<T>;
}

async function apiDelete(token: string, pathname: string): Promise<void> {
  await fetch(`${baseUrl}/api/v4${pathname}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });
}

async function uploadFile(
  token: string, channelId: string, name = "test-image.png",
  file = new Blob([Buffer.from(TINY_PNG_BASE64, "base64")], { type: "image/png" }),
): Promise<string> {
  const formData = new FormData();
  formData.set("channel_id", channelId);
  formData.set("files", file, name);

  const res = await fetch(`${baseUrl}/api/v4/files`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`File upload failed: ${res.status}: ${text}`);
  }
  const data = await res.json() as { file_infos: Array<{ id: string }> };
  return data.file_infos[0].id;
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
): Promise<T | null> {
  return await page.evaluate(({ action, payload }) => {
    return new Promise<T | null>((resolve) => {
      const timer = window.setTimeout(() => {
        window.removeEventListener("mattermost-deck-debug-response", handleResponse as EventListener);
        resolve(null);
      }, 400);
      const id = `deck-debug-${Math.random().toString(36).slice(2)}`;
      const handleResponse = (event: Event) => {
        const customEvent = event as CustomEvent<{ id?: string; result?: T }>;
        if (customEvent.detail?.id !== id) {
          return;
        }
        window.clearTimeout(timer);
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

test("image and file attachments preserve their controls in a narrow channel pane", async ({}, testInfo) => {
  testInfo.setTimeout(180_000);
  const state = JSON.parse(await fs.readFile(stateFile, "utf8")) as E2EState;
  const { token } = state.memberUser;

  const allChannels = await apiGet<Array<{ id: string; name: string }>>(token, `/users/me/teams/${state.team.id}/channels`);
  for (const channelEntry of allChannels.filter((entry) => entry.name.startsWith("e2e-imgtest-"))) {
    await apiDelete(token, `/channels/${channelEntry.id}`).catch(() => undefined);
  }

  const channel = await apiPost<{ id: string; name: string; display_name: string }>(token, "/channels", {
    team_id: state.team.id,
    name: TEST_CHANNEL_NAME,
    display_name: TEST_CHANNEL_DISPLAY,
    type: "O",
  });

  let createdPostId = "";

  try {
    const fileId = await uploadFile(token, channel.id);
    const longName = "リリース前にレビューする案内と運用引き継ぎチェックリストの長いファイル名.txt";
    const textFileId = await uploadFile(token, channel.id, longName, new Blob(["a".repeat(4096)], { type: "text/plain" }));
    const readmeFileId = await uploadFile(token, channel.id, "README", new Blob(["hello"], { type: "text/plain" }));
    expect(readmeFileId).toBeTruthy();
    const post = await apiPost<{ id: string }>(token, "/posts", {
      channel_id: channel.id,
      message: "E2E test: image attachment",
      file_ids: [fileId, textFileId, readmeFileId],
    });
    createdPostId = post.id;

    const extensionPath = path.resolve("./dist");
    const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "mattermost-deck-img-"));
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
      const installed = await waitForInstalledOptions(context, sw);
      const columnId = "attachment-watch";
      // Start with an already configured pane. A debug add followed by a
      // second update can race profile initialization; this case is about
      // fetching and showing the attachment in a real configured channel.
      await sw.evaluate(({ url, id, teamId, channelId }) => chrome.storage.local.set({
        "mattermostDeck.serverUrl.v1": url,
        "mattermostDeck.layout.v1": [{ id, type: "channelWatch", teamId, channelId, width: 200 }],
        "mattermostDeck.preferredRailWidth.v1": 690,
        "mattermostDeck.postDisplayStyle.v1": "mattermost",
      }), { url: baseUrl, id: columnId, teamId: state.team.id, channelId: channel.id });

      await installed.close();
      const page = await context.newPage();
      await page.bringToFront();
      await page.addInitScript(() => {
        window.localStorage.setItem("mattermostDeck.debugLogs", "1");
      });
      const activeUser = await apiGet<{ username: string }>(token, "/users/me");
      await login(page, activeUser.username, state.memberUser.password);

      await expect(page.locator("#mattermost-deck-root")).toBeAttached({ timeout: 20_000 });
      await expect(page.locator("body")).toHaveClass(/mattermost-deck-body-offset/, { timeout: 10_000 });
      await expect
        .poll(async () => {
          const result = await debugRequest<{ stateStatus?: string }>(page, "getState");
          return result?.stateStatus ?? "missing";
        }, { timeout: 60_000 })
        .toBe("ready");

      await expect
        .poll(async () => {
          return await debugRequest<{
            kind?: string;
            channelStatus?: string;
            selectedTeamId?: string | null;
            selectedChannelId?: string | null;
          } | null>(page, "getColumnState", { id: columnId });
        }, { timeout: 30_000 })
        .toMatchObject({
          kind: "channelWatch",
          channelStatus: "ready",
          selectedTeamId: state.team.id,
          selectedChannelId: channel.id,
        });

      await expect.poll(async () => sw.evaluate(async ({ url, columnId, postId, fileId }) => {
        const tab = (await chrome.tabs.query({})).find(({ url: openUrl }) => openUrl === url);
        if (tab?.id === undefined) return null;
        const [frame] = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          args: [{ columnId, postId, fileId }],
          func: ({ columnId, postId, fileId }) => {
            const host = document.getElementById("mattermost-deck-root");
            if (!host) return null;
            const root = (chrome as typeof chrome & {
              dom: { openOrClosedShadowRoot(el: Element): ShadowRoot | null };
            }).dom.openOrClosedShadowRoot(host);
            const pane = root?.querySelector('[data-pane-id="' + columnId + '"]');
            const post = pane?.querySelector('[data-deck-post-id="' + postId + '"]');
            if (!post) return null;
            post.scrollIntoView({ block: "nearest", inline: "nearest" });
            const image = post.querySelector<HTMLImageElement>("img.deck-file-thumb");
            if (!image) return null;
            const style = getComputedStyle(image);
            const size = image.getBoundingClientRect();
            return {
              borderWidth: style.borderTopWidth,
              borderStyle: style.borderTopStyle,
              visibleBorder: !["transparent", "rgba(0, 0, 0, 0)"].includes(style.borderTopColor),
              outerWidth: size.width,
              outerHeight: size.height,
              name: image.alt,
              sourceMatchesAttachment: image.currentSrc.includes("/api/v4/files/" + fileId),
              decoded: image.complete && image.naturalWidth > 0 && image.naturalHeight > 0,
            };
          },
        });
        return frame?.result ?? null;
      }, { url: page.url(), columnId, postId: createdPostId, fileId }), {
        timeout: 30_000,
        message: "The uploaded file decodes as a thumbnail in the configured Deck pane",
      }).toEqual({
        name: "test-image.png", sourceMatchesAttachment: true, decoded: true,
        borderWidth: "1px", borderStyle: "solid", visibleBorder: true, outerWidth: 80, outerHeight: 60,
      });

      const inspectFileCards = async (open = false) => sw.evaluate(async ({ url, columnId, name, open }) => {
        const tab = (await chrome.tabs.query({})).find(({ url: openUrl }) => openUrl === url);
        if (tab?.id === undefined) return null;
        const [frame] = await chrome.scripting.executeScript({
          target: { tabId: tab.id }, args: [{ columnId, name, open }],
          func: ({ columnId, name, open }) => {
            const host = document.getElementById("mattermost-deck-root");
            const root = host && chrome.dom.openOrClosedShadowRoot(host);
            const pane = root?.querySelector('[data-pane-id="' + columnId + '"]');
            const cards = [...pane?.querySelectorAll<HTMLButtonElement>("button.deck-file-card") ?? []];
            const txt = cards.find(card => card.querySelector(".deck-file-name")?.textContent === name);
            const extensionless = cards.find(card => card.querySelector(".deck-file-name")?.textContent === "README");
            const title = txt?.querySelector<HTMLElement>(".deck-file-name");
            const meta = txt?.querySelector<HTMLElement>(".deck-file-meta");
            const ext = txt?.querySelector<HTMLElement>(".deck-file-extension");
            const size = txt?.querySelector<HTMLElement>(".deck-file-size");
            if (!txt || !title || !meta || !ext || !size || !extensionless) return null;
            if (open) txt.click();
            const r = (el: HTMLElement) => el.getBoundingClientRect();
            return {
              fullNameTooltip: txt.dataset.deckTooltip, filename: title.textContent, extension: ext.textContent, size: size.textContent,
              filenameTruncates: title.scrollWidth > title.clientWidth && getComputedStyle(title).textOverflow === "ellipsis",
              sizeIsVisible: size.scrollWidth <= size.clientWidth && r(size).right <= r(meta).right + 0.5,
              twoLines: r(meta).top >= r(title).bottom - 0.5 && Math.abs(r(ext).top - r(size).top) <= 1,
              metadataIsSmaller: parseFloat(getComputedStyle(meta).fontSize) < parseFloat(getComputedStyle(title).fontSize),
              width: Math.round(pane!.getBoundingClientRect().width),
              noExtension: !extensionless.querySelector(".deck-file-extension"), extensionlessSize: extensionless.querySelector(".deck-file-size")?.textContent,
            };
          },
        });
        return frame?.result ?? null;
      }, { url: page.url(), columnId, name: longName, open });

      await expect.poll(() => inspectFileCards()).toEqual({
        filename: longName, fullNameTooltip: longName, extension: "TXT", size: "4 KB", filenameTruncates: true,
        sizeIsVisible: true, twoLines: true, metadataIsSmaller: true, width: 200, noExtension: true, extensionlessSize: "5 B",
      });
      await debugRequest(page, "updateColumn", { id: columnId, patch: { width: 320 } });
      await expect.poll(() => inspectFileCards()).toMatchObject({ width: 320, twoLines: false, sizeIsVisible: true });
      await debugRequest(page, "updateColumn", { id: columnId, patch: { width: 200 } });
      await expect.poll(() => inspectFileCards()).toMatchObject({ width: 200, twoLines: true, filenameTruncates: true, sizeIsVisible: true });

      // A file response may download without committing a tab navigation.
      // Observe the real extension call while still letting Chrome open it.
      await sw.evaluate(() => {
        const original = chrome.tabs.create;
        let opened = "";
        chrome.tabs.create = ((properties: chrome.tabs.CreateProperties) => {
          opened = properties.url ?? "";
          return Reflect.apply(original, chrome.tabs, [properties]);
        }) as typeof chrome.tabs.create;
        Object.defineProperty(globalThis, "__e2eAttachmentOpened", { get: () => opened, configurable: true });
      });
      await inspectFileCards(true);
      await expect.poll(() => sw.evaluate(() => Reflect.get(globalThis, "__e2eAttachmentOpened")))
        .toBe(baseUrl + "/api/v4/files/" + textFileId);
    } finally {
      await context.close();
      await fs.rm(userDataDir, { recursive: true, force: true });
    }
  } finally {
    if (createdPostId) {
      await apiDelete(token, `/posts/${createdPostId}`).catch(() => undefined);
    }
    await apiDelete(token, `/channels/${channel.id}`).catch(() => undefined);
  }
});
