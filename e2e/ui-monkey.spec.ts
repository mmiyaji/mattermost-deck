import { waitForInstalledOptions } from "./extension-install";
import {
  chromium,
  expect,
  test,
  type BrowserContext,
  type CDPSession,
  type Page,
  type Worker,
  type TestInfo,
} from "@playwright/test";
import {
  ChaosCrawler,
  COMMON_IGNORE_PATTERNS,
  type ActionResult,
  type Driver,
  type PageResult,
} from "chaosbringer";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const baseUrl =
  process.env.MATTERMOST_BASE_URL ?? "http://127.0.0.1:8066";
const monkeyEnabled = process.env.MM_DECK_RUN_MONKEY === "1";
const stateFile =
  process.env.MM95_STATE_FILE ??
  path.resolve("e2e/mm95-state.json");
const extensionPath = path.resolve(
  process.env.MM_DECK_EXTENSION_PATH ?? "./dist",
);
const seedValue = Number.parseInt(
  process.env.MM_DECK_MONKEY_SEED ?? "20260729",
  10,
);
const monkeySeed = Number.isFinite(seedValue)
  ? Math.abs(seedValue)
  : 20260729;
const actionValue = Number.parseInt(
  process.env.MM_DECK_MONKEY_ACTIONS ?? "60",
  10,
);
const monkeyActionCount = Number.isFinite(actionValue)
  ? Math.min(Math.max(actionValue, 24), 240)
  : 60;
const headed = process.env.MM_DECK_MONKEY_HEADED === "1";
const layoutStorageKey = "mattermostDeck.layout.v1";
const maximumMentionBuffer = 500;
const mebibyte = 1024 * 1024;
const expectedHttpNoiseRules = [
  {
    name: "playbooks-channel-without-run",
    method: "GET",
    status: 404,
    path: /^\/plugins\/playbooks\/api\/v0\/runs\/channel\/[^/]+$/,
    maximum: 4,
  },
  {
    name: "unsupported-groups-endpoint",
    method: "GET",
    status: 501,
    path: /^\/api\/v4\/users\/[^/]+\/groups$/,
    maximum: 8,
  },
  {
    name: "playbooks-settings-unauthorized",
    method: "GET",
    status: 401,
    path: /^\/plugins\/playbooks\/api\/v0\/settings$/,
    maximum: 4,
  },
  {
    name: "cloud-products-unavailable",
    method: "GET",
    status: 400,
    path: /^\/api\/v4\/cloud\/products\/selfhosted$/,
    maximum: 4,
  },
  {
    name: "trial-license-forbidden",
    method: "GET",
    status: 403,
    path: /^\/api\/v4\/trial-license\/prev$/,
    maximum: 4,
  },
  {
    name: "apps-bindings-missing",
    method: "GET",
    status: 404,
    path: /^\/plugins\/com\.mattermost\.apps\/api\/v1\/bindings$/,
    maximum: 4,
  },
  {
    name: "nps-connected-server-error",
    method: "POST",
    status: 500,
    path: /^\/plugins\/com\.mattermost\.nps\/api\/v1\/connected$/,
    maximum: 4,
  },
] as const;

// Reproduced without Deck on 10.11.22. The AI URL is also reachable by
// Deck, so a matching HTTP response alone must never excuse a failure.
const nativeProbes = [
  { path: "/api/v4/custom_profile_attributes/fields", status: 401, maximum: 3,
    script: "/static/6612.83fe4db3ae96a3144a98.js" },
  { path: "/api/v4/custom_profile_attributes/fields", status: 403, maximum: 4,
    script: "/static/6612.83fe4db3ae96a3144a98.js" },
  { path: "/api/v4/users/username/ai", status: 404, maximum: 4,
    script: "/static/plugins/mattermost-ai/mattermost-ai_07aba8b0a16664cb_bundle.js" },
];

function trackNativeProbes(cdp: CDPSession, origin: string) {
  const requests = new Map<string, { url: string; script: string }>();
  const confirmed: { requestId: string; response: string; script: string }[] = [];
  cdp.on("Network.requestWillBeSent", ({ requestId, request, initiator }) => {
    requests.delete(requestId); // redirects reuse the ID
    if (request.method !== "GET" || initiator.type !== "script" ||
        !nativeProbes.some(probe => request.url === origin + probe.path)) return;
    const script = initiator.stack?.callFrames[0]?.url;
    if (!script) return;
    for (let stack = initiator.stack; stack; stack = stack.parent) {
      if (stack.callFrames.some(frame => !frame.url.startsWith(origin + "/static/"))) return;
    }
    requests.set(requestId, { url: request.url, script });
  });
  cdp.on("Network.loadingFailed", ({ requestId }) => requests.delete(requestId));
  cdp.on("Network.responseReceived", ({ requestId, response }) => {
    const request = requests.get(requestId);
    requests.delete(requestId);
    if (!request || request.url !== response.url) return;
    const probe = nativeProbes.find(rule => origin + rule.path === response.url &&
      rule.status === response.status && origin + rule.script === request.script);
    if (probe) confirmed.push({ requestId, response: `GET ${response.status} ${response.url}`, script: request.script });
  });
  return confirmed;
}

function verifyNativeProbes(
  origin: string,
  responses: string[],
  confirmed: ReturnType<typeof trackNativeProbes>,
) {
  // Compare multisets, not event order: Playwright and CDP have separate listeners.
  const failures = [...responses];
  for (const probe of nativeProbes) {
    const key = `GET ${probe.status} ${origin}${probe.path}`;
    const observed = responses.filter(response => response === key).length;
    const verified = confirmed.filter(entry => entry.response === key).length;
    if (observed !== verified || observed > probe.maximum) {
      if (observed < verified) failures.push(`CDP/Playwright count mismatch: ${key}`);
    } else if (observed) {
      for (let i = 0; i < observed; i++) failures.splice(failures.indexOf(key), 1);
    }
  }
  return failures;
}

test.describe.configure({ mode: "serial" });

interface E2EState {
  mattermostVersion?: string;
  team: {
    id: string;
    name: string;
  };
  adminUser: {
    username: string;
    password: string;
  };
  memberUser: {
    id: string;
    username: string;
    password: string;
  };
}

interface MattermostTeam {
  id: string;
  name: string;
}

interface MattermostChannel {
  id: string;
  name: string;
  team_id: string;
}

interface MattermostPost {
  id: string;
}

interface DeckColumnDebugState {
  postStatus?: string;
  visiblePostIds?: string[];
  mentionBufferedPostIds?: string[];
  mentionLoadActive?: boolean;
  mentionLoadCompletedTeams?: number;
  mentionLoadTotalTeams?: number;
  mentionPendingUpdateCount?: number;
  mentionUpdatePending?: boolean;
}

interface DeckState {
  stateStatus: string;
  wsStatus?: string;
  currentTeamId?: string;
  currentChannelId?: string;
  railWidth?: number;
  requestedRailWidth?: number;
  focusedColumnId?: string | null;
  threadLayoutMode?: string;
  drawerOpen?: boolean;
  effectiveDrawerOpen?: boolean;
  canResizeRail?: boolean;
  maximumInteractiveRailWidth?: number;
  hostLayout?: { mattermostWidth: number; centerWidth: number; rightSidebarWidth: number; baseChromeWidth?: number; minimumCenterWidth?: number };
  columns: Array<{
    id: string;
    type: string;
    teamId?: string;
    channelId?: string;
    query?: string;
    unreadOnly?: boolean;
  }>;
}

interface MentionPresentationState {
  progressPresent?: boolean;
  updateButtonPresent?: boolean;
  updateCount?: number;
  skeletonCount?: number;
  viewportScrollTop?: number | null;
}

interface MemorySample {
  label: string;
  step: number;
  capturedAt: string;
  heapUsedBytes: number;
  heapTotalBytes: number;
  nodes: number;
  documents: number;
  eventListeners: number;
  postRows: number;
  renderedPostRows: number;
}

interface MonkeyActionLog {
  step: number;
  name: string;
  startedAt: string;
  durationMs: number;
  operationDurationMs?: number;
  validationDurationMs?: number;
  success: boolean;
  detail?: unknown;
  error?: string;
}

interface LayoutHitSnapshot {
  rect: {
    left: number;
    right: number;
    top: number;
    bottom: number;
    width: number;
    height: number;
  };
  point: { x: number; y: number };
  hitTag: string | null;
  hitId: string | null;
  hitClass: string | null;
  hitsTarget: boolean;
  pointCoveredByDeck: boolean;
}

interface LayoutInteractionHitTests {
  composerCandidates: Array<{
    center: LayoutHitSnapshot | null;
    rightEdge: LayoutHitSnapshot | null;
  }>;
  composerButtons: Array<{
    disabled: boolean;
    id: string | null;
    ariaLabel: string | null;
    label: string;
    center: LayoutHitSnapshot | null;
    rightEdge: LayoutHitSnapshot | null;
  }>;
  post: LayoutHitSnapshot | null;
}

interface LayoutInteractionCheck {
  step: number;
  action: string;
  viewport: number;
  mattermostWidth: number;
  appContentWidth: number;
  centerLeft: number;
  centerRight: number;
  centerWidth: number;
  deckLeft: number;
  deckRight: number;
  deckWidth: number;
  boundaryGap: number;
  innerOverflow: number;
  interactionHitTests: LayoutInteractionHitTests;
  composerRightEdgePointerFocus: boolean;
  emojiButtonPointerClick: boolean;
  emojiPopupClosedAfterEscape: boolean | null;
  sendButtonCenterHitsTarget: boolean;
  sendButtonDisabled: boolean;
  sendButtonPresent: boolean;
}

interface CoreInvariantSnapshot {
  state: DeckState;
  mention: DeckColumnDebugState | null;
  presentation: MentionPresentationState | null;
  layout: {
    viewport: number;
    mattermostWidth: number;
    appContentWidth: number;
    centerLeft: number;
    centerRight: number;
    centerWidth: number;
    rhsWidth: number;
    rhsLeft: number;
    deck: number;
    overlap: number;
    innerOverflow: number;
    boundaryGap: number;
    deckLeft: number;
    deckRight: number;
    marker: string | null;
    rootCount: number;
  };
}

async function readState(): Promise<E2EState> {
  return JSON.parse(
    await fs.readFile(stateFile, "utf8"),
  ) as E2EState;
}

async function loginViaApi(
  username: string,
  password: string,
): Promise<string> {
  const response = await fetch(`${baseUrl}/api/v4/users/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      login_id: username,
      password,
    }),
  });
  if (!response.ok) {
    throw new Error(
      `Mattermost login failed with ${response.status}`,
    );
  }
  const token = response.headers.get("Token");
  if (!token) {
    throw new Error("Mattermost login did not return a token");
  }
  return token;
}

async function apiRequest<T>(
  token: string,
  method: string,
  pathname: string,
  body?: unknown,
): Promise<T> {
  const response = await fetch(`${baseUrl}/api/v4${pathname}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body === undefined
        ? {}
        : { "Content-Type": "application/json" }),
    },
    body:
      body === undefined
        ? undefined
        : JSON.stringify(body),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(
      `${method} ${pathname} failed with ${response.status}: ${detail}`,
    );
  }
  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

async function apiDelete(
  token: string,
  pathname: string,
): Promise<void> {
  await fetch(`${baseUrl}/api/v4${pathname}`, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  }).catch(() => undefined);
}

async function login(
  page: Page,
  username: string,
  password: string,
): Promise<void> {
  await page.goto(`${baseUrl}/landing#/login`, {
    waitUntil: "domcontentloaded",
  });
  const browserChoice = page.getByText("View in Browser");
  const loginId = page.locator('input[name="loginId"]');

  await Promise.race([
    browserChoice
      .waitFor({ state: "visible", timeout: 15_000 })
      .catch(() => undefined),
    loginId
      .waitFor({ state: "visible", timeout: 15_000 })
      .catch(() => undefined),
  ]);
  if (await browserChoice.isVisible().catch(() => false)) {
    await browserChoice.click();
  }

  await loginId.waitFor({
    state: "visible",
    timeout: 30_000,
  });
  await loginId.fill(username);
  await page
    .locator('input[name="password-input"]')
    .fill(password);
  await page
    .getByRole("button", { name: /log in/i })
    .click();
  await page.waitForURL(/channels|messages/, {
    timeout: 30_000,
  });
}

async function dismissMattermostOverlays(
  page: Page,
): Promise<void> {
  const noThanks = page.getByText(
    /No thanks, I.*figure it out myself/,
  );
  if (await noThanks.isVisible().catch(() => false)) {
    await noThanks.click({ force: true }).catch(() => undefined);
  }
  const dismissOnboardingOverlay = async () => {
    const overlays = page.locator(
      '[data-cy="onboarding-task-list-overlay"]:visible',
    );
    if ((await overlays.count()) > 0) {
      await overlays.last().click({
        position: { x: 10, y: 10 },
        timeout: 5_000,
      }).catch(async (error: unknown) => {
        if ((await overlays.count()) > 0) {
          throw error;
        }
      });
    }
    await expect(overlays).toHaveCount(0, {
      timeout: 5_000,
    });
  };
  await dismissOnboardingOverlay();
  for (const locator of [
    page.locator('[data-testid="close_tutorial_tip"]'),
    page.getByRole("button", { name: /got it/i }),
  ]) {
    if (await locator.isVisible().catch(() => false)) {
      await locator.click({ force: true });
    }
  }
  await dismissOnboardingOverlay();

  const deadline = Date.now() + 10_000;
  let lastKnownTitle = "";
  while (Date.now() < deadline) {
    const modalState = await page
      .locator("#confirmModal:visible")
      .evaluateAll((modals) => {
        if (modals.length === 0) {
          return {
            kind: "hidden" as const,
            title: "",
          };
        }
        const titles = modals.map((modal) =>
          (
            modal.querySelector(
              "#confirmModalLabel, #genericModalLabel",
            )?.textContent ?? ""
          ).trim()
        );
        const unexpectedTitle = titles.find(
          (title) =>
            title &&
            !/status is (?:set to )?["“]?offline["”]?/i.test(title),
        );
        if (unexpectedTitle) {
          return {
            kind: "unexpected" as const,
            title: unexpectedTitle,
          };
        }
        const modal = modals.at(-1);
        const title = titles.at(-1) ?? "";
        const cancelButton =
          modal?.querySelector<HTMLElement>(
            "#cancelModalButton",
          );
        if (!title || !cancelButton) {
          return {
            kind: "pending" as const,
            title,
          };
        }
        cancelButton.click();
        return {
          kind: "clicked" as const,
          title,
        };
      });
    if (modalState.kind === "hidden") {
      return;
    }
    if (modalState.kind === "unexpected") {
      throw new Error(
        `Unexpected Mattermost confirmation modal: ${modalState.title}`,
      );
    }
    if (modalState.title) {
      lastKnownTitle = modalState.title;
    }
    await page.waitForTimeout(50);
  }
  throw new Error(
    `Mattermost confirmation modal did not close: ${
      lastKnownTitle || "title unavailable"
    }`,
  );
}

async function debugRequest<T>(
  page: Page,
  action: string,
  payload?: Record<string, unknown>,
): Promise<T> {
  return await page.evaluate(
    ({ action, payload }) =>
      new Promise<T>((resolve, reject) => {
        const requestId =
          `deck-monkey-${Math.random().toString(36).slice(2)}`;
        const timeoutId = window.setTimeout(() => {
          window.removeEventListener(
            "mattermost-deck-debug-response",
            handleResponse as EventListener,
          );
          reject(
            new Error(
              `Mattermost Deck debug request timed out: ${action}`,
            ),
          );
        }, 3_000);
        const handleResponse = (event: Event) => {
          const customEvent = event as CustomEvent<{
            id?: string;
            result?: T;
          }>;
          if (customEvent.detail?.id !== requestId) {
            return;
          }
          window.clearTimeout(timeoutId);
          window.removeEventListener(
            "mattermost-deck-debug-response",
            handleResponse as EventListener,
          );
          resolve(customEvent.detail?.result as T);
        };
        window.addEventListener(
          "mattermost-deck-debug-response",
          handleResponse as EventListener,
        );
        window.dispatchEvent(
          new CustomEvent("mattermost-deck-debug-request", {
            detail: {
              id: requestId,
              action,
              payload,
            },
          }),
        );
      }),
    { action, payload },
  );
}

async function waitForDeckDebugBridge(
  page: Page,
): Promise<void> {
  await expect
    .poll(
      async () =>
        debugRequest<DeckState>(
          page,
          "getState",
        )
          .then(() => true)
          .catch(() => false),
      {
        timeout: 30_000,
        intervals: [100, 250, 500],
      },
    )
    .toBe(true);
}

async function closeRightSidebar(page: Page): Promise<boolean> {
  if ((await page.locator("#root.rhs-open").count()) === 0) {
    return false;
  }
  await page.keyboard.press("Control+.");
  await expect(page.locator("#root")).not.toHaveClass(
    /rhs-open/,
    { timeout: 15_000 },
  );
  return true;
}

async function clickMattermostHref(
  page: Page,
  href: string,
): Promise<void> {
  const link = page
    .locator(`a[href="${href}"]`)
    .filter({ visible: true })
    .first();
  await expect(link).toBeVisible({ timeout: 20_000 });
  await link
    .evaluate((element) =>
      (element as HTMLAnchorElement).click()
    );
}

async function navigateToChannel(
  page: Page,
  team: MattermostTeam,
  channel: MattermostChannel,
): Promise<void> {
  const channelPath = `/${team.name}/channels/${channel.name}`;
  if (new URL(page.url()).pathname !== channelPath) {
    if (
      !new URL(page.url()).pathname.startsWith(
        `/${team.name}/`,
      )
    ) {
      await clickMattermostHref(page, `/${team.name}`);
      await page.waitForURL(
        new RegExp(`/${team.name}/channels/`),
        { timeout: 20_000 },
      );
    }
    await clickMattermostHref(page, channelPath);
    await page.waitForURL(
      new RegExp(
        `/${team.name}/channels/${channel.name}$`,
      ),
      { timeout: 20_000 },
    );
  }
  await dismissMattermostOverlays(page);
  await expect
    .poll(
      async () => {
        const state =
          await debugRequest<DeckState>(
            page,
            "getState",
          );
        return {
          stateStatus: state.stateStatus,
          wsStatus: state.wsStatus,
          currentTeamId: state.currentTeamId,
          currentChannelId: state.currentChannelId,
        };
      },
      { timeout: 30_000 },
    )
    .toEqual({
      stateStatus: "ready",
      wsStatus: "connected",
      currentTeamId: team.id,
      currentChannelId: channel.id,
    });
}

async function openThread(
  page: Page,
  team: MattermostTeam,
  channel: MattermostChannel,
  rootPostId: string,
  replyPostId: string,
): Promise<void> {
  await page.setViewportSize({
    width: 1_800,
    height: 900,
  });
  await navigateToChannel(page, team, channel);
  await closeRightSidebar(page);
  const post = page.locator(`#post_${rootPostId}`);
  await expect(post).toBeVisible({ timeout: 20_000 });
  await post.hover();
  const replyButton = page.locator(
    `#CENTER_commentIcon_${rootPostId}`,
  );
  await expect(replyButton).toBeVisible({
    timeout: 10_000,
  });
  await replyButton.click();
  await expect(page.locator("#root")).toHaveClass(
    /rhs-open/,
    { timeout: 20_000 },
  );
  await expect(
    page.locator(`#rhsPost_${replyPostId}`),
  ).toBeVisible({ timeout: 20_000 });
}

async function openSearch(
  page: Page,
  query: string,
): Promise<void> {
  await page.setViewportSize({
    width: 1_800,
    height: 900,
  });
  await closeRightSidebar(page);
  const legacySearch = page.locator("#searchBox");
  const usesLegacySearch = await legacySearch
    .isVisible()
    .catch(() => false);
  if (!usesLegacySearch) {
    const searchLauncher = page.locator(
      "#searchFormContainer",
    );
    await expect(searchLauncher).toBeVisible({
      timeout: 10_000,
    });
    await searchLauncher.click();
  }
  const search = usesLegacySearch
    ? legacySearch
    : page.getByRole("searchbox", {
      name: /search messages/i,
    });
  await expect(search).toBeVisible({ timeout: 10_000 });
  await search.fill(query);
  await search.press("Enter");
  await expect(
    page.locator("#sidebar-right.is-open"),
  ).toBeVisible({ timeout: 20_000 });
}

async function dragDeckToWidth(page: Page, worker: Worker, targetWidth: number): Promise<void> {
  const inspect = () => worker.evaluate(async (url) => {
    const tab = (await chrome.tabs.query({})).find((candidate) => candidate.url === url);
    if (!tab?.id) return null;
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        const host = document.getElementById("mattermost-deck-root");
        const dom = chrome as typeof chrome & { dom: { openOrClosedShadowRoot(el: Element): ShadowRoot | null } };
        const root = host && dom.dom.openOrClosedShadowRoot(host);
        const handle = root?.querySelector<HTMLButtonElement>(".deck-resizer:not(:disabled)");
        if (!handle) return null;
        const rect = handle.getBoundingClientRect();
        const x = rect.left + rect.width / 2;
        const y = rect.top + rect.height / 2;
        const hit = root?.elementFromPoint(x, y);
        const width = Number(handle.getAttribute("aria-valuenow"));
        return hit && handle.contains(hit) && width > 0 ? { x, y, width } : null;
      },
    });
    return result.result ?? null;
  }, page.url());
  await expect.poll(inspect, { timeout: 5_000, message: "Deck resize handle is enabled and receives pointer input" }).not.toBeNull();
  const { x, y, width } = (await inspect())!;
  await page.mouse.move(x, y);
  await page.mouse.down();
  try {
    await page.mouse.move(x - (targetWidth - width), y, { steps: 6 });
  } finally {
    await page.mouse.up();
  }
}

async function collectMemory(
  cdp: CDPSession,
  label: string,
  step: number,
  page: Page,
): Promise<MemorySample> {
  await cdp.send("Runtime.discardConsoleEntries");
  await cdp.send("HeapProfiler.collectGarbage");
  const [heap, dom] = await Promise.all([
    cdp.send("Runtime.getHeapUsage") as Promise<{
      usedSize: number;
      totalSize: number;
    }>,
    cdp.send("Memory.getDOMCounters") as Promise<{
      documents: number;
      nodes: number;
      jsEventListeners: number;
    }>,
  ]);
  const rows = await debugRequest<{ postRows: number; renderedPostRows: number }>(page, "getPostWindowMetrics");
  return {
    label,
    step,
    capturedAt: new Date().toISOString(),
    heapUsedBytes: heap.usedSize,
    heapTotalBytes: heap.totalSize,
    nodes: dom.nodes,
    documents: dom.documents,
    eventListeners: dom.jsEventListeners,
    postRows: rows.postRows,
    renderedPostRows: rows.renderedPostRows,
  };
}

async function waitForCoreInvariants(
  page: Page,
  marker: string,
  initializeMarker: boolean,
): Promise<CoreInvariantSnapshot> {
  let snapshot: CoreInvariantSnapshot | null = null;
  await expect
    .poll(
      async () => {
        try {
          snapshot = await inspectCoreInvariants(
            page,
            marker,
            initializeMarker,
          );
          return "stable";
        } catch (error) {
          return error instanceof Error
            ? error.message
            : String(error);
        }
      },
      {
        timeout: 20_000,
        intervals: [200, 350, 500, 750],
      },
    )
    .toBe("stable");
  if (!snapshot) {
    throw new Error(
      "Core invariant snapshot was not collected",
    );
  }
  return snapshot;
}

async function inspectCoreInvariants(
  page: Page,
  marker: string,
  initializeMarker: boolean,
): Promise<CoreInvariantSnapshot> {
  const state = await debugRequest<DeckState>(
    page,
    "getState",
  );
  const mentionColumn = state.columns.find(
    (column) => column.type === "mentions",
  );
  const mention = mentionColumn
    ? await debugRequest<DeckColumnDebugState | null>(
        page,
        "getColumnState",
        { id: mentionColumn.id },
      )
    : null;
  const presentation = mentionColumn
    ? await debugRequest<MentionPresentationState | null>(
        page,
        "getMentionPresentationState",
        { id: mentionColumn.id },
      )
    : null;
  const layout = await page.evaluate(
    ({ marker, initializeMarker }) => {
      const mattermost =
        document.querySelector<HTMLElement>("#root");
      const appContent =
        document.querySelector<HTMLElement>(
          "#root .app__content",
        );
      const center =
        document.querySelector<HTMLElement>(
          "#root #channel_view, #root .center-channel",
        ) ?? appContent;
      const rhs =
        document.querySelector<HTMLElement>(
          "#sidebar-right.is-open",
        );
      const deck =
        document.querySelector<HTMLElement>(
          "#mattermost-deck-root",
        );
      if (
        !mattermost ||
        !appContent ||
        !center ||
        !deck
      ) {
        throw new Error(
          "Mattermost or Deck layout nodes are missing",
        );
      }
      if (initializeMarker) {
        deck.dataset.e2eMonkeyMarker = marker;
      }
      const mattermostRect =
        mattermost.getBoundingClientRect();
      const appContentRect =
        appContent.getBoundingClientRect();
      const centerRect = center.getBoundingClientRect();
      const rhsRect = rhs?.getBoundingClientRect() ?? null;
      const deckRect = deck.getBoundingClientRect();
      const rightmostMattermostEdge = Math.max(
        mattermostRect.right,
        appContentRect.right,
        centerRect.right,
        rhsRect?.right ?? 0,
      );
      return {
        viewport: window.innerWidth,
        mattermostWidth: Math.round(mattermostRect.width),
        appContentWidth: Math.round(appContentRect.width),
        centerLeft: Math.round(centerRect.left),
        centerRight: Math.round(centerRect.right),
        centerWidth: Math.round(centerRect.width),
        rhsWidth: Math.round(rhsRect?.width ?? 0),
        rhsLeft: Math.round(rhsRect?.left ?? 0),
        deck: Math.round(deckRect.width),
        overlap: Math.round(
          Math.max(
            0,
            mattermostRect.right - deckRect.left,
          ),
        ),
        innerOverflow: Math.round(
          Math.max(
            0,
            rightmostMattermostEdge -
              mattermostRect.right,
          ),
        ),
        boundaryGap: Math.round(
          deckRect.left - mattermostRect.right,
        ),
        deckLeft: Math.round(deckRect.left),
        deckRight: Math.round(deckRect.right),
        marker:
          deck.dataset.e2eMonkeyMarker ?? null,
        rootCount:
          document.querySelectorAll(
            "#mattermost-deck-root",
          ).length,
      };
    },
    { marker, initializeMarker },
  );

  expect(layout.rootCount).toBe(1);
  expect(layout.marker).toBe(marker);
  expect(layout.deck).toBeGreaterThanOrEqual(50);
  expect(layout.deckLeft).toBeGreaterThanOrEqual(-2);
  expect(layout.deckRight).toBeLessThanOrEqual(
    layout.viewport + 2,
  );
  expect(layout.overlap).toBeLessThanOrEqual(2);
  expect(Math.abs(layout.boundaryGap)).toBeLessThanOrEqual(
    2,
  );
  expect(state.stateStatus).toBe("ready");
  expect(state.wsStatus).toBe("connected");

  const columnIds = state.columns.map(
    (column) => column.id,
  );
  expect(new Set(columnIds).size).toBe(columnIds.length);
  expect(mentionColumn).toBeTruthy();
  expect(mention?.postStatus).not.toBe("error");
  expect(presentation?.skeletonCount ?? 0).toBe(0);

  for (const postIds of [
    mention?.visiblePostIds ?? [],
    mention?.mentionBufferedPostIds ?? [],
  ]) {
    expect(new Set(postIds).size).toBe(postIds.length);
    expect(postIds.length).toBeLessThanOrEqual(
      maximumMentionBuffer,
    );
  }

  const completed =
    mention?.mentionLoadCompletedTeams ?? 0;
  const total = mention?.mentionLoadTotalTeams ?? 0;
  expect(completed).toBeLessThanOrEqual(total);
  if (mention?.mentionUpdatePending) {
    expect(
      presentation?.updateButtonPresent,
    ).toBe(true);
    expect(presentation?.updateCount).toBe(
      mention.mentionPendingUpdateCount,
    );
  }

  return {
    state,
    mention,
    presentation,
    layout,
  };
}

async function capture(
  page: Page,
  testInfo: TestInfo,
  name: string,
): Promise<void> {
  const screenshotPath = testInfo.outputPath(name);
  await page.screenshot({
    path: screenshotPath,
    fullPage: false,
  });
  await testInfo.attach(name, {
    path: screenshotPath,
    contentType: "image/png",
  });
}

function actionResult(
  name: string,
  success: boolean,
  error?: string,
): ActionResult {
  return {
    type:
      name.includes("scroll") ||
      name.includes("viewport") ||
      name.includes("drag")
        ? "scroll"
        : name.includes("navigate")
          ? "navigate"
          : "click",
    target: name,
    success,
    error,
    timestamp: Date.now(),
  };
}

test(
  "seeded Mattermost Deck UI monkey remains stable",
  async ({}, testInfo) => {
    test.skip(
      !monkeyEnabled,
      "Run npm run test:monkey or set MM_DECK_RUN_MONKEY=1",
    );
    test.setTimeout(15 * 60_000);

    const state = await readState();
    const loadLayoutFile = process.env.MM_DECK_MONKEY_LOAD_LAYOUT;
    const extraColumns = loadLayoutFile
      ? (JSON.parse(await fs.readFile(loadLayoutFile, "utf8")).columns as Array<Record<string, unknown>>).map((column, index) => ({ ...column, id: `stress-${index}` }))
      : [];
    const adminToken = await loginViaApi(
      state.adminUser.username,
      state.adminUser.password,
    );
    const memberToken = await loginViaApi(
      state.memberUser.username,
      state.memberUser.password,
    );
    const timestamp = Date.now();
    const userDataDir = await fs.mkdtemp(
      path.join(os.tmpdir(), "mattermost-deck-ui-monkey-"),
    );
    let context: BrowserContext | null = null;
    let cdp: CDPSession | null = null;
    let createdTeamId: string | null = null;
    let createdChannelId: string | null = null;
    let chaosResult: PageResult | null = null;
    let page: Page | null = null;
    let markerInitialized = false;
    let crashed = false;
    let contextClosedUnexpectedly = false;
    const actionLogs: MonkeyActionLog[] = [];
    const memorySamples: MemorySample[] = [];
    const observedErrors: string[] = [];
    const origin = new URL(baseUrl).origin;
    let confirmedNativeProbes: ReturnType<typeof trackNativeProbes> = [];
    const responseFailures = () => verifyNativeProbes(origin, observedErrors, confirmedNativeProbes);
    const ignoredExpectedResponseFailures: string[] = [];
    const expectedHttpNoiseCounts = new Map(
      expectedHttpNoiseRules.map((rule) => [rule.name, 0]),
    );
    const expectedHttpNoiseViolations = () =>
      expectedHttpNoiseRules
        .filter(
          (rule) =>
            (expectedHttpNoiseCounts.get(rule.name) ?? 0) >
            rule.maximum,
        )
        .map(
          (rule) =>
            `${rule.name}: expected at most ${rule.maximum}, received ${expectedHttpNoiseCounts.get(rule.name) ?? 0}`,
        );
    const requestFailures: string[] = [];
    const ignoredRequestAborts: string[] = [];
    const runtimeFailures: string[] = [];
    const ignoredRuntimeFailures: string[] = [];
    const deckViewportRecoveries: Array<{
      action?: string;
      fromViewport: number;
      toViewport: number;
      threadLayoutMode?: string;
      effectiveDrawerOpen?: boolean;
      canResizeRail?: boolean;
    }> = [];
    const layoutWarnings: Array<{
      step: number;
      action: string;
      viewport: number;
      mattermostWidth: number;
      appContentWidth: number;
      centerLeft: number;
      centerRight: number;
      centerWidth: number;
      rhsLeft: number;
      rhsWidth: number;
      deckWidth: number;
      maximumInteractiveRailWidth: number | null;
      interactionHitTests: LayoutInteractionHitTests;
      innerOverflow: number;
      threadLayoutMode: string | null;
    }> = [];
    const layoutInteractionChecks: LayoutInteractionCheck[] = [];
    const layoutInteractionRecordOnly =
      process.env.UI_MONKEY_LAYOUT_RECORD_ONLY === "1";
    const actionFailures: string[] = [];
    const checkpointSteps = new Set([
      0,
      17,
      Math.floor(monkeyActionCount / 2),
      monkeyActionCount - 1,
    ]);
    const rootMarker =
      `ui-monkey-root-${monkeySeed}-${timestamp}`;
    const searchMarker =
      `ui-monkey-search-${timestamp}`;
    const temporaryQuery =
      `ui-monkey-temporary-${timestamp}`;

    try {
      const originalTeam: MattermostTeam = {
        id: state.team.id,
        name: state.team.name,
      };
      const monkeyTeam =
        await apiRequest<MattermostTeam>(
          adminToken,
          "POST",
          "/teams",
          {
            name: `monkey${timestamp}`,
            display_name: `Monkey ${timestamp}`,
            type: "O",
          },
        );
      createdTeamId = monkeyTeam.id;
      await apiRequest(
        adminToken,
        "POST",
        `/teams/${monkeyTeam.id}/members`,
        {
          team_id: monkeyTeam.id,
          user_id: state.memberUser.id,
        },
      );
      await expect
        .poll(
          async () =>
            (
              await apiRequest<MattermostTeam[]>(
                memberToken,
                "GET",
                "/users/me/teams",
              )
            ).some((team) => team.id === monkeyTeam.id),
          { timeout: 20_000 },
        )
        .toBe(true);

      const originalChannel =
        await apiRequest<MattermostChannel>(
          adminToken,
          "POST",
          "/channels",
          {
            team_id: originalTeam.id,
            name: `ui-monkey-${timestamp}`,
            display_name: `UI Monkey ${timestamp}`,
            type: "O",
          },
        );
      createdChannelId = originalChannel.id;
      await apiRequest(
        adminToken,
        "POST",
        `/channels/${originalChannel.id}/members`,
        {
          user_id: state.memberUser.id,
        },
      );
      const monkeyChannel =
        await apiRequest<MattermostChannel>(
          adminToken,
          "POST",
          "/channels",
          {
            team_id: monkeyTeam.id,
            name: `ui-monkey-alt-${timestamp}`,
            display_name: `UI Monkey Alt ${timestamp}`,
            type: "O",
          },
        );
      await apiRequest(
        adminToken,
        "POST",
        `/channels/${monkeyChannel.id}/members`,
        {
          user_id: state.memberUser.id,
        },
      );

      const rootPost =
        await apiRequest<MattermostPost>(
          adminToken,
          "POST",
          "/posts",
          {
            channel_id: originalChannel.id,
            message: `${searchMarker} thread root`,
          },
        );
      const replyPost =
        await apiRequest<MattermostPost>(
          adminToken,
          "POST",
          "/posts",
          {
            channel_id: originalChannel.id,
            root_id: rootPost.id,
            message: `${searchMarker} thread reply`,
          },
        );
      await Promise.all(
        Array.from({ length: 14 }, (_, index) =>
          apiRequest(
            adminToken,
            "POST",
            "/posts",
            {
              channel_id:
                index % 2 === 0
                  ? originalChannel.id
                  : monkeyChannel.id,
              message:
                `@${state.memberUser.username} ${searchMarker} mention ${index}`,
            },
          ),
        ),
      );
      for (const target of [
        {
          teamId: originalTeam.id,
          channelId: originalChannel.id,
        },
        {
          teamId: monkeyTeam.id,
          channelId: monkeyChannel.id,
        },
      ]) {
        await expect
          .poll(
            async () => {
              const members = await apiRequest<
                Array<{
                  channel_id: string;
                  mention_count?: number;
                  mention_count_root?: number;
                }>
              >(
                memberToken,
                "GET",
                `/users/me/teams/${target.teamId}/channels/members`,
              );
              const channelMember = members.find(
                (member) =>
                  member.channel_id === target.channelId,
              );
              return (
                (channelMember?.mention_count ?? 0) +
                (channelMember?.mention_count_root ?? 0)
              );
            },
            { timeout: 20_000 },
          )
          .toBeGreaterThan(0);
      }

      context =
        await chromium.launchPersistentContext(
          userDataDir,
          {
            channel: "chromium",
            headless: !headed,
            viewport: {
              width: 1_800,
              height: 900,
            },
            args: [
              `--disable-extensions-except=${extensionPath}`,
              `--load-extension=${extensionPath}`,
            ],
          },
        );
      let [serviceWorker] = context.serviceWorkers();
      serviceWorker ??=
        await context.waitForEvent("serviceworker", {
          timeout: 15_000,
        });
      const installedOptions = await waitForInstalledOptions(context, serviceWorker);
      await serviceWorker.evaluate(
        ({
          serverUrl,
          token,
          storageKey,
          teamId,
          channelId,
          extraColumns,
        }) =>
          new Promise<void>((resolve) => {
            chrome.storage.local.set(
              {
                "mattermostDeck.serverUrl.v1":
                  serverUrl,
                "mattermostDeck.wsPat.v1": token,
                "mattermostDeck.persistPat.v1":
                  "true",
                "mattermostDeck.pollingIntervalSeconds.v1":
                  "120",
                "mattermostDeck.drawerOpen.v1": 1,
                "mattermostDeck.postClickAction.v1": "ask",
                "mattermostDeck.preferredRailWidth.v1":
                  "620",
                "mattermostDeck.autoAdjustThreadLayout.v1":
                  "true",
                [storageKey]: [
                  {
                    id: "ui-monkey-mentions",
                    type: "mentions",
                  },
                  {
                    id: "ui-monkey-channel",
                    type: "channelWatch",
                    teamId,
                    channelId,
                  },
                  ...extraColumns,
                ],
              },
              () => resolve(),
            );
          }),
        {
          serverUrl: baseUrl,
          token: memberToken,
          storageKey: layoutStorageKey,
          teamId: originalTeam.id,
          channelId: originalChannel.id,
          extraColumns,
        },
      );
      page = await context.newPage();
      await installedOptions.close();
      cdp = await context.newCDPSession(page);
      if (state.mattermostVersion === "10.11.22") {
        confirmedNativeProbes = trackNativeProbes(cdp, origin);
        await cdp.send("Network.enable");
      }
      page.on("crash", () => {
        crashed = true;
      });
      page.on("pageerror", (error) => {
        const detail = error.stack ?? error.message;
        const isKnownPlaybooksAuthorizationNoise =
          /Not authorized/i.test(detail) &&
          /static\/plugins\/playbooks\//i.test(detail);
        const isKnownMattermostAiTeamNoise =
          /Unable to find an existing account matching your username for this team/i
            .test(detail) &&
          /static\/plugins\/mattermost-ai\//i.test(detail);
        if (
          isKnownPlaybooksAuthorizationNoise ||
          isKnownMattermostAiTeamNoise
        ) {
          ignoredRuntimeFailures.push(detail);
        } else {
          runtimeFailures.push(detail);
        }
      });
      context.on("close", () => {
        contextClosedUnexpectedly = true;
      });
      page.on("response", (response) => {
        if (!response.url().startsWith(baseUrl) &&
            !nativeProbes.some(probe => probe.path === new URL(response.url()).pathname)) {
          return;
        }
        const responsePath = new URL(response.url()).pathname;
        const matchingExpectedNoise =
          expectedHttpNoiseRules.find(
            (rule) =>
              response.request().method() === rule.method &&
              response.status() === rule.status &&
              rule.path.test(responsePath),
          );
        if (matchingExpectedNoise) {
          expectedHttpNoiseCounts.set(
            matchingExpectedNoise.name,
            (expectedHttpNoiseCounts.get(
              matchingExpectedNoise.name,
            ) ?? 0) + 1,
          );
          ignoredExpectedResponseFailures.push(
            `${response.request().method()} ${response.status()} ${response.url()}`,
          );
          return;
        }
        if (response.status() >= 400) {
          observedErrors.push(
            `${response.request().method()} ${response.status()} ${response.url()}`,
          );
        }
      });
      page.on("requestfailed", (request) => {
        if (!request.url().startsWith(baseUrl)) {
          return;
        }
        const errorText =
          request.failure()?.errorText ?? "Unknown error";
        const failure =
          `${request.url()} - ${errorText}`;
        if (/net::ERR_ABORTED/i.test(errorText)) {
          ignoredRequestAborts.push(failure);
          return;
        }
        requestFailures.push(failure);
      });
      await page.addInitScript(() => {
        window.localStorage.setItem(
          "mattermostDeck.debugLogs",
          "1",
        );
      });
      await login(
        page,
        state.memberUser.username,
        state.memberUser.password,
      );
      await page.goto(
        `${baseUrl}/${originalTeam.name}/channels/${originalChannel.name}`,
        { waitUntil: "domcontentloaded" },
      );
      await dismissMattermostOverlays(page);
      await expect(
        page.locator("#mattermost-deck-root"),
      ).toBeAttached({ timeout: 30_000 });
      await waitForDeckDebugBridge(page);
      await expect
        .poll(
          async () =>
            (
              await debugRequest<DeckState>(
                page!,
                "getState",
              )
            ).stateStatus,
          { timeout: 30_000 },
        )
        .toBe("ready");
      await expect
        .poll(
          async () =>
            (
              await debugRequest<DeckState>(
                page!,
                "getState",
              )
            ).wsStatus,
          { timeout: 30_000 },
        )
        .toBe("connected");
      await cdp.send("HeapProfiler.enable");

      const prelude = [
        "viewport-wide",
        "open-thread",
        "close-rhs",
        "open-search",
        "close-rhs",
        "drag-deck",
        "deck-open-post",
        "deck-toggle-star",
        "mention-scroll",
        "mention-refresh",
        "mention-pause-cycle",
        "mention-focus-cycle",
        "mention-scope",
        "mention-unread",
        "temporary-add",
        "temporary-move",
        "temporary-remove",
        "navigate-alternate",
        "navigate-original",
        "horizontal-scroll",
      ];
      const randomActions = [
        "navigate-original",
        "navigate-original",
        "navigate-alternate",
        "navigate-alternate",
        "viewport-random",
        "viewport-random",
        "viewport-random",
        "open-thread",
        "close-rhs",
        "open-search",
        "close-rhs",
        "drag-deck",
        "drag-deck",
        "horizontal-scroll",
        "deck-open-post",
        "deck-toggle-star",
        "mention-scroll",
        "deck-open-post",
        "deck-toggle-star",
        "mention-scroll",
        "mention-scope",
        "mention-unread",
        "mention-refresh",
        "mention-pause-cycle",
        "mention-focus-cycle",
        "apply-updates",
        "temporary-add",
        "temporary-move",
        "temporary-remove",
      ];

      const ensureDeckOpen = async (
        action?: string,
      ): Promise<DeckState> => {
        let current =
          await debugRequest<DeckState>(
            page!,
            "getState",
          );
        if (
          current.effectiveDrawerOpen &&
          current.canResizeRail
        ) {
          return current;
        }
        // The Deck intentionally collapses below its resize breakpoint. Only
        // widen when an action needs an open drawer and the current layout has
        // actually collapsed it.
        const viewportWidth =
          page!.viewportSize()?.width ?? 0;
        const isCollapsed =
          current.threadLayoutMode === "collapsed" ||
          !current.canResizeRail;
        // The native RHS can collapse Deck at exactly 1280px too. Restore
        // the known wide viewport before attempting controls inside the drawer.
        if (viewportWidth < 1_440 && isCollapsed) {
          await page!.setViewportSize({
            width: 1_440,
            height: 900,
          });
          deckViewportRecoveries.push({
            action,
            fromViewport: viewportWidth,
            toViewport: 1_440,
            threadLayoutMode:
              current.threadLayoutMode,
            effectiveDrawerOpen:
              current.effectiveDrawerOpen,
            canResizeRail: current.canResizeRail,
          });
        }
        await debugRequest(
          page!,
          "ensureDrawerOpen",
        );
        await expect
          .poll(
            async () => {
              current =
                await debugRequest<DeckState>(
                  page!,
                  "getState",
                );
              return {
                effectiveDrawerOpen:
                  current.effectiveDrawerOpen,
                canResizeRail:
                  current.canResizeRail,
              };
            },
            { timeout: 10_000 },
          )
          .toEqual({
            effectiveDrawerOpen: true,
            canResizeRail: true,
          });
        return current;
      };

      const deckControlPoint = async (postId: string, kind: "body" | "star" | "confirm", requireHit = true) => {
        return serviceWorker.evaluate(async ({ url, postId, kind, requireHit }) => {
          const tab = (await chrome.tabs.query({})).find((entry) => entry.url === url);
          if (!tab?.id) return null;
          const [result] = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            func: (postId, kind, requireHit) => {
              const host = document.getElementById("mattermost-deck-root");
              const dom = chrome as typeof chrome & { dom: { openOrClosedShadowRoot: (el: Element) => ShadowRoot | null } };
              const root = host && dom.dom.openOrClosedShadowRoot(host);
              const row = root?.querySelector('.deck-column--channel [data-deck-post-id="' + postId + '"]');
              const card = row?.querySelector(".deck-card--clickable");
              // Rich posts can use the visible disclosure DIV instead of a P.
              // The subsequent hit test still requires a real pointer target.
              const body = card?.querySelector(".deck-post-disclosure-body:not([aria-hidden]), :scope > p");
              const control = (kind === "confirm"
                ? root?.querySelector(".deck-post-open-dialog[open] .deck-post-open-actions button:last-child")
                : kind === "star" ? row?.querySelector(".deck-favorite-button") : body) as HTMLElement | undefined;
              if (!control || !root) return null;
              // The real click must hit the button. Checking the saved state
              // afterward must not depend on hover or scroll the pane again.
              if (!requireHit) return { x: 0, y: 0, pressed: control.getAttribute("aria-pressed") };
              if (control.matches(":disabled")) return null;
              if (kind !== "confirm") control.scrollIntoView({ block: "nearest", inline: "nearest" });
              const rect = control.getBoundingClientRect();
              const clip = control.closest(".deck-list-viewport")?.getBoundingClientRect();
              const hostRect = kind === "confirm" ? null : host!.getBoundingClientRect();
              const left = Math.max(rect.left, hostRect?.left ?? 0, clip?.left ?? 0, 0);
              const top = Math.max(rect.top, hostRect?.top ?? 0, clip?.top ?? 0, 0);
              const right = Math.min(rect.right, hostRect?.right ?? innerWidth, clip?.right ?? innerWidth, innerWidth);
              const bottom = Math.min(rect.bottom, hostRect?.bottom ?? innerHeight, clip?.bottom ?? innerHeight, innerHeight);
              if (right <= left || bottom <= top) return null;
              const x = (left + right) / 2;
              const y = (top + bottom) / 2;
              const hit = root.elementFromPoint(x, y);
              return hit && control.contains(hit)
                ? { x, y, pressed: control.getAttribute("aria-pressed") }
                : null;
            },
            args: [postId, kind, requireHit],
          });
          return result.result ?? null;
        }, { url: page!.url(), postId, kind, requireHit });
      };
      const waitForDeckControl = async (postId: string, kind: "body" | "star" | "confirm") => {
        await expect.poll(() => deckControlPoint(postId, kind), { timeout: 10_000 }).not.toBeNull();
        return (await deckControlPoint(postId, kind))!;
      };
      const closeSettingsIfPostIsCovered = async (postId: string) => {
        if (await deckControlPoint(postId, "body")) return;
        const trigger = await serviceWorker.evaluate(async url => {
          const tab = (await chrome.tabs.query({})).find(candidate => candidate.url === url);
          if (!tab?.id) return null;
          const [result] = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            func: () => {
              const host = document.getElementById("mattermost-deck-root");
              const root = host && chrome.dom.openOrClosedShadowRoot(host);
              const popover = root?.querySelector(".deck-pane-settings:popover-open");
              const button = popover?.closest(".deck-column")?.querySelector("[data-pane-settings-toggle]");
              if (!root || !button) return null;
              const rect = button.getBoundingClientRect();
              const x = rect.x + rect.width / 2;
              const y = rect.y + rect.height / 2;
              return button.contains(root.elementFromPoint(x, y)) ? { x, y } : null;
            },
          });
          return result.result ?? null;
        }, page!.url());
        // A person closes settings before clicking a post physically behind
        // the popover. Never dismiss it before resize actions: those must work.
        if (trigger) await page!.mouse.click(trigger.x, trigger.y);
      };

      const performNamedAction = async (
        actionName: string,
        randomValue: number,
      ): Promise<unknown> => {
        const currentState =
          await debugRequest<DeckState>(
            page!,
            "getState",
          );
        const mentionColumn =
          currentState.columns.find(
            (column) =>
              column.type === "mentions",
          );
        if (!mentionColumn) {
          throw new Error(
            "The mentions column disappeared",
          );
        }

        switch (actionName) {
          case "viewport-wide":
            await page!.setViewportSize({
              width: 2_200,
              height: 900,
            });
            return { width: 2_200 };
          case "viewport-random": {
            const widths = [
              1_024,
              1_280,
              1_440,
              1_800,
              2_200,
            ];
            const width =
              widths[
                Math.floor(
                  randomValue * widths.length,
                )
              ];
            await page!.setViewportSize({
              width,
              height: 900,
            });
            return { width };
          }
          case "navigate-original":
            await navigateToChannel(
              page!,
              originalTeam,
              originalChannel,
            );
            return {
              team: originalTeam.name,
              channel: originalChannel.name,
            };
          case "navigate-alternate":
            await navigateToChannel(
              page!,
              monkeyTeam,
              monkeyChannel,
            );
            return {
              team: monkeyTeam.name,
              channel: monkeyChannel.name,
            };
          case "open-thread":
            await openThread(
              page!,
              originalTeam,
              originalChannel,
              rootPost.id,
              replyPost.id,
            );
            return { rootPostId: rootPost.id };
          case "close-rhs":
            return {
              closed: await closeRightSidebar(
                page!,
              ),
            };
          case "open-search":
            await openSearch(page!, searchMarker);
            return { query: searchMarker };
          case "deck-open-post":
          case "deck-toggle-star": {
            await ensureDeckOpen(actionName);
            const postId = rootPost.id; // Replies may not be present in channel feeds when CRT is enabled.
            await closeSettingsIfPostIsCovered(postId);
            const body = await waitForDeckControl(postId, "body");
            const currentUrl = page!.url();
            if (actionName === "deck-toggle-star") {
              await page!.mouse.move(body.x, body.y);
              const star = await waitForDeckControl(postId, "star");
              await page!.mouse.click(star.x, star.y);
              await expect.poll(async () => (await deckControlPoint(postId, "star", false))?.pressed, {
                timeout: 15_000, message: "The favorite state changes after the real click is saved",
              }).toBe(
                star.pressed === "true" ? "false" : "true",
              );
              expect(page!.url()).toBe(currentUrl);
              return { postId, favorite: star.pressed !== "true" };
            }
            await page!.mouse.click(body.x, body.y);
            const confirm = await waitForDeckControl(postId, "confirm");
            const accepted = randomValue >= 0.25;
            if (accepted) {
              await page!.mouse.click(confirm.x, confirm.y);
              await expect.poll(() => new URL(page!.url()).pathname.endsWith("/" + postId)).toBe(true);
            } else {
              await page!.keyboard.press("Escape");
              expect(page!.url()).toBe(currentUrl);
            }
            await expect.poll(() => deckControlPoint(postId, "confirm")).toBeNull();
            return { postId, accepted };
          }
          case "drag-deck": {
            if (
              (page!.viewportSize()?.width ?? 0) <
              1_280
            ) {
              await page!.setViewportSize({
                width: 1_440,
                height: 900,
              });
            }
            await ensureDeckOpen(actionName);
            const targetWidth = 360 + Math.floor(randomValue * 440);
            await dragDeckToWidth(page!, serviceWorker, targetWidth);
            const getWidthState = () => debugRequest<DeckState>(page!, "getState");
            // Dragging can reveal a previously unknown native Mattermost
            // center minimum. Verify the intent and the settled host limit
            // independently so a dropped drag cannot pass as clamping.
            await expect.poll(async () => (await getWidthState()).requestedRailWidth,
              { timeout: 10_000, message: "Drag preserves the requested width" },
            ).toBe(targetWidth);
            await expect.poll(async () => {
              const state = await getWidthState();
              if (state.railWidth === undefined || state.maximumInteractiveRailWidth === undefined) return Infinity;
              return Math.abs(state.railWidth - Math.min(targetWidth, state.maximumInteractiveRailWidth));
            }, { timeout: 10_000, message: "Rendered width respects the settled Mattermost constraint" }).toBeLessThanOrEqual(12);
            const state = await getWidthState();
            return {
              targetWidth,
              actualWidth: state.railWidth,
              maximumWidth: state.maximumInteractiveRailWidth,
              hostLayout: state.hostLayout,
            };
          }
          case "horizontal-scroll": {
            const value =
              randomValue > 0.5 ? 10_000 : 0;
            return {
              value:
                await debugRequest<number>(
                  page!,
                  "setHorizontalScrollLeft",
                  { value },
                ),
            };
          }
          case "mention-scroll": {
            await ensureDeckOpen(actionName);
            const value =
              randomValue > 0.5 ? 10_000 : 0;
            return {
              value:
                await debugRequest<number>(
                  page!,
                  "setMentionScrollTop",
                  {
                    id: mentionColumn.id,
                    value,
                  },
                ),
            };
          }
          case "mention-scope": {
            const teamId =
              randomValue > 0.5
                ? originalTeam.id
                : monkeyTeam.id;
            await debugRequest(
              page!,
              "updateColumn",
              {
                id: mentionColumn.id,
                patch: { teamId },
              },
            );
            return { teamId };
          }
          case "mention-unread": {
            const unreadOnly =
              !Boolean(
                mentionColumn.unreadOnly,
              );
            await debugRequest(
              page!,
              "updateColumn",
              {
                id: mentionColumn.id,
                patch: { unreadOnly },
              },
            );
            return { unreadOnly };
          }
          case "mention-refresh":
          case "mention-pause-cycle":
          case "mention-focus-cycle": {
            await ensureDeckOpen(actionName);
            const control =
              actionName === "mention-refresh"
                ? "refresh"
                : actionName ===
                    "mention-pause-cycle"
                   ? "pause"
                   : "focus";

            const clickVisibleControl =
              async (): Promise<boolean> =>
                debugRequest<boolean>(
                  page!,
                  "clickMentionControl",
                  {
                    id: mentionColumn.id,
                    control,
                  },
                );
            await debugRequest(
              page!,
              "clickMentionControl",
              {
                id: mentionColumn.id,
                control: "expandControls",
              },
            );
            await page!.waitForTimeout(150);
            let clicked = await clickVisibleControl();
            for (
              let attempt = 0;
              !clicked &&
              attempt <
                (
                  actionName ===
                  "mention-refresh"
                    ? 4
                    : 20
                );
              attempt += 1
            ) {
              await page!.waitForTimeout(250);
              clicked = await clickVisibleControl();
            }
            if (!clicked) {
              if (
                actionName === "mention-refresh"
              ) {
                return {
                  control,
                  clicked: false,
                  skipped:
                    "refresh is disabled while mention loading is active",
                };
              }
              throw new Error(
                `Mention toolbar control is unavailable: ${control}`,
              );
            }
            if (
              actionName !== "mention-refresh" &&
              clicked
            ) {
              await page!.waitForTimeout(150);
              const restored = await clickVisibleControl();
              if (!restored) {
                throw new Error(
                  `Mention toolbar control did not restore: ${control}`,
                );
              }
            }
            return { control, clicked };
          }
          case "apply-updates":
            return {
              clicked:
                await debugRequest<boolean>(
                  page!,
                  "applyMentionUpdates",
                  { id: mentionColumn.id },
                ),
            };
          case "temporary-add": {
            const existing =
              currentState.columns.find(
                (column) =>
                  column.query === temporaryQuery,
              );
            if (!existing) {
              await debugRequest(
                page!,
                "addColumn",
                {
                  type: "search",
                  defaults: {
                    query: temporaryQuery,
                  },
                },
              );
            }
            return {
              existed: Boolean(existing),
            };
          }
          case "temporary-move": {
            const temporary =
              currentState.columns.find(
                (column) =>
                  column.query === temporaryQuery,
              );
            const beforeIndex = temporary
              ? currentState.columns.findIndex(
                  (column) =>
                    column.id === temporary.id,
                )
              : -1;
            if (temporary) {
              const direction =
                beforeIndex === 0 ? "right" : "left";
              await debugRequest(
                page!,
                "moveColumn",
                {
                  id: temporary.id,
                  direction,
                },
              );
              await expect
                .poll(
                  async () =>
                    (
                      await debugRequest<DeckState>(
                        page!,
                        "getState",
                      )
                    ).columns.findIndex(
                      (column) =>
                        column.id === temporary.id,
                    ),
                  { timeout: 5_000 },
                )
                .not.toBe(beforeIndex);
            }
            return {
              moved: Boolean(temporary),
              beforeIndex,
            };
          }
          case "temporary-remove": {
            const temporary =
              currentState.columns.find(
                (column) =>
                  column.query === temporaryQuery,
              );
            if (temporary) {
              await debugRequest(
                page!,
                "removeColumn",
                { id: temporary.id },
              );
            }
            return {
              removed: Boolean(temporary),
            };
          }
          default:
            throw new Error(
              `Unknown monkey action: ${actionName}`,
            );
        }
      };

      const canonicalizeDeck = async (): Promise<void> => {
        await page!.setViewportSize({
          width: 1_800,
          height: 900,
        });
        await navigateToChannel(
          page!,
          originalTeam,
          originalChannel,
        );
        await closeRightSidebar(page!);
        await debugRequest(
          page!,
          "clearColumnFocus",
        );

        let canonicalState =
          await debugRequest<DeckState>(
            page!,
            "getState",
          );
        for (const column of canonicalState.columns) {
          if (column.query === temporaryQuery) {
            await debugRequest(
              page!,
              "removeColumn",
              { id: column.id },
            );
          }
        }
        canonicalState =
          await debugRequest<DeckState>(
            page!,
            "getState",
          );
        const mentionColumn =
          canonicalState.columns.find(
            (column) =>
              column.type === "mentions",
          );
        if (!mentionColumn) {
          throw new Error(
            "The mentions column disappeared during canonicalization",
          );
        }
        await debugRequest(
          page!,
          "updateColumn",
          {
            id: mentionColumn.id,
            patch: {
              teamId: undefined,
              unreadOnly: false,
            },
          },
        );
        await debugRequest(
          page!,
          "clickMentionControl",
          {
            id: mentionColumn.id,
            control: "collapseControls",
          },
        );
        await dragDeckToWidth(page!, serviceWorker, 620);
        await debugRequest(
          page!,
          "setHorizontalScrollLeft",
          { value: 0 },
        );
        await debugRequest(
          page!,
          "setMentionScrollTop",
          {
            id: mentionColumn.id,
            value: 0,
          },
        );

        await expect
          .poll(
            async () => {
              const stableState =
                await debugRequest<DeckState>(
                  page!,
                  "getState",
                );
              const stableMentionColumn =
                stableState.columns.find(
                  (column) =>
                    column.type === "mentions",
                );
              const stableMention =
                stableMentionColumn
                  ? await debugRequest<DeckColumnDebugState | null>(
                      page!,
                      "getColumnState",
                      {
                        id: stableMentionColumn.id,
                      },
                    )
                  : null;
              const presentation =
                stableMentionColumn
                  ? await debugRequest<MentionPresentationState | null>(
                      page!,
                      "getMentionPresentationState",
                      {
                        id: stableMentionColumn.id,
                      },
                    )
                  : null;
              return {
                stateStatus:
                  stableState.stateStatus,
                wsStatus: stableState.wsStatus,
                currentTeamId:
                  stableState.currentTeamId,
                currentChannelId:
                  stableState.currentChannelId,
                focusedColumnId:
                  stableState.focusedColumnId ?? null,
                railWidth:
                  Math.round(
                    stableState.railWidth ?? 0,
                  ),
                temporaryColumnPresent:
                  stableState.columns.some(
                    (column) =>
                      column.query ===
                      temporaryQuery,
                  ),
                mentionTeamId:
                  stableMentionColumn?.teamId ??
                  null,
                mentionUnreadOnly:
                  stableMentionColumn?.unreadOnly ??
                  false,
                skeletonCount:
                  presentation?.skeletonCount ?? 0,
              };
            },
            {
              timeout: 120_000,
              intervals: [250, 500, 750],
            },
          )
          .toEqual({
            stateStatus: "ready",
            wsStatus: "connected",
            currentTeamId: originalTeam.id,
            currentChannelId:
              originalChannel.id,
            focusedColumnId: null,
            railWidth: 620,
            temporaryColumnPresent: false,
            mentionTeamId: null,
            mentionUnreadOnly: false,
            skeletonCount: 0,
          });

        let consecutiveIdleSamples = 0;
        await expect
          .poll(
            async () => {
              const idleState =
                await debugRequest<DeckState>(
                  page!,
                  "getState",
                );
              const idleMentionColumn =
                idleState.columns.find(
                  (column) =>
                    column.type === "mentions",
                );
              const idleMention =
                idleMentionColumn
                  ? await debugRequest<DeckColumnDebugState | null>(
                      page!,
                      "getColumnState",
                      {
                        id: idleMentionColumn.id,
                      },
                    )
                  : null;
              const idlePresentation =
                idleMentionColumn
                  ? await debugRequest<MentionPresentationState | null>(
                      page!,
                      "getMentionPresentationState",
                      {
                        id: idleMentionColumn.id,
                      },
                    )
                  : null;
              const isIdle =
                idleState.stateStatus === "ready" &&
                idleState.wsStatus === "connected" &&
                (
                  idlePresentation?.skeletonCount ??
                  0
                ) === 0;
              consecutiveIdleSamples = isIdle
                ? consecutiveIdleSamples + 1
                : 0;
              return consecutiveIdleSamples;
            },
            {
              timeout: 30_000,
              intervals: [300, 500, 750],
            },
          )
          .toBeGreaterThanOrEqual(3);
      };

      const driver: Driver = {
        name: "mattermost-deck-safe-monkey",
        async selectAction(step) {
          const actionName =
            step.stepIndex < prelude.length
              ? prelude[step.stepIndex]
              : randomActions[
                  Math.floor(
                    step.rng.next() *
                      randomActions.length,
                  )
                ];
          const randomValue = step.rng.next();
          return {
            kind: "custom",
            source: "mattermost-deck-safe-monkey",
            reasoning: actionName,
            perform: async () => {
              const startedAt = Date.now();
              const log: MonkeyActionLog = {
                step: step.stepIndex,
                name: actionName,
                startedAt:
                  new Date(startedAt).toISOString(),
                durationMs: 0,
                success: false,
              };
              try {
                log.detail =
                  await performNamedAction(
                    actionName,
                    randomValue,
                  );
                log.operationDurationMs = Date.now() - startedAt;
                if (
                  step.stepIndex ===
                  prelude.length - 1
                ) {
                  await canonicalizeDeck();
                }
                await page!.waitForTimeout(250);
                const invariantSnapshot =
                  await waitForCoreInvariants(
                  page!,
                  rootMarker,
                  !markerInitialized,
                );
                markerInitialized = true;
                const hasLayoutOverflow =
                  invariantSnapshot.layout
                    .innerOverflow > 2;
                const shouldCheckInteractionTargets =
                  step.stepIndex === 22 ||
                  step.stepIndex === 23;
                if (
                  hasLayoutOverflow ||
                  shouldCheckInteractionTargets
                ) {
                  const interactionHitTests =
                    await page!.evaluate(
                      ({ postId }) => {
                        const describeHit = (
                          element: Element | null,
                          testPoint?: { x: number; y: number },
                        ) => {
                          if (!element) {
                            return null;
                          }
                          const rect =
                            element.getBoundingClientRect();
                          const x = Math.round(
                            testPoint?.x ??
                              rect.left + rect.width / 2,
                          );
                          const y = Math.round(
                            testPoint?.y ??
                              rect.top + rect.height / 2,
                          );
                          const hit =
                            document.elementFromPoint(x, y);
                          const deck =
                            document.querySelector<HTMLElement>(
                              "#mattermost-deck-root",
                            );
                          const deckRect =
                            deck?.getBoundingClientRect();
                          return {
                            rect: {
                              left: Math.round(rect.left),
                              right: Math.round(rect.right),
                              top: Math.round(rect.top),
                              bottom: Math.round(rect.bottom),
                              width: Math.round(rect.width),
                              height: Math.round(rect.height),
                            },
                            point: { x, y },
                            hitTag:
                              hit?.tagName.toLowerCase() ?? null,
                            hitId:
                              hit instanceof HTMLElement
                                ? hit.id || null
                                : null,
                            hitClass:
                              hit instanceof HTMLElement &&
                              typeof hit.className === "string"
                                ? hit.className.slice(0, 100)
                                : null,
                            hitsTarget:
                              Boolean(
                                hit &&
                                (hit === element ||
                                  element.contains(hit)),
                              ),
                            pointCoveredByDeck:
                              Boolean(
                                deckRect &&
                                x >= deckRect.left &&
                                x <= deckRect.right &&
                                y >= deckRect.top &&
                                y <= deckRect.bottom,
                              ),
                          };
                        };
                        const editors = Array.from(
                          document.querySelectorAll<HTMLElement>(
                            '#root textarea, #root input, #root [contenteditable], #root [role="textbox"]',
                          ),
                        ).filter((element) => {
                          const rect =
                            element.getBoundingClientRect();
                          return rect.width > 0 && rect.height > 0;
                        });
                        const post = document.querySelector(
                          `#post_${postId}`,
                        );
                        return {
                          composerCandidates: editors
                            .filter((element) =>
                              element.closest(
                                "#channel_view, .center-channel",
                              ),
                            )
                            .map((element) => {
                              const rect =
                                element.getBoundingClientRect();
                              return {
                                center: describeHit(element),
                                rightEdge: describeHit(
                                  element,
                                  {
                                    x: rect.right - 8,
                                    y: rect.top + rect.height / 2,
                                  },
                                ),
                              };
                            }),
                          composerButtons: Array.from(
                            document.querySelectorAll<HTMLElement>(
                              '#channel_view button, .center-channel button',
                            ),
                          )
                            .filter((element) => {
                              const rect =
                                element.getBoundingClientRect();
                              return rect.width > 0 &&
                                rect.height > 0 &&
                                Boolean(
                                  element.closest(
                                    ".post-create__container, #post-create, .post-create",
                                  ),
                                );
                            })
                            .map((element) => {
                              const rect =
                                element.getBoundingClientRect();
                              return {
                                id: element.id || null,
                                disabled: (element as HTMLButtonElement).disabled === true,
                                ariaLabel:
                                  element.getAttribute("aria-label"),
                                label: (
                                  element.innerText ||
                                  element.textContent ||
                                  ""
                                ).trim().replace(/\s+/g, " "),
                                center: describeHit(element),
                                rightEdge: describeHit(
                                  element,
                                  {
                                    x: rect.right - 4,
                                    y: rect.top + rect.height / 2,
                                  },
                                ),
                              };
                            }),
                          post: describeHit(post),
                        };
                      },
                      { postId: rootPost.id },
                    );
                  if (shouldCheckInteractionTargets) {
                    const composerRightEdge =
                      interactionHitTests
                        .composerCandidates[0]?.rightEdge;
                    let composerRightEdgePointerFocus =
                      false;
                    if (composerRightEdge) {
                      await page!.mouse.click(
                        composerRightEdge.point.x,
                        composerRightEdge.point.y,
                      );
                      composerRightEdgePointerFocus =
                        await page!.evaluate(() => {
                          const editor = Array.from(
                            document.querySelectorAll<HTMLElement>(
                              '#root textarea, #root input, #root [contenteditable], #root [role="textbox"]',
                            ),
                          ).find((element) =>
                            Boolean(
                              element.closest(
                                "#channel_view, .center-channel",
                              ),
                            ),
                          );
                          return Boolean(
                            editor &&
                              (document.activeElement === editor ||
                                editor.contains(
                                  document.activeElement,
                                )),
                          );
                        });
                    }

                    const emojiButton =
                      interactionHitTests.composerButtons.find(
                        (button) =>
                          button.id === "emojiPickerButton",
                      );
                    let emojiButtonPointerClick = false;
                    let emojiPopupClosedAfterEscape:
                      boolean | null = null;
                    if (emojiButton?.center) {
                      const emojiPopupCountBefore =
                        await page!.evaluate(() => {
                          const isVisible = (element: Element) => {
                            const rect =
                              element.getBoundingClientRect();
                            const style = getComputedStyle(element);
                            return rect.width > 0 &&
                              rect.height > 0 &&
                              style.visibility !== "hidden" &&
                              style.display !== "none";
                          };
                          return Array.from(
                            document.querySelectorAll(
                              '[role="dialog"], [role="listbox"], [role="menu"], [class*="emoji-picker"], [class*="emojiPicker"], [id*="emojiPicker"]',
                            ),
                          ).filter(
                            (element) =>
                              element.id !== "emojiPickerButton" &&
                              isVisible(element),
                          ).length;
                        });
                      await page!.evaluate(() => {
                        const button = document.getElementById(
                          "emojiPickerButton",
                        );
                        if (!button) return;
                        button.dataset.uiMonkeyClickCount = "0";
                        const listener = () => {
                          button.dataset.uiMonkeyClickCount =
                            String(
                              Number(
                                button.dataset
                                  .uiMonkeyClickCount ?? "0",
                              ) + 1,
                            );
                        };
                        Reflect.set(
                          button,
                          "__uiMonkeyClickListener",
                          listener,
                        );
                        button.addEventListener(
                          "click",
                          listener,
                        );
                      });
                      try {
                        await page!.mouse.click(
                          emojiButton.center.point.x,
                          emojiButton.center.point.y,
                        );
                        const afterClick =
                          await page!.evaluate(() => {
                            const button = document.getElementById(
                              "emojiPickerButton",
                            );
                            const controls =
                              button?.getAttribute("aria-controls");
                            const controlled = controls
                              ? document.getElementById(controls)
                              : null;
                            return {
                              reached:
                                button?.dataset
                                  .uiMonkeyClickCount === "1",
                              ariaExpanded:
                                button?.getAttribute("aria-expanded") ??
                                null,
                              controlledPopupVisible: Boolean(
                                controlled &&
                                  controlled.getBoundingClientRect()
                                    .width > 0 &&
                                  controlled.getBoundingClientRect()
                                    .height > 0 &&
                                  getComputedStyle(controlled)
                                    .visibility !== "hidden" &&
                                  getComputedStyle(controlled)
                                    .display !== "none",
                              ),
                              visibleEmojiPopupCount: Array.from(
                                document.querySelectorAll(
                                  '[role="dialog"], [role="listbox"], [role="menu"], [class*="emoji-picker"], [class*="emojiPicker"], [id*="emojiPicker"]',
                                ),
                              ).filter((element) => {
                                const rect =
                                  element.getBoundingClientRect();
                                const style =
                                  getComputedStyle(element);
                                return element.id !==
                                    "emojiPickerButton" &&
                                  rect.width > 0 &&
                                  rect.height > 0 &&
                                  style.visibility !== "hidden" &&
                                  style.display !== "none";
                              }).length,
                            };
                          });
                        emojiButtonPointerClick =
                          afterClick.reached;
                        await page!.keyboard
                          .press("Escape")
                          .catch(() => undefined);
                        await page!.waitForTimeout(100);
                        const afterEscape = await page!.evaluate(
                          () => {
                            const button = document.getElementById(
                              "emojiPickerButton",
                            );
                            const controls =
                              button?.getAttribute("aria-controls");
                            const controlled = controls
                              ? document.getElementById(controls)
                              : null;
                            return {
                              ariaExpanded:
                                button?.getAttribute("aria-expanded") ??
                                null,
                              controlledPopupVisible: Boolean(
                                controlled &&
                                  controlled.getBoundingClientRect()
                                    .width > 0 &&
                                  controlled.getBoundingClientRect()
                                    .height > 0 &&
                                  getComputedStyle(controlled)
                                    .visibility !== "hidden" &&
                                  getComputedStyle(controlled)
                                    .display !== "none",
                              ),
                              visibleEmojiPopupCount: Array.from(
                                document.querySelectorAll(
                                  '[role="dialog"], [role="listbox"], [role="menu"], [class*="emoji-picker"], [class*="emojiPicker"], [id*="emojiPicker"]',
                                ),
                              ).filter((element) => {
                                const rect =
                                  element.getBoundingClientRect();
                                const style =
                                  getComputedStyle(element);
                                return element.id !==
                                    "emojiPickerButton" &&
                                  rect.width > 0 &&
                                  rect.height > 0 &&
                                  style.visibility !== "hidden" &&
                                  style.display !== "none";
                              }).length,
                            };
                          },
                        );
                        if (
                          afterClick.ariaExpanded === "true"
                        ) {
                          emojiPopupClosedAfterEscape =
                            afterEscape.ariaExpanded === "false";
                        } else if (
                          afterClick.controlledPopupVisible
                        ) {
                          emojiPopupClosedAfterEscape =
                            !afterEscape.controlledPopupVisible;
                        } else if (
                          afterClick.visibleEmojiPopupCount >
                          emojiPopupCountBefore
                        ) {
                          emojiPopupClosedAfterEscape =
                            afterEscape.visibleEmojiPopupCount <=
                            emojiPopupCountBefore;
                        }
                      } finally {
                        await page!.evaluate(() => {
                          const button = document.getElementById(
                            "emojiPickerButton",
                          );
                          const listener = Reflect.get(
                            button ?? {},
                            "__uiMonkeyClickListener",
                          );
                          if (
                            button &&
                            typeof listener === "function"
                          ) {
                            button.removeEventListener(
                              "click",
                              listener as EventListener,
                            );
                          }
                          button?.removeAttribute(
                            "data-ui-monkey-click-count",
                          );
                          if (button) {
                            Reflect.deleteProperty(
                              button,
                              "__uiMonkeyClickListener",
                            );
                          }
                        });
                      }
                    }
                    const sendButton =
                      interactionHitTests.composerButtons.find(
                        (button) =>
                          /^(Send Now|Send a message|メッセージを送信|今すぐ送信)/i.test(
                            button.label || button.ariaLabel || "",
                          ),
                      );
                    const sendButtonCenterHitsTarget =
                      Boolean(
                        sendButton?.center?.hitsTarget &&
                          !sendButton.center.pointCoveredByDeck,
                      );
                    const interactionCheck: LayoutInteractionCheck = {
                      step: step.stepIndex,
                      action: actionName,
                      viewport:
                        invariantSnapshot.layout.viewport,
                      mattermostWidth:
                        invariantSnapshot.layout.mattermostWidth,
                      appContentWidth:
                        invariantSnapshot.layout.appContentWidth,
                      centerLeft:
                        invariantSnapshot.layout.centerLeft,
                      centerRight:
                        invariantSnapshot.layout.centerRight,
                      centerWidth:
                        invariantSnapshot.layout.centerWidth,
                      deckLeft:
                        invariantSnapshot.layout.deckLeft,
                      deckRight:
                        invariantSnapshot.layout.deckRight,
                      deckWidth:
                        invariantSnapshot.layout.deck,
                      boundaryGap:
                        invariantSnapshot.layout.boundaryGap,
                      innerOverflow:
                        invariantSnapshot.layout.innerOverflow,
                      interactionHitTests,
                      composerRightEdgePointerFocus,
                      emojiButtonPointerClick,
                      emojiPopupClosedAfterEscape,
                      sendButtonCenterHitsTarget,
                      sendButtonDisabled: sendButton?.disabled ?? false,
                      sendButtonPresent: Boolean(sendButton),
                    };
                    layoutInteractionChecks.push(
                      interactionCheck,
                    );
                  }
                  if (hasLayoutOverflow) {
                    layoutWarnings.push({
                      step: step.stepIndex,
                      action: actionName,
                      viewport:
                        invariantSnapshot.layout.viewport,
                      mattermostWidth:
                        invariantSnapshot.layout.mattermostWidth,
                      appContentWidth:
                        invariantSnapshot.layout.appContentWidth,
                      centerLeft:
                        invariantSnapshot.layout.centerLeft,
                      centerRight:
                        invariantSnapshot.layout.centerRight,
                      centerWidth:
                        invariantSnapshot.layout.centerWidth,
                      rhsLeft:
                        invariantSnapshot.layout.rhsLeft,
                      rhsWidth:
                        invariantSnapshot.layout.rhsWidth,
                      deckWidth: invariantSnapshot.layout.deck,
                      maximumInteractiveRailWidth:
                        invariantSnapshot.state
                          .maximumInteractiveRailWidth ?? null,
                      interactionHitTests,
                      innerOverflow:
                        invariantSnapshot.layout.innerOverflow,
                      threadLayoutMode:
                        invariantSnapshot.state
                          .threadLayoutMode ?? null,
                    });
                  }
                  await capture(
                    page!,
                    testInfo,
                    `ui-monkey-layout-${
                      hasLayoutOverflow ? "warning" : "check"
                    }-${String(step.stepIndex).padStart(3, "0")}.png`,
                  );
                  if (
                    shouldCheckInteractionTargets &&
                    !layoutInteractionRecordOnly
                  ) {
                    const check =
                      layoutInteractionChecks[
                        layoutInteractionChecks.length - 1
                      ];
                    expect(
                      check.composerRightEdgePointerFocus,
                      `Composer right-edge click did not focus the editor at step ${step.stepIndex}`,
                    ).toBe(true);
                    expect(
                      check.emojiButtonPointerClick,
                      `Emoji button did not receive a real pointer click at step ${step.stepIndex}`,
                    ).toBe(true);
                    if (
                      check.emojiPopupClosedAfterEscape !== null
                    ) {
                      expect(
                        check.emojiPopupClosedAfterEscape,
                        `Emoji picker did not close after Escape at step ${step.stepIndex}`,
                      ).toBe(true);
                    }
                    expect(check.sendButtonPresent, "Mattermost send button must be present").toBe(true);
                    if (!check.sendButtonDisabled) expect(
                        check.sendButtonCenterHitsTarget,
                        `Enabled send button center was not hit-testable outside Deck at step ${step.stepIndex}`,
                      ).toBe(true);
                  }
                }
                if (
                  checkpointSteps.has(
                    step.stepIndex,
                  )
                ) {
                  await capture(
                    page!,
                    testInfo,
                    `ui-monkey-${String(
                      step.stepIndex,
                    ).padStart(3, "0")}.png`,
                  );
                }
                if (
                  step.stepIndex ===
                    prelude.length - 1 ||
                  (
                    step.stepIndex >
                      prelude.length - 1 &&
                    step.stepIndex % 20 === 0
                  )
                ) {
                  memorySamples.push(
                    await collectMemory(
                      cdp!,
                      `step-${step.stepIndex}`,
                      step.stepIndex,
                      page!,
                    ),
                  );
                }
                log.success = true;
                return actionResult(
                  actionName,
                  true,
                );
              } catch (error) {
                const message =
                  error instanceof Error
                    ? error.stack ??
                      error.message
                    : String(error);
                log.error = message;
                actionFailures.push(
                  `${step.stepIndex}:${actionName}: ${message}`,
                );
                await capture(
                  page!,
                  testInfo,
                  `ui-monkey-failure-${String(
                    step.stepIndex,
                  ).padStart(3, "0")}.png`,
                ).catch(() => undefined);
                return actionResult(
                  actionName,
                  false,
                  message,
                );
              } finally {
                log.durationMs =
                  Date.now() - startedAt;
                log.validationDurationMs = log.operationDurationMs === undefined ? undefined : log.durationMs - log.operationDurationMs;
                actionLogs.push(log);
                await fs.writeFile(testInfo.outputPath("ui-monkey-actions.json"), JSON.stringify({ seed: monkeySeed, actions: actionLogs }, null, 2));
                console.log(`monkey step ${log.step} ${log.name}: operation=${log.operationDurationMs ?? "failed"}ms total=${log.durationMs}ms success=${log.success}`);
              }
            },
          };
        },
      };

      const escapedBaseUrl = baseUrl.replace(
        /[.*+?^${}()|[\]\\]/g,
        "\\$&",
      );
      const crawler = new ChaosCrawler(
        {
          baseUrl:
            `${baseUrl}/${originalTeam.name}/channels/${originalChannel.name}`,
          seed: monkeySeed,
          maxPages: 1,
          maxActionsPerPage:
            monkeyActionCount,
          timeout: 60_000,
          blockExternalNavigation: true,
          enableRecovery: false,
          driver,
          ignoreErrorPatterns: [
            ...COMMON_IGNORE_PATTERNS,
            "ResizeObserver loop",
            "pdat\\.matterlytics\\.com",
            // Chromium's console message for a failed resource omits the
            // resource URL, so ChaosCrawler cannot match these by endpoint.
            // The response/request listeners above still validate the exact
            // method, status, path, and bounded count before the test passes.
            "Failed to load resource: the server responded with a status of (?:400|401|403|404|500|501)",
            // Navigation deliberately aborts in-flight Mattermost requests.
            // Non-abort request failures remain fatal in requestFailures.
            "net::ERR_ABORTED",
            `${escapedBaseUrl}/api/v4/users/[^/]+/groups`,
            `${escapedBaseUrl}/api/v4/cloud/products/selfhosted`,
            `${escapedBaseUrl}/api/v4/trial-license/prev`,
            `${escapedBaseUrl}/plugins/playbooks/api/v0/settings`,
            `${escapedBaseUrl}/plugins/com\\.mattermost\\.apps/api/v1/bindings`,
            `${escapedBaseUrl}/static/plugins/playbooks/`,
            `${escapedBaseUrl}/static/plugins/mattermost-ai/`,
            "Unable to find an existing account matching your username for this team",
          ],
          spaPatterns: [
            `${escapedBaseUrl}/[^/?#]+/(?:channels|messages)/[^/?#]+(?:[?#].*)?$`,
          ],
          invariants: [
            {
              name: "deck-ready-before-actions",
              when: "afterLoad",
              check: async () => {
                await page!.locator("#mattermost-deck-root").waitFor({ state: "attached", timeout: 30_000 });
                await waitForDeckDebugBridge(page!);
                // The crawler navigates again after setup. The bridge can be ready
                // before the persisted pane layout has finished loading.
                await expect.poll(async () => {
                  const state = await debugRequest<DeckState>(page!, "getState");
                  return state.stateStatus === "ready" && state.columns.some((column) => column.id === "ui-monkey-mentions");
                }, { timeout: 30_000 }).toBe(true);
                return true;
              },
            },
            {
              name: "monkey-actions-succeed",
              when: "afterActions",
              check: () =>
                actionFailures.length === 0 ||
                actionFailures
                  .slice(0, 5)
                  .join("\n"),
            },
            {
              name: "mattermost-api-has-no-unexpected-http-errors",
              when: "afterActions",
              check: () =>
                responseFailures().length === 0 ||
                responseFailures()
                  .slice(0, 5)
                  .join("\n"),
            },
            {
              name: "known-mattermost-http-noise-stays-bounded",
              when: "afterActions",
              check: () =>
                expectedHttpNoiseViolations().length === 0 ||
                expectedHttpNoiseViolations().join("\n"),
            },
            {
              name: "mattermost-network-requests-succeed",
              when: "afterActions",
              check: () =>
                requestFailures.length === 0 ||
                requestFailures
                  .slice(0, 5)
                  .join("\n"),
            },
            {
              name: "browser-runtime-has-no-errors",
              when: "afterActions",
              check: () =>
                runtimeFailures.length === 0 ||
                runtimeFailures
                  .slice(0, 5)
                  .join("\n"),
            },
          ],
        },
        {
          onAction: (action) => {
            if (!action.success && action.error) {
              actionFailures.push(
                `chaosbringer:${action.target}: ${action.error}`,
              );
            }
          },
        },
      );

      // Mattermost and Deck poll continuously under load. Network-idle would
      // time out before any action; the driver's invariants check app readiness.
      const crawlerPage = new Proxy(page, {
        get(target, property) {
          if (property === "goto") return (url: string, options?: Parameters<Page["goto"]>[1]) => target.goto(url, { ...options, waitUntil: "domcontentloaded" });
          const value = Reflect.get(target, property);
          return typeof value === "function" ? value.bind(target) : value;
        },
      });
      chaosResult = await crawler.testPage(
        crawlerPage,
        `${baseUrl}/${originalTeam.name}/channels/${originalChannel.name}`,
      );
      await fs.writeFile(testInfo.outputPath("ui-monkey-crawler.json"), JSON.stringify(chaosResult, null, 2));
      console.log(`monkey crawler: status=${chaosResult.status} actions=${actionLogs.length}`);
      try { await canonicalizeDeck(); }
      catch (error) { actionFailures.push(`final-stabilization: ${error instanceof Error ? error.message : String(error)}`); }
      await waitForCoreInvariants(
        page,
        rootMarker,
        false,
      );
      if (process.env.MM_DECK_MONKEY_CHECK_WINDOWING === "1") {
        try {
          const target = await debugRequest<{ id: string; count: number; ids: string[] }>(page, "getPostWindowMetrics");
          expect(target.count).toBeGreaterThanOrEqual(50);
          const beforeIds = target.ids;
          const inspectRows = () => debugRequest<{ first: string; last: string; count: number; rendered: number; ids: string[] }>(page!, "getPostWindowMetrics", { id: target.id });
          await debugRequest(page, "scrollPostWindow", { id: target.id, edge: "start", focus: "first" });
          await expect.poll(async () => (await inspectRows()).first).toBe("true");
          await debugRequest(page, "scrollPostWindow", { id: target.id, edge: "end" });
          await expect.poll(async () => (await inspectRows()).last).toBe("true");
          await expect.poll(async () => (await inspectRows()).first).toBe("true");
          await debugRequest(page, "scrollPostWindow", { id: target.id, edge: "end", focus: "clear" });
          await expect.poll(async () => (await inspectRows()).first).toBe("false");
          const bottom = await inspectRows();
          expect(bottom.ids).toEqual(beforeIds);
          expect(bottom.rendered).toBeLessThan(bottom.count / 2);
          await debugRequest(page, "scrollPostWindow", { id: target.id, edge: "start" });
          await expect.poll(async () => (await inspectRows()).first).toBe("true");
          console.log(`post windowing: ${bottom.rendered}/${bottom.count} rows rendered at bottom; IDs and return-to-top preserved`);
        } catch (error) {
          actionFailures.push(`post-windowing: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      memorySamples.push(
        await collectMemory(
          cdp,
          "final",
          monkeyActionCount,
          page,
        ),
      );
      await capture(
        page,
        testInfo,
        "ui-monkey-final.png",
      );

      const firstMemory = memorySamples[0];
      const finalMemory =
        memorySamples[memorySamples.length - 1];
      const memoryAnalysis =
        firstMemory && finalMemory
          ? {
              heapGrowthBytes:
                finalMemory.heapUsedBytes -
                firstMemory.heapUsedBytes,
              nodeGrowth:
                finalMemory.nodes -
                firstMemory.nodes,
              documentGrowth:
                finalMemory.documents -
                firstMemory.documents,
              eventListenerGrowth:
                finalMemory.eventListeners -
                firstMemory.eventListeners,
              thresholds: {
                heapGrowthBytes: Math.max(
                  64 * mebibyte,
                  firstMemory.heapUsedBytes *
                    0.5,
                ),
                nodeGrowth: 5_000,
                documentGrowth: 2,
                eventListenerGrowth: 3_000,
              },
            }
          : null;
      const ignoredChaosErrors = chaosResult.errors.filter(
        (error) =>
          error.type === "network" &&
          / - net::ERR_ABORTED$/i.test(error.message) &&
          ignoredRequestAborts.includes(error.message),
      );
      const unexpectedChaosErrors =
        chaosResult.errors.filter(
          (error) =>
            !ignoredChaosErrors.includes(error),
        );
      const memoryLimitViolations = memoryAnalysis
        ? [
            memoryAnalysis.heapGrowthBytes >
            memoryAnalysis.thresholds.heapGrowthBytes
              ? `heap growth ${memoryAnalysis.heapGrowthBytes} exceeds ${memoryAnalysis.thresholds.heapGrowthBytes}`
              : null,
            memoryAnalysis.nodeGrowth >
            memoryAnalysis.thresholds.nodeGrowth
              ? `node growth ${memoryAnalysis.nodeGrowth} exceeds ${memoryAnalysis.thresholds.nodeGrowth}`
              : null,
            memoryAnalysis.documentGrowth >
            memoryAnalysis.thresholds.documentGrowth
              ? `document growth ${memoryAnalysis.documentGrowth} exceeds ${memoryAnalysis.thresholds.documentGrowth}`
              : null,
            memoryAnalysis.eventListenerGrowth >
            memoryAnalysis.thresholds.eventListenerGrowth
              ? `event-listener growth ${memoryAnalysis.eventListenerGrowth} exceeds ${memoryAnalysis.thresholds.eventListenerGrowth}`
              : null,
          ].filter((message): message is string =>
            Boolean(message),
          )
        : [];
      const hasReportFailure =
        unexpectedChaosErrors.length > 0 ||
        actionFailures.length > 0 ||
        responseFailures().length > 0 ||
        expectedHttpNoiseViolations().length > 0 ||
        requestFailures.length > 0 ||
        runtimeFailures.length > 0 ||
        crashed ||
        contextClosedUnexpectedly ||
        memoryLimitViolations.length > 0;

      const reportPath = testInfo.outputPath(
        "ui-monkey-report.json",
      );
      await fs.writeFile(
        reportPath,
        JSON.stringify(
          {
            outcome: hasReportFailure
              ? "failed"
              : "passed",
            mattermostVersion:
              state.mattermostVersion ?? null,
            seed: monkeySeed,
            actionsRequested:
              monkeyActionCount,
            extraLoadPaneCount: extraColumns.length,
            actionsCompleted:
              actionLogs.length,
            headed,
            chaosResult,
            ignoredChaosErrors,
            unexpectedChaosErrors,
            actionFailures,
            responseFailures: responseFailures(),
            confirmedNativeProbes,
            ignoredExpectedResponseFailures,
            expectedHttpNoiseCounts: Object.fromEntries(
              expectedHttpNoiseCounts,
            ),
            requestFailures,
            ignoredRequestAborts,
            runtimeFailures,
            ignoredRuntimeFailures,
            layoutWarnings,
            layoutInteractionChecks,
            layoutInteractionAssertionMode:
              layoutInteractionRecordOnly
                ? "record-only"
                : "assert",
            deckViewportRecoveries,
            crashed,
            contextClosedUnexpectedly,
            memorySamples,
            memoryAnalysis,
            memoryLimitViolations,
            actions: actionLogs,
          },
          null,
          2,
        ),
        "utf8",
      );
      await testInfo.attach(
        "ui-monkey-report.json",
        {
          path: reportPath,
          contentType: "application/json",
        },
      );

      expect(crashed).toBe(false);
      expect(
        contextClosedUnexpectedly,
      ).toBe(false);
      expect(actionLogs).toHaveLength(
        monkeyActionCount,
      );
      expect(actionFailures).toEqual([]);
      expect(responseFailures()).toEqual([]);
      expect(expectedHttpNoiseViolations()).toEqual([]);
      expect(requestFailures).toEqual([]);
      expect(runtimeFailures).toEqual([]);
      expect(chaosResult.status).toBe("success");
      expect(unexpectedChaosErrors).toEqual([]);
      if (memoryAnalysis) {
        expect(
          memoryAnalysis.heapGrowthBytes,
        ).toBeLessThanOrEqual(
          memoryAnalysis.thresholds
            .heapGrowthBytes,
        );
        expect(
          memoryAnalysis.nodeGrowth,
        ).toBeLessThanOrEqual(
          memoryAnalysis.thresholds.nodeGrowth,
        );
        expect(
          memoryAnalysis.documentGrowth,
        ).toBeLessThanOrEqual(
          memoryAnalysis.thresholds
            .documentGrowth,
        );
        expect(
          memoryAnalysis.eventListenerGrowth,
        ).toBeLessThanOrEqual(
          memoryAnalysis.thresholds
            .eventListenerGrowth,
        );
      }
    } finally {
      contextClosedUnexpectedly = false;
      await cdp
        ?.detach()
        .catch(() => undefined);
      await context
        ?.close()
        .catch(() => undefined);
      await fs
        .rm(userDataDir, {
          recursive: true,
          force: true,
        })
        .catch(() => undefined);
      if (createdChannelId) {
        await apiDelete(
          adminToken,
          `/channels/${createdChannelId}`,
        ).catch(() => undefined);
      }
      if (createdTeamId) {
        await apiDelete(
          adminToken,
          `/teams/${createdTeamId}`,
        ).catch(() => undefined);
      }
    }
  },
);
