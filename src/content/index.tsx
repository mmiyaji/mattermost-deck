import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "../ui/App";
import { DEFAULT_SETTINGS, loadDeckSettings, subscribeDeckSettings, type DeckSettings } from "../ui/settings";
import { railCssText } from "../ui/styles";
import {
  addTraceEntry,
  disposeTraceLogRuntime,
} from "../traceLog";
import { configureMattermostBaseUrl, configureApiPerformanceSettings } from "../mattermost/api";
import { DialogMutationTracker } from "./dialogMutations";
import { startVisibleInterval } from "./visibleInterval";
import { bindBodyCacheIdentity, expireBodyCacheSession } from "../bodyCachePrivacyClient";

const ROOT_ID = "mattermost-deck-root";
const STYLE_ID = "mattermost-deck-page-style";
const REACT_ROOT_ID = "mattermost-deck-react-root";
const ROUTE_EVENT = "mattermost-deck-route-change";
const BODY_CLASS = "mattermost-deck-body-offset";
const RAIL_WIDTH_VAR = "--mattermost-deck-rail-width";
const OFFSET_WIDTH_VAR = "--mattermost-deck-offset-width";
const VISUAL_OFFSET_WIDTH_VAR = "--mattermost-deck-visual-offset-width";
const ROOT_WIDTH_EXPR = "clamp(320px, 32vw, 420px)";
const INITIAL_RENDER_DELAY_MS = 100;
const MATTERMOST_GUARD_SUCCESS_TTL_MS = 30_000;
const MATTERMOST_GUARD_FAILURE_TTL_MS = 10_000;
const MATTERMOST_SESSION_HEARTBEAT_MS = 60_000;
const MATTERMOST_GUARD_REQUEST_TIMEOUT_MS = 10_000;
const ROUTE_SETTLE_DELAY_MS = 180;
const ROUTE_MISMATCH_GRACE_MS = 500;
const ROUTE_FALLBACK_POLL_MS = 5_000;
const DIALOG_MUTATION_SETTLE_MS = 250;
const CONTENT_RUNTIME_KEY = "__mattermostDeckContentRuntimeV1";
const CONTENT_DISPOSE_EVENT = "mattermost-deck:dispose-content-runtime";

type ContentRuntimeRegistration = {
  version: string;
  dispose: () => void;
};

type ContentRuntimeHost = typeof globalThis & {
  [CONTENT_RUNTIME_KEY]?: ContentRuntimeRegistration;
};

const contentRuntimeHost = globalThis as ContentRuntimeHost;
const previousRuntime = contentRuntimeHost[CONTENT_RUNTIME_KEY];
if (previousRuntime && typeof previousRuntime.dispose === "function") {
  try {
    previousRuntime.dispose();
  } catch {
    // A broken older runtime must not prevent the updated content script from
    // starting. The background worker reloads the tab when no clean hand-off
    // is available, while these DOM fallbacks keep duplicate rails hidden.
    document.body?.classList.remove(BODY_CLASS);
    document.getElementById(ROOT_ID)?.remove();
  }
}

let appRoot: ReturnType<typeof createRoot> | null = null;
let routeNotifyTimer: number | null = null;
let routeAnimationFrame: number | null = null;
let dialogMutationTimer: number | null = null;
let dialogObserver: MutationObserver | null = null;
let dialogMutationTracker: DialogMutationTracker | null = null;
let routeWatcherInstalled = false;
let stopRouteFallback: (() => void) | null = null;
let cleanupTimer: number | null = null;
let sessionHeartbeatTimer: number | null = null;
let settingsUnsubscribe: (() => void) | null = null;
let domContentLoadedListener: (() => void) | null = null;
let routeNotifyHandler: (() => void) | null = null;
let originalPushState: History["pushState"] | null = null;
let originalReplaceState: History["replaceState"] | null = null;
let patchedPushState: History["pushState"] | null = null;
let patchedReplaceState: History["replaceState"] | null = null;
let guardAbortController: AbortController | null = null;
let guardTimeoutTimer: number | null = null;
const initialRenderTimers = new Map<number, () => void>();
let lastRenderKey = "";
let renderVersion = 0;
let runtimeDisposed = false;
let currentSettings: DeckSettings = DEFAULT_SETTINGS;
let settingsLoaded = false;
let deckShadowRoot: ShadowRoot | null = null;
let guardCache:
  | {
      healthCheckUrl: string;
      expiresAt: number;
      ok: boolean;
    }
  | null = null;
let guardInflight: Promise<boolean> | null = null;
let guardInflightUrl: string | null = null;
let guardLastStatus: number | null = null;
let guardGeneration = 0;
const DEBUG_FLAG_KEY = "mattermostDeck.debugLogs";

function getConfiguredLocation(): { origin: string; basePath: string } | null {
  try {
    const parsed = new URL(currentSettings.serverUrl);
    return {
      origin: parsed.origin,
      basePath: parsed.pathname.replace(/\/+$/, ""),
    };
  } catch {
    return null;
  }
}

function getConfiguredRoute(): string | null {
  const configured = getConfiguredLocation();
  if (!configured || window.location.origin !== configured.origin) {
    return null;
  }
  if (
    configured.basePath &&
    window.location.pathname !== configured.basePath &&
    !window.location.pathname.startsWith(`${configured.basePath}/`)
  ) {
    return null;
  }
  const pathname = configured.basePath
    ? window.location.pathname.slice(configured.basePath.length) || "/"
    : window.location.pathname;
  return `${pathname}${window.location.hash}`;
}

function getConfiguredHealthCheckUrl(): string | null {
  const configured = getConfiguredLocation();
  if (!configured) return null;
  return `${configured.origin}${configured.basePath}${currentSettings.healthCheckPath}`;
}

function debugLog(event: string, payload?: Record<string, unknown>): void {
  if (!__MATTERMOST_DECK_E2E_DEBUG__) {
    return;
  }

  try {
    if (window.localStorage.getItem(DEBUG_FLAG_KEY) !== "1") {
      return;
    }
  } catch {
    return;
  }

  if (payload) {
    console.info(`[deck-debug] ${event}`, payload);
    addTraceEntry({ source: "content", level: "info", event, payload });
    return;
  }
  console.info(`[deck-debug] ${event}`);
  addTraceEntry({ source: "content", level: "info", event });
}

export function routeMatchesAllowedKinds(
  route: string,
  allowedKinds: readonly string[],
  keepMountedPostRoute = false,
): boolean {
  const hashRouteIndex = route.indexOf("#/");
  const routePathname =
    hashRouteIndex >= 0
      ? route.slice(hashRouteIndex + 1).split(/[?#]/, 1)[0] ?? ""
      : route.split(/[?#]/, 1)[0] ?? "";
  const routeSegments = routePathname.split("/").filter(Boolean);
  // getConfiguredRoute strips the configured deployment base path, leaving
  // /<team>/<route-kind>/... (or the terminal /<team>/threads route).
  // Check the route-kind position rather than any segment so a channel named
  // "threads" cannot enable a route kind the user disabled.
  return Boolean(
    routeSegments[1] &&
    (allowedKinds.includes(routeSegments[1]) || (
      keepMountedPostRoute &&
      routeSegments[1] === "pl" &&
      routeSegments[2] &&
      (allowedKinds.includes("channels") || allowedKinds.includes("messages"))
    )),
  );
}

function matchesConfiguredRoute(): boolean {
  if (!settingsLoaded) {
    return false;
  }

  const route = getConfiguredRoute();
  if (!route) return false;
  const allowedKinds = currentSettings.allowedRouteKinds
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  // Opening a reply can temporarily visit /<team>/pl/<post> before Mattermost
  // resolves the channel. Keep an existing Deck alive through that transition,
  // even when initial injection is restricted to channel/message routes.
  if (!routeMatchesAllowedKinds(route, allowedKinds, Boolean(appRoot))) {
    return false;
  }

  if (!currentSettings.teamSlug) {
    return true;
  }

  return route.includes(`/${currentSettings.teamSlug}/`);
}

function hasBlockingDialog(): boolean {
  const candidates = document.querySelectorAll<HTMLElement>(
    [
      "[role='dialog'][aria-modal='true']",
      "[role='dialog']",
      ".modal-dialog",
      ".Modal_dialog",
      ".modal",
    ].join(", "),
  );

  return Array.from(candidates).some((element) => {
    if (element.closest(`#${ROOT_ID}`)) {
      return false;
    }

    const style = window.getComputedStyle(element);
    return style.display !== "none" && style.visibility !== "hidden" && element.offsetParent !== null;
  });
}

function invalidateMattermostSessionGuard(): void {
  guardGeneration += 1;
  guardAbortController?.abort();
  guardAbortController = null;
  if (guardTimeoutTimer !== null) {
    window.clearTimeout(guardTimeoutTimer);
    guardTimeoutTimer = null;
  }
  guardInflight = null;
  guardInflightUrl = null;
  guardCache = null;
  guardLastStatus = null;
}

async function verifyMattermostSession(): Promise<boolean> {
  if (runtimeDisposed) {
    return false;
  }
  const healthCheckUrl = getConfiguredHealthCheckUrl();
  if (!healthCheckUrl || !getConfiguredRoute()) {
    return false;
  }

  const now = Date.now();
  if (
    guardCache &&
    guardCache.healthCheckUrl === healthCheckUrl &&
    guardCache.expiresAt > now
  ) {
    return guardCache.ok;
  }

  if (guardInflight && guardInflightUrl === healthCheckUrl) {
    return await guardInflight;
  }
  if (guardInflight) {
    invalidateMattermostSessionGuard();
  }

  const requestGeneration = ++guardGeneration;
  const controller = new AbortController();
  guardAbortController = controller;
  guardInflightUrl = healthCheckUrl;
  const request = (async () => {
    const csrfToken = document.cookie
      .split("; ")
      .find((entry) => entry.startsWith("MMCSRF="))
      ?.slice("MMCSRF=".length);

    try {
      const response = await Promise.race([
        fetch(healthCheckUrl, {
          credentials: "include",
          signal: controller.signal,
          headers: {
            Accept: "application/json",
            "X-Requested-With": "XMLHttpRequest",
            ...(csrfToken ? { "X-CSRF-Token": decodeURIComponent(csrfToken) } : {}),
          },
        }),
        new Promise<Response>((_, reject) => {
          guardTimeoutTimer = window.setTimeout(() => {
            controller.abort();
            reject(new Error("mattermost_guard_timeout"));
          }, MATTERMOST_GUARD_REQUEST_TIMEOUT_MS);
        }),
      ]);

      const ok = response.ok;
      if (
        runtimeDisposed ||
        requestGeneration !== guardGeneration
      ) {
        return false;
      }
      guardLastStatus = response.status;
      if (response.status === 401) {
        await expireBodyCacheSession(`${new URL(currentSettings.serverUrl).href.replace(/\/$/, "")}/`).catch(() => undefined);
      } else if (ok) {
        // Identity binding survives a full document navigation to /login.
        try {
          const user = await response.clone().json();
          if (typeof user?.id === "string" && user.id) bindBodyCacheIdentity({
            serverScope: `${new URL(currentSettings.serverUrl).href.replace(/\/$/, "")}/`, userId: user.id,
          });
        } catch { /* The health guard may be configured to a non-user endpoint. */ }
      }
      guardCache = {
        healthCheckUrl,
        expiresAt: Date.now() + (ok ? MATTERMOST_GUARD_SUCCESS_TTL_MS : MATTERMOST_GUARD_FAILURE_TTL_MS),
        ok,
      };
      return ok;
    } catch {
      if (
        runtimeDisposed ||
        requestGeneration !== guardGeneration
      ) {
        return false;
      }
      guardLastStatus = null;
      guardCache = {
        healthCheckUrl,
        expiresAt: Date.now() + MATTERMOST_GUARD_FAILURE_TTL_MS,
        ok: false,
      };
      return false;
    } finally {
      if (requestGeneration === guardGeneration) {
        if (guardTimeoutTimer !== null) {
          window.clearTimeout(guardTimeoutTimer);
          guardTimeoutTimer = null;
        }
        if (guardAbortController === controller) {
          guardAbortController = null;
        }
        guardInflight = null;
        guardInflightUrl = null;
      }
    }
  })();
  guardInflight = request;

  return await request;
}

function ensureSessionHeartbeat(): void {
  if (runtimeDisposed || sessionHeartbeatTimer !== null) {
    return;
  }

  sessionHeartbeatTimer = window.setInterval(() => {
    if (runtimeDisposed || !appRoot || !matchesConfiguredRoute()) {
      return;
    }

    void verifyMattermostSession().then((ok) => {
      if (!runtimeDisposed && !ok && guardLastStatus === 401 && appRoot) {
        debugLog("content.session.expired", {
          path: window.location.pathname,
        });
        cleanup();
      }
    });
  }, MATTERMOST_SESSION_HEARTBEAT_MS);
}

function ensureStyle(): void {
  if (document.getElementById(STYLE_ID)) {
    return;
  }

  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    :root {
      ${RAIL_WIDTH_VAR}: ${ROOT_WIDTH_EXPR};
      ${OFFSET_WIDTH_VAR}: var(${RAIL_WIDTH_VAR});
    }

    /* Animate one inherited reservation, not two viewport-dependent widths.
       CSS responds to the new viewport before the resize event; both edges
       must still agree while JavaScript is computing the next rail width. */
    @property ${VISUAL_OFFSET_WIDTH_VAR} {
      syntax: "<length>";
      inherits: true;
      initial-value: 0px;
    }

    body.${BODY_CLASS} {
      ${VISUAL_OFFSET_WIDTH_VAR}: var(${OFFSET_WIDTH_VAR});
      overflow: hidden !important;
      transition: ${VISUAL_OFFSET_WIDTH_VAR} 0.22s cubic-bezier(0.4, 0, 0.2, 1);
    }

    body.${BODY_CLASS}.mattermost-deck-resizing,
    body.${BODY_CLASS}.mattermost-deck-viewport-resizing,
    body.${BODY_CLASS}.mattermost-deck-right-pane-layout-sync {
      transition: none !important;
    }

    body.${BODY_CLASS} #root {
      width: max(0px, calc(100vw - var(${VISUAL_OFFSET_WIDTH_VAR}))) !important;
      min-width: 0 !important;
      max-width: max(0px, calc(100vw - var(${VISUAL_OFFSET_WIDTH_VAR}))) !important;
      transition: none !important;
    }

    /* Mattermost's native announcement can keep a viewport-wide width even
       after the host shrinks. Keep its original dismiss control in the host. */
    body.${BODY_CLASS} :is(#root, #root .channel-view) > .announcement-bar {
      inline-size: max(0px, calc(100vw - var(${VISUAL_OFFSET_WIDTH_VAR}))) !important;
      max-inline-size: 100% !important;
      box-sizing: border-box;
    }

    body.mattermost-deck-right-pane-viewport-sync #root #sidebar-right,
    body.mattermost-deck-right-pane-viewport-sync #root .sidebar--right--width-holder,
    body.mattermost-deck-right-pane-viewport-sync #root .rhs-root[role="complementary"] {
      transition: none !important;
      animation: none !important;
    }

    body.${BODY_CLASS} #root .app__content {
      flex: 1 1 auto !important;
      width: auto !important;
      min-width: 0 !important;
      max-width: none !important;
    }

    body.${BODY_CLASS} #root .app__content,
    body.${BODY_CLASS} #root .post-list__dynamic,
    body.${BODY_CLASS} #root .inner-wrap {
      max-width: 100%;
    }

    body.${BODY_CLASS} #root .inner-wrap {
      width: 100% !important;
      min-width: 0 !important;
    }

    body.${BODY_CLASS} #root .post-list__dynamic {
      width: 100% !important;
      left: 0 !important;
      right: 0 !important;
    }

    @media (prefers-reduced-motion: reduce) {
      body.${BODY_CLASS} {
        transition: none !important;
      }
    }

    @media (max-width: 1100px) {
      :root {
        ${RAIL_WIDTH_VAR}: clamp(280px, 38vw, 360px);
      }
    }
  `;
  document.documentElement.append(style);
}

function ensureRoot(): HTMLDivElement {
  const existing = document.getElementById(ROOT_ID);
  if (existing instanceof HTMLDivElement) {
    return existing;
  }

  const root = document.createElement("div");
  root.id = ROOT_ID;
  root.style.position = "fixed";
  root.style.top = "0";
  root.style.right = "0";
  root.style.height = "100vh";
  root.style.width = `min(100vw, var(${VISUAL_OFFSET_WIDTH_VAR}))`;
  root.style.zIndex = "2147483646";
  document.body.append(root);
  return root;
}

function cleanup(): void {
  debugLog("content.cleanup", {
    path: window.location.pathname,
    hash: window.location.hash,
    hasAppRoot: Boolean(appRoot),
  });
  document.body?.classList.remove(
    BODY_CLASS,
    "mattermost-deck-right-pane-layout-sync",
    "mattermost-deck-right-pane-viewport-sync",
  );
  if (appRoot) {
    appRoot.unmount();
    appRoot = null;
  }
  document.getElementById(ROOT_ID)?.remove();
  if (sessionHeartbeatTimer !== null) {
    window.clearInterval(sessionHeartbeatTimer);
    sessionHeartbeatTimer = null;
  }
  deckShadowRoot = null;
}

function disposeContentRuntime(): void {
  if (runtimeDisposed) {
    return;
  }
  runtimeDisposed = true;
  renderVersion += 1;

  settingsUnsubscribe?.();
  settingsUnsubscribe = null;
  if (domContentLoadedListener) {
    document.removeEventListener("DOMContentLoaded", domContentLoadedListener);
    domContentLoadedListener = null;
  }
  if (routeNotifyHandler) {
    window.removeEventListener("popstate", routeNotifyHandler);
    window.removeEventListener("hashchange", routeNotifyHandler);
    routeNotifyHandler = null;
  }
  if (
    originalPushState &&
    patchedPushState &&
    window.history.pushState === patchedPushState
  ) {
    window.history.pushState = originalPushState;
  }
  if (
    originalReplaceState &&
    patchedReplaceState &&
    window.history.replaceState === patchedReplaceState
  ) {
    window.history.replaceState = originalReplaceState;
  }
  originalPushState = null;
  originalReplaceState = null;
  patchedPushState = null;
  patchedReplaceState = null;

  dialogObserver?.disconnect();
  dialogObserver = null;
  dialogMutationTracker = null;
  stopRouteFallback?.();
  stopRouteFallback = null;
  if (routeNotifyTimer !== null) {
    window.clearTimeout(routeNotifyTimer);
    routeNotifyTimer = null;
  }
  if (routeAnimationFrame !== null) {
    window.cancelAnimationFrame(routeAnimationFrame);
    routeAnimationFrame = null;
  }
  if (dialogMutationTimer !== null) {
    window.clearTimeout(dialogMutationTimer);
    dialogMutationTimer = null;
  }
  if (cleanupTimer !== null) {
    window.clearTimeout(cleanupTimer);
    cleanupTimer = null;
  }
  for (const [timer, resolve] of initialRenderTimers) {
    window.clearTimeout(timer);
    resolve();
  }
  initialRenderTimers.clear();
  invalidateMattermostSessionGuard();
  cleanup();
  disposeTraceLogRuntime();
  document.getElementById(STYLE_ID)?.remove();
  window.removeEventListener(CONTENT_DISPOSE_EVENT, disposeContentRuntime);
  if (contentRuntimeHost[CONTENT_RUNTIME_KEY]?.dispose === disposeContentRuntime) {
    delete contentRuntimeHost[CONTENT_RUNTIME_KEY];
  }
}

function clearPendingCleanup(): void {
  if (cleanupTimer !== null) {
    window.clearTimeout(cleanupTimer);
    cleanupTimer = null;
  }
}

function scheduleCleanup(reason: string, routeKey: string): void {
  if (runtimeDisposed) {
    return;
  }
  if (!appRoot) {
    cleanup();
    return;
  }

  if (cleanupTimer !== null) {
    return;
  }

  debugLog("content.cleanup.scheduled", { reason, routeKey, delayMs: ROUTE_MISMATCH_GRACE_MS });
  cleanupTimer = window.setTimeout(() => {
    cleanupTimer = null;
    if (!matchesConfiguredRoute()) {
      debugLog("content.cleanup.grace-expired", { reason, routeKey });
      cleanup();
    }
  }, ROUTE_MISMATCH_GRACE_MS);
}

function notifyAppRouteChange(routeKey: string): void {
  window.dispatchEvent(
    new CustomEvent(ROUTE_EVENT, {
      detail: {
        routeKey,
      },
    }),
  );
}

async function render(): Promise<void> {
  if (runtimeDisposed || !(document.body instanceof HTMLBodyElement)) {
    return;
  }
  if (settingsLoaded && /^\/(?:login|logout)(?:\/|$)/.test(getConfiguredRoute() ?? "")) {
    await expireBodyCacheSession(`${new URL(currentSettings.serverUrl).href.replace(/\/$/, "")}/`, "logout").catch(() => undefined);
  }

  const currentRenderVersion = ++renderVersion;
  const routeKey = `${window.location.pathname}${window.location.hash}`;
  const dialogOpen = hasBlockingDialog();
  const renderKey = `${routeKey}|dialog:${dialogOpen ? "open" : "closed"}`;
  debugLog("content.render.start", { routeKey, renderKey });
  lastRenderKey = renderKey;

  if (!matchesConfiguredRoute()) {
    debugLog("content.render.skip.route", { routeKey });
    scheduleCleanup("route-mismatch", routeKey);
    return;
  }

  clearPendingCleanup();

  const existingMountPoint = document.getElementById(ROOT_ID);
  if (
    appRoot &&
    existingMountPoint instanceof HTMLDivElement &&
    deckShadowRoot?.host === existingMountPoint
  ) {
    // Route changes inside an already-authenticated Mattermost SPA must not
    // repeat the session guard or recreate the Deck tree. API polling detects
    // an expired session independently.
    ensureStyle();
    document.body.classList.add(BODY_CLASS);
    const normalZIndex = currentSettings.highZIndex ? "2147483646" : "999";
    existingMountPoint.style.zIndex = dialogOpen ? "0" : normalZIndex;
    debugLog("content.render.route-update", { routeKey });
    notifyAppRouteChange(routeKey);
    return;
  }
  if (appRoot) {
    // Recover from external DOM removal before establishing a fresh root.
    cleanup();
  }

  const sessionValid = await verifyMattermostSession();
  if (runtimeDisposed || currentRenderVersion !== renderVersion) {
    debugLog("content.render.abort.superseded", { routeKey });
    return;
  }
  if (!sessionValid) {
    debugLog("content.render.skip.session", { routeKey });
    // Keep the fallback poll eligible to retry after a transient guard
    // failure instead of treating the failed attempt as a completed render.
    lastRenderKey = "";
    cleanup();
    return;
  }

  if (routeKey !== `${window.location.pathname}${window.location.hash}`) {
    debugLog("content.render.abort.route-changed", { routeKey });
    return;
  }

  const isInitialMount = !document.getElementById(ROOT_ID);
  if (isInitialMount) {
    await new Promise<void>((resolve) => {
      const timer = window.setTimeout(() => {
        initialRenderTimers.delete(timer);
        resolve();
      }, INITIAL_RENDER_DELAY_MS);
      initialRenderTimers.set(timer, resolve);
    });

    if (runtimeDisposed || currentRenderVersion !== renderVersion) {
      debugLog("content.render.abort.superseded-after-delay", { routeKey });
      return;
    }

    if (routeKey !== `${window.location.pathname}${window.location.hash}` || !matchesConfiguredRoute()) {
      debugLog("content.render.abort.route-changed-after-delay", { routeKey });
      return;
    }
  }

  ensureStyle();
  document.body.classList.add(BODY_CLASS);

  const mountPoint = ensureRoot();
  // When Mattermost shows a blocking dialog, lower z-index so the dialog renders on top.
  const normalZIndex = currentSettings.highZIndex ? "2147483646" : "999";
  mountPoint.style.zIndex = dialogOpen ? "0" : normalZIndex;
  deckShadowRoot ??= mountPoint.attachShadow({ mode: "closed" });
  const shadowRoot = deckShadowRoot;

  if (!shadowRoot.getElementById("mattermost-deck-style")) {
    const style = document.createElement("style");
    style.id = "mattermost-deck-style";
    style.textContent = railCssText;
    shadowRoot.append(style);
  }

  let reactRoot = shadowRoot.getElementById(REACT_ROOT_ID);
  if (!(reactRoot instanceof HTMLDivElement)) {
    reactRoot = document.createElement("div");
    reactRoot.id = REACT_ROOT_ID;
    shadowRoot.append(reactRoot);
    appRoot = createRoot(reactRoot);
    debugLog("content.render.create-root", { routeKey });
  }

  appRoot ??= createRoot(reactRoot);

  debugLog("content.render.commit", { routeKey });
  appRoot.render(<App routeKey={routeKey} shadowRoot={shadowRoot} />);
  ensureSessionHeartbeat();
}

function installRouteWatcher(): void {
  if (runtimeDisposed || routeWatcherInstalled) {
    return;
  }
  routeWatcherInstalled = true;

  const { pushState, replaceState } = window.history;
  originalPushState = pushState;
  originalReplaceState = replaceState;
  const notify = (): void => {
    if (runtimeDisposed || document.hidden) {
      return;
    }
    const routeKey = `${window.location.pathname}${window.location.hash}`;
    const renderKey = `${routeKey}|dialog:${hasBlockingDialog() ? "open" : "closed"}`;
    if (renderKey === lastRenderKey) {
      return;
    }
    debugLog("content.route.notify", { routeKey, renderKey, previousRenderKey: lastRenderKey });

    if (routeNotifyTimer !== null) {
      window.clearTimeout(routeNotifyTimer);
    }

    routeNotifyTimer = window.setTimeout(() => {
      routeNotifyTimer = null;
      routeAnimationFrame = window.requestAnimationFrame(() => {
        routeAnimationFrame = null;
        if (runtimeDisposed) {
          return;
        }
        void render();
      });
    }, ROUTE_SETTLE_DELAY_MS);
  };
  routeNotifyHandler = notify;

  patchedPushState = function pushStatePatched(
    this: History,
    ...args: Parameters<History["pushState"]>
  ) {
    pushState.apply(this, args);
    notify();
  };
  window.history.pushState = patchedPushState;

  patchedReplaceState = function replaceStatePatched(
    this: History,
    ...args: Parameters<History["replaceState"]>
  ) {
    replaceState.apply(this, args);
    notify();
  };
  window.history.replaceState = patchedReplaceState;

  const scheduleDialogNotify = (records: MutationRecord[]): void => {
    if (!dialogMutationTracker?.isRelevant(records)) {
      return;
    }
    if (runtimeDisposed || dialogMutationTimer !== null) {
      return;
    }
    dialogMutationTimer = window.setTimeout(() => {
      dialogMutationTimer = null;
      notify();
    }, DIALOG_MUTATION_SETTLE_MS);
  };

  window.addEventListener("popstate", notify);
  window.addEventListener("hashchange", notify);
  dialogMutationTracker = new DialogMutationTracker(document.body);
  dialogObserver = new MutationObserver(scheduleDialogNotify);
  dialogObserver.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["aria-hidden", "aria-modal", "class", "hidden", "role", "style"],
  });
  stopRouteFallback = startVisibleInterval(() => {
    notify();
  }, ROUTE_FALLBACK_POLL_MS);
}

function startContentRuntime(): void {
  if (runtimeDisposed) {
    return;
  }

  void loadDeckSettings()
    .then((settings) => {
      if (runtimeDisposed) {
        return;
      }
      currentSettings = settings;
      configureMattermostBaseUrl(settings.serverUrl);
      configureApiPerformanceSettings(settings);
      invalidateMattermostSessionGuard();
      settingsLoaded = true;
      void render();
    })
    .catch(() => undefined);
  settingsUnsubscribe = subscribeDeckSettings((settings) => {
    if (runtimeDisposed) {
      return;
    }
    currentSettings = settings;
    configureMattermostBaseUrl(settings.serverUrl);
    configureApiPerformanceSettings(settings);
    invalidateMattermostSessionGuard();
    settingsLoaded = true;
    void render();
  });
  installRouteWatcher();
}

contentRuntimeHost[CONTENT_RUNTIME_KEY] = {
  version: chrome.runtime.getManifest().version,
  dispose: disposeContentRuntime,
};
window.addEventListener(CONTENT_DISPOSE_EVENT, disposeContentRuntime);

if (document.readyState === "loading") {
  domContentLoadedListener = () => {
    domContentLoadedListener = null;
    startContentRuntime();
  };
  document.addEventListener("DOMContentLoaded", domContentLoadedListener, {
    once: true,
  });
} else {
  startContentRuntime();
}
