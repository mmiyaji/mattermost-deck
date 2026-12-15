import { waitForInstalledOptions } from "./extension-install";
import { respondToDeckPostConfirmation } from "./deck-post-confirmation";
import { chromium, expect, test, type Page, type Worker } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

const baseUrl = process.env.MATTERMOST_BASE_URL ?? "http://127.0.0.1:8066";
const stateFile = process.env.MM95_STATE_FILE ?? path.resolve("e2e/mm95-state.json");

interface State {
  team: { id: string; name: string };
  teamName?: string;
  adminUser: { username: string; password: string };
  memberUser: { id: string; username: string; password: string; token: string };
}
interface Channel { id: string; name: string }
interface Post { id: string; channel_id: string; message: string; root_id?: string }
type ClosedRootChrome = typeof chrome & {
  dom: { openOrClosedShadowRoot(element: HTMLElement): ShadowRoot | null };
};

async function api<T>(token: string, method: string, endpoint: string, body?: unknown): Promise<T> {
  const response = await fetch(`${baseUrl}/api/v4${endpoint}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${method} ${endpoint}: ${response.status}`);
  return response.status === 204 ? undefined as T : await response.json() as T;
}

async function login(page: Page, state: State): Promise<void> {
  await page.goto(`${baseUrl}/landing#/login`);
  const browserChoice = page.getByText("View in Browser");
  const loginId = page.locator('input[name="loginId"]');
  await Promise.race([
    browserChoice.waitFor({ state: "visible" }).catch(() => undefined),
    loginId.waitFor({ state: "visible" }).catch(() => undefined),
  ]);
  if (await browserChoice.isVisible()) await browserChoice.click();
  await loginId.fill(state.memberUser.username);
  await page.locator('input[name="password-input"]').fill(state.memberUser.password);
  await page.getByRole("button", { name: /log in/i }).click();
  await page.waitForURL(/channels|messages/);
}

async function inspectSavedCard(worker: Worker, message: string, scroll: boolean) {
  return worker.evaluate(async ({ baseUrl, message, scroll }) => {
    const tab = (await chrome.tabs.query({})).find(tab => tab.url?.startsWith(baseUrl));
    if (!tab?.id) throw new Error("Mattermost tab not found");
    const [injection] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (message: string, scroll: boolean) => {
        const host = document.getElementById("mattermost-deck-root");
        const root = host && (chrome as ClosedRootChrome).dom.openOrClosedShadowRoot(host);
        const card = Array.from(root?.querySelectorAll<HTMLElement>(".deck-column--saved .deck-card--post") ?? [])
          .find(card => card.textContent?.includes(message));
        if (!card) return null;
        if (scroll) card.scrollIntoView({ block: "center" });
        const rect = card.getBoundingClientRect();
        const viewport = card.closest(".deck-list-viewport")?.getBoundingClientRect();
        const body = card.querySelector(".deck-post-disclosure-content, .deck-post-compact-body, p");
        const bodyRect = body?.getBoundingClientRect();
        // The center of a reply card can be the distinct inline thread shortcut.
        // Exercise the body click's native-navigation confirmation instead.
        const x = bodyRect ? Math.min(bodyRect.left + 12, bodyRect.left + bodyRect.width / 2) : 0;
        const y = bodyRect ? bodyRect.top + Math.min(8, bodyRect.height / 2) : 0;
        const hit = bodyRect && root?.elementFromPoint(x, y);
        const bodyHit = hit && body?.contains(hit) && !hit.closest("button, a, [role=button]:not(.deck-card)");
        return {
          clickable: card.classList.contains("deck-card--clickable"),
          x,
          y,
          visible: Boolean(bodyHit && viewport && rect.top >= viewport.top - 1 && rect.bottom <= viewport.bottom + 1),
        };
      },
      args: [message, scroll],
    });
    return injection.result;
  }, { baseUrl, message, scroll });
}

async function readSavedNavigationNotice(worker: Worker) {
  return worker.evaluate(async (baseUrl) => {
    const tab = (await chrome.tabs.query({})).find(tab => tab.url?.startsWith(baseUrl));
    if (!tab?.id) return null;
    const [injection] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        const host = document.getElementById("mattermost-deck-root");
        const root = host && (chrome as ClosedRootChrome).dom.openOrClosedShadowRoot(host);
        const notice = root?.querySelector(".deck-post-navigation-notice[role=alert]");
        if (!notice) return null;
        const style = getComputedStyle(notice);
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 1;
        const ctx = canvas.getContext("2d")!;
        const luminance = (color: string) => {
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = color;
          ctx.fillRect(0, 0, 1, 1);
          const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
          const linear = (channel: number) => {
            const s = channel / 255;
            return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
          };
          return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
        };
        const fg = luminance(style.color);
        const bg = luminance(style.backgroundColor);
        return { text: notice.textContent, contrast: (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05) };
      },
    });
    return injection.result ?? null;
  }, baseUrl);
}

test("saved posts open in their owning team despite missing or colliding channel names", async ({}, testInfo) => {
  test.setTimeout(120_000);
  const state = JSON.parse(await fs.readFile(stateFile, "utf8")) as State;
  const loginResponse = await fetch(`${baseUrl}/api/v4/users/login`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ login_id: state.adminUser.username, password: state.adminUser.password }),
  });
  expect(loginResponse.ok).toBe(true);
  const adminToken = loginResponse.headers.get("Token");
  if (!adminToken) throw new Error("Admin token unavailable");
  const suffix = Date.now();
  const posts: Post[] = [];
  let team: { id: string; name: string } | undefined;
  let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
  const flags = () => posts.map(post => ({
    user_id: state.memberUser.id, category: "flagged_post", name: post.id, value: "true",
  }));
  const evidence: Array<Record<string, unknown>> = [];
  let activePage: Page | undefined;
  const presencePath = `/users/${state.memberUser.id}/status`;
  const previousStatus = await api<{ status: string }>(state.memberUser.token, "GET", presencePath);

  try {
    // This shared synthetic user may be left manually offline by an earlier test.
    // Remove the native confirmation before exercising Deck's separate confirmation.
    await api(state.memberUser.token, "PUT", presencePath, { user_id: state.memberUser.id, status: "online" });
    expect((await api<{ status: string }>(state.memberUser.token, "GET", presencePath)).status).toBe("online");
    team = await api<{ id: string; name: string }>(adminToken, "POST", "/teams", { name: `savednav${suffix}`, display_name: "Saved navigation audit", type: "O" });
    await api(adminToken, "POST", `/teams/${team.id}/members`, { team_id: team.id, user_id: state.memberUser.id });
    const channels = await api<Channel[]>(adminToken, "GET", `/teams/${team.id}/channels`);
    const sameNameChannel = channels.find(channel => channel.name === "town-square");
    if (!sameNameChannel) throw new Error("Default channel unavailable");
    const distinctChannel = await api<Channel>(adminToken, "POST", "/channels", {
      team_id: team.id, name: `savednav${suffix}`, display_name: "Other team only", type: "O",
    });
    await api(adminToken, "POST", `/channels/${distinctChannel.id}/members`, { user_id: state.memberUser.id });
    const distinctRoot = await api<Post>(adminToken, "POST", "/posts", {
      channel_id: distinctChannel.id, message: `saved-navigation-distinct-${suffix}`,
    });
    posts.push(distinctRoot);
    posts.push(await api<Post>(adminToken, "POST", "/posts", {
      channel_id: sameNameChannel.id, message: `saved-navigation-collision-${suffix}`,
    }));
    posts.push(await api<Post>(adminToken, "POST", "/posts", {
      channel_id: distinctChannel.id, root_id: distinctRoot.id, message: `saved-navigation-reply-${suffix}`,
    }));
    await api(state.memberUser.token, "PUT", `/users/${state.memberUser.id}/preferences`, flags());

    context = await chromium.launchPersistentContext("", {
      channel: "chromium", headless: true, viewport: { width: 1800, height: 900 },
      args: [`--disable-extensions-except=${path.resolve("dist")}`, `--load-extension=${path.resolve("dist")}`],
    });
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker", { timeout: 15_000 });
    await (await waitForInstalledOptions(context, worker)).close();
    await worker.evaluate(({ baseUrl, theme }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": baseUrl,
      "mattermostDeck.language.v1": "en",
      "mattermostDeck.theme.v1": theme,
      "mattermostDeck.postClickAction.v1": "ask",
      "mattermostDeck.preferredRailWidth.v1": "360",
      "mattermostDeck.layout.v1": [{ id: "saved", type: "saved" }],
    }), { baseUrl, theme: process.env.MM_DECK_SAVED_NAV_THEME ?? "mattermost" });
    if (process.env.MM_DECK_VIRTUAL_LIST === "1") {
      await worker.evaluate(() => chrome.storage.local.set({ "mattermostDeck.virtualPostListExperiment.v1": true }));
    }
    const page = await context.newPage();
    activePage = page;
    page.setDefaultTimeout(15_000);
    await login(page, state);

    for (const [index, post] of posts.entries()) {
      await page.goto(`${baseUrl}/${state.teamName ?? state.team.name}/channels/town-square`);
      const stayOffline = page.getByRole("button", { name: /stay.*offline/i });
      if (await stayOffline.waitFor({ state: "visible", timeout: 1_200 }).then(() => true, () => false)) {
        await stayOffline.click();
        await stayOffline.waitFor({ state: "hidden" });
      }
      await page.bringToFront();
      await page.evaluate(() => {
        const paths: string[] = [];
        Object.assign(window, { savedNavigationPaths: paths });
        window.addEventListener("popstate", () => paths.push(window.location.pathname));
      });
      await expect.poll(async () => (await inspectSavedCard(worker, post.message, true))?.visible).toBe(true);
      const openSavedPost = async () => {
        await expect.poll(() => inspectSavedCard(worker, post.message, false)).toMatchObject({ visible: true, clickable: true });
        const card = (await inspectSavedCard(worker, post.message, false))!;
        await page.mouse.click(card.x, card.y);
        await respondToDeckPostConfirmation(page, worker, "open");
      };
      let failedLookups = 0;
      let failuresRemaining = 0;
      if (post.root_id) {
        const sourceUrl = page.url();
        const endpoint = `${baseUrl}/api/v4/channels/${post.channel_id}`;
        failuresRemaining = 2;
        await page.route(endpoint, async route => {
          if (failuresRemaining > 0) {
            failuresRemaining--;
            failedLookups++;
            await route.fulfill({ status: 503, headers: { "Retry-After": "0" }, json: { message: "Temporary test failure" } });
          } else {
            await route.continue();
          }
        });
        await openSavedPost();
        await expect.poll(async () => (await readSavedNavigationNotice(worker))?.text, { timeout: 15_000 })
          .toContain("Couldn't open the saved post.");
        expect((await readSavedNavigationNotice(worker))?.contrast).toBeGreaterThanOrEqual(4.5);
        expect(failedLookups).toBe(2);
        expect(page.url()).toBe(sourceUrl);
        expect(await page.evaluate(() =>
          (window as Window & { savedNavigationPaths?: string[] }).savedNavigationPaths,
        )).toEqual([]);
        await page.screenshot({ path: testInfo.outputPath("saved-navigation-retry-exhausted.png") });
        // With one transient failure on the next click, the single retry must
        // recover and open the native thread, with no intermediate wrong route.
        failuresRemaining = 1;
      }
      await openSavedPost();
      // Check the first route, not just the final URL: a link under the wrong
      // team can redirect successfully but still lose the reply thread.
      await expect.poll(() => page.evaluate(() =>
        (window as Window & { savedNavigationPaths?: string[] }).savedNavigationPaths?.[0],
      )).toBe(`/${team.name}/pl/${post.id}`);
      // Mattermost may canonicalize a permalink to the owning channel URL,
      // removing the post ID after focusing it. Check both context and content.
      const expectedChannel = index === 1 ? sameNameChannel : distinctChannel;
      await expect(page).toHaveURL(new RegExp(`/${team.name}/(?:pl/${post.id}|channels/${expectedChannel.name}(?:/${post.id})?)$`));
      // A reply visible inline is not proof of success: require the parent
      // and exact reply together in Mattermost's own right-hand thread.
      const nativeView = page.locator(post.root_id ? "#root #rhsContainer" : "#root");
      await expect(nativeView.getByText(post.message, { exact: true }).last()).toBeVisible({ timeout: 15_000 });
      if (post.root_id) {
        await expect(nativeView.getByText(distinctRoot.message, { exact: true }).last()).toBeVisible();
        expect(failedLookups).toBe(3);
        expect(await readSavedNavigationNotice(worker)).toBeNull();
      }
      await expect(page.getByText("Channel Not Found", { exact: true })).toHaveCount(0);
      evidence.push({ case: index === 0 ? "distinct-channel-name" : index === 1 ? "colliding-channel-name" : "reply", correctTeam: true, targetPostVisible: true, confirmedByPointer: true, exactNativeThread: Boolean(post.root_id), simulatedFailedLookups: failedLookups });
      await page.screenshot({ path: testInfo.outputPath(`saved-navigation-${index}.png`) });
    }
    await fs.writeFile(testInfo.outputPath("saved-navigation.json"), JSON.stringify({ baseUrl, evidence }, null, 2));
  } catch (error) {
    if (activePage && !activePage.isClosed()) {
      await activePage.screenshot({ path: testInfo.outputPath("saved-navigation-failure.png") });
      await fs.writeFile(testInfo.outputPath("saved-navigation-failure.json"), JSON.stringify({
        url: activePage.url(),
        nativeText: await activePage.locator("#root").innerText().catch(() => ""),
        nativePostIds: await activePage.locator('#root [id^="post_"]').evaluateAll(elements => elements.map(element => element.id)),
        expectedPostIds: posts.map(post => post.id),
      }, null, 2));
    }
    throw error;
  } finally {
    try {
      await context?.close();
      if (posts.length) await api(state.memberUser.token, "POST", `/users/${state.memberUser.id}/preferences/delete`, flags());
      for (const post of [...posts].reverse()) await api(adminToken, "DELETE", `/posts/${post.id}`);
      if (team) await api(adminToken, "DELETE", `/teams/${team.id}`);
    } finally {
      await api(state.memberUser.token, "PUT", presencePath, { user_id: state.memberUser.id, status: previousStatus.status });
    }
  }
});
