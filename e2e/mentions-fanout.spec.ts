import { waitForInstalledOptions } from "./extension-install";
import { respondToDeckPostConfirmation } from "./deck-post-confirmation";
import {
  test,
  expect,
  chromium,
  type BrowserContext,
  type CDPSession,
  type Request,
  type Route,
  type Page,
  type Worker,
} from "@playwright/test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const baseUrl = process.env.MATTERMOST_BASE_URL ?? "http://127.0.0.1:8066";
const stateFile = process.env.MM95_STATE_FILE ?? path.resolve("e2e/mm95-state.json");
const LAYOUT_STORAGE_KEY = "mattermostDeck.layout.v1";

interface E2EState {
  teamName: string;
  adminUser: { username: string; password: string };
  memberUser: { id: string; username: string; password: string; token: string };
}

interface SearchRequestTiming {
  request: Request;
  startedAt: number;
  finishedAt?: number;
}

interface ChannelMember {
  channel_id: string;
  mention_count?: number;
  mention_count_root?: number;
}

interface BrowserMemorySnapshot {
  label: string;
  capturedAt: string;
  heap: {
    usedSize: number;
    totalSize: number;
    embedderHeapUsedSize?: number;
    backingStorageSize?: number;
  };
  dom: {
    documents: number;
    nodes: number;
    jsEventListeners: number;
  };
}

interface MentionPresentationState {
  progressPresent?: boolean;
  updateButtonPresent?: boolean;
  updateCount?: number;
  newMentionCount?: number;
  updateButtonText?: string | null;
  newPostsButtonPresent?: boolean;
  newPostCount?: number;
  listFocused?: boolean;
  skeletonCount?: number;
  viewportTop?: number | null;
  viewportScrollTop?: number | null;
  viewportHeight?: number | null;
  firstPostTop?: number | null;
  firstPostHeight?: number | null;
}

interface PostCardDebugState {
  present?: boolean;
  clickable?: boolean;
  keyboardOpen?: boolean;
  top?: number | null;
  height?: number | null;
  left?: number | null;
  right?: number | null;
  relativeTop?: number | null;
  viewportTop?: number | null;
  viewportBottom?: number | null;
  viewportScrollTop?: number | null;
}

// A populated Mattermost fixture can place a new mention between the two
// ends of the virtual list. Walk overlapping viewports until the exact card
// mounts; its presence in the backing model is not sufficient.
async function mountPostCard(
  page: Page,
  columnId: string,
  text: string,
): Promise<PostCardDebugState> {
  const readCard = () => debugRequest<PostCardDebugState>(page, "getPostCardState", {
    columnId,
    text,
  });
  let card = await readCard();
  if (card.present) return card;

  const scroll = (value: number) => debugRequest<number>(page, "setMentionScrollTop", {
    id: columnId,
    value,
  });
  const view = await debugRequest<MentionPresentationState>(page, "getMentionPresentationState", {
    id: columnId,
  });
  const moveAndRead = async (top: number) => {
    const actualTop = await scroll(top);
    await page.evaluate(() => new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    ));
    card = await readCard();
    return actualTop;
  };
  const end = await moveAndRead(Number.MAX_SAFE_INTEGER);
  if (card.present) return card;
  const step = Math.max(1, Math.floor((view.viewportHeight ?? 0) * 0.75));
  if (step === 1 || typeof end !== "number") {
    throw new Error("Mention viewport geometry unavailable");
  }
  for (let top = 0; top < end; top += step) {
    await moveAndRead(top);
    if (card.present) return card;
  }
  return card;
}

// A pointer click needs real viewport coordinates, so the card has to be on
// screen. How far down the list it sits depends on how many mentions the
// account already has, so scroll it to the top of its own viewport first
// instead of assuming the first screenful contains it.
async function scrollPostCardIntoView(
  page: Page,
  columnId: string,
  text: string,
): Promise<{ card: PostCardDebugState; restoreScrollTop: number | null }> {
  const readCard = () =>
    debugRequest<PostCardDebugState>(page, "getPostCardState", {
      columnId,
      text,
    });
  let card = await readCard();
  const restoreScrollTop = card.viewportScrollTop ?? null;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const root = await page.locator("#mattermost-deck-root").boundingBox();
    if (
      !root ||
      typeof card.top !== "number" ||
      typeof card.height !== "number" ||
      typeof card.relativeTop !== "number" ||
      typeof card.viewportScrollTop !== "number"
    ) {
      return { card, restoreScrollTop };
    }
    // Measure against the scroller, not the deck root: the list ends above the
    // root's own bottom edge, so a card hanging into that gap is not clickable
    // however much of the root it sits inside.
    const centre = card.top + card.height / 2;
    if (
      centre > (card.viewportTop ?? root.y) &&
      centre < (card.viewportBottom ?? root.y + root.height)
    ) {
      return { card, restoreScrollTop };
    }
    const previousScrollTop = card.viewportScrollTop;
    await debugRequest<number>(page, "setMentionScrollTop", {
      id: columnId,
      value: previousScrollTop + card.relativeTop,
    });
    card = await readCard();
    // A clamped scroll cannot improve further; the card is as visible as the
    // list allows, and the assertions below report it if that is not enough.
    if (card.viewportScrollTop === previousScrollTop) {
      return { card, restoreScrollTop };
    }
  }
  return { card, restoreScrollTop };
}

// The list is still settling while the cache revalidates, so geometry read a
// moment too early can move before the pointer lands and the click misses the
// card. Require two consecutive identical reads, as the presentation state is
// stabilised elsewhere in this spec.
async function waitForStablePostCard(
  page: Page,
  columnId: string,
  text: string,
): Promise<PostCardDebugState> {
  let previousSignature = "";
  let stableReadCount = 0;
  let latest: PostCardDebugState = {};

  await expect.poll(async () => {
    latest = await debugRequest<PostCardDebugState>(
      page,
      "getPostCardState",
      { columnId, text },
    );
    const signature = JSON.stringify([
      latest.top,
      latest.height,
      latest.viewportTop,
      latest.viewportBottom,
      latest.viewportScrollTop,
    ].map((value) =>
      typeof value === "number" ? Math.round(value * 10) / 10 : value
    ));
    stableReadCount =
      signature === previousSignature ? stableReadCount + 1 : 0;
    previousSignature = signature;
    return stableReadCount;
  }, {
    timeout: 5_000,
    intervals: [50, 100, 150],
  }).toBeGreaterThanOrEqual(1);

  return latest;
}

async function clickPostCardWithPointer(
  page: Page,
  card: PostCardDebugState,
): Promise<void> {
  const root = await page.locator("#mattermost-deck-root").boundingBox();
  if (
    !root ||
    typeof card.top !== "number" ||
    typeof card.height !== "number"
  ) {
    throw new Error("Post card bounds are unavailable for pointer click");
  }
  // A short list clamps its scroll with the last card straddling the fold, so
  // aim at the part of the card the scroller actually shows rather than at the
  // card's own centre, which can sit past the bottom edge.
  const viewportTop = card.viewportTop ?? root.y;
  const viewportBottom = card.viewportBottom ?? root.y + root.height;
  const visibleTop = Math.max(card.top, viewportTop);
  const visibleBottom = Math.min(card.top + card.height, viewportBottom);
  expect(
    visibleBottom - visibleTop,
    "the card needs a visible band inside the scroller to click",
  ).toBeGreaterThan(8);
  // Aim at the card's own centre, not the deck's. The pane is narrower than the
  // deck, so the deck's centre line can fall on the pane's floating jump-to-
  // latest control and the post never receives the click.
  const x = typeof card.left === "number" && typeof card.right === "number"
    ? (card.left + card.right) / 2
    : root.x + root.width / 2;
  const y = (visibleTop + visibleBottom) / 2;
  expect(x).toBeGreaterThan(root.x);
  expect(x).toBeLessThan(root.x + root.width);
  expect(y).toBeGreaterThan(viewportTop);
  expect(y).toBeLessThan(viewportBottom);
  await page.mouse.click(
    x,
    y,
  );
}

async function expectPointerClickConfirmation(
  page: Page,
  worker: Worker,
  columnId: string,
  text: string,
): Promise<void> {
  const { restoreScrollTop } = await scrollPostCardIntoView(
    page,
    columnId,
    text,
  );
  const card = await waitForStablePostCard(page, columnId, text);
  await clickPostCardWithPointer(page, card);
  await respondToDeckPostConfirmation(page, worker, "cancel");
  // Scrolling is only a means to reach the card. Later assertions read the
  // jump-to-latest control and the viewport offset, so put the list back.
  if (
    typeof restoreScrollTop === "number" &&
    restoreScrollTop !== card.viewportScrollTop
  ) {
    await debugRequest<number>(page, "setMentionScrollTop", {
      id: columnId,
      value: restoreScrollTop,
    });
  }
}

function expectStablePixels<T extends object>(
  actual: T,
  baseline: T,
  keys: Array<Extract<keyof T, string>>,
): void {
  for (const key of keys) {
    const actualValue = actual[key] as number | null | undefined;
    const baselineValue = baseline[key] as number | null | undefined;
    expect(actualValue, `${key} should be measured`).not.toBeNull();
    expect(baselineValue, `${key} baseline should be measured`).not.toBeNull();
    expect(
      Math.abs(Number(actualValue) - Number(baselineValue)),
      `${key} should stay within one pixel`,
    ).toBeLessThanOrEqual(1);
  }
}

async function readState(): Promise<E2EState> {
  return JSON.parse(await fs.readFile(stateFile, "utf8")) as E2EState;
}

async function loginViaApi(username: string, password: string): Promise<string> {
  const response = await fetch(`${baseUrl}/api/v4/users/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ login_id: username, password }),
  });
  if (!response.ok) {
    throw new Error(`login failed with ${response.status}`);
  }
  const token = response.headers.get("Token");
  if (!token) {
    throw new Error("missing token header");
  }
  return token;
}

async function apiGet<T>(token: string, pathname: string): Promise<T> {
  const response = await fetch(`${baseUrl}/api/v4${pathname}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    throw new Error(`GET ${pathname} failed with ${response.status}`);
  }
  return (await response.json()) as T;
}

async function apiPost<T>(token: string, pathname: string, body: unknown): Promise<T> {
  const response = await fetch(`${baseUrl}/api/v4${pathname}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`POST ${pathname} failed with ${response.status}: ${text}`);
  }
  return (await response.json()) as T;
}

async function apiDelete(token: string, pathname: string): Promise<void> {
  await fetch(`${baseUrl}/api/v4${pathname}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  }).catch(() => undefined);
}

async function login(
  page: import("@playwright/test").Page,
  sessionToken: string,
  userId: string,
  teamName: string,
) {
  // The legacy login API returns a Token header but does not issue browser
  // session cookies. Scope the already authenticated fixture session to this
  // host as in the other real Mattermost navigation tests.
  await page.context().addCookies([
    { name: "MMAUTHTOKEN", value: sessionToken, url: baseUrl, httpOnly: true },
    { name: "MMUSERID", value: userId, url: baseUrl },
  ]);
  // Stay on the early team and outside the seeded mention channels: visiting
  // a seeded channel makes its mention read, and the late team's routes are gated.
  const channelUrl = `${baseUrl}/${encodeURIComponent(teamName)}/channels/town-square`;
  await page.goto(channelUrl, { waitUntil: "domcontentloaded" });
  await page.waitForURL(channelUrl, { timeout: 30_000, waitUntil: "domcontentloaded" });
  const setOnlineButton = page.getByRole("button", {
    name: /set (?:my )?status to ["“]?online["”]?/i,
  });
  await setOnlineButton
    .waitFor({ state: "visible", timeout: 2_000 })
    .catch(() => undefined);
  if (await setOnlineButton.isVisible().catch(() => false)) {
    await setOnlineButton.click();
  }
}

async function dismissOfflineStatusModal(
  page: import("@playwright/test").Page,
): Promise<void> {
  const modal = page.locator("#confirmModal:visible");
  if (await modal.count() === 0) {
    return;
  }
  const title = (
    await modal
      .locator("#confirmModalLabel, #genericModalLabel")
      .first()
      .textContent() ?? ""
  ).trim();
  if (!/status is (?:set to )?["“]?offline["”]?/i.test(title)) {
    throw new Error(`Unexpected Mattermost confirmation modal: ${title}`);
  }
  await modal.locator("#cancelModalButton").click({ force: true });
  await expect(modal).toHaveCount(0, { timeout: 5_000 });
}

async function debugRequest<T>(
  page: import("@playwright/test").Page,
  action: string,
  payload?: Record<string, unknown>,
): Promise<T> {
  return await page.evaluate(({ action, payload }) => {
    return new Promise<T>((resolve, reject) => {
      const id = `deck-debug-${Math.random().toString(36).slice(2)}`;
      let timeoutId: number | null = null;
      const cleanup = () => {
        window.removeEventListener(
          "mattermost-deck-debug-response",
          handleResponse as EventListener,
        );
        if (timeoutId !== null) {
          window.clearTimeout(timeoutId);
          timeoutId = null;
        }
      };
      const handleResponse = (event: Event) => {
        const customEvent = event as CustomEvent<{ id?: string; result?: T }>;
        if (customEvent.detail?.id !== id) {
          return;
        }
        cleanup();
        resolve(customEvent.detail?.result as T);
      };
      window.addEventListener("mattermost-deck-debug-response", handleResponse as EventListener);
      timeoutId = window.setTimeout(() => {
        cleanup();
        reject(new Error(`Mattermost Deck debug request timed out: ${action}`));
      }, 5_000);
      try {
        window.dispatchEvent(new CustomEvent("mattermost-deck-debug-request", {
          detail: { id, action, payload },
        }));
      } catch (error) {
        cleanup();
        reject(error);
      }
    });
  }, { action, payload });
}

async function waitForStableMentionPresentation(
  page: import("@playwright/test").Page,
  columnId: string,
): Promise<MentionPresentationState> {
  let previousSignature = "";
  let stableReadCount = 0;
  let latest: MentionPresentationState = {};

  await expect.poll(async () => {
    latest = await debugRequest<MentionPresentationState>(
      page,
      "getMentionPresentationState",
      { id: columnId },
    );
    const signature = JSON.stringify([
      latest.viewportTop,
      latest.viewportScrollTop,
      latest.firstPostTop,
      latest.firstPostHeight,
    ].map((value) =>
      typeof value === "number" ? Math.round(value * 10) / 10 : value
    ));
    stableReadCount =
      signature === previousSignature ? stableReadCount + 1 : 0;
    previousSignature = signature;
    return stableReadCount;
  }, {
    timeout: 5_000,
    intervals: [50, 100, 150],
  }).toBeGreaterThanOrEqual(1);

  return latest;
}

async function collectBrowserMemorySnapshot(
  cdpSession: CDPSession,
  label: string,
): Promise<BrowserMemorySnapshot> {
  await cdpSession.send("HeapProfiler.collectGarbage");
  const [heap, dom] = await Promise.all([
    cdpSession.send("Runtime.getHeapUsage") as Promise<
      BrowserMemorySnapshot["heap"]
    >,
    cdpSession.send("Memory.getDOMCounters") as Promise<
      BrowserMemorySnapshot["dom"]
    >,
  ]);
  return {
    label,
    capturedAt: new Date().toISOString(),
    heap,
    dom,
  };
}

test("all-teams refresh protects a focused post until updates are applied", async ({}, testInfo) => {
  test.setTimeout(180_000);
  const state = await readState();
  const extensionPath = path.resolve("./dist");
  const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "mattermost-deck-mentions-fanout-"));
  const adminToken = await loginViaApi(
    state.adminUser.username,
    state.adminUser.password,
  );
  const memberWsToken = await loginViaApi(
    state.memberUser.username,
    state.memberUser.password,
  );
  const createdTeamIds: string[] = [];
  const createdStandaloneChannelIds: string[] = [];
  const createdMentions: Array<{
    teamId: string;
    channelId: string;
    postId: string;
    marker: string;
  }> = [];
  let readRegressionChannelId = "";
  let context: BrowserContext | null = null;
  let cdpSession: CDPSession | null = null;
  let releaseInitialLateRequests: (() => void) | null = null;
  let releaseHeldSearchRequests: (() => void) | null = null;

  try {
    const timestamp = Date.now();
    for (const index of [1, 2]) {
      const team = await apiPost<{ id: string; name: string }>(
        adminToken,
        "/teams",
        {
          name: `fanout${timestamp}${index}`,
          display_name: `Fanout ${timestamp} ${index}`,
          type: "O",
        },
      );
      createdTeamIds.push(team.id);
      await apiPost(adminToken, `/teams/${team.id}/members`, {
        team_id: team.id,
        user_id: state.memberUser.id,
      });
    }

    await expect
      .poll(async () => {
        const teams = await apiGet<Array<{ id: string }>>(
          state.memberUser.token,
          "/users/me/teams",
        );
        return createdTeamIds.every((teamId) =>
          teams.some((team) => team.id === teamId)
        );
      }, { timeout: 20_000 })
      .toBe(true);

    const orderedTeams = await apiGet<Array<{ id: string; name: string }>>(
      state.memberUser.token,
      "/users/me/teams",
    );
    const earlyTeam = orderedTeams[0];
    const earlyTeamId = earlyTeam?.id;
    const lateTeamId = orderedTeams.at(-1)?.id;
    if (!earlyTeamId || !earlyTeam.name || !lateTeamId || earlyTeamId === lateTeamId) {
      throw new Error("fan-out test requires at least two ordered teams");
    }

    const createMention = async (
      teamId: string,
      suffix: string,
    ) => {
      const channel = await apiPost<{ id: string }>(adminToken, "/channels", {
        team_id: teamId,
        name: `fanout-mention-${timestamp}-${suffix}`,
        display_name: `Fanout Mention ${timestamp} ${suffix}`,
        type: "O",
      });
      createdStandaloneChannelIds.push(channel.id);
      await apiPost(adminToken, `/channels/${channel.id}/members`, {
        user_id: state.memberUser.id,
      });
      const marker = `progressive-mention-${timestamp}-${suffix}`;
      const post = await apiPost<{ id: string }>(adminToken, "/posts", {
        channel_id: channel.id,
        message: `@${state.memberUser.username} ${marker}`,
      });
      return {
        teamId,
        channelId: channel.id,
        postId: post.id,
        marker,
      };
    };
    createdMentions.push(
      await createMention(earlyTeamId, "early"),
      await createMention(lateTeamId, "late"),
    );
    // Every ordered team needs a mention. The product correctly skips searches
    // for teams with no unread mentions, so seed all teams to make its expected
    // request cadence independent of unrelated server data.
    const otherOrderedTeams = orderedTeams.filter(
      (team) => team.id !== earlyTeamId && team.id !== lateTeamId,
    );
    for (const [index, team] of otherOrderedTeams.entries()) {
      createdMentions.push(await createMention(team.id, `middle${index + 1}`));
    }
    await Promise.all(
      Array.from({ length: 8 }, (_, index) =>
        apiPost(adminToken, "/posts", {
          channel_id: createdMentions[0].channelId,
          message:
            `@${state.memberUser.username} fanout-scroll-${timestamp}-${index}`,
        })
      ),
    );
    const readRegressionChannel = await apiPost<{ id: string }>(
      adminToken,
      "/channels",
      {
        team_id: earlyTeamId,
        name: `fanout-read-regression-${timestamp}`,
        display_name: `Fanout Read Regression ${timestamp}`,
        type: "O",
      },
    );
    readRegressionChannelId = readRegressionChannel.id;
    createdStandaloneChannelIds.push(readRegressionChannel.id);
    await apiPost(
      adminToken,
      `/channels/${readRegressionChannel.id}/members`,
      { user_id: state.memberUser.id },
    );

    for (const mention of createdMentions) {
      await expect
        .poll(async () => {
          const members = await apiGet<ChannelMember[]>(
            state.memberUser.token,
            `/users/me/teams/${mention.teamId}/channels/members`,
          );
          const member = members.find(
            (entry) => entry.channel_id === mention.channelId,
          );
          return (
            (member?.mention_count ?? 0) +
            (member?.mention_count_root ?? 0)
          );
        }, { timeout: 20_000 })
        .toBeGreaterThan(0);
    }

    const confirmedTeamOrder = (
      await apiGet<Array<{ id: string }>>(
        state.memberUser.token,
        "/users/me/teams",
      )
    ).map((team) => team.id);
    expect(confirmedTeamOrder[0]).toBe(earlyTeamId);
    expect(confirmedTeamOrder.at(-1)).toBe(lateTeamId);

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

    await sw.evaluate(({ serverUrl, layoutStorageKey, token }) => {
      return new Promise<void>((resolve) => {
        chrome.storage.local.set({
          "mattermostDeck.serverUrl.v1": serverUrl,
          "mattermostDeck.wsPat.v1": token,
          "mattermostDeck.persistPat.v1": "true",
          "mattermostDeck.pollingIntervalSeconds.v1": "120",
          "mattermostDeck.postClickAction.v1": "ask",
          // This legacy flow asserts newest-first scroll positions.
          "mattermostDeck.postDisplayStyle.v1": "standard",
          [layoutStorageKey]: [{
            id: "mentions",
            type: "mentions",
            unreadOnly: true,
          }],
        }, () => resolve());
      });
    }, {
      serverUrl: baseUrl,
      layoutStorageKey: LAYOUT_STORAGE_KEY,
      token: memberWsToken,
    });

    const installWorker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    await (await waitForInstalledOptions(context, installWorker)).close();
    const page = await context.newPage();
    const observedWsPostIds = new Set<string>();
    page.on("console", (message) => {
      if (!message.text().includes("[deck-debug] app.ws.posted")) {
        return;
      }
      const payloadHandle = message.args()[1];
      if (!payloadHandle) {
        return;
      }
      void payloadHandle.jsonValue().then((payload) => {
        if (
          payload &&
          typeof payload === "object" &&
          "postId" in payload &&
          typeof payload.postId === "string"
        ) {
          observedWsPostIds.add(payload.postId);
        }
      }).catch(() => undefined);
    });
    cdpSession = await context.newCDPSession(page);
    await cdpSession.send("HeapProfiler.enable");
    const teamSearchTimings: SearchRequestTiming[] = [];
    page.on("request", (request) => {
      if (request.method() === "POST" && /\/api\/v4\/teams\/[^/]+\/posts\/search(?:\?|$)/.test(request.url())) {
        teamSearchTimings.push({ request, startedAt: performance.now() });
      }
    });
    const markSearchFinished = (request: Request) => {
      const timing = teamSearchTimings.find((entry) => entry.request === request);
      if (timing) timing.finishedAt = performance.now();
    };
    page.on("requestfinished", markSearchFinished);
    page.on("requestfailed", markSearchFinished);
    let holdInitialLateRequests = true;
    let resolveInitialLateRequests: () => void = () => {};
    let initialLateRequestCount = 0;
    const initialLateRequestsGate = new Promise<void>((resolve) => {
      resolveInitialLateRequests = resolve;
    });
    releaseInitialLateRequests = () => {
      if (!holdInitialLateRequests) {
        return;
      }
      holdInitialLateRequests = false;
      resolveInitialLateRequests();
    };
    const holdInitialLateRoute = async (route: Route) => {
      if (holdInitialLateRequests) {
        initialLateRequestCount += 1;
        await initialLateRequestsGate;
      }
      await route.continue();
    };
    const initialLateRoutePatterns = [
      `**/api/v4/teams/${lateTeamId}/posts/search*`,
      `**/api/v4/users/me/teams/${lateTeamId}/channels/members*`,
      `**/api/v4/users/${state.memberUser.id}/teams/${lateTeamId}/threads*`,
    ];
    for (const pattern of initialLateRoutePatterns) {
      await page.route(pattern, holdInitialLateRoute);
    }
    await page.addInitScript(() => {
      window.localStorage.setItem("mattermostDeck.debugLogs", "1");
      const debugWindow = window as typeof window & {
        __deckWsStatuses?: string[];
      };
      debugWindow.__deckWsStatuses = [];
      window.addEventListener(
        "mattermost-deck-ws-status",
        (event) => {
          debugWindow.__deckWsStatuses?.push(
            String((event as CustomEvent).detail),
          );
        },
      );
    });
    await page.bringToFront();
    await login(page, memberWsToken, state.memberUser.id, earlyTeam.name);
    await dismissOfflineStatusModal(page);

    await expect(page.locator("#mattermost-deck-root")).toBeAttached({ timeout: 20_000 });
    await expect
      .poll(async () => {
        const result = await debugRequest<{ stateStatus?: string }>(page, "getState");
        return result?.stateStatus ?? "missing";
      }, { timeout: 30_000 })
      .toBe("ready");
    await expect.poll(
      () => page.evaluate(() => {
        const debugWindow = window as typeof window & {
          __deckWsStatuses?: string[];
        };
        return debugWindow.__deckWsStatuses?.includes("connected") ??
          false;
      }),
      { timeout: 30_000 },
    ).toBe(true);

    const findMentionsColumn = async () => {
      const snapshot = await debugRequest<{ columns: Array<{ id: string; type: string }> }>(page, "getState");
      return snapshot?.columns.find(column => column.type === "mentions");
    };
    // Login and socket readiness do not imply that the initial view has mounted.
    await expect.poll(findMentionsColumn, { timeout: 15_000 }).toMatchObject({ type: "mentions" });
    const mentionsColumn = (await findMentionsColumn())!;

    let observedTotalTeams = 0;
    await expect
      .poll(async () => {
        const columnState = await debugRequest<{
          mentionLoadActive?: boolean;
          mentionLoadCompletedTeams?: number;
          mentionLoadTotalTeams?: number;
          mentionBufferedPostMessages?: string[];
          visiblePostMessages?: string[];
        } | null>(page, "getColumnState", { id: mentionsColumn!.id });
        const bufferedMessages =
          columnState?.mentionBufferedPostMessages ?? [];
        const visibleMessages =
          columnState?.visiblePostMessages ?? [];
        observedTotalTeams = columnState?.mentionLoadTotalTeams ?? 0;
        return Boolean(
          columnState?.mentionLoadActive &&
          (columnState.mentionLoadCompletedTeams ?? 0) <
            (columnState.mentionLoadTotalTeams ?? 0) &&
          bufferedMessages.some((message) =>
            message.includes(createdMentions[0].marker)
          ) &&
          !bufferedMessages.some((message) =>
            message.includes(createdMentions[1].marker)
          ) &&
          !visibleMessages.some((message) =>
            message.includes(createdMentions[0].marker)
          ) &&
          !visibleMessages.some((message) =>
            message.includes(createdMentions[1].marker)
          ),
        );
      }, {
        timeout: 30_000,
        intervals: [20, 50, 100],
      })
      .toBe(true);

    const partialLoadingState = await debugRequest<{
      present?: boolean;
      spinnerPresent?: boolean;
      text?: string | null;
    }>(page, "getMentionLoadingProgress", {
      id: mentionsColumn!.id,
    });
    expect(partialLoadingState.present).toBe(true);
    expect(partialLoadingState.spinnerPresent).toBe(true);
    expect(partialLoadingState.text).toBeTruthy();
    const provisionalCardState = await debugRequest<{
      present?: boolean;
      clickable?: boolean;
      role?: string | null;
    }>(page, "getPostCardState", {
      columnId: mentionsColumn!.id,
      text: createdMentions[0].marker,
    });
    expect(provisionalCardState).toMatchObject({
      present: false,
      clickable: false,
      role: null,
    });
    const initialPresentationState = await debugRequest<{
      progressPresent?: boolean;
      skeletonCount?: number;
    }>(page, "getMentionPresentationState", {
      id: mentionsColumn!.id,
    });
    expect(initialPresentationState).toMatchObject({
      progressPresent: true,
      skeletonCount: 0,
    });
    await page.screenshot({
      path: testInfo.outputPath("mentions-stable-loading.png"),
      fullPage: true,
    });

    await expect
      .poll(() => initialLateRequestCount, { timeout: 10_000 })
      .toBeGreaterThan(0);
    const initialRealtimeMarker = `initial-realtime-${timestamp}`;
    const initialRealtimePost = await apiPost<{ id: string; create_at: number }>(
      adminToken,
      "/posts",
      {
        channel_id: readRegressionChannelId,
        message:
          `@${state.memberUser.username} ${initialRealtimeMarker}`,
      },
    );
    await expect
      .poll(() => observedWsPostIds.has(initialRealtimePost.id), {
        timeout: 15_000,
      })
      .toBe(true);
    await expect
      .poll(async () => {
        const columnState = await debugRequest<{
          mentionLoadActive?: boolean;
          mentionDisplaySnapshotRunId?: number | null;
          mentionUpdatePending?: boolean;
          visiblePostMessages?: string[];
        } | null>(page, "getColumnState", { id: mentionsColumn!.id });
        return Boolean(
          columnState?.mentionLoadActive === true &&
          columnState.mentionDisplaySnapshotRunId === null &&
          columnState.mentionUpdatePending === false &&
          (columnState.visiblePostMessages ?? []).some((message) =>
            message.includes(initialRealtimeMarker)
          ),
        );
      }, { timeout: 15_000 })
      .toBe(true);

    releaseInitialLateRequests();

    await expect
      .poll(async () => {
        const columnState = await debugRequest<{
          postStatus?: string;
          mentionLoadActive?: boolean;
          mentionDisplaySnapshotRunId?: number | null;
          mentionUpdatePending?: boolean;
          visiblePostMessages?: string[];
        } | null>(page, "getColumnState", { id: mentionsColumn!.id });
        const messages = columnState?.visiblePostMessages ?? [];
        return Boolean(
          columnState?.postStatus === "ready" &&
          columnState.mentionLoadActive === false &&
          columnState.mentionDisplaySnapshotRunId === null &&
          columnState.mentionUpdatePending === false &&
          messages.some((message) =>
            message.includes(initialRealtimeMarker)
          ) &&
          createdMentions.every((mention) =>
            messages.some((message) => message.includes(mention.marker))
          ),
        );
      }, { timeout: 30_000 })
      .toBe(true);
    for (const pattern of initialLateRoutePatterns) {
      await page.unroute(pattern, holdInitialLateRoute);
    }

    const finishedLoadingState = await debugRequest<{
      present?: boolean;
    }>(page, "getMentionLoadingProgress", {
      id: mentionsColumn!.id,
    });
    expect(finishedLoadingState.present).toBe(false);
    // The feed is virtualized, so the completed model can contain a post
    // while the card remains outside the mounted window. Check both ends of
    // the list before asserting its rendered and clickable state.
    const originalViewport = await debugRequest<{
      viewportScrollTop?: number | null;
    }>(page, "getMentionPresentationState", {
      id: mentionsColumn!.id,
    });
    const finalizedCardState = await mountPostCard(
      page,
      mentionsColumn!.id,
      createdMentions[0].marker,
    );
    expect(finalizedCardState).toMatchObject({
      present: true,
      clickable: true,
    });
    if (typeof originalViewport?.viewportScrollTop === "number") {
      await debugRequest<number>(page, "setMentionScrollTop", {
        id: mentionsColumn!.id,
        value: originalViewport.viewportScrollTop,
      });
    }
    // Restoring a pixel offset does not guarantee the same virtual window
    // after the other end was measured. Mount this card too before asserting
    // both its rendered state and actual pointer activation.
    const realtimeCardState = await mountPostCard(
      page,
      mentionsColumn!.id,
      initialRealtimeMarker,
    );
    expect(realtimeCardState).toMatchObject({
      present: true,
      clickable: true,
    });
    await expectPointerClickConfirmation(
      page,
      sw,
      mentionsColumn!.id,
      initialRealtimeMarker,
    );
    await page.screenshot({
      path: testInfo.outputPath("mentions-progressive-complete.png"),
      fullPage: true,
    });
    const initialMemory = await collectBrowserMemorySnapshot(
      cdpSession,
      "initial-all-teams-complete",
    );

    await expect
      .poll(() => teamSearchTimings.length, { timeout: 30_000 })
      .toBeGreaterThanOrEqual(3);
    expect(teamSearchTimings).toHaveLength(observedTotalTeams);

    await expect
      .poll(
        () => teamSearchTimings.slice(0, 2).every((timing) => timing.finishedAt !== undefined),
        { timeout: 30_000 },
      )
      .toBe(true);

    const firstCycle = teamSearchTimings.slice(0, 3);
    const firstBatchFinishedAt = Math.max(
      firstCycle[0].finishedAt ?? Number.POSITIVE_INFINITY,
      firstCycle[1].finishedAt ?? Number.POSITIVE_INFINITY,
    );
    const configuredGapAfterBatch = firstCycle[2].startedAt - firstBatchFinishedAt;

    // Measure from completion of the first batch, rather than from request
    // start times. Server latency alone must not be able to satisfy this check.
    expect(configuredGapAfterBatch).toBeGreaterThanOrEqual(180);

    let initialCacheSavedAt = 0;
    await expect
      .poll(async () => {
        const columnState = await debugRequest<{
          mentionCacheLastSavedAt?: number | null;
        } | null>(page, "getColumnState", { id: mentionsColumn!.id });
        initialCacheSavedAt =
          columnState?.mentionCacheLastSavedAt ?? 0;
        return initialCacheSavedAt || null;
      }, { timeout: 10_000 })
      .not.toBeNull();

    const cacheOnlyMarker = `cache-only-${timestamp}`;
    const otherUserCacheMarker =
      `other-user-cache-${timestamp}`;
    const mentionCachePage = await context.newPage();
    await mentionCachePage.goto(`chrome-extension://${new URL(sw.url()).host}/options.html`);
    const mentionCacheKey = JSON.stringify([
      new URL(baseUrl).toString(),
      state.memberUser.id,
      "all",
    ]);
    const requestMentionCache = (operation: "get" | "put", key: string, snapshot?: unknown) =>
      mentionCachePage.evaluate(async ({ operation, key, snapshot, now }) =>
        chrome.runtime.sendMessage({
          type: "mattermost-deck:mention-cache-storage",
          operation,
          persist: true,
          key,
          snapshot,
          now,
        }), { operation, key, snapshot, now: Date.now() });
    const seededResponse = await requestMentionCache("get", mentionCacheKey) as {
      success?: boolean;
      snapshot?: Record<string, any>;
    };
    const snapshot = seededResponse.snapshot;
    if (!seededResponse.success || !snapshot?.posts || !snapshot.readState) {
      throw new Error(`mention cache snapshot was not available: ${JSON.stringify(seededResponse)}`);
    }
    // Other tests or prior local runs can leave unread mentions in the
    // account. A remote revalidation may legitimately prune those old posts;
    // isolate this cached ordering assertion to the channels we seeded.
    snapshot.posts = snapshot.posts.filter((post: { channel_id: string }) =>
      createdStandaloneChannelIds.includes(post.channel_id),
    );
    const cachedAt = Date.now();
    snapshot.posts.unshift({
      id: `cached-${cachedAt}`,
      user_id: state.memberUser.id,
      channel_id: createdMentions[0].channelId,
      create_at: cachedAt,
      message: cacheOnlyMarker,
    });
    snapshot.readState.channelLastViewedAt ??= {};
    snapshot.readState.channelLastViewedAt[createdMentions[0].channelId] = 0;
    if (snapshot.readState.activeChannelIds !== null) {
      snapshot.readState.activeChannelIds ??= {};
      snapshot.readState.activeChannelIds[createdMentions[0].channelId] = true;
    }
    snapshot.savedAt = cachedAt;
    snapshot.requestStartedAt = cachedAt;
    snapshot.fingerprint = `e2e-${timestamp}-current-user`;
    const writeCurrentCache = await requestMentionCache("put", mentionCacheKey, snapshot) as { success?: boolean };
    if (!writeCurrentCache.success) throw new Error("Could not seed the current user's mention cache");
    const verifiedCurrentCache = await requestMentionCache("get", mentionCacheKey) as {
      success?: boolean;
      snapshot?: { posts?: Array<{ message?: string }> };
    };
    if (!verifiedCurrentCache.snapshot?.posts?.some((post) => post.message?.includes(cacheOnlyMarker))) {
      throw new Error("Seeded current-user cache snapshot was not retained by extension storage");
    }

    const otherUserId = "other-user-cache-owner";
    const otherUserSnapshot = structuredClone(snapshot);
    otherUserSnapshot.userId = otherUserId;
    otherUserSnapshot.fingerprint = `e2e-${timestamp}-other-user`;
    otherUserSnapshot.posts = [{
      id: `other-cached-${Date.now()}`,
      user_id: otherUserId,
      channel_id: createdMentions[0].channelId,
      create_at: Date.now(),
      message: otherUserCacheMarker,
    }];
    const otherUserKey = JSON.stringify([
      snapshot.serverScope,
      otherUserId,
      snapshot.scopeTeamId ?? "all",
    ]);
    const writeOtherCache = await requestMentionCache("put", otherUserKey, otherUserSnapshot) as { success?: boolean };
    if (!writeOtherCache.success) throw new Error("Could not seed the other user's mention cache");

    const additionalEarlyMarker =
      `cache-progressive-${timestamp}-early`;
    const additionalLateMarker =
      `cache-progressive-${timestamp}-late`;
    const additionalEarlyPost = await apiPost<{ id: string; create_at: number }>(
      adminToken,
      "/posts",
      {
      channel_id: createdMentions[0].channelId,
      message:
        `@${state.memberUser.username} ${additionalEarlyMarker}`,
      },
    );
    const additionalLatePost = await apiPost<{ id: string; create_at: number }>(
      adminToken,
      "/posts",
      {
      channel_id: createdMentions[1].channelId,
      message:
        `@${state.memberUser.username} ${additionalLateMarker}`,
      },
    );

    let releaseEarlyRequests: () => void = () => {};
    let releaseLateRequests: () => void = () => {};
    let holdEarlyRequests = true;
    let holdLateRequests = true;
    const earlyGate = new Promise<void>((resolve) => {
      releaseEarlyRequests = resolve;
    });
    const lateGate = new Promise<void>((resolve) => {
      releaseLateRequests = resolve;
    });
    releaseHeldSearchRequests = () => {
      releaseEarlyRequests();
      releaseLateRequests();
    };
    const searchRoutePattern =
      /\/api\/v4\/teams\/[^/]+\/posts\/search(?:\?|$)/;
    const channelPostsRoutePattern =
      /\/api\/v4\/channels\/[^/]+\/posts(?:\?|$)/;
    await page.route(
      searchRoutePattern,
      async (route) => {
        if (
          route.request().url().includes(
            `/teams/${lateTeamId}/posts/search`,
          )
        ) {
          if (holdLateRequests) {
            await lateGate;
          }
        } else if (holdEarlyRequests) {
          await earlyGate;
        }
        await route.continue();
      },
    );
    await page.route(
      channelPostsRoutePattern,
      async (route) => {
        const requestUrl = route.request().url();
        if (
          requestUrl.includes(
            `/channels/${createdMentions[1].channelId}/posts`,
          )
        ) {
          if (holdLateRequests) {
            await lateGate;
          }
        } else if (
          requestUrl.includes(
            `/channels/${createdMentions[0].channelId}/posts`,
          ) &&
          holdEarlyRequests
        ) {
          await earlyGate;
        }
        await route.continue();
      },
    );

    // The IndexedDB bridge uses a foreground extension options page. Restore
    // the Mattermost target as the active tab so Virtuoso and animation-frame
    // observers can render the cached list deterministically.
    await page.bringToFront();
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator("#mattermost-deck-root")).toBeAttached({
      timeout: 20_000,
    });
    await expect.poll(() => page.evaluate(() => document.visibilityState)).toBe("visible");
    await expect
      .poll(async () => {
        const result = await debugRequest<{ stateStatus?: string }>(
          page,
          "getState",
        );
        return result?.stateStatus ?? "missing";
      }, { timeout: 30_000 })
      .toBe("ready");

    await expect
      .poll(async () => {
        const columnState = await debugRequest<{
          mentionCachePhase?: string;
          cachedPostIds?: string[];
          visiblePostMessages?: string[];
          mentionLoadActive?: boolean;
          mentionNotificationsSuppressed?: boolean;
          mentionDisplaySnapshotRunId?: number | null;
          mentionUpdatePending?: boolean;
        } | null>(page, "getColumnState", { id: mentionsColumn!.id });
        const messages = columnState?.visiblePostMessages ?? [];
        return Boolean(
          columnState?.mentionCachePhase === "revalidating" &&
          columnState.mentionLoadActive &&
          columnState.mentionNotificationsSuppressed === true &&
          columnState.mentionDisplaySnapshotRunId !== null &&
          columnState.mentionUpdatePending === false &&
          (columnState.cachedPostIds?.length ?? 0) > 0 &&
          messages.some((message) =>
            message.includes(cacheOnlyMarker)
          ) &&
          !messages.some((message) =>
            message.includes(additionalEarlyMarker)
          ) &&
          !messages.some((message) =>
            message.includes(additionalLateMarker)
          ) &&
          !messages.some((message) =>
            message.includes(otherUserCacheMarker)
          ) &&
          createdMentions.every((mention) =>
            messages.some((message) => message.includes(mention.marker))
          ),
        );
      }, {
        timeout: 20_000,
        intervals: [20, 50, 100],
      })
      .toBe(true);

    const cachedLoadingState = await debugRequest<{
      present?: boolean;
      spinnerPresent?: boolean;
      text?: string | null;
    }>(page, "getMentionLoadingProgress", {
      id: mentionsColumn!.id,
    });
    expect(cachedLoadingState).toMatchObject({
      present: true,
      spinnerPresent: true,
    });
    expect(cachedLoadingState.text).toBeTruthy();
    const cachedColumnBaseline = await debugRequest<{
      visiblePostIds?: string[];
      visiblePostMessages?: string[];
    } | null>(page, "getColumnState", {
      id: mentionsColumn!.id,
    });
    const baselineVisiblePostIds =
      cachedColumnBaseline?.visiblePostIds ?? [];
    expect(baselineVisiblePostIds.length).toBeGreaterThan(0);
    const cacheOnlyIndex = (cachedColumnBaseline?.visiblePostMessages ?? []).findIndex((message) =>
      message.includes(cacheOnlyMarker),
    );
    expect(cacheOnlyIndex).toBeGreaterThanOrEqual(0);
    const cacheOnlyPostId = baselineVisiblePostIds[cacheOnlyIndex];
    const stableVisiblePostIds = baselineVisiblePostIds.filter((id) => id !== cacheOnlyPostId);
    const cachedCardState = await mountPostCard(page, mentionsColumn!.id, initialRealtimeMarker);
    expect(cachedCardState.present).toBe(true);
    await expectPointerClickConfirmation(
      page,
      sw,
      mentionsColumn!.id,
      initialRealtimeMarker,
    );
    const baselineScrollTop = await debugRequest<number>(
      page,
      "setMentionScrollTop",
      { id: mentionsColumn!.id, value: 120 },
    );
    expect(baselineScrollTop).toBeGreaterThanOrEqual(24);
    const cachedPresentationState =
      await waitForStableMentionPresentation(
        page,
        mentionsColumn!.id,
      );
    expect(cachedPresentationState).toMatchObject({
      progressPresent: true,
      updateButtonPresent: false,
      newPostsButtonPresent: true,
      newPostCount: 0,
      skeletonCount: 0,
    });
    expect(cachedPresentationState.viewportScrollTop).toBe(
      baselineScrollTop,
    );
    const scrolledCachedCardState = await debugRequest<PostCardDebugState>(page, "getPostCardState", {
      columnId: mentionsColumn!.id,
      text: initialRealtimeMarker,
    });
    expect(scrolledCachedCardState).toMatchObject({
      present: true,
      clickable: true,
      keyboardOpen: true,
    });
    await page.screenshot({
      path: testInfo.outputPath("mentions-cache-revalidating.png"),
      fullPage: true,
    });
    holdEarlyRequests = false;
    releaseEarlyRequests();

    await expect
      .poll(async () => {
        const columnState = await debugRequest<{
          mentionCachePhase?: string;
          mentionBufferedPostIds?: string[];
          visiblePostIds?: string[];
          visiblePostMessages?: string[];
          mentionLoadActive?: boolean;
          mentionUpdatePending?: boolean;
        } | null>(page, "getColumnState", {
          id: mentionsColumn!.id,
        });
        const messages = columnState?.visiblePostMessages ?? [];
        return Boolean(
          columnState?.mentionCachePhase === "revalidating" &&
          columnState.mentionLoadActive &&
          columnState.mentionUpdatePending === false &&
          columnState.mentionBufferedPostIds?.includes(
            additionalEarlyPost.id,
          ) &&
          !columnState.mentionBufferedPostIds?.includes(
            additionalLatePost.id,
          ) &&
          JSON.stringify(columnState.visiblePostIds ?? []) ===
            JSON.stringify(baselineVisiblePostIds) &&
          messages.some((message) => message.includes(cacheOnlyMarker)) &&
          !messages.some((message) =>
            message.includes(additionalEarlyMarker)
          ) &&
          !messages.some((message) =>
            message.includes(additionalLateMarker)
          ),
        );
      }, {
        timeout: 30_000,
        intervals: [20, 50, 100],
      })
      .toBe(true);

    const earlyCardState = await debugRequest<PostCardDebugState>(
      page,
      "getPostCardState",
      { columnId: mentionsColumn!.id, text: initialRealtimeMarker },
    );
    const earlyPresentationState =
      await debugRequest<MentionPresentationState>(
        page,
        "getMentionPresentationState",
        { id: mentionsColumn!.id },
      );
    expect(earlyPresentationState).toMatchObject({
      progressPresent: true,
      updateButtonPresent: false,
      newPostsButtonPresent: true,
      newPostCount: 0,
      skeletonCount: 0,
    });
    expectStablePixels(earlyPresentationState, cachedPresentationState,
      ["viewportTop", "viewportScrollTop", "firstPostTop", "firstPostHeight"]);
    expect(earlyCardState).toMatchObject({ present: true, clickable: true, keyboardOpen: true });
    expectStablePixels(earlyCardState, scrolledCachedCardState,
      ["top", "height", "relativeTop", "viewportTop", "viewportScrollTop"]);

    // An explicitly focused post is one of the narrow exceptions to automatic
    // UI reconciliation. Fetching still completes in the background.
    const protectedPostFocused = await sw.evaluate(async (href) => {
      const tab = (await chrome.tabs.query({})).find(tab => tab.url === href);
      if (tab?.id === undefined) return false;
      const [result] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          const host = document.getElementById("mattermost-deck-root");
          const root = host && chrome.dom.openOrClosedShadowRoot(host) as unknown as ShadowRoot;
          const pane = root?.querySelector(".deck-column--mentions .deck-list-viewport");
          if (!pane) return false;
          const viewport = pane.getBoundingClientRect();
          const card = [...pane.querySelectorAll<HTMLElement>('.deck-card--post')].find(row => {
            const bounds = row.getBoundingClientRect();
            return bounds.top > viewport.top + 140 && bounds.bottom < viewport.bottom;
          });
          const opener = card?.matches('[tabindex="0"]') ? card :
            card?.querySelector<HTMLElement>("button.deck-post-keyboard-open");
          if (!opener) return false;
          opener.focus({ preventScroll: true });
          return root?.activeElement === opener;
        },
      });
      return result?.result === true;
    }, page.url());
    expect(protectedPostFocused).toBe(true);
    holdLateRequests = false;
    releaseLateRequests();
    releaseHeldSearchRequests = null;

    let pendingUpdateCount = 0;
    await expect
      .poll(async () => {
        const columnState = await debugRequest<{
          postStatus?: string;
          mentionCachePhase?: string;
          mentionLoadActive?: boolean;
          mentionNotificationsSuppressed?: boolean;
          mentionUpdatePending?: boolean;
          mentionPendingUpdateCount?: number;
          mentionRefreshPhase?: string;
          visiblePostIds?: string[];
          visiblePostMessages?: string[];
        } | null>(page, "getColumnState", {
          id: mentionsColumn!.id,
        });
        const messages = columnState?.visiblePostMessages ?? [];
        pendingUpdateCount =
          columnState?.mentionPendingUpdateCount ?? 0;
        return Boolean(
          columnState?.postStatus === "ready" &&
          columnState.mentionCachePhase === "ready" &&
          columnState.mentionLoadActive === false &&
          columnState.mentionNotificationsSuppressed === false &&
          columnState.mentionUpdatePending === true &&
          pendingUpdateCount > 0 &&
          columnState.mentionRefreshPhase === "pending" &&
          JSON.stringify(columnState.visiblePostIds ?? []) ===
            JSON.stringify(stableVisiblePostIds) &&
          !messages.some((message) => message.includes(cacheOnlyMarker)) &&
          !messages.some((message) =>
            message.includes(additionalEarlyMarker)
          ) &&
          !messages.some((message) =>
            message.includes(additionalLateMarker)
          ),
        );
      }, { timeout: 30_000 })
      .toBe(true);

    const pendingCardState = await debugRequest<PostCardDebugState>(
      page,
      "getPostCardState",
      { columnId: mentionsColumn!.id, text: initialRealtimeMarker },
    );
    expect(pendingCardState.present).toBe(true);
    // Deck intentionally uses a closed shadow root. Get the visible scroll
    // surface from the test bridge, then send a genuine pointer wheel event.
    // A mounted virtual card's own vertical midpoint may be offscreen.
    const {
      left: cardLeft,
      right: cardRight,
      viewportTop,
      viewportBottom,
    } = pendingCardState;
    if (
      typeof cardLeft !== "number" || typeof cardRight !== "number" ||
      typeof viewportTop !== "number" || typeof viewportBottom !== "number"
    ) {
      throw new Error("Mention scroll bounds are unavailable for pointer wheel");
    }
    const rootBounds = await page.locator("#mattermost-deck-root").boundingBox();
    if (!rootBounds) throw new Error("Deck host bounds are unavailable for pointer wheel");
    const top = Math.max(viewportTop, rootBounds.y, 0);
    const bottom = Math.min(viewportBottom, rootBounds.y + rootBounds.height);
    const left = Math.max(cardLeft, rootBounds.x, 0);
    const right = Math.min(cardRight, rootBounds.x + rootBounds.width);
    expect(bottom - top, "visible mention scroller height").toBeGreaterThan(24);
    expect(right - left, "visible mention scroller width").toBeGreaterThan(24);
    await page.mouse.move(left + (right - left) / 3, (top + bottom) / 2);
    await page.mouse.wheel(0, 240);
    let pendingPresentationState: MentionPresentationState = {};
    await expect.poll(async () => {
      pendingPresentationState = await debugRequest<MentionPresentationState>(
        page,
        "getMentionPresentationState",
        { id: mentionsColumn!.id },
      );
      return Boolean(
        pendingPresentationState.newPostsButtonPresent &&
        (pendingPresentationState.viewportScrollTop ?? 0) > 24,
      );
    }, { timeout: 5_000 }).toBe(true);
    expect(pendingPresentationState.progressPresent).toBe(false);
    expect(pendingPresentationState.updateButtonPresent).toBe(true);
    expect(pendingPresentationState.updateCount).toBe(
      pendingUpdateCount,
    );
    expect(pendingPresentationState.newMentionCount).toBeGreaterThan(0);
    expect(pendingPresentationState.newMentionCount).toBeLessThanOrEqual(pendingUpdateCount);
    expect(pendingPresentationState.updateButtonText).toContain(
      String(pendingPresentationState.newMentionCount),
    );
    expect(pendingPresentationState.newPostsButtonPresent).toBe(true);
    expect(pendingPresentationState.newPostCount).toBe(0);
    expect(pendingPresentationState.skeletonCount).toBe(0);
    // The missing synthetic row is deliberately removed at reconciliation.
    // Remaining rows retain their order and size; only genuinely new rows stay
    // behind the update affordance. Removing a row may reposition its siblings.
    expectStablePixels(pendingPresentationState, earlyPresentationState, ["viewportTop"]);
    expect(pendingCardState).toMatchObject({ present: true, clickable: true, keyboardOpen: true });
    expect(pendingCardState.height).toBe(earlyCardState.height);

    const realtimePendingMarker =
      `pending-realtime-${timestamp}`;
    await expect.poll(
      () => page.evaluate(() => {
        const debugWindow = window as typeof window & {
          __deckWsStatuses?: string[];
        };
        return debugWindow.__deckWsStatuses?.includes("connected") ??
          false;
      }),
      { timeout: 30_000 },
    ).toBe(true);
    expect(
      await debugRequest<boolean>(
        page,
        "markMentionInteraction",
        { id: mentionsColumn!.id },
      ),
    ).toBe(true);
    // The badge is for posts at the latest edge, not older history arriving
    // over WebSocket. Keep this synthetic new post after the real fixture's
    // displayed posts and the channel read boundary even if its clock jumps.
    const readBoundary = await apiGet<{ last_viewed_at: number }>(
      memberWsToken, `/channels/${readRegressionChannelId}/members/${state.memberUser.id}`,
    );
    const realtimeFixtureAt = Math.max(
      initialRealtimePost.create_at,
      additionalEarlyPost.create_at,
      additionalLatePost.create_at,
      readBoundary.last_viewed_at,
      ...snapshot.posts.map((post: { create_at: number }) => post.create_at),
    ) + 1;
    expect(Number.isSafeInteger(realtimeFixtureAt)).toBe(true);
    const realtimePendingPost = await apiPost<{ id: string; create_at: number }>(
      adminToken,
      "/posts",
      {
        channel_id: readRegressionChannelId,
        message:
          `@${state.memberUser.username} ${realtimePendingMarker}`,
        create_at: realtimeFixtureAt,
      },
    );
    expect(realtimePendingPost.create_at).toBe(realtimeFixtureAt);
    await expect
      .poll(async () => {
        const columnState = await debugRequest<{
          visiblePostMessages?: string[];
          mentionPendingUpdateCount?: number;
          mentionUpdatePending?: boolean;
        } | null>(page, "getColumnState", {
          id: mentionsColumn!.id,
        });
        const messages = columnState?.visiblePostMessages ?? [];
        return Boolean(
          columnState?.mentionUpdatePending === true &&
          columnState.mentionPendingUpdateCount ===
            pendingUpdateCount &&
          messages.some((message) =>
            message.includes(realtimePendingMarker)
          ) &&
          !messages.some((message) => message.includes(cacheOnlyMarker)) &&
          !messages.some((message) =>
            message.includes(additionalEarlyMarker)
          ) &&
          !messages.some((message) =>
            message.includes(additionalLateMarker)
          ),
        );
      }, { timeout: 15_000 })
      .toBe(true);
    await expect.poll(async () => {
      const presentation = await debugRequest<MentionPresentationState>(
        page,
        "getMentionPresentationState",
        { id: mentionsColumn!.id },
      );
      return {
        updateButtonPresent: presentation.updateButtonPresent,
        updateCount: presentation.updateCount,
        newPostsButtonPresent: presentation.newPostsButtonPresent,
        newPostCountPositive: (presentation.newPostCount ?? 0) > 0,
        skeletonCount: presentation.skeletonCount,
      };
    }, { timeout: 30_000 }).toEqual({
      updateButtonPresent: true,
      updateCount: pendingUpdateCount,
      newPostsButtonPresent: true,
      newPostCountPositive: true,
      skeletonCount: 0,
    });
    await expect
      .poll(() => observedWsPostIds.has(realtimePendingPost.id), {
        timeout: 15_000,
      })
      .toBe(true);

    // Earlier assertions covered protection while a post was focused. The
    // upcoming native read can remove a focused card; deliberately move to
    // the Apply button so the test now exercises explicit keyboard apply.
    const focusPendingUpdates = () => sw.evaluate(async (href) => {
      const tab = (await chrome.tabs.query({})).find(tab => tab.url === href);
      if (tab?.id === undefined) return false;
      const [result] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          const host = document.getElementById("mattermost-deck-root");
          const root = host && chrome.dom.openOrClosedShadowRoot(host) as unknown as ShadowRoot;
          const button = root?.querySelector<HTMLButtonElement>(
            ".deck-column--mentions .deck-mention-updates-button",
          );
          if (!button || button.disabled) return false;
          button.focus({ preventScroll: true });
          return root?.activeElement === button;
        },
      });
      return result?.result === true;
    }, page.url());
    expect(await focusPendingUpdates()).toBe(true);

    await apiPost<unknown>(
      memberWsToken,
      "/channels/members/me/view",
      { channel_id: readRegressionChannelId },
    );
    await expect
      .poll(async () => {
        const columnState = await debugRequest<{
          mentionUpdatePending?: boolean;
          visiblePostMessages?: string[];
        } | null>(page, "getColumnState", {
          id: mentionsColumn!.id,
        });
        return Boolean(
          columnState?.mentionUpdatePending === true &&
          !(columnState.visiblePostMessages ?? []).some((message) =>
            message.includes(realtimePendingMarker)
          ),
        );
      }, { timeout: 15_000 })
      .toBe(true);

    const unrelatedMarker = `unrelated-${timestamp}`;
    const unrelatedPost = await apiPost<{ id: string }>(
      adminToken,
      "/posts",
      {
        channel_id: readRegressionChannelId,
        message: unrelatedMarker,
      },
    );
    await expect
      .poll(() => observedWsPostIds.has(unrelatedPost.id), {
        timeout: 15_000,
      })
      .toBe(true);
    await expect
      .poll(async () => {
        const columnState = await debugRequest<{
          mentionUpdatePending?: boolean;
          visiblePostMessages?: string[];
        } | null>(page, "getColumnState", {
          id: mentionsColumn!.id,
        });
        const messages = columnState?.visiblePostMessages ?? [];
        return Boolean(
          columnState?.mentionUpdatePending === true &&
          !messages.some((message) =>
            message.includes(realtimePendingMarker)
          ) &&
          !messages.some((message) =>
            message.includes(unrelatedMarker)
          ),
        );
      }, {
        timeout: 5_000,
        intervals: [100, 250, 500],
      })
      .toBe(true);
    expect(await focusPendingUpdates()).toBe(true);
    await page.keyboard.press("Enter");

    await expect
      .poll(async () => {
        const columnState = await debugRequest<{
          postStatus?: string;
          mentionCachePhase?: string;
          mentionLoadActive?: boolean;
          mentionNotificationsSuppressed?: boolean;
          mentionUpdatePending?: boolean;
          mentionRefreshPhase?: string;
          visiblePostMessages?: string[];
        } | null>(page, "getColumnState", { id: mentionsColumn!.id });
        const messages = columnState?.visiblePostMessages ?? [];
        return Boolean(
          columnState?.postStatus === "ready" &&
          columnState.mentionCachePhase === "ready" &&
          columnState.mentionLoadActive === false &&
          columnState.mentionNotificationsSuppressed === false &&
          columnState.mentionUpdatePending === false &&
          columnState.mentionRefreshPhase === "ready" &&
          !messages.some((message) =>
            message.includes(cacheOnlyMarker)
          ) &&
          messages.some((message) =>
            message.includes(additionalEarlyMarker)
          ) &&
          messages.some((message) =>
            message.includes(additionalLateMarker)
          ) &&
          !messages.some((message) =>
            message.includes(realtimePendingMarker)
          ) &&
          createdMentions.every((mention) =>
            messages.some((message) => message.includes(mention.marker))
          ),
        );
      }, { timeout: 30_000 })
      .toBe(true);
    const refreshedCardState = await debugRequest<{
      present?: boolean;
      clickable?: boolean;
    }>(page, "getPostCardState", {
      columnId: mentionsColumn!.id,
      text: additionalEarlyMarker,
    });
    expect(refreshedCardState).toMatchObject({
      present: true,
      clickable: true,
    });
    const appliedPresentationState =
      await debugRequest<MentionPresentationState>(
        page,
        "getMentionPresentationState",
        { id: mentionsColumn!.id },
      );
    expect(appliedPresentationState).toMatchObject({
      progressPresent: false,
      updateButtonPresent: false,
      newPostCount: 0,
      listFocused: true,
      skeletonCount: 0,
    });
    await page.screenshot({
      path: testInfo.outputPath("mentions-updates-applied.png"),
      fullPage: true,
    });
    await expect
      .poll(() => teamSearchTimings.length, { timeout: 30_000 })
      .toBeGreaterThanOrEqual(observedTotalTeams * 2);
    await expect
      .poll(async () => {
        const response = await requestMentionCache("get", mentionCacheKey) as {
          success?: boolean;
          snapshot?: { savedAt?: number; posts?: Array<{ message?: string }> };
        };
        const messages = response.snapshot?.posts?.map((post) => post.message ?? "") ?? [];
        return Boolean(
          response.success && response.snapshot &&
          (response.snapshot.savedAt ?? 0) > initialCacheSavedAt &&
          !messages.some((message) => message.includes(cacheOnlyMarker)) &&
          [
            ...createdMentions.map((mention) => mention.marker),
            additionalEarlyMarker,
            additionalLateMarker,
          ].every((marker) => messages.some((message) => message.includes(marker))),
        );
      }, { timeout: 10_000 })
      .toBe(true);

    const finalMemory = await collectBrowserMemorySnapshot(
      cdpSession,
      "reload-cache-revalidation-complete",
    );
    const heapGrowthAllowance = Math.max(
      64 * 1024 * 1024,
      initialMemory.heap.usedSize * 0.5,
    );
    const memoryRegressionResult = {
      initial: initialMemory,
      final: finalMemory,
      delta: {
        heapUsedSize:
          finalMemory.heap.usedSize - initialMemory.heap.usedSize,
        nodes: finalMemory.dom.nodes - initialMemory.dom.nodes,
        documents:
          finalMemory.dom.documents - initialMemory.dom.documents,
        jsEventListeners:
          finalMemory.dom.jsEventListeners -
          initialMemory.dom.jsEventListeners,
      },
      thresholds: {
        heapUsedSize:
          initialMemory.heap.usedSize + heapGrowthAllowance,
        heapGrowthAllowance,
        nodes: initialMemory.dom.nodes + 5_000,
        documents: initialMemory.dom.documents + 5,
        jsEventListeners:
          initialMemory.dom.jsEventListeners + 3_000,
      },
    };
    await testInfo.attach("mentions-fanout-memory.json", {
      body: Buffer.from(
        JSON.stringify(memoryRegressionResult, null, 2),
        "utf8",
      ),
      contentType: "application/json",
    });
    expect(
      finalMemory.heap.usedSize,
      "heap usage after cache revalidation",
    ).toBeLessThanOrEqual(
      memoryRegressionResult.thresholds.heapUsedSize,
    );
    expect(
      finalMemory.dom.nodes,
      "DOM nodes after cache revalidation",
    ).toBeLessThanOrEqual(memoryRegressionResult.thresholds.nodes);
    expect(
      finalMemory.dom.documents,
      "documents after cache revalidation",
    ).toBeLessThanOrEqual(memoryRegressionResult.thresholds.documents);
    expect(
      finalMemory.dom.jsEventListeners,
      "event listeners after cache revalidation",
    ).toBeLessThanOrEqual(
      memoryRegressionResult.thresholds.jsEventListeners,
    );
    await page.unroute(
      searchRoutePattern,
    );
    await page.unroute(channelPostsRoutePattern);
  } finally {
    releaseInitialLateRequests?.();
    releaseHeldSearchRequests?.();
    await cdpSession?.detach().catch(() => undefined);
    await context?.close();
    await fs.rm(userDataDir, { recursive: true, force: true });
    for (const teamId of createdTeamIds) {
      await apiDelete(adminToken, `/teams/${teamId}`);
    }
    for (const channelId of createdStandaloneChannelIds) {
      await apiDelete(adminToken, `/channels/${channelId}`);
    }
  }
});
