import { chromium, expect, test } from "@playwright/test";
import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

const base = process.env.MATTERMOST_BASE_URL ?? "http://127.0.0.1:8066";
const stateFile = process.env.MM95_STATE_FILE ?? process.env.CAB_MATTERMOST_E2E_STATE_FILE ?? path.resolve("e2e/mm95-state.json");

type Fixture = {
  baseUrl?: string;
  adminUser: {id: string; username: string; token: string};
};

test("confirmed mentions use the native theme link color without styling code, unknown handles or self as other", async ({}, info) => {
  const origin = new URL(base);
  if (origin.protocol !== "http:" || origin.hostname !== "127.0.0.1" || origin.pathname !== "/") {
    throw new Error("Local Mattermost test fixture only");
  }
  const fixture = JSON.parse(await fs.readFile(stateFile, "utf8")) as Fixture;
  if (fixture.baseUrl && new URL(fixture.baseUrl).origin !== origin.origin) throw new Error("Fixture origin mismatch");
  const other = fixture.adminUser;
  const username = "deckqa" + randomBytes(5).toString("hex");
  const password = "DeckTest-" + randomBytes(12).toString("hex") + "!aA";
  type Resource = {id: string; name: string};
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "deck-other-mention-"));
  const extension = path.resolve("dist");
  const context = await chromium.launchPersistentContext(dir, {
    channel: "chromium", headless: true, viewport: {width: 1630, height: 900},
    args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension],
  });
  const api = (token: string) => async <T = Resource>(method: string, apiPath: string, data?: unknown): Promise<T> => {
    const res = await fetch(base + "/api/v4" + apiPath, {
      method, signal: AbortSignal.timeout(12_000), redirect: "error",
      headers: {Authorization: "Bearer " + token, "Content-Type": "application/json"},
      ...(data === undefined ? {} : {body: JSON.stringify(data)}),
    });
    if (!res.ok) throw new Error("Fixture " + method + " " + apiPath.split("/")[1] + " HTTP " + res.status);
    return await res.json() as T;
  };
  const admin = api(other.token);
  let testViewer: Resource | undefined, testTeam: Resource | undefined;
  try {
    const viewer = await admin<Resource>("POST", "/users", {username, password, email: username + "@example.test"});
    testViewer = viewer;
    const team = await admin<Resource>("POST", "/teams", {name: username, display_name: "Deck Mention QA", type: "I"});
    testTeam = team;
    await admin("POST", "/teams/" + team.id + "/members", {team_id: team.id, user_id: viewer.id});
    const {id: channelId, name: channel} = await admin("POST", "/channels", {
      team_id: team.id, name: "mentions", display_name: "Mention comparison", type: "P",
    });
    await admin("POST", "/channels/" + channelId + "/members", {user_id: viewer.id});

    // A separate token seeds the fixture; web sign-in below establishes the browser session.
    const login = await context.request.post(base + "/api/v4/users/login", {
      data: {login_id: username, password}, timeout: 12_000,
    });
    const token = login.headers().token;
    expect(login.ok() && !!token, "Fixture login HTTP " + login.status()).toBe(true);
    const member = api(token);
    const themePath = "/users/" + viewer.id + "/preferences";
    const knownTheme = {user_id: viewer.id, category: "theme", name: team.id};
    const recipient = "@" + other.username;
    const myself = "@" + username;
    const unknown = "@unknown-" + Date.now().toString(36);
    const backtick = String.fromCharCode(96);
    const {id: postId} = await member("POST", "/posts", {
      channel_id: channelId,
      message: "For " + recipient + ". Self " + myself + ". Unknown " + unknown + ".\nCode: " + backtick + recipient + backtick,
    });
    const sw = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    const options = await waitForInstalledOptions(context, sw);
    const paneId = "mention-watch";
    await sw.evaluate(({ url, paneId, channelId, teamId }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": url,
      "mattermostDeck.theme.v1": "mattermost",
      "mattermostDeck.teammateNamePreference.v1": "username",
      "mattermostDeck.drawerOpen.v1": 1,
      "mattermostDeck.railWidth.v1": 700,
      "mattermostDeck.layout.v1": [{id: paneId, type: "channelWatch", channelId, teamId, width: 560}],
    }), {url: base, paneId, channelId, teamId: team.id});
    const page = await context.newPage();
    await options.close();
    const url = base + "/" + team.name + "/channels/" + channel;
    for (const [theme, palette] of Object.entries({
      light: {type: "Denim", centerChannelBg: "#ffffff", centerChannelColor: "#3f4350", linkColor: "#386fe5"},
      dark: {type: "Indigo", centerChannelBg: "#111827", centerChannelColor: "#dddfe4", linkColor: "#5d89ea"},
    })) {
      await admin("PUT", themePath, [{...knownTheme, value: JSON.stringify(palette)}]);
      await page.goto(url, {waitUntil: "domcontentloaded"});
      const hex = palette.linkColor.slice(1);
      const expectedColor = "rgb(" + [0, 2, 4].map(index => parseInt(hex.slice(index, index + 2), 16)).join(", ") + ")";
      const nativeRecipient = page.locator("#post_" + postId + " .mention-link:not(.mention--highlight .mention-link)").first();
      const inBrowser = page.getByRole("link", {name: "View in Browser", exact: true});
      const loginId = page.locator('input[name="loginId"]');
      const entry = () => expect(nativeRecipient.or(inBrowser).or(loginId).first()).toBeVisible({timeout: 22_000});
      await entry();
      if (await inBrowser.isVisible()) {
        const remember = page.getByRole("checkbox", {name: "Remember my preference"});
        if (await remember.isVisible()) await remember.check();
        await inBrowser.click();
        await entry();
      }
      if (await loginId.isVisible()) {
        await loginId.fill(username);
        await page.locator('input[name="password-input"]').fill(password);
        await page.getByRole("button", {name: /log in/i}).click();
        await page.waitForURL(u => u.pathname.includes("/channels/"), {timeout: 25_000});
        if (page.url() !== url) await page.goto(url, {waitUntil: "domcontentloaded"});
      }
      await expect(nativeRecipient).toHaveCSS("color", expectedColor, {timeout: 18_000});
      await expect(page.locator("#mattermost-deck-root")).toBeAttached({timeout: 18_000});
      const describe = () => sw.evaluate(async ({url, paneId, postId, recipient, myself}) => {
        const tab = (await chrome.tabs.query({})).find(item => item.url === url);
        if (tab?.id === undefined) return null;
        const [result] = await chrome.scripting.executeScript({
          target: {tabId: tab.id}, args: [paneId, postId, recipient, myself],
          func: (paneId, postId, recipient, myself) => {
            const host = document.getElementById("mattermost-deck-root");
            const root = host ? chrome.dom.openOrClosedShadowRoot(host) : null;
            const post = root?.querySelector('[data-pane-id="' + paneId + '"] [data-deck-post-id="' + postId + '"]');
            const accents = [...post?.querySelectorAll<HTMLElement>(".deck-inline-mention") ?? []];
            const accent = accents.find(node => node.textContent === recipient);
            const marks = [...post?.querySelectorAll("mark.search-highlight--mention") ?? []];
            const self = marks.find(node => node.textContent === myself);
            if (!accent || !self) return null;
            const style = getComputedStyle(accent);
            return {
              accents: accents.map(node => node.textContent), color: style.color, background: style.backgroundColor,
              inheritedWeight: style.fontWeight === getComputedStyle(accent.parentElement!).fontWeight,
              selfBackground: getComputedStyle(self).backgroundColor,
            };
          },
        });
        return result.result;
      }, {url, paneId, postId, recipient, myself});
      await expect.poll(describe, {timeout: 25_000}).toMatchObject({
        accents: [recipient], color: expectedColor, background: "rgba(0, 0, 0, 0)", inheritedWeight: true,
      });
      expect((await describe())?.selfBackground).not.toBe("rgba(0, 0, 0, 0)");
      if (process.env.DECK_MENTION_SCREENSHOTS === "1") {
        const dismiss = page.getByText(/No thanks, I.ll figure it out myself/i);
        if (await dismiss.isVisible()) await dismiss.click();
        await page.screenshot({path: info.outputPath("mention-" + theme + ".png"), animations: "disabled"});
      }
    }
  } finally {
    const cleanup = await Promise.allSettled([
      ...(testTeam?.name === username ? [admin("DELETE", "/teams/" + testTeam.id)] : []),
      ...(testViewer ? [admin("DELETE", "/users/" + testViewer.id)] : []),
    ]);
    await context.close();
    if (path.dirname(path.resolve(dir)) === path.resolve(os.tmpdir()) && path.basename(dir).startsWith("deck-other-mention-")) {
      await fs.rm(dir, {recursive: true, force: true});
    }
    expect(cleanup.every(item => item.status === "fulfilled"), "Synthetic fixture cleanup").toBe(true);
  }
});
