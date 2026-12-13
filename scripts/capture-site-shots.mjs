/**
 * Captures real Mattermost Deck screens for the official site and Chrome Web Store.
 *
 * Needs the Mattermost test server from scripts/mm95-start.mjs and a development
 * build (`npm run build`). For each language and theme it writes, into --out:
 *   overview-<theme>-<lang>.png  (1720x948, row layout)
 *   two-rows-<theme>-<lang>.png  (1720x948, two-row layout)
 *   wide-<theme>-<lang>.png      (1720x620, row layout)
 *   rhs-<theme>-<lang>.png       (1720x620, a thread open in the right pane)
 *   rects-<theme>-<lang>.json    (x positions of Deck and the right pane)
 *
 * Usage: MM95_STATE_FILE=<isolated synthetic fixture> node scripts/capture-site-shots.mjs
 *        [--langs ja,en] [--out mock/shots] [--store-out ./store-screens] [--no-options]
 *        [--thread-showcase] to capture the store set and site hero with two open Deck threads.
 *        [--wait-for-playbooks] when the fixture has the native shortcut enabled.
 * Use a disposable fixture: the script replaces showcase messages and changes
 * sample preferences. --release-fixture also assigns sample account names.
 */
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { chromium } from "@playwright/test";

const argValue = (name, fallback) => {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
};
const languages = argValue("langs", "ja,en").split(",").map((value) => value.trim()).filter(Boolean);
const outDir = path.resolve(argValue("out", "./mock/shots"));
const storeTarget = argValue("store-out", "");
const storeDir = storeTarget ? path.resolve(storeTarget) : null;
const onlyStore = process.argv.includes("--only-store");
const threadShowcase = process.argv.includes("--thread-showcase");
if (onlyStore && !storeDir) throw new Error("--only-store requires --store-out <directory>.");
if (threadShowcase && !process.argv.includes("--release-fixture")) {
  throw new Error("--thread-showcase requires a disposable --release-fixture.");
}
// Presets applied through the actual host Preferences API, from:
// https://github.com/mattermost/mattermost/blob/v12.1.1/webapp/channels/src/packages/mattermost-redux/src/constants/preferences.ts
const nativeThemes = JSON.parse(await fs.readFile(new URL("./release-capture-themes.json", import.meta.url), "utf8"));
const extensionPath = path.resolve("./dist");
const captureProfileId = "site-capture-profile";
const OVERVIEW_CAPTURE_RAIL_WIDTH = 880;
const STORE_CAPTURE_RAIL_WIDTH = 625;
// Use real Chromium tab zoom so the native header and Deck's own controls fit
// at the Store's 1280x800 viewport without modifying either application's CSS.
const STORE_CAPTURE_ZOOM = 0.85;
const TALL = 948;
const THREAD_HERO_HEIGHT = 800;
const SHORT = 620;
const headless = process.env.README_CAPTURE_HEADLESS !== "0";
const statePath =
  process.env.MM95_STATE_FILE ??
  process.env.CAB_MATTERMOST_E2E_STATE_FILE ??
  path.resolve("./e2e/mm95-state.json");

const SHOWCASE_CHANNEL = {
  name: "readme-showcase",
  displayName: "Release",
  type: "O",
  header: "",
  purpose: "Release checklist and team handoff",
};

// Posts per language. The older posts push the channel introduction out of view.
const POSTS = {
  en: {
    welcome: "The release checklist and open follow-ups are here.",
    threadKey: "final notes are ready",
    earlier: [
      ["memberUser", "The staging deploy finished without errors."],
      ["bridgeUser", "Release notes draft is in the wiki."],
      ["bridgeUser", "I moved the rollback steps to the top of the page."],
      ["memberUser", "Smoke test list is updated for the new build."],
      ["bridgeUser", "Which build are we shipping on Thursday?"],
      ["memberUser", "The one from this morning. CI is green."],
      ["memberUser", "I will check the dashboards again after lunch."],
      ["bridgeUser", "Thanks. Ping me if the error rate moves."],
      ["memberUser", "Support asked for a short status for the customer."],
      ["bridgeUser", "I will write it once the checklist is done."],
    ],
    showcase: [
      { actor: "memberUser", text: "@mm95admin Please review the release checklist before 10:00.", file: "checklist" },
      { actor: "memberUser", text: "@mm95admin The final notes are ready after the smoke test." },
      { actor: "memberUser", text: "@mm95admin Here is the deploy log. No errors.", file: "log" },
      { actor: "bridgeUser", text: "Support handoff and the FAQ draft are ready for publishing." },
    ],
    dm: [
      { actor: "bridgeUser", text: "The deploy is on track for Thursday." },
      { actor: "memberUser", text: "@mm95admin Can you post the deployment summary here when ready?" },
      { actor: "memberUser", text: "I only need a short summary and the rollback note." },
      { actor: "bridgeUser", text: "I’ll share both after the smoke test." },
    ],
    checklistTitle: "Release checklist",
    checklistItems: ["Smoke test passed", "Release notes reviewed", "Rollback steps confirmed", "Support handoff done"],
    reply: "Thanks. I will post the summary after the smoke test.",
  },
  ja: {
    welcome: "リリースのチェックリストと残りの確認事項です。",
    threadKey: "最終のメモが揃います",
    earlier: [
      ["memberUser", "ステージングへのデプロイはエラーなく完了しました。"],
      ["bridgeUser", "リリースノートの下書きを Wiki に置きました。"],
      ["bridgeUser", "ロールバック手順をページの先頭に移しました。"],
      ["memberUser", "新しいビルド向けにスモークテストの項目を更新しました。"],
      ["bridgeUser", "木曜に出すのはどのビルドですか。"],
      ["memberUser", "今朝のビルドです。CI は通っています。"],
      ["memberUser", "昼食後にもう一度ダッシュボードを確認します。"],
      ["bridgeUser", "ありがとうございます。エラー率が動いたら教えてください。"],
      ["memberUser", "サポートから、お客様向けの短い状況報告を頼まれています。"],
      ["bridgeUser", "チェックリストが終わったら書きます。"],
    ],
    showcase: [
      { actor: "memberUser", text: "@mm95admin 10:00 までにリリースチェックリストを確認してください。", file: "checklist" },
      { actor: "memberUser", text: "@mm95admin スモークテストの後に最終のメモが揃います。" },
      { actor: "memberUser", text: "@mm95admin デプロイのログです。エラーは出ていません。", file: "log" },
      { actor: "bridgeUser", text: "サポートへの引き継ぎと FAQ の下書きは公開できる状態です。" },
    ],
    dm: [
      { actor: "memberUser", text: "@mm95admin 準備ができたら、デプロイの概要をここに投稿してもらえますか。" },
      { actor: "memberUser", text: "短い概要とロールバックの注記だけで足ります。" },
    ],
    checklistTitle: "リリースチェックリスト",
    checklistItems: ["スモークテスト完了", "リリースノート確認済み", "ロールバック手順の確認", "サポートへの引き継ぎ"],
    reply: "了解です。スモークテストの後に概要を投稿します。",
  },
};
let posts = POSTS.en;

async function readState() {
  const state = JSON.parse(await fs.readFile(statePath, "utf8"));
  const serverUrl = state.serverUrl ?? state.baseUrl;
  const bridgeUser = state.bridgeUser ?? state.adminUser;
  if (!serverUrl || !bridgeUser || !state.memberUser || !state.team) {
    throw new Error(`README capture state is incomplete: ${statePath}`);
  }
  if (!/^(?:127\.0\.0\.1|localhost|\[::1\])$/.test(new URL(serverUrl).hostname)) {
    throw new Error("Screenshot seeding requires an isolated, loopback-only Mattermost fixture.");
  }
  return { ...state, serverUrl, bridgeUser };
}

async function nameReleaseFixture(state) {
  if (!process.argv.includes("--release-fixture")) return;
  for (const [user, username, first, last] of [
    [state.bridgeUser, "aki-sato", "Aki", "Sato"], [state.memberUser, "mika-tanaka", "Mika", "Tanaka"],
  ]) {
    await mattermostFetch(state.serverUrl, user.token, `/users/${user.id}/patch`, {
      method: "PUT", body: JSON.stringify({ username, first_name: first, last_name: last }),
    });
    user.username = username;
  }
}

async function mattermostFetch(baseUrl, token, pathname, init = {}) {
  const response = await fetch(`${baseUrl}/api/v4${pathname}`, {
    ...init,
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });

  if (response.status === 404) {
    return { status: 404, data: null };
  }

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`${init.method ?? "GET"} ${pathname} failed with ${response.status}: ${text}`);
  }

  const contentType = response.headers.get("content-type") ?? "";
  return {
    status: response.status,
    data: contentType.includes("application/json") ? await response.json() : null,
  };
}

async function ensureTeamMember(baseUrl, token, teamId, userId) {
  try {
    await mattermostFetch(baseUrl, token, `/teams/${teamId}/members`, {
      method: "POST",
      body: JSON.stringify({ team_id: teamId, user_id: userId }),
    });
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes("400")) {
      throw error;
    }
  }
}

async function ensureChannel(baseUrl, token, teamId, definition = SHOWCASE_CHANNEL) {
  const existing = await mattermostFetch(baseUrl, token, `/teams/${teamId}/channels/name/${definition.name}`);
  if (existing.status === 200) {
    return existing.data;
  }

  const created = await mattermostFetch(baseUrl, token, "/channels", {
    method: "POST",
    body: JSON.stringify({
      team_id: teamId,
      name: definition.name,
      display_name: definition.displayName,
      type: definition.type,
      purpose: definition.purpose,
      header: definition.header,
    }),
  });
  return created.data;
}

async function ensureDirectChannel(baseUrl, token, bridgeUserId, memberUserId) {
  const response = await mattermostFetch(baseUrl, token, "/channels/direct", {
    method: "POST",
    body: JSON.stringify([bridgeUserId, memberUserId]),
  });
  return response.data;
}

async function ensureChannelMember(baseUrl, token, channelId, userId) {
  try {
    await mattermostFetch(baseUrl, token, `/channels/${channelId}/members`, {
      method: "POST",
      body: JSON.stringify({ user_id: userId }),
    });
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes("400")) {
      throw error;
    }
  }
}

async function listRecentPosts(baseUrl, token, channelId) {
  const response = await mattermostFetch(baseUrl, token, `/channels/${channelId}/posts?page=0&per_page=60`);
  const data = response.data;
  return data?.order?.map((postId) => data.posts[postId]) ?? [];
}

async function deleteOwnedPosts(baseUrl, state, channelId, extraOwners = []) {
  const posts = await listRecentPosts(baseUrl, state.bridgeUser.token, channelId);
  for (const post of posts) {
    const owner = [state.bridgeUser, state.memberUser, ...extraOwners].find((user) => user.id === post.user_id);
    if (!owner) continue;
    try {
      await mattermostFetch(baseUrl, owner.token, `/posts/${post.id}`, { method: "DELETE" });
    } catch (error) {
      // Replies disappear with their root post, so a late delete can be refused.
      if (!(error instanceof Error) || !/ 40[34]:/.test(error.message)) throw error;
    }
  }
}

async function createPost(baseUrl, token, channelId, message, fileIds = []) {
  return (await mattermostFetch(baseUrl, token, "/posts", {
    method: "POST",
    body: JSON.stringify({ channel_id: channelId, message, file_ids: fileIds }),
  })).data;
}

async function uploadFile(baseUrl, token, channelId, file) {
  const form = new FormData();
  form.append("channel_id", channelId);
  form.append("files", new Blob([file.data], { type: file.type }), file.name);
  const response = await fetch(`${baseUrl}/api/v4/files`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  if (!response.ok) {
    throw new Error(`Upload of ${file.name} failed with ${response.status}: ${await response.text()}`);
  }
  return (await response.json()).file_infos[0].id;
}

// Demo attachments: a plain error-rate chart and a one-page checklist PDF.
async function buildAttachments(content) {
  const browser = await chromium.launch({ channel: "chromium" });
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 220 } });
    const logLines = [
      "10:02:14  deploy started        build=1.4.2",
      "10:02:41  migrations applied    3 of 3",
      "10:02:58  services restarted    api, worker",
      "10:03:05  health check passed   3 of 3 nodes",
      "10:03:06  deploy finished       errors=0",
    ];
    await page.setContent(`<body style="margin:0;background:#f6f8fa">
      <div style="font:600 12px Segoe UI,sans-serif;color:#51657d;padding:10px 16px;border-bottom:1px solid #d9dee5">deploy.log</div>
      <pre style="margin:0;padding:14px 16px;font:13px/1.9 Consolas,Menlo,monospace;color:#1f2d3d">${logLines.join("\n")}</pre></body>`);
    const log = await page.screenshot({ type: "png" });
    await page.setContent(`<body style="font-family:Segoe UI,Noto Sans JP,sans-serif;padding:48px;color:#1f2d3d">
      <h1 style="font-size:22px">${content.checklistTitle}</h1>
      <ul style="line-height:2.2;font-size:15px">${content.checklistItems.map((item) => `<li>${item}</li>`).join("")}</ul></body>`);
    const pdf = await page.pdf({ format: "A4" });
    return {
      log: { name: "deploy-log.png", type: "image/png", data: log },
      checklist: { name: "release-checklist.pdf", type: "application/pdf", data: pdf },
    };
  } finally {
    await browser.close();
  }
}

async function debugRequest(page, action, payload) {
  return page.evaluate(({ action: requestedAction, payload: requestedPayload }) => new Promise((resolve) => {
    const id = `deck-debug-${Math.random().toString(36).slice(2)}`;
    const finish = (result) => {
      window.removeEventListener("mattermost-deck-debug-response", handleResponse);
      window.clearTimeout(timer);
      resolve(result);
    };
    const handleResponse = (event) => {
      if (event.detail?.id === id) finish(event.detail.result);
    };
    const timer = window.setTimeout(() => finish(null), 1_000);
    window.addEventListener("mattermost-deck-debug-response", handleResponse);
    window.dispatchEvent(new CustomEvent("mattermost-deck-debug-request", {
      detail: { id, action: requestedAction, payload: requestedPayload },
    }));
  }), { action, payload });
}

async function prepareDeckView(page) {
  const chooser = page.getByText(/^(View in Browser|ブラウザで閲覧する)$/).first();
  const nativeChannel = page.locator(".channel-header, #channelHeaderInfo").first();
  await Promise.race([
    chooser.waitFor({ state: "visible", timeout: 15_000 }),
    nativeChannel.waitFor({ state: "visible", timeout: 15_000 }),
  ]);
  if (await chooser.isVisible()) {
    const remember = page.getByRole("checkbox").first();
    if (await remember.isVisible()) await remember.check();
    await chooser.click();
  }
  await nativeChannel.waitFor({ state: "visible", timeout: 25_000 });
  await page.waitForSelector("#mattermost-deck-root", { timeout: 60_000 });
  const debugBridgeAvailable = await debugRequest(page, "getRenderedText");
  if (debugBridgeAvailable === null) {
    throw new Error(
      "README capture requires a development build with the E2E debug bridge. Run `npm run build` without STORE_BUILD=true first.",
    );
  }
  const deadline = Date.now() + 60_000;
  let deckText = debugBridgeAvailable;
  let mentions = null;
  let progress = null;
  while (Date.now() < deadline) {
    deckText = await debugRequest(page, "getRenderedText") ?? "";
    mentions = await debugRequest(page, "getPostWindowMetrics", { id: "mentions" });
    progress = await debugRequest(page, "getMentionLoadingProgress", { id: "mentions" });
    if (deckText.includes(posts.showcase.at(-1).text) && mentions?.rendered > 0 && progress && !progress.spinnerPresent) break;
    await page.waitForTimeout(500);
  }
  if (!deckText.includes(posts.showcase.at(-1).text) || !mentions?.rendered || !progress || progress.spinnerPresent) {
    throw new Error(`Deck posts or mentions did not render. Visible Deck text: ${deckText.slice(-1_000)}`);
  }
  await page.evaluate(() => {
    const heading = Array.from(document.querySelectorAll("h1, h2, h3, h4, strong, div"))
      .find((element) => {
        if (element.textContent?.trim() !== "Welcome to Mattermost") return false;
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      });
    if (!heading) return;

    let panel = heading;
    while (panel.parentElement && panel.parentElement !== document.body) {
      const parentRect = panel.parentElement.getBoundingClientRect();
      if (parentRect.width > 600 || parentRect.height > window.innerHeight * 0.9) break;
      panel = panel.parentElement;
    }
    panel.remove();
  });
  await page.waitForTimeout(700);
  await page.mouse.move(1000, 900);
  await page.waitForTimeout(300);
  await page.addStyleTag({
    content: `
      .AnnouncementBar,
      .tour-tip,
      .toast,
      [data-testid="channel-toast"],
      [data-cy*="onboarding"],
      [class*="Onboarding"],
      [class*="onboarding"],
      [class*="announcement"] {
        display: none !important;
      }
    `,
  });
}

async function applyMattermostTheme(state, theme) {
  await mattermostFetch(state.serverUrl, state.bridgeUser.token, `/users/${state.bridgeUser.id}/preferences`, {
    method: "PUT",
    body: JSON.stringify([
      { user_id: state.bridgeUser.id, category: "theme", name: "", value: JSON.stringify(nativeThemes[theme]) },
      // Use the same username and @mention labels in Mattermost and Deck.
      { user_id: state.bridgeUser.id, category: "display_settings", name: "name_format", value: "username" },
      { user_id: state.bridgeUser.id, category: "display_settings", name: "use_military_time", value: "true" },
    ]),
  });
}

async function setUserLocale(state, locale) {
  for (const user of [state.bridgeUser, state.memberUser]) {
    await mattermostFetch(state.serverUrl, user.token, `/users/${user.id}/patch`, {
      method: "PUT",
      body: JSON.stringify({ locale }),
    });
  }
}

const SAMPLE_MENTIONS = [
  ["sora-kim", 3, "Design review", "デザインレビュー", "モバイルの余白案を更新しました。確認お願いします。", "I updated the spacing proposal. Could you check the mobile view?"],
  ["nao-ito", 3, "Customer FAQ", "FAQ更新", "返品手順を短くしました。公開前に確認お願いします。", "I shortened the returns instructions. Could you read them before we publish?"],
  ["ren-park", 2, "Search quality", "検索改善", "検索の重複を再現できました。手順を追記しました。", "I found duplicate search results and added the reproduction notes."],
  ["sora-kim", 2, "Accessibility", "アクセシビリティ", "キーボード確認済み。フォーカス順だけ相談したいです。", "Keyboard checks are done. Can we discuss the focus order?"],
  ["nao-ito", 1, "Operations", "運用メモ", "当番表を更新しました。交代の時間を確認お願いします。", "I updated tomorrow’s rota. Can you confirm the handoff time?"],
  ["ren-park", 1, "Test results", "テスト結果", "長文表示を確認しました。気になった2点を共有します。", "I checked long posts and left notes on two details."],
  ["sora-kim", 0, "Weekly planning", "週次計画", "来週の優先順位をまとめました。15分だけ相談いいですか？", "I listed next week’s priorities. Could we book 15 minutes to review?"],
];

async function seedShowcaseMentions(state, language) {
  const { serverUrl: baseUrl, bridgeUser, team } = state;
  const people = new Map();
  for (const [username] of SAMPLE_MENTIONS) {
    if (people.has(username)) continue;
    const email = `${username}@mm95test.local`;
    const password = "DemoMention12.1!";
    const lookup = await mattermostFetch(baseUrl, bridgeUser.token, `/users/username/${username}`);
    const user = lookup.data ?? (await mattermostFetch(baseUrl, bridgeUser.token, "/users", {
      method: "POST", body: JSON.stringify({ username, email, password }),
    })).data;
    if (user.email !== email) throw new Error("Refusing to change a non-fixture account.");
    await ensureTeamMember(baseUrl, bridgeUser.token, team.id, user.id);
    people.set(username, { ...user, password });
  }
  // The actual Mattermost API honors create_at only for an administrator.
  // Backdate newly created fixture authors on this disposable server only.
  // Restore their regular permissions as soon as the sample posts are saved.
  for (const [username, person] of people) {
    const rolesPath = `/users/${person.id}/roles`;
    const changeRoles = roles => mattermostFetch(baseUrl, bridgeUser.token, rolesPath, {
      method: "PUT", body: JSON.stringify({ roles }),
    });
    const originalRoles = person.roles;
    await changeRoles("system_user system_admin");
    try {
      const login = await fetch(`${baseUrl}/api/v4/users/login`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ login_id: username, password: person.password }),
      });
      if (!login.ok || !login.headers.get("token")) throw new Error("Could not log in to a fixture account.");
      const author = { ...person, token: login.headers.get("token") };
      for (const [index, [name, daysAgo, en, ja, jaText, enText]] of SAMPLE_MENTIONS.entries()) {
        if (name !== username) continue;
        const id = `readme-mention-${index + 1}`;
        const channel = await ensureChannel(baseUrl, bridgeUser.token, team.id, {
          ...SHOWCASE_CHANNEL, name: id, displayName: language === "ja" ? ja : en,
        });
        await mattermostFetch(baseUrl, bridgeUser.token, `/channels/${channel.id}/patch`, {
          method: "PUT", body: JSON.stringify({ display_name: language === "ja" ? ja : en }),
        });
        await ensureChannelMember(baseUrl, bridgeUser.token, channel.id, person.id);
        await deleteOwnedPosts(baseUrl, state, channel.id, [author]);
        const date = new Date();
        date.setDate(date.getDate() - daysAgo);
        if (daysAgo) date.setHours(10 + index, 15, 0, 0);
        else date.setMinutes(date.getMinutes() - 2);
        const root = (await mattermostFetch(baseUrl, bridgeUser.token, "/posts", {
          method: "POST", body: JSON.stringify({ channel_id: channel.id,
            message: language === "ja" ? `${ja}の確認はこちらでお願いします。` : `Let’s coordinate ${en.toLowerCase()} in this thread.`,
            create_at: date.getTime() - 15 * 60_000 }),
        })).data;
        const reply = (await mattermostFetch(baseUrl, author.token, "/posts", {
          method: "POST", body: JSON.stringify({ channel_id: channel.id, root_id: root.id,
            message: `@${bridgeUser.username} ${language === "ja" ? jaText : enText}`, create_at: date.getTime() }),
        })).data;
        if (reply.create_at !== date.getTime() || reply.user_id !== person.id || reply.root_id !== root.id) {
          throw new Error("Mattermost did not preserve the sample mention author, date, or thread.");
        }
      }
    } finally {
      await changeRoles(originalRoles);
    }
  }
}

async function prepareShowcaseData(state, language) {
  posts = POSTS[language];
  const baseUrl = state.serverUrl;
  const team = state.team;
  const mention = (text) => text.replaceAll("@mm95admin", `@${state.bridgeUser.username}`);
  await ensureTeamMember(baseUrl, state.bridgeUser.token, team.id, state.memberUser.id);
  const showcaseChannel = await ensureChannel(baseUrl, state.bridgeUser.token, team.id);
  if (process.argv.includes("--release-fixture")) {
    await mattermostFetch(baseUrl, state.bridgeUser.token, `/channels/${showcaseChannel.id}/patch`, {
      method: "PUT", body: JSON.stringify({ display_name: language === "ja" ? "リリース" : SHOWCASE_CHANNEL.displayName, header: "" }),
    });
  }
  const directChannel = await ensureDirectChannel(baseUrl, state.bridgeUser.token, state.bridgeUser.id, state.memberUser.id);
  const dmChannel = threadShowcase ? await ensureChannel(baseUrl, state.bridgeUser.token, team.id, {
    ...SHOWCASE_CHANNEL, name: "readme-support-handoff", displayName: "Support handoff",
  }) : directChannel;
  if (threadShowcase) {
    await deleteOwnedPosts(baseUrl, state, directChannel.id);
    await ensureChannelMember(baseUrl, state.bridgeUser.token, dmChannel.id, state.memberUser.id);
    await mattermostFetch(baseUrl, state.bridgeUser.token, `/channels/${dmChannel.id}/patch`, {
      method: "PUT", body: JSON.stringify({ display_name: language === "ja" ? "サポート連携" : "Support handoff" }),
    });
    await seedShowcaseMentions(state, language);
  }
  await ensureChannelMember(baseUrl, state.bridgeUser.token, showcaseChannel.id, state.memberUser.id);

  await deleteOwnedPosts(baseUrl, state, showcaseChannel.id);
  await deleteOwnedPosts(baseUrl, state, dmChannel.id);

  for (const [actor, message] of posts.earlier) {
    await createPost(baseUrl, state[actor].token, showcaseChannel.id, message);
  }
  await createPost(baseUrl, state.bridgeUser.token, showcaseChannel.id, posts.welcome);
  const files = await buildAttachments(posts);
  for (const entry of posts.showcase) {
    const fileIds = entry.file ? [await uploadFile(baseUrl, state[entry.actor].token, showcaseChannel.id, files[entry.file])] : [];
    const text = threadShowcase ? entry.text.replace("@mm95admin ", "") : entry.text;
    await createPost(baseUrl, state[entry.actor].token, showcaseChannel.id, mention(text), fileIds);
  }
  if (!threadShowcase) {
    for (const entry of posts.dm) {
      await createPost(baseUrl, state[entry.actor].token, dmChannel.id, mention(entry.text));
    }
  }
  const threadReply = async (channelId, rootId, actor, message) => (
    await mattermostFetch(baseUrl, state[actor].token, "/posts", {
      method: "POST", body: JSON.stringify({ channel_id: channelId, root_id: rootId, message }),
    })
  ).data;
  let dmReply;
  if (threadShowcase) {
    const dmRoot = await createPost(baseUrl, state.memberUser.token, dmChannel.id, language === "ja"
      ? "サポートへの引き継ぎ、明日の朝で大丈夫ですか？"
      : "Can we hand off to Support tomorrow morning?");
    await threadReply(dmChannel.id, dmRoot.id, "bridgeUser", language === "ja"
      ? "大丈夫です。FAQと切り戻し手順を先に共有します。"
      : "Yes. I’ll share the FAQ and rollback steps first.");
    dmReply = await threadReply(dmChannel.id, dmRoot.id, "memberUser", language === "ja"
      ? "ありがとう。朝会で担当者に伝えます。"
      : "Thanks. I’ll let the team know at stand-up.");
  }
  const recent = await listRecentPosts(baseUrl, state.bridgeUser.token, showcaseChannel.id);
  const root = recent.find((post) => post.message.includes(posts.threadKey));
  let channelReply;
  if (root) {
    channelReply = await threadReply(showcaseChannel.id, root.id, "memberUser", posts.reply);
    if (threadShowcase) {
      await threadReply(showcaseChannel.id, root.id, "bridgeUser", language === "ja"
        ? "チェックリスト確認済みです。このまま進めましょう。"
        : "The checklist looks good. We’re ready to go.");
    }
    await mattermostFetch(baseUrl, state.bridgeUser.token, `/posts/${root.id}/pin`, { method: "POST" });
    for (const [user, emoji] of [[state.bridgeUser, "thumbsup"], [state.memberUser, "eyes"]]) {
      await mattermostFetch(baseUrl, user.token, "/reactions", {
        method: "POST",
        body: JSON.stringify({ user_id: user.id, post_id: root.id, emoji_name: emoji }),
      });
    }
  }
  return { team, showcaseChannel, dmChannel, channelReply, dmReply };
}

async function getExtensionId(context) {
  let [serviceWorker] = context.serviceWorkers();
  if (!serviceWorker) {
    serviceWorker = await context.waitForEvent("serviceworker");
  }
  return new URL(serviceWorker.url()).host;
}

async function waitForCaptureOptions(context, extensionId) {
  const url = `chrome-extension://${extensionId}/options.html`;
  for (let attempt = 0; attempt < 100; attempt++) {
    const page = context.pages().find(tab => tab.url() === url);
    if (page) {
      await page.locator(".options-app").waitFor({ timeout: 15_000 });
      return page;
    }
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  throw new Error("The installed extension did not open Options.");
}

async function configureExtension(page, baseUrl, team, showcaseChannel, dmChannel, language) {
  await page.evaluate(
    async ({ language: deckLanguage, baseUrl: origin, profileId, teamName, teamId, showcaseChannelId, dmChannelId, railWidth }) => {
      const now = Date.now();
      const settings = {
        "mattermostDeck.serverUrl.v1": origin,
        "mattermostDeck.teamSlug.v1": teamName,
        "mattermostDeck.allowedRouteKinds.v1": "channels,messages",
        "mattermostDeck.healthCheckPath.v1": "/api/v4/users/me",
        "mattermostDeck.theme.v1": "mattermost",
        "mattermostDeck.postDisplayStyle.v1": "mattermost",
        "mattermostDeck.teammateNamePreference.v1": "mattermost",
        "mattermostDeck.language.v1": deckLanguage,
        "mattermostDeck.pollingIntervalSeconds.v1": "45",
        "mattermostDeck.fontScalePercent.v1": "100",
        "mattermostDeck.preferredRailWidth.v1": String(railWidth),
        "mattermostDeck.preferredColumnWidth.v1": "300",
        "mattermostDeck.drawerOpen.v1": 1,
        "mattermostDeck.railWidth.v1": railWidth,
        "mattermostDeck.layout.v1": [
          { id: "mentions", type: "mentions", teamId },
          { id: "channel-watch", type: "channelWatch", teamId, channelId: showcaseChannelId },
          { id: "dm-watch", type: "dmWatch", channelId: dmChannelId },
        ],
      };
      await chrome.storage.local.set({
        ...settings,
        ...Object.fromEntries(
          Object.entries(settings).map(([key, value]) => [`${key}.profile.${profileId}`, value]),
        ),
        "mattermostDeck.profiles.v1": {
          version: 1,
          profiles: [{
            id: profileId,
            name: "README Capture",
            origin: new URL(origin).origin,
            createdAt: now,
            updatedAt: now,
          }],
          activeProfileIdByOrigin: { [new URL(origin).origin]: profileId },
          lastActiveProfileId: profileId,
        },
      });
    },
    {
      language,
      baseUrl,
      profileId: captureProfileId,
      teamName: team.name,
      teamId: team.id,
      showcaseChannelId: showcaseChannel.id,
      dmChannelId: dmChannel.id,
      railWidth: OVERVIEW_CAPTURE_RAIL_WIDTH,
    },
  );
}

async function setExtensionLanguage(context, language) {
  const [serviceWorker] = context.serviceWorkers();
  if (!serviceWorker) {
    throw new Error("The extension service worker is not available for locale capture.");
  }

  await serviceWorker.evaluate(
    ({ language: nextLanguage, profileId }) => new Promise((resolve, reject) => {
      chrome.storage.local.set({
        "mattermostDeck.language.v1": nextLanguage,
        [`mattermostDeck.language.v1.profile.${profileId}`]: nextLanguage,
      }, () => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve();
      });
    }),
    { language, profileId: captureProfileId },
  );
}

async function setDeckRailWidth(context, railWidth) {
  const [serviceWorker] = context.serviceWorkers();
  if (!serviceWorker) {
    throw new Error("The extension service worker is not available for rail width capture.");
  }

  await serviceWorker.evaluate(
    ({ width, profileId }) => new Promise((resolve, reject) => {
      const settings = {
        "mattermostDeck.preferredRailWidth.v1": String(width),
        "mattermostDeck.railWidth.v1": width,
      };
      chrome.storage.local.set({
        ...settings,
        ...Object.fromEntries(
          Object.entries(settings).map(([key, value]) => [`${key}.profile.${profileId}`, value]),
        ),
      }, () => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve();
      });
    }),
    { width: railWidth, profileId: captureProfileId },
  );
}

async function measure(page) {
  return page.evaluate(() => {
    const rect = (element) => {
      if (!element) return null;
      const box = element.getBoundingClientRect();
      return { l: Math.round(box.left), r: Math.round(box.right) };
    };
    return {
      deck: rect(document.querySelector("#mattermost-deck-root")),
      rhs: rect(document.querySelector("#sidebar-right")),
    };
  });
}

async function shot(page, name, height) {
  await page.screenshot({
    path: path.join(outDir, name),
    clip: { x: 0, y: 0, width: 1720, height },
  });
  console.log(`Saved ${path.relative(process.cwd(), path.join(outDir, name))}`);
}

async function openThread(page) {
  const post = page.locator(".post").filter({ hasText: posts.threadKey }).first();
  await post.hover();
  await page.waitForTimeout(400);
  await post.locator('button[aria-label*="eply" i], button[aria-label*="返信"], [id^="CENTER_commentIcon"]').first().click();
  await page.waitForTimeout(3000);
  const gotIt = page.getByRole("button", { name: "Got it" });
  if (await gotIt.isVisible().catch(() => false)) {
    await gotIt.click();
    await page.waitForTimeout(600);
  }
  await page.mouse.move(1000, 560);
  await page.waitForTimeout(400);
}

async function storeShot(page, language, name) {
  // A narrow panel can leave the native button mounted but partly masked by
  // Mattermost's own container; being visible alone does not catch that.
  const clipped = await page.evaluate(() => {
    const header = document.querySelector(".channel-header");
    const info = header?.querySelector("#channel-info-btn");
    if (!info) return false; // Older Mattermost hosts use different selectors.
    const rect = info.getBoundingClientRect();
    const y = (rect.top + rect.bottom) / 2;
    return [rect.left + 2, (rect.left + rect.right) / 2, rect.right - 2]
      .some((x) => !info.contains(document.elementFromPoint(x, y)));
  });
  if (clipped) throw new Error("The native channel info button is clipped; widen the Mattermost side before capture.");
  const directory = path.join(storeDir, language);
  await fs.mkdir(directory, { recursive: true });
  await page.screenshot({ path: path.join(directory, name) });
  console.log(`Saved Store ${language}/${name}`);
}

async function setBrowserZoom(serviceWorker, channelUrl, zoom) {
  await serviceWorker.evaluate(async ({ url, factor }) => {
    const tabs = await chrome.tabs.query({});
    const tab = tabs.find(({ url: current }) => current === url) ?? tabs.find(({ active }) => active);
    if (!tab?.id) throw new Error("Could not find the showcase browser tab.");
    await chrome.tabs.setZoom(tab.id, factor);
  }, { url: channelUrl, factor: zoom });
}

async function captureShowcase(language) {
  const state = await readState();
  if (threadShowcase && (state.team.name !== "testteam" || !["mm95admin", "aki-sato"].includes(state.bridgeUser.username))) {
    throw new Error("The threaded showcase only seeds the disposable testteam fixture.");
  }
  await nameReleaseFixture(state);
  const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "mattermost-deck-site-"));
  await setUserLocale(state, "en");
  const { team, showcaseChannel, dmChannel, channelReply, dmReply } = await prepareShowcaseData(state, language);
  const context = await chromium.launchPersistentContext(userDataDir, {
    channel: "chromium",
    headless,
    viewport: { width: 1720, height: TALL },
    args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
  });

  try {
    await fs.mkdir(outDir, { recursive: true });
    await context.grantPermissions(["notifications"], { origin: state.serverUrl });
    const extensionId = await getExtensionId(context);
    const page = await waitForCaptureOptions(context, extensionId);
    await page.addInitScript(() => window.localStorage.setItem("mattermostDeck.debugLogs", "1"));
    const channelUrl = `${state.serverUrl}/${team.name}/channels/${showcaseChannel.name}`;
    const worker = () => context.serviceWorkers()[0];

    const login = await context.request.post(`${state.serverUrl}/api/v4/users/login`, {
      headers: { "X-Requested-With": "XMLHttpRequest" },
      data: { login_id: state.bridgeUser.username, password: state.bridgeUser.password },
    });
    if (!login.ok()) throw new Error(`Synthetic showcase login failed: HTTP ${login.status()}`);
    await configureExtension(page, state.serverUrl, team, showcaseChannel, dmChannel, language);
    const originalLayout = await worker().evaluate(async () => (await chrome.storage.local.get("mattermostDeck.layout.v1"))["mattermostDeck.layout.v1"]);
    const setLayout = async (twoRows, store = false) => worker().evaluate(async ({ originalLayout: base, twoRows: enabled, profileId, language, store }) => {
      const layout = enabled ? [
        ...base.map((column, index) => ({ ...column, row: index < 2 ? 0 : 1, width: store ? 274 : 400 })),
        { id: "showcase-search", type: "search", row: 1, width: store ? 274 : 400, teamId: base[0].teamId,
          query: language === "ja" ? "リリース" : "release" },
      ] : (store ? base.slice(0, 2) : base).map(column => ({ ...column, width: store ? 274 : 264 }));
      const settings = { "mattermostDeck.layout.v1": layout, "mattermostDeck.layoutMode.v1": enabled ? "twoRows" : "row" };
      await chrome.storage.local.set({ ...settings, ...Object.fromEntries(Object.entries(settings).map(([key, value]) => [key + ".profile." + profileId, value])) });
    }, { originalLayout, twoRows, profileId: captureProfileId, language, store });

    const setThreadLayout = async () => worker().evaluate(async ({ base, profileId }) => {
      const settings = {
        "mattermostDeck.layout.v1": base.map((column, index) => ({
          ...column, row: index === 2 ? 1 : 0,
          ...(index === 0 ? { fullHeight: true } : {}),
          ...(index === 2 ? { type: "channelWatch", teamId: base[0].teamId } : {}),
        })),
        "mattermostDeck.layoutMode.v1": "twoRows",
        "mattermostDeck.autoFitPaneWidths.v1": true,
        "mattermostDeck.paneGap.v1": "6",
      };
      await chrome.storage.local.set({ ...settings,
        ...Object.fromEntries(Object.entries(settings).map(([key, value]) => [key + ".profile." + profileId, value])),
      });
    }, { base: originalLayout, profileId: captureProfileId });

    // Open the app's own reply action in each independent Watch pane;
    // do not overlay or simulate a thread with capture-only markup.
    const openDeckThreads = async () => {
      if (!channelReply?.id || !dmReply?.id) throw new Error("Both showcase threads must be seeded.");
      for (const [paneId, postId] of [["channel-watch", channelReply.id], ["dm-watch", dmReply.id]]) {
        const found = await worker().evaluate(async ({ origin, paneId, postId }) => {
          const tab = (await chrome.tabs.query({})).find(item => item.url?.startsWith(origin));
          if (tab?.id === undefined) return false;
          const [frame] = await chrome.scripting.executeScript({
            target: { tabId: tab.id }, args: [paneId, postId],
            func: (paneId, postId) => {
              const host = document.getElementById("mattermost-deck-root");
              const root = host && chrome.dom.openOrClosedShadowRoot(host);
              const button = root?.querySelector(`[data-pane-id="${paneId}"] button[data-deck-post-reply-open="${postId}"]`);
              if (!button) return false;
              button.click();
              return true;
            },
          });
          return frame?.result === true;
        }, { origin: state.serverUrl, paneId, postId });
        if (!found) throw new Error(`The real reply action was not visible for ${paneId}`);
      }
      for (let attempt = 0; attempt < 40; attempt++) {
        const evidence = await worker().evaluate(async (origin) => {
          const tab = (await chrome.tabs.query({})).find(item => item.url?.startsWith(origin));
          if (tab?.id === undefined) return null;
          const [frame] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => {
            const host = document.getElementById("mattermost-deck-root");
            const root = host && chrome.dom.openOrClosedShadowRoot(host);
            const outer = root?.querySelector(".deck-scroll-wrap");
            const grid = root?.querySelector(".deck-columns");
            const pane = id => grid?.querySelector(`[data-pane-id="${id}"]`);
            const rect = node => {
              const b = node?.getBoundingClientRect();
              return b && { x: b.x, y: b.y, w: b.width, h: b.height };
            };
            const threads = ["channel-watch", "dm-watch"].map(id => {
              const section = pane(id)?.querySelector("[data-deck-post-thread-preview]");
              return section?.querySelectorAll(".deck-card--post").length ?? 0;
            });
            if (threads.every(count => count >= 2)) root?.activeElement?.blur?.();
            const mentions = pane("mentions")?.querySelectorAll("button[data-deck-post-reply-open]").length ?? 0;
            return { mentions, auto: grid?.getAttribute("data-auto-pane-widths"), gap: outer && getComputedStyle(outer).getPropertyValue("--deck-pane-gap").trim(),
              rows: grid?.getAttribute("data-row-count"), tall: rect(pane("mentions")),
              top: rect(pane("channel-watch")), bottom: rect(pane("dm-watch")), threads, viewport: { width: innerWidth, height: innerHeight } };
          } });
          return frame?.result;
        }, state.serverUrl);
        if (evidence?.auto === "true" && evidence.gap === "6px" && evidence.rows === "2" &&
          evidence.mentions >= 6 && evidence.threads.every(count => count >= 2) && evidence.tall.x < evidence.top.x &&
          Math.abs(evidence.top.x - evidence.bottom.x) < 2 && evidence.top.y < evidence.bottom.y &&
          evidence.tall.h > evidence.top.h + evidence.bottom.h &&
          [evidence.tall, evidence.top, evidence.bottom].every(({ x, y, w, h }) => x >= 0 && y >= 0 &&
            x + w <= evidence.viewport.width + 1 && y + h <= evidence.viewport.height + 1)) return evidence;
        if (attempt === 39) throw new Error(`Thread showcase layout did not fit: ${JSON.stringify(evidence)}`);
        await page.waitForTimeout(200);
      }
    };

    for (const theme of ["light", "dark"]) {
      await applyMattermostTheme(state, theme);
      await setUserLocale(state, language);
      const load = async () => {
        await page.goto(channelUrl, { waitUntil: "domcontentloaded", timeout: 60_000 });
        await prepareDeckView(page);
        if (process.argv.includes("--wait-for-playbooks")) {
          const shortcut = page.locator("#app-bar-icon-playbooks img");
          await shortcut.waitFor({ state: "visible", timeout: 30_000 });
          await shortcut.evaluate(icon => icon.decode());
        }
        await page.waitForTimeout(600);
      };

      if (threadShowcase) {
        await setThreadLayout();
        if (storeDir) {
          await page.setViewportSize({ width: 1280, height: 800 });
          await setDeckRailWidth(context, STORE_CAPTURE_RAIL_WIDTH);
          await page.goto(channelUrl, { waitUntil: "domcontentloaded", timeout: 60_000 });
          await setBrowserZoom(worker(), channelUrl, STORE_CAPTURE_ZOOM);
          await load();
          await page.mouse.move(105, 740);
          await page.waitForTimeout(250);
          if (theme === "light") await storeShot(page, language, "02-two-rows.png");
          const evidence = await openDeckThreads();
          console.log(`Store ${language}/${theme}: ${JSON.stringify(evidence)}`);
          await page.mouse.move(105, 740);
          await page.waitForTimeout(250);
          await storeShot(page, language, theme === "light" ? "01-overview.png" : "03-dark.png");
        }
        if (!onlyStore) {
          await page.setViewportSize({ width: 1720, height: THREAD_HERO_HEIGHT });
          await setDeckRailWidth(context, 940);
          if (storeDir) await setBrowserZoom(worker(), channelUrl, 1);
          await load();
          const evidence = await openDeckThreads();
          console.log(`Hero ${language}/${theme}: ${JSON.stringify(evidence)}`);
          await page.mouse.move(105, 695);
          await page.waitForTimeout(250);
          await shot(page, `hero-threads-${theme}-${language}.png`, THREAD_HERO_HEIGHT);
        }
        continue;
      }

      if (storeDir) {
        await page.setViewportSize({ width: 1280, height: 800 });
        await setDeckRailWidth(context, STORE_CAPTURE_RAIL_WIDTH);
        await setLayout(false, true);
        await page.goto(channelUrl, { waitUntil: "domcontentloaded", timeout: 60_000 });
        await setBrowserZoom(worker(), channelUrl, STORE_CAPTURE_ZOOM);
        await load();
        await storeShot(page, language, theme === "light" ? "01-overview.png" : "03-dark.png");
        if (theme === "light") {
          await setLayout(true, true);
          await load();
          await storeShot(page, language, "02-two-rows.png");
        }
      }
      if (onlyStore) continue;

      if (storeDir) await setBrowserZoom(worker(), channelUrl, 1);
      await setDeckRailWidth(context, OVERVIEW_CAPTURE_RAIL_WIDTH);
      await setLayout(false);
      await page.setViewportSize({ width: 1720, height: TALL });
      await load();
      await shot(page, `overview-${theme}-${language}.png`, TALL);

      await setLayout(true);
      await load();
      await shot(page, `two-rows-${theme}-${language}.png`, TALL);
      await setLayout(false);

      await page.setViewportSize({ width: 1720, height: SHORT });
      await load();
      await shot(page, `wide-${theme}-${language}.png`, SHORT);
      const rects = { normal: await measure(page) };
      await openThread(page);
      rects.thread = await measure(page);
      await shot(page, `rhs-${theme}-${language}.png`, SHORT);
      await fs.writeFile(path.join(outDir, `rects-${theme}-${language}.json`), JSON.stringify(rects));
    }
  } finally {
    await context.close();
  }
}

// Settings page shots with rectangles drawn around the fields a setup step refers to.
async function captureOptions(language) {
  const copy = JSON.parse(await fs.readFile(path.resolve(`src/ui/locales/${language}.json`), "utf8"));
  const t = (key) => key.split(".").reduce((value, part) => value?.[part], copy) ?? copy[key];
  const exampleUrl = "https://mattermost.example.com";
  const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "mattermost-deck-options-"));
  const context = await chromium.launchPersistentContext(userDataDir, {
    channel: "chromium",
    headless,
    viewport: { width: 1100, height: 700 },
    args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
  });
  try {
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    const extensionId = new URL(worker.url()).host;
    const annotate = async (page, locators) => {
      const boxes = [];
      for (const locator of locators) {
        await locator.scrollIntoViewIfNeeded();
      }
      for (const locator of locators) {
        boxes.push(await locator.boundingBox());
      }
      await page.evaluate((rects) => {
        for (const box of rects) {
          if (!box) continue;
          const frame = document.createElement("div");
          frame.style.cssText = `position:fixed;left:${box.x - 6}px;top:${box.y - 6}px;width:${box.width + 12}px;height:${box.height + 12}px;border:3px solid #ff6b3d;border-radius:8px;pointer-events:none;z-index:99999`;
          document.body.appendChild(frame);
        }
      }, boxes);
    };
    for (const theme of ["light", "dark"]) {
      await worker.evaluate(({ language: lang, theme: mode, url }) => chrome.storage.local.set({
        "mattermostDeck.language.v1": lang,
        "mattermostDeck.optionsTheme.v1": mode,
        "mattermostDeck.serverUrl.v1": url,
      }), { language, theme, url: exampleUrl });
      const page = await context.newPage();
      await page.goto(`chrome-extension://${extensionId}/options.html`);
      await page.waitForTimeout(1500);
      const nav = (label) => page.locator(".options-nav-item").filter({ hasText: label }).first();

      await nav(t("options.connTitle")).click();
      await page.waitForTimeout(600);
      await annotate(page, [
        page.locator(`input[placeholder="${t("options.serverUrlPlaceholder")}"]`).first(),
        page.getByRole("button", { name: t("options.save"), exact: true }).first(),
      ]);
      await page.screenshot({ path: path.join(outDir, `options-conn-${theme}-${language}.png`) });
      console.log(`Saved options-conn-${theme}-${language}.png`);
      await page.reload({ waitUntil: "networkidle" });
      await page.waitForTimeout(800);

      await nav(t("options.realtimeTitle")).click();
      await page.waitForTimeout(600);
      await page.locator("summary").first().click();
      await page.waitForTimeout(500);
      await annotate(page, [
        page.locator(`input[placeholder="${t("options.patPlaceholder")}"]`).first(),
        page.locator("label").filter({ hasText: t("options.patStorageSessionLabel") }).locator("xpath=..").first(),
      ]);
      await page.screenshot({ path: path.join(outDir, `options-pat-${theme}-${language}.png`) });
      console.log(`Saved options-pat-${theme}-${language}.png`);
      await page.close();
    }
  } finally {
    await context.close();
  }
}

if (process.argv.includes("--only-options")) {
  await fs.mkdir(outDir, { recursive: true });
  for (const language of languages) {
    await captureOptions(language);
  }
} else {
  for (const language of languages) {
    await captureShowcase(language);
    if (!onlyStore && !process.argv.includes("--no-options")) await captureOptions(language);
  }
}
