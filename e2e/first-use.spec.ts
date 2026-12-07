import { chromium, expect, test, type BrowserContext, type Page, type Worker } from "@playwright/test";
import { createServer, type Server } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

const user = { id: "u".repeat(26), username: "tester", notify_props: { mention_keys: "tester" } };
const other = { id: "v".repeat(26), username: "other", notify_props: { mention_keys: "other" } };
const team = { id: "t".repeat(26), name: "testteam", display_name: "Test team" };
const channel = { id: "c".repeat(26), name: "town-square", display_name: "Town Square", team_id: team.id, type: "O" };
const layoutKey = "mattermostDeck.layout.v1";
const viewsKey = "mattermostDeck.savedViews.v1";
const serverKey = "mattermostDeck.serverUrl.v1";
const fixturePage = "/testteam/channels/town-square";
const fixtureWidth = 1100;

async function port(server: Server): Promise<number> {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return (server.address() as { port: number }).port;
}

async function close(server: Server) {
  if (!server.listening) return;
  const closed = new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  server.closeAllConnections();
  await closed;
}

async function firstUseFixture() {
  let currentUser = user;
  const server = createServer((req, res) => {
    const route = new URL(req.url ?? "/", "http://localhost").pathname;
    if (!route.startsWith("/api/")) {
      res.setHeader("Content-Type", "text/html");
      res.end('<!doctype html><html lang="en"><body class="app__body"><main id="root" class="app__content">Mattermost test fixture</main></body></html>');
      return;
    }
    const p = route.replace("/api/v4", "");
    let data: unknown = [];
    if (p === "/users/me") data = currentUser;
    else if (p === "/users/ids") data = [currentUser];
    else if (p === "/users/me/teams") data = [team];
    else if (p === "/system/ping") data = { status: "OK" };
    else if (p.startsWith("/config/client")) data = { CollapsedThreads: "disabled" };
    else if (p.endsWith("/teams/unread")) data = [{ team_id: team.id, msg_count: 0, mention_count: 0 }];
    else if (p.endsWith("/channels/members")) data = [{ user_id: currentUser.id, channel_id: channel.id, last_viewed_at: 0 }];
    else if (p.endsWith("/channels")) data = [channel];
    else if (p.includes("/channels/")) data = channel;
    else if (p.includes("/threads")) data = { total: 0, threads: [] };
    else if (p.endsWith("/posts/search")) data = { order: [], posts: {} };
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(data));
  });
  // Even extension service workers use this deny-only proxy for non-loopback traffic.
  const denyProxy = createServer((_req, res) => { res.writeHead(403).end(); });
  denyProxy.on("connect", (_req, socket) => socket.destroy());
  let profile: string | undefined;
  let context: BrowserContext | undefined;
  async function dispose() {
    try { await context?.close(); }
    finally {
      await Promise.all([close(server), close(denyProxy)]);
      if (profile) await fs.rm(profile, { recursive: true, force: true });
    }
  }
  try {
    const serverPort = await port(server);
    const proxyPort = await port(denyProxy);
    const origin = `http://127.0.0.1:${serverPort}`;
    const alternateOrigin = `http://localhost:${serverPort}`;
    profile = await fs.mkdtemp(path.join(os.tmpdir(), "deck-first-use-test-"));
    const extension = path.resolve("dist");
    context = await chromium.launchPersistentContext(profile, {
      channel: "chromium", headless: true, viewport: { width: fixtureWidth, height: 860 },
      args: [
        `--disable-extensions-except=${extension}`, `--load-extension=${extension}`,
        "--disable-quic", `--proxy-server=http://127.0.0.1:${proxyPort}`,
        "--proxy-bypass-list=<-loopback>;localhost;127.0.0.1",
        "--host-resolver-rules=MAP localhost 127.0.0.1, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
      ],
    });
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker", { timeout: 15_000 });
    const options = await waitForInstalledOptions(context, worker);
    const page = await context.newPage();
    await options.close();
    const set = (values: Record<string, unknown>) => worker.evaluate(values => chrome.storage.local.set(values), values);
    const read = () => worker.evaluate(() => chrome.storage.local.get(null));
    await set({ [serverKey]: origin, "mattermostDeck.language.v1": "en", "mattermostDeck.preferredRailWidth.v1": "420" });

    return {
      page, origin, alternateOrigin, set, read, dispose,
      identity: (value: typeof user) => { currentUser = value; },
      open: (base = origin) => page.goto(base + fixturePage),
      inspect: (action: "focusApply" | "focusActions" | "focusToggle" | "outside" | "skip" | "none" = "none") => inspect(worker, page, action),
    };
  } catch (error) {
    await dispose();
    throw error;
  }
}

async function inspect(worker: Worker, page: Page, action: "focusApply" | "focusActions" | "focusToggle" | "outside" | "skip" | "none") {
  return worker.evaluate(async ({ url, action }) => {
    // Match only the active fixture URL, not Chrome's startup/options page or a former origin.
    const tab = (await chrome.tabs.query({})).find(tab => tab.url === url);
    if (!tab?.id) return null;
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id }, args: [action],
      func: action => {
        const host = document.getElementById("mattermost-deck-root");
        const root = host ? (chrome as any).dom.openOrClosedShadowRoot(host) as ShadowRoot : null;
        if (!root) return null;
        const banner = root.querySelector<HTMLElement>(".deck-first-use");
        const apply = banner?.querySelector<HTMLButtonElement>(".deck-first-use-apply");
        const toggle = banner?.querySelector<HTMLButtonElement>(".deck-first-use-toggle");
        const details = banner?.querySelector<HTMLElement>(".deck-first-use-details");
        const noteBox = banner?.getBoundingClientRect();
        const actions = root.querySelector<HTMLButtonElement>(".deck-actions-button");
        if (action === "focusApply") apply?.focus();
        if (action === "focusToggle") toggle?.focus();
        if (action === "focusActions") actions?.focus();
        if (action === "outside") root.querySelector(".deck-scroll-wrap")?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
        if (action === "skip") banner?.querySelector<HTMLButtonElement>(".deck-first-use-skip")?.click();
        const head = root.querySelector(".deck-topbar")?.getBoundingClientRect();
        const popup = details?.getBoundingClientRect();
        const postsY = root.querySelector(".deck-scroll-wrap")?.getBoundingClientRect().top;
        const bounds = Array.from(root.querySelectorAll(".deck-pane-frame"), frame => {
          const { top, left } = frame.getBoundingClientRect();
          return { top, left };
        });
        return {
          width: Number.parseFloat(document.documentElement.style.getPropertyValue("--mattermost-deck-rail-width")),
          offer: !!banner, applyReady: !!apply && !apply.disabled && !details?.hidden, applyFocused: root.activeElement === apply,
          toggleFocused: root.activeElement === toggle, expanded: toggle?.getAttribute("aria-expanded"), detailsHidden: details?.hidden,
          noteWidth: noteBox?.width, noteHeight: noteBox?.height,
          postsY, inHeader: !!banner?.closest(".deck-topbar"),
          popupFits: !!(head && popup && popup.width > 0 && popup.left >= head.left && popup.right <= head.right && popup.top >= head.bottom),
          hasSecondBanner: !!root.querySelector(".deck-layout-tip"),
          review: !!root.querySelector('[data-deck-mention-review="true"]'),
          twoRows: !!root.querySelector(".deck-columns--two-rows"),
          bounds, actionsExpanded: actions?.getAttribute("aria-expanded"), actionsFocused: root.activeElement === actions,
          text: root.textContent ?? "",
        };
      },
    });
    return result.result;
  }, { url: page.url(), action });
}

type Fixture = Awaited<ReturnType<typeof firstUseFixture>>;

async function applyNarrow(fixture: Fixture) {
  await expect.poll(async () => (await fixture.inspect())?.expanded, { timeout: 15_000 }).toBe("false");
  await fixture.page.bringToFront();
  expect((await fixture.inspect("focusToggle"))?.toggleFocused).toBe(true);
  await fixture.page.keyboard.press("Enter");
  await expect.poll(async () => (await fixture.inspect())?.applyReady, { timeout: 15_000 }).toBe(true);
  // Wait for the real rail measurement; the viewport or stored preference alone is not the rendered width.
  await expect.poll(async () => (await fixture.inspect())?.width ?? Infinity, { timeout: 15_000 }).toBeLessThan(700);
  await fixture.page.bringToFront();
  expect((await fixture.inspect("focusApply"))?.applyFocused).toBe(true);
  await fixture.page.keyboard.press("Enter");
  await expect.poll(async () => {
    const actual = await fixture.inspect();
    return actual ? [actual.review, actual.twoRows, actual.bounds.length] : null;
  }, { timeout: 15_000 }).toEqual([true, true, 2]);
}

test("fresh narrow setup applies with Enter and restores the actions menu focus", async ({}, testInfo) => {
  const fixture = await firstUseFixture();
  try {
    await fixture.open();
    await expect.poll(async () => (await fixture.inspect())?.detailsHidden).toBe(true);
    const before = (await fixture.inspect())!;
    expect(before.inHeader).toBe(true);
    expect(before.noteWidth).toBeLessThan(before.width);
    await fixture.page.bringToFront();
    expect((await fixture.inspect("focusToggle"))?.toggleFocused).toBe(true);
    await fixture.page.keyboard.press("Enter");
    await expect.poll(async () => (await fixture.inspect())?.expanded).toBe("true");
    const open = (await fixture.inspect())!;
    expect(open.popupFits).toBe(true);
    expect(open.postsY).toEqual(before.postsY);
    await fixture.page.keyboard.press("Tab");
    await expect.poll(async () => (await fixture.inspect())?.applyFocused).toBe(true);
    await fixture.page.keyboard.press("Escape");
    await expect.poll(async () => (await fixture.inspect())?.expanded).toBe("false");
    expect((await fixture.inspect())?.toggleFocused).toBe(true);
    await fixture.page.keyboard.press("Enter");
    await expect.poll(async () => (await fixture.inspect())?.expanded).toBe("true");
    await fixture.inspect("outside");
    await expect.poll(async () => (await fixture.inspect())?.expanded).toBe("false");
    await applyNarrow(fixture);
    const placed = (await fixture.inspect())!;
    expect(placed.bounds[1].top).toBeGreaterThan(placed.bounds[0].top);
    expect(Math.abs(placed.bounds[1].left - placed.bounds[0].left)).toBeLessThan(3);
    await expect.poll(async () => (await fixture.inspect())?.text).toContain("Mentions will appear here.");
    if (testInfo.repeatEachIndex === 0) await fixture.page.screenshot({ path: testInfo.outputPath("first-use-narrow.png") });
    expect((await fixture.inspect("focusActions"))?.actionsFocused).toBe(true);
    await fixture.page.keyboard.press("Enter");
    await expect.poll(async () => (await fixture.inspect())?.actionsExpanded).toBe("true");
    await fixture.page.keyboard.press("Tab");
    await fixture.page.keyboard.press("Escape");
    await expect.poll(async () => (await fixture.inspect())?.actionsExpanded).toBe("false");
    await expect.poll(async () => (await fixture.inspect())?.actionsFocused).toBe(true);
  } finally { await fixture.dispose(); }
});

test("applied layout and skipped decision persist separately by account and server", async () => {
  const fixture = await firstUseFixture();
  const expectOffer = (offer: boolean) => expect.poll(async () => (await fixture.inspect())?.offer, { timeout: 15_000 }).toBe(offer);
  const expectApplied = () => expect.poll(async () => {
    const actual = await fixture.inspect();
    return actual ? [actual.review, actual.twoRows, actual.offer] : null;
  }, { timeout: 15_000 }).toEqual([true, true, false]);
  try {
    await fixture.open();
    await applyNarrow(fixture);
    const initial = await fixture.read();
    const scopedLayout = Object.keys(initial).filter(key => key.startsWith("mattermostDeck.firstUse.v1:") && key.endsWith(":layout"));
    expect(scopedLayout).toHaveLength(1);
    expect(initial[scopedLayout[0]]).toEqual([expect.objectContaining({ type: "mentions", mentionReview: true }), expect.objectContaining({ type: "channelWatch" })]);
    expect(initial[`${scopedLayout[0]}:mode`]).toBe("twoRows");
    expect(initial[layoutKey]).toBeUndefined();
    expect(initial["mattermostDeck.layoutMode.v1"]).toBeUndefined();

    await fixture.page.reload();
    await expectApplied();
    fixture.identity(other);
    await fixture.page.reload();
    await expectOffer(true);
    await fixture.page.bringToFront();
    await fixture.inspect("focusToggle");
    await fixture.page.keyboard.press("Enter");
    await expect.poll(async () => (await fixture.inspect())?.expanded).toBe("true");
    await fixture.inspect("skip");
    await expectOffer(false);
    expect((await fixture.inspect())?.hasSecondBanner).toBe(false);
    const skippedKeys = Object.entries(await fixture.read()).filter(([key, value]) => key.endsWith(":decision") && value === "skip");
    expect(skippedKeys).toHaveLength(1);
    await fixture.page.reload();
    await expect.poll(async () => (await fixture.inspect())?.text, { timeout: 15_000 }).toContain("Mentions");
    await expectOffer(false);
    fixture.identity(user);
    await fixture.page.reload();
    await expectApplied();

    await fixture.set({ [serverKey]: fixture.alternateOrigin });
    await fixture.open(fixture.alternateOrigin);
    await expectOffer(true);
    await fixture.page.bringToFront();
    await fixture.inspect("focusToggle");
    await fixture.page.keyboard.press("Enter");
    await expect.poll(async () => (await fixture.inspect())?.expanded).toBe("true");
    await fixture.inspect("skip");
    await expectOffer(false);
    await fixture.set({ [serverKey]: fixture.origin });
    await fixture.open();
    await expectApplied();
    expect((await fixture.read())[scopedLayout[0]]).toEqual(initial[scopedLayout[0]]);
  } finally { await fixture.dispose(); }
});

for (const kind of ["layout", "saved views"] as const) {
  test(`existing ${kind} is left untouched and suppresses first-use offer`, async () => {
    const fixture = await firstUseFixture();
    const existing = [{ id: "existing-pane", type: "favorites" }];
    const storage = kind === "layout" ? layoutKey : viewsKey;
    const data = kind === "layout" ? existing : [{ id: "existing-view", name: "Existing", columns: existing }];
    try {
      await fixture.set({ [storage]: data });
      await fixture.open();
      await expect.poll(async () => {
        const state = await fixture.inspect();
        return state?.bounds.length ? state.offer : null;
      }, { timeout: 15_000 }).toBe(false);
      expect((await fixture.read())[storage]).toEqual(data);
      expect(Object.keys(await fixture.read()).filter(key => key.startsWith("mattermostDeck.firstUse.v1:"))).toEqual([]);
    } finally { await fixture.dispose(); }
  });
}
