import { chromium, expect, test, type BrowserContext, type Page, type Worker } from "@playwright/test";
import { createServer, type Server } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";
import { APP_VERSION } from "../src/version";

const user = { id: "u".repeat(26), username: "tester", notify_props: { mention_keys: "tester" } };
const other = { id: "v".repeat(26), username: "other", notify_props: { mention_keys: "other" } };
const team = { id: "t".repeat(26), name: "testteam", display_name: "Test team" };
const channel = { id: "c".repeat(26), name: "town-square", display_name: "Town Square", team_id: team.id, type: "O" };
const layoutKey = "mattermostDeck.layout.v1";
const viewsKey = "mattermostDeck.savedViews.v1";
const serverKey = "mattermostDeck.serverUrl.v1";
const fixturePage = "/testteam/channels/town-square";
const fixtureWidth = 1100;
const secondChannel = { ...channel, id: "d".repeat(26), name: "off-topic", display_name: "Off Topic" };
const scopedLayout = (origin: string, id = user.id) => "mattermostDeck.firstUse.v1:" + encodeURIComponent(origin + "/") + ":" + encodeURIComponent(id) + ":layout";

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

async function replaceUnpackedFiles(source: string, destination: string) {
  const entries = await fs.readdir(source, { withFileTypes: true });
  const byName = new Map(entries.map(entry => [entry.name, entry]));
  // Only operate under the freshly created test extension folder.
  for (const entry of await fs.readdir(destination, { withFileTypes: true })) {
    const next = byName.get(entry.name);
    if (!next || entry.isDirectory() !== next.isDirectory()) {
      await fs.rm(path.join(destination, entry.name), { recursive: entry.isDirectory(), maxRetries: 8, retryDelay: 250 });
    }
  }
  for (const entry of entries) {
    const from = path.join(source, entry.name);
    const to = path.join(destination, entry.name);
    if (entry.isDirectory()) {
      await fs.mkdir(to, { recursive: true });
      await replaceUnpackedFiles(from, to);
    } else {
      await fs.copyFile(from, to);
    }
  }
}

async function firstUseFixture(legacyBuild?: string, beforeTeamsResponse?: Promise<void>) {
  let currentUser = user;
  const server = createServer(async (req, res) => {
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
    else if (p === "/users/me/teams") {
      // The earlier /users/me session guard must complete before Deck mounts.
      if (beforeTeamsResponse) await beforeTeamsResponse;
      data = [team];
    }
    else if (p === "/system/ping") data = { status: "OK" };
    else if (p.startsWith("/config/client")) data = { CollapsedThreads: "disabled" };
    else if (p.endsWith("/teams/unread")) data = [{ team_id: team.id, msg_count: 0, mention_count: 0 }];
    else if (p.endsWith("/channels/members")) data = [{ user_id: currentUser.id, channel_id: channel.id, last_viewed_at: 0 }];
    else if (p.endsWith("/channels") || p.endsWith("/channels/ids")) data = [channel, secondChannel];
    else if (p.endsWith("/not-found")) { res.writeHead(404).end(); return; }
    else if (p.endsWith("/off-topic") || p.endsWith(secondChannel.id)) data = secondChannel;
    else if (p.includes("/channels/")) data = channel;
    else if (p.includes("/threads")) data = { total: 0, threads: [] };
    else if (p.endsWith("/posts/search") || p.endsWith("/posts")) data = { order: [], posts: {} };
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
    const currentBuild = path.resolve(process.env.DECK_CURRENT_BUILD ?? "dist");
    const extension = legacyBuild ? path.join(profile, "qa-extension") : currentBuild;
    if (legacyBuild) await fs.cp(path.resolve(legacyBuild), extension, { recursive: true });
    const launch = () => chromium.launchPersistentContext(profile!, {
      channel: "chromium", headless: true, viewport: { width: fixtureWidth, height: 860 },
      args: [
        `--disable-extensions-except=${extension}`, `--load-extension=${extension}`,
        "--disable-quic", `--proxy-server=http://127.0.0.1:${proxyPort}`,
        "--proxy-bypass-list=<-loopback>;localhost;127.0.0.1",
        "--host-resolver-rules=MAP localhost 127.0.0.1, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
      ],
    });
    context = await launch();
    const extensionWorker = (browser: BrowserContext) => browser.serviceWorkers()[0] ?? browser.waitForEvent("serviceworker", { timeout: 15_000 });
    let worker = await extensionWorker(context);
    const options = await waitForInstalledOptions(context, worker);
    if (!legacyBuild) await expect(options.getByTestId("options-nav-conn")).toHaveAttribute("aria-current", "page");
    let page = await context.newPage();
    await options.close();
    const set = (values: Record<string, unknown>) => worker.evaluate(values => chrome.storage.local.set(values), values);
    const read = () => worker.evaluate(() => chrome.storage.local.get(null));
    await set({ [serverKey]: origin, "mattermostDeck.language.v1": "en", "mattermostDeck.preferredRailWidth.v1": "420" });

    return {
      get page() { return page; }, origin, alternateOrigin, set, read, dispose,
      probeExistingLayout: async (layoutKey: string) => worker.evaluate(async ({ url, layoutKey }) => {
        const tab = (await chrome.tabs.query({})).find(t => t.url === url);
        if (!tab?.id) return null;
        const [result] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, args: [layoutKey], func: layoutKey =>
          chrome.runtime.sendMessage({ type: "mattermost-deck:write-layout", operation: "initialise", layoutKey, columns: [] }) });
        return result.result;
      }, { url: page.url(), layoutKey }),
      openSecondTab: async () => {
        const tab = await context!.newPage();
        await tab.setViewportSize(page.viewportSize()!);
        await tab.goto(origin + fixturePage + "?deck-second-tab");
        return { page: tab, inspect: () => inspect(worker, tab), click: (selector: string) => click(worker, tab, selector),
          reload: () => tab.reload() };
      },
      remove: (keys: string[]) => worker.evaluate(keys => chrome.storage.local.remove(keys), keys),
      version: () => worker.evaluate(() => chrome.runtime.getManifest().version),
      activeUrl: () => worker.evaluate(async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0]?.url),
      upgrade: async (targetBuild = currentBuild, { refreshWorker = false } = {}) => {
        if (!legacyBuild || !context) throw new Error("Legacy build required");
        const before = new URL(worker.url()).host;
        await page.close();
        await context.close();
        if (refreshWorker) {
          // Unpacked startup can reuse the previous compiled worker despite the
          // new manifest. Displace only the disposable profile's worker cache;
          // leave Local Extension Settings and the extension identity intact.
          const registration = path.join(profile!, "Default", "Service Worker");
          await fs.rename(registration, path.join(profile!, "qa-previous-worker")).catch(error => {
            if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
          });
        }
        // Preserve the absolute unpacked extension path (which supplies its ID).
        // Renaming the whole directory can fail after Chromium exits on Windows.
        await replaceUnpackedFiles(path.resolve(targetBuild), extension);
        context = await launch();
        worker = await extensionWorker(context);
        page = await context.newPage();
        return { before, after: new URL(worker.url()).host };
      },
      review: async (prefix: string, sets?: Record<string, unknown>) => {
        const optionsPage = await context!.newPage();
        try {
          await optionsPage.goto(new URL("options.html", worker.url()).href);
          return await optionsPage.evaluate(({ prefix, sets }) => chrome.runtime.sendMessage({
            type: "mattermost-deck:review-storage", prefix, operation: sets ? "write" : "get", sets,
          }), { prefix, sets });
        } finally { await optionsPage.close(); }
      },
      identity: (value: typeof user) => { currentUser = value; },
      open: async (base = origin, route = fixturePage) => {
        try { return await page.goto(base + route); }
        catch (error) {
          const optionsUrl = new URL("options.html", worker.url()).href;
          // An unpacked downgrade can invoke onInstalled and reuse the blank tab.
          if (!String(error).includes(`interrupted by another navigation to "${optionsUrl}"`)) throw error;
          await page.waitForURL(optionsUrl, { waitUntil: "load" });
          return page.goto(base + route);
        }
      },
      inspect: () => inspect(worker, page),
      click: (selector: string) => click(worker, page, selector),
      doubleClick: (selector: string) => click(worker, page, selector, false, 2),
      focus: async (selector: string) => {
        await page.bringToFront();
        await expect.poll(() => worker.evaluate(async ({ url, selector }) => {
          const tab = (await chrome.tabs.query({})).find(tab => tab.url === url);
          if (!tab?.id) throw new Error("Fixture tab not found");
          const [result] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, args: [selector], func: selector => {
            const host = document.getElementById("mattermost-deck-root");
            const root = host ? (chrome as any).dom.openOrClosedShadowRoot(host) as ShadowRoot : null;
            const target = root?.querySelector<HTMLElement>(selector);
            if (!target || target.matches(":disabled")) return false;
            target.focus();
            return root?.activeElement === target;
          } });
          return result.result;
        }, { url: page.url(), selector }), { message: selector }).toBe(true);
      },
      hover: (selector: string) => click(worker, page, selector, true),
    };
  } catch (error) {
    await dispose();
    throw error;
  }
}

async function inspect(worker: Worker, page: Page) {
  return worker.evaluate(async url => {
    const legacyTitle = ["1.5.0", "1.4.4", "1.3.2"].includes(chrome.runtime.getManifest().version);
    const tab = (await chrome.tabs.query({})).find(tab => tab.url === url);
    if (!tab?.id) return null;
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      args: [legacyTitle],
      func: (legacyTitle) => {
        const host = document.getElementById("mattermost-deck-root");
        const root = host ? (chrome as any).dom.openOrClosedShadowRoot(host) as ShadowRoot : null;
        if (!root) return null;
        const topbar = root.querySelector(".deck-topbar")?.getBoundingClientRect();
        const pane = root.querySelector(".deck-column")?.getBoundingClientRect();
        const drawer = root.querySelector(".deck-drawer-toggle");
        const drawerRect = drawer?.getBoundingClientRect();
        const reopening = drawer?.querySelector(".deck-drawer-reopen");
        const reopenRect = reopening?.getBoundingClientRect();
        const drawerIcon = drawer?.querySelector(".deck-drawer-icon");
        const menu = root.querySelector(".deck-add-menu");
        const menuRect = menu?.getBoundingClientRect();
        const overlappingPane = menuRect && Array.from(root.querySelectorAll(".deck-column")).map(el => el.getBoundingClientRect()).find(
          rect => Math.min(rect.right, menuRect.right) - Math.max(rect.left, menuRect.left) > 5
            && Math.min(rect.bottom, menuRect.bottom) - Math.max(rect.top, menuRect.top) > 5,
        );
        const hit = menuRect && overlappingPane ? root.elementFromPoint(
          (Math.max(menuRect.left, overlappingPane.left) + Math.min(menuRect.right, overlappingPane.right)) / 2,
          (Math.max(menuRect.top, overlappingPane.top) + Math.min(menuRect.bottom, overlappingPane.bottom)) / 2,
        ) : null;
        const savedViewRows = Array.from(root.querySelectorAll(".deck-saved-set-row"));
        const centerY = (el: Element) => {
          const box = el.getBoundingClientRect();
          return box.top + box.height / 2;
        };
        const save = root.querySelector(".deck-save-current-set");
        const removal = root.querySelector(".deck-delete-view-dialog[open]");
        const saveDialog = root.querySelector(".deck-save-view-dialog[open]");
        const hoveredSet = root.querySelector(".deck-saved-set-load:hover");
        const paneRemoval = root.querySelector(".deck-pane-remove-dialog[open]");
        const shellRect = root.querySelector(".deck-shell")?.getBoundingClientRect();
        const inDeckCenter = (dialog: Element | null) => {
          if (!dialog || !shellRect) return false;
          const rect = dialog.getBoundingClientRect();
          const backdrop = getComputedStyle(dialog, "::backdrop").clipPath;
          const centerX = rect.left + rect.width / 2;
          return Math.abs(centerX - (shellRect.left + shellRect.width / 2)) < 1 &&
            Math.abs(centerX - window.innerWidth / 2) > 20 &&
            Math.abs(centerY(dialog) - (shellRect.top + shellRect.height / 2)) < 1 &&
            rect.left >= shellRect.left + 11 && rect.right <= shellRect.right - 11 &&
            backdrop.startsWith("inset(") && backdrop !== "inset(50%)";
        };
        const paneRemovalRect = paneRemoval?.getBoundingClientRect();
        const removeTrigger = root.querySelector(".deck-pane-settings-footer .deck-pane-remove");
        const resizer = root.querySelector(".deck-resizer:not(:disabled)");
        const resizerBox = resizer?.getBoundingClientRect();
        const railHandle = resizerBox && resizer ? (() => {
          const x = resizerBox.left + resizerBox.width / 2;
          const y = resizerBox.top + resizerBox.height / 2;
          return { x, y, active: resizer.contains(root.elementFromPoint(x, y)), width: Number(resizer.getAttribute("aria-valuenow")) };
        })() : null;
        return {
          railHandle,
          drawerControl: drawer && drawerRect && drawerIcon ? {
            expanded: drawer.getAttribute("aria-expanded") === "true",
            focused: root.activeElement === drawer,
            moving: document.body.getAnimations().some(animation => animation instanceof CSSTransition
              && animation.transitionProperty === "--mattermost-deck-visual-offset-width"),
            width: drawerRect.width,
            height: drawerRect.height,
            x: drawerRect.left + drawerRect.width / 2,
            bottomY: drawerRect.bottom - 16,
            bottomHit: drawer.contains(root.elementFromPoint(drawerRect.left + drawerRect.width / 2, drawerRect.bottom - 16)),
            arrow: getComputedStyle(drawerIcon).transform,
            cap: reopening && reopenRect ? {
              topInset: Math.round(reopenRect.top - drawerRect.top), width: reopenRect.width, height: reopenRect.height,
              centerOffset: Math.round(reopenRect.left + reopenRect.width / 2 - drawerRect.left - drawerRect.width / 2) || 0,
              label: reopening.textContent?.trim(),
            } : null,
          } : null,
          setMenu: menu ? {
            icons: menu.querySelectorAll(".deck-layout-mode .deck-view-menu-icon, .deck-fit-pane-widths .deck-view-menu-icon, .deck-save-current-set .deck-view-menu-icon").length,
            centered: savedViewRows.length > 0 && savedViewRows.every(row => Math.abs(centerY(row.children[0]) - centerY(row.children[1])) < 1),
            helpFocused: save != null && root.activeElement === save,
            inlineInfo: !!save?.querySelector(".deck-saved-set-info"),
            tooltip: root.querySelector(".deck-pointer-tooltip")?.textContent ?? null,
          } : null,
          setHover: !!hoveredSet && getComputedStyle(hoveredSet).backgroundColor !== getComputedStyle(root.querySelector(".deck-saved-set-load:not(:hover)") ?? hoveredSet).backgroundColor,
          removal: removal ? { text: removal.textContent, cancelFocused: root.activeElement === removal.querySelector("button[type=button]"), centeredInDeck: inDeckCenter(removal) } : null,
          paneRemoval: paneRemoval && paneRemovalRect && shellRect ? {
            text: paneRemoval.textContent, cancelFocused: root.activeElement === paneRemoval.querySelector("button"),
            centered: Math.abs((paneRemovalRect.left + paneRemovalRect.right) - (shellRect.left + shellRect.right)) < 2 &&
              Math.abs((paneRemovalRect.top + paneRemovalRect.bottom) - (shellRect.top + shellRect.bottom)) < 2,
            fits: paneRemovalRect.left >= shellRect.left + 11 && paneRemovalRect.right <= shellRect.right - 11,
          } : null,
          hasPaneOverflow: !!root.querySelector(".deck-pane-settings-header [aria-expanded]"),
          hasBottomRemove: !!removeTrigger?.parentElement?.matches(".deck-pane-settings-footer:last-child"),
          removeTriggerFocused: !!removeTrigger && root.activeElement === removeTrigger,
          saveDialog: !!saveDialog,
          saveDialogCentered: inDeckCenter(saveDialog),
          saveNameFocused: !!saveDialog && root.activeElement === saveDialog.querySelector("input"),
          paneShadow: pane ? getComputedStyle(root.querySelector(".deck-column")!).boxShadow : null,
          autoPaneWidths: root.querySelector(".deck-columns")?.hasAttribute("data-auto-pane-widths"),
          headerMenu: menu ? (() => {
            const paneButtons = [...menu.querySelectorAll<HTMLElement>("[data-pane-add-kind]")];
            const quick = paneButtons.find(button => button.dataset.paneAddKind === "currentChannel");
            const normal = paneButtons.find(button => button.dataset.paneAddKind === "mentions");
            const placement = menu.querySelector('.deck-add-placement[role="group"]');
            return {
              location: placement?.querySelector(".deck-add-placement-label")?.textContent?.trim(),
              locationAccessibleName: placement?.getAttribute("aria-label"),
              selectedDestination: placement?.querySelector('button[aria-pressed="true"]')?.textContent?.trim(),
              selectedDestinationRow: placement?.querySelector('button[aria-pressed="true"]')?.getAttribute("data-add-target-row"),
              focusedDestination: placement?.querySelector("button:focus-visible")?.textContent?.trim(),
              previewedRows: Array.from(root.querySelectorAll<HTMLElement>("[data-deck-add-preview-row]"))
                .filter(row => getComputedStyle(row.querySelector(":scope > .deck-pane-frame > .deck-column") ?? row).outlineStyle === "solid")
                .map(row => row.dataset.deckAddPreviewRow),
              heading: menu.querySelector(".deck-more-menu-heading > span:first-child")?.textContent?.trim(),
              status: menu.querySelector(".deck-more-menu-status")?.textContent?.trim(),
              groups: [...menu.querySelectorAll<HTMLElement>("[data-deck-menu-section]")].map(group => group.dataset.deckMenuSection),
              commands: [...menu.querySelectorAll<HTMLElement>("[data-deck-menu-action]")].map(action => action.dataset.deckMenuAction),
              kinds: paneButtons.map(button => button.dataset.paneAddKind),
              quickAccent: !!quick && !!normal && getComputedStyle(quick).backgroundColor !== getComputedStyle(normal).backgroundColor,
              actionsHaveHelp: paneButtons.length > 0 && paneButtons.every(button => Boolean(button.getAttribute("aria-description") && button.dataset.deckTooltip)),
              recent: menu.querySelector("[data-deck-menu-section=recent]")?.textContent,
            };
          })() : null,
          popup: menu ? {
            width: menuRect?.width,
            overlaps: !!overlappingPane,
            inFront: !!hit && menu.contains(hit),
            opaque: /^rgb\(/.test(getComputedStyle(menu).backgroundColor),
            paneLeft: topbar && pane ? Math.round(pane.left - topbar.left) : null,
            paneGap: topbar && pane ? Math.round(pane.top - topbar.bottom) : null,
            paneTopPadding: Number.parseFloat(getComputedStyle(root.querySelector(".deck-column")!).paddingTop),
            drawerClickable: !!drawerRect && !!drawer?.contains(root.elementFromPoint(drawerRect.x + drawerRect.width / 2, drawerRect.y + drawerRect.height / 2)),
          } : null,
          paneSettings: [...root.querySelectorAll<HTMLElement>(".deck-pane-settings:popover-open")].map(settings => {
            const bounds = settings.getBoundingClientRect();
            const center = root.elementFromPoint(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2);
            return {
              paneId: settings.closest<HTMLElement>("[data-pane-id]")?.dataset.paneId,
              visible: getComputedStyle(settings).visibility === "visible",
              onTop: Boolean(center && settings.contains(center)),
            };
          }),
          undoConflict: root.querySelector("[data-pane-undo-conflict] [role=status]")?.textContent ?? "",
          splitEnabled: (() => {
            const button = root.querySelector<HTMLButtonElement>('[data-merged-watch-split="all"]');
            const r = button?.getBoundingClientRect();
            return Boolean(button && !button.disabled && r && button.contains(root.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)));
          })(),
          paneSetupActions: root.querySelectorAll(".deck-pane-setup-empty button").length,
          postRects: [...root.querySelectorAll<HTMLElement>(".deck-list-viewport")].map(el => {
            const rect = el.getBoundingClientRect();
            return { x: rect.x, y: rect.y, height: rect.height, top: el.scrollTop };
          }),
          firstUseBanner: !!root.querySelector(".deck-first-use"),
          featureNotice: root.querySelector(".deck-feature-update")?.textContent ?? null,
          featureNoticeSpacing: (() => {
            const notice = root.querySelector(".deck-feature-update")?.getBoundingClientRect();
            const firstPane = root.querySelector(".deck-pane-frame")?.getBoundingClientRect();
            return notice && topbar && firstPane
              ? { headerGap: Math.round(notice.top - topbar.bottom), paneGap: Math.round(firstPane.top - notice.bottom) }
              : null;
          })(),
          widthHandles: root.querySelectorAll(".deck-column-resize").length,
          widthLocks: [...root.querySelectorAll<HTMLElement>("[data-pane-width-locked]")].map(frame => frame.dataset.paneId),
          storageAlert: root.querySelector('.deck-favorites-error[role="alert"]')?.textContent ?? null,
          fullHeightPane: root.querySelector<HTMLElement>("[data-pane-full-height]")?.dataset.paneId,
          paneWidthMode: root.querySelector("[data-pane-width-mode][aria-pressed=true]")?.getAttribute("data-pane-width-mode"),
          split: root.querySelector(".deck-row-resize")?.getAttribute("aria-valuenow"),
          paneIds: [...root.querySelectorAll<HTMLElement>(".deck-pane-frame")].map(frame => frame.dataset.paneId),
          banners: root.querySelectorAll(".deck-first-use, .deck-layout-tip").length,
          review: !!root.querySelector('[data-deck-mention-review="true"]'),
          twoRows: !!root.querySelector(".deck-columns--two-rows"),
          addRow: root.querySelector(".deck-row-add-button")?.getAttribute("data-deck-tooltip"),
          bounds: Array.from(root.querySelectorAll(".deck-pane-frame"), frame => {
            const { top, left, width } = frame.getBoundingClientRect();
            return { top, left, width };
          }),
          // Older tagged releases used a heading, but require the interactive title on the current build.
          titles: Array.from(root.querySelectorAll(legacyTitle ? ".deck-column-heading h2" : ".deck-column-heading [data-pane-settings-toggle]"), title => title.textContent),
        };
      },
    });
    return result.result;
  }, page.url());
}

test("new install starts with normal mentions and the open channel in one row, without banners", async ({}, testInfo) => {
  const fixture = await firstUseFixture();
  try {
    await fixture.open();
    await expect.poll(fixture.inspect, { timeout: 15_000 }).toMatchObject({
      banners: 0, review: false, twoRows: false, addRow: "Add a row below",
      titles: ["@Mentions", "Town Square"],
    });
    const { bounds } = (await fixture.inspect())!;
    expect(bounds).toHaveLength(2);
    expect(Math.abs(bounds[1].top - bounds[0].top)).toBeLessThan(3);
    expect(bounds[1].left).toBeGreaterThan(bounds[0].left);
    const key = scopedLayout(fixture.origin);
    const original = (await fixture.read())[key];
    expect(original).toEqual([
      { id: "mentions", type: "mentions" },
      { id: "channel-watch", type: "channelWatch", channelId: channel.id, teamId: team.id },
    ]);
    await fixture.page.screenshot({ path: testInfo.outputPath("automatic-start.png") });

    await fixture.open(fixture.origin, "/testteam/channels/off-topic");
    await expect.poll(fixture.inspect, { timeout: 15_000 }).toMatchObject({ titles: ["@Mentions", "Town Square"] });
    expect((await fixture.read())[key]).toEqual(original);

    fixture.identity(other);
    await fixture.page.reload();
    await expect.poll(fixture.inspect, { timeout: 15_000 }).toMatchObject({ titles: ["@Mentions", "Off Topic"], banners: 0 });
    expect((await fixture.read())[scopedLayout(fixture.origin, other.id)]).toEqual([
      { id: "mentions", type: "mentions" },
      { id: "channel-watch", type: "channelWatch", channelId: secondChannel.id, teamId: team.id },
    ]);
    await fixture.set({ [serverKey]: fixture.alternateOrigin });
    await fixture.open(fixture.alternateOrigin);
    await expect.poll(async () => (await fixture.read())[scopedLayout(fixture.alternateOrigin, other.id)]).toBeDefined();
  } finally { await fixture.dispose(); }
});

test("auto width saves to the first-use layout without changing other accounts", async () => {
  const fixture = await firstUseFixture();
  try {
    await fixture.page.setViewportSize({ width: 1680, height: 960 });
    await fixture.set({ "mattermostDeck.preferredRailWidth.v1": "850" });
    const views = 'button[aria-controls="mattermost-deck-views-menu"]';
    const firstMode = scopedLayout(fixture.origin) + ":autoFitPaneWidths";
    const otherMode = scopedLayout(fixture.origin, other.id) + ":autoFitPaneWidths";
    const legacyMode = "mattermostDeck.autoFitPaneWidths.v1";

    await fixture.open();
    await expect.poll(fixture.inspect).toMatchObject({ titles: ["@Mentions", "Town Square"] });
    await fixture.click(views);
    await fixture.click('[data-pane-width-mode="auto"]');
    await expect.poll(fixture.inspect).toMatchObject({ paneWidthMode: "auto", autoPaneWidths: true });
    await expect.poll(async () => (await fixture.read())[firstMode]).toBe(true);
    expect((await fixture.read())[legacyMode]).toBeUndefined();

    fixture.identity(other);
    await fixture.page.reload();
    await expect.poll(fixture.inspect).toMatchObject({ titles: ["@Mentions", "Town Square"] });
    await fixture.click(views);
    await fixture.click('[data-pane-width-mode="auto"]');
    await expect.poll(async () => (await fixture.read())[otherMode]).toBe(true);
    await expect.poll(fixture.inspect).toMatchObject({ paneWidthMode: "auto", autoPaneWidths: true });
    await fixture.click('[data-pane-width-mode="manual"]');
    await expect.poll(async () => (await fixture.read())[otherMode]).toBe(false);
    expect((await fixture.read())[firstMode]).toBe(true);
    expect((await fixture.read())[legacyMode]).toBeUndefined();

    fixture.identity(user);
    await fixture.page.reload();
    await expect.poll(fixture.inspect).toMatchObject({ titles: ["@Mentions", "Town Square"], autoPaneWidths: true });
  } finally { await fixture.dispose(); }
});

test("the collapsed Deck shows a top arrow and the whole rail remains one control", async () => {
  let releaseIdentity = () => {};
  const identityReady = new Promise<void>(resolve => { releaseIdentity = resolve; });
  const fixture = await firstUseFixture(undefined, identityReady);
  const drawer = ".deck-drawer-toggle";
  const control = async () => (await fixture.inspect())?.drawerControl;
  // The expansion moves the button horizontally; a measured center is usable only after it settles.
  const clickSettled = async (selector: string, expanded: boolean) => {
    await fixture.page.bringToFront();
    await expect.poll(() => fixture.page.evaluate(() => document.hasFocus())).toBe(true);
    await expect.poll(control).toMatchObject({ expanded, moving: false });
    await fixture.click(selector);
  };
  try {
    await fixture.open();
    await expect.poll(control).toMatchObject({ expanded: true, width: 28, height: 28, arrow: "none", cap: null });
    await clickSettled(drawer, true);
    await expect.poll(control).toMatchObject({
      expanded: false, focused: true, moving: false, bottomHit: true, arrow: "matrix(-1, 0, 0, -1, 0, 0)",
      cap: { topInset: 12, centerOffset: 0, width: 28, height: 28, label: "" },
    });

    const rail = (await control())!;
    expect(rail.height).toBeGreaterThan(500);
    // Hold account hydration at the teams response until after the user closes
    // Deck. Finishing it must not remount the already-focused rail.
    const layout = scopedLayout(fixture.origin);
    expect((await fixture.read())[layout]).toBeUndefined();
    releaseIdentity();
    await expect.poll(async () => (await fixture.read())[layout], { timeout: 15_000 }).toBeDefined();
    await expect.poll(control).toMatchObject({ expanded: false, focused: true, moving: false });
    await fixture.page.keyboard.press("Enter");
    await expect.poll(control).toMatchObject({ expanded: true, cap: null });

    await clickSettled(drawer, true);
    await expect.poll(control).toMatchObject({ expanded: false, moving: false, bottomHit: true });
    const settledRail = (await control())!;
    await fixture.page.mouse.click(settledRail.x, settledRail.bottomY);
    await expect.poll(control).toMatchObject({ expanded: true, cap: null });

    await clickSettled(drawer, true);
    await expect.poll(control).toMatchObject({ expanded: false, focused: true });
    await fixture.page.keyboard.press("Enter");
    await expect.poll(control).toMatchObject({ expanded: true });

    await clickSettled(drawer, true);
    await expect.poll(control).toMatchObject({ expanded: false });
    await clickSettled(drawer + " .deck-drawer-reopen", false);
    await expect.poll(control).toMatchObject({ expanded: true });
  } finally { releaseIdentity(); await fixture.dispose(); }
});

test("first visit outside a channel waits for an actual channel", async () => {
  const fixture = await firstUseFixture();
  try {
    await fixture.open(fixture.origin, "/testteam/channels/not-found");
    await expect.poll(fixture.inspect).toMatchObject({ titles: expect.arrayContaining(["@Mentions"]), banners: 0 });
    const key = scopedLayout(fixture.origin);
    expect((await fixture.read())[key]).toBeUndefined();
    await fixture.page.evaluate(() => history.pushState(null, "", "/testteam/channels/off-topic"));
    await expect.poll(fixture.inspect, { timeout: 15_000 }).toMatchObject({ titles: ["@Mentions", "Off Topic"] });
    expect((await fixture.read())[key]).toEqual([
      { id: "mentions", type: "mentions" },
      { id: "channel-watch", type: "channelWatch", channelId: secondChannel.id, teamId: team.id },
    ]);
  } finally { await fixture.dispose(); }
});

for (const kind of ["layout", "saved views", "removed panes", "skipped setup", "update"] as const) {
  test(`preserves ${kind} without showing retired banners`, async () => {
    const fixture = await firstUseFixture();
    const existing = [{ id: "existing-pane", type: "favorites" }];
    const key = scopedLayout(fixture.origin);
    const [storage, data] = {
      layout: [layoutKey, existing],
      "saved views": [viewsKey, [{ id: "existing-view", name: "Existing", columns: existing }]],
      "removed panes": [key, []],
      "skipped setup": [key.replace(/:layout$/, ":decision"), "skip"],
      update: ["mattermostDeck.firstUseEligible.v1", false],
    }[kind] as [string, unknown];
    try {
      await fixture.set({ [storage]: data });
      await fixture.open();
      await expect.poll(fixture.inspect, { timeout: 15_000 }).toMatchObject({
        banners: 0, twoRows: false,
        ...(kind === "removed panes" ? { bounds: [] } : { titles: expect.arrayContaining([kind === "layout" ? "Favorites" : "@Mentions"]) }),
      });
      const stored = await fixture.read();
      expect(stored[storage]).toEqual(data);
      expect(stored[key]).toEqual(kind === "removed panes" ? [] : undefined);
    } finally { await fixture.dispose(); }
  });
}

async function click(worker: Worker, page: Page, selector: string, hover = false, clickCount = 1) {
  const bounds = await worker.evaluate(async ({ url, selector }) => {
    const tab = (await chrome.tabs.query({})).find(tab => tab.url === url);
    if (!tab?.id) return null;
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id }, args: [selector],
      func: selector => {
        const host = document.getElementById("mattermost-deck-root");
        const root = host ? (chrome as any).dom.openOrClosedShadowRoot(host) as ShadowRoot : null;
        const target = root?.querySelector(selector);
        if (target?.closest(".deck-add-menu")) target.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
        const rect = target?.getBoundingClientRect();
        return rect && rect.width && rect.height ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : null;
      },
    });
    return result.result;
  }, { url: page.url(), selector });
  expect(bounds, selector).toBeTruthy();
  if (hover) await page.mouse.move(bounds!.x, bounds!.y);
  else if (clickCount === 2) await page.mouse.dblclick(bounds!.x, bounds!.y);
  else await page.mouse.click(bounds!.x, bounds!.y);
}

for (const compact of [false, true]) {
  test(`header Add can create a pane on the right or a new row below (${compact ? "compact" : "full"} header)`, async ({}, testInfo) => {
    const fixture = await firstUseFixture();
    try {
      await fixture.page.setViewportSize({ width: 1800, height: 950 });
      await fixture.set({ "mattermostDeck.preferredRailWidth.v1": compact ? "430" : "850", "mattermostDeck.autoFitPaneWidths.v1": false });
      await fixture.open();
      await expect.poll(fixture.inspect).toMatchObject({ titles: ["@Mentions", "Town Square"] });
      const menuId = compact ? "mattermost-deck-actions-menu" : "mattermost-deck-add-menu";
      const trigger = `button[aria-controls="${menuId}"]`;
      const menu = "#" + menuId;
      const rightEnd = menu + ' [data-add-target-row="0"]';
      const newRow = menu + " .deck-add-placement-new-row";
      const menuState = async () => (await fixture.inspect())?.headerMenu;
      await fixture.click(trigger);
      // The two unassigned starter panes have one visual row; its selected chip must outline row 0.
      await expect.poll(menuState).toMatchObject({
        selectedDestination: "Right end", selectedDestinationRow: "0", previewedRows: ["0"],
      });
      await fixture.page.screenshot({ path: testInfo.outputPath("header-add-placement.png") });
      await fixture.click(newRow);
      await expect.poll(menuState).toMatchObject({ selectedDestination: "New row", previewedRows: [] });
      await fixture.hover(rightEnd);
      await expect.poll(menuState).toMatchObject({ selectedDestination: "New row", previewedRows: ["0"] });
      await fixture.hover(trigger);
      await fixture.page.keyboard.press("Shift+Tab");
      await expect.poll(menuState).toMatchObject({
        selectedDestination: "New row", focusedDestination: "Right end", previewedRows: ["0"],
      });
      await fixture.page.keyboard.press("Space");
      await expect.poll(menuState).toMatchObject({
        selectedDestination: "Right end", previewedRows: ["0"],
      });
      await fixture.click(menu + ' [data-pane-add-kind="mentions"]');
      await expect.poll(async () => (await fixture.inspect())?.bounds.length).toBe(3);
      expect((await fixture.inspect())?.twoRows).toBe(false);
      await fixture.click(trigger);
      await fixture.click(newRow);
      await expect.poll(menuState).toMatchObject({ selectedDestination: "New row", previewedRows: [] });
      await fixture.click(menu + ' [data-pane-add-kind="mentions"]');
      await expect.poll(fixture.inspect).toMatchObject({ twoRows: true });
      const { bounds } = (await fixture.inspect())!;
      expect(bounds).toHaveLength(4);
      expect(bounds[1].top).toBe(bounds[0].top);
      expect(bounds[2].top).toBe(bounds[0].top);
      expect(bounds[3].top).toBeGreaterThan(bounds[0].top);
      await fixture.page.reload();
      await expect.poll(fixture.inspect).toMatchObject({ twoRows: true });
      await fixture.click(trigger);
      await expect.poll(menuState).toMatchObject({
        selectedDestination: "Row 2", selectedDestinationRow: "1", previewedRows: ["1"],
      });
    } finally { await fixture.dispose(); }
  });
}

test("pane settings overlay only opens automatically after adding an unconfigured pane", async () => {
  const fixture = await firstUseFixture();
  try {
    await fixture.page.setViewportSize({ width: 1800, height: 880 });
    await fixture.set({ "mattermostDeck.preferredRailWidth.v1": "850", "mattermostDeck.railWidth.v1": 850 });
    await fixture.open();
    await expect.poll(fixture.inspect).toMatchObject({ titles: ["@Mentions", "Town Square"], paneSettings: [], paneSetupActions: 0 });
    const before = (await fixture.inspect())!;
    await fixture.click(".deck-column--channel [data-pane-settings-toggle]");
    await expect.poll(async () => (await fixture.inspect())?.paneSettings).toEqual([
      { paneId: before.paneIds[1], visible: true, onTop: true },
    ]);
    expect((await fixture.inspect())?.postRects).toEqual(before.postRects);
    await fixture.page.keyboard.press("Escape");
    await expect.poll(async () => (await fixture.inspect())?.paneSettings).toEqual([]);

    const trigger = 'button[aria-controls="mattermost-deck-add-menu"]';
    const menu = "#mattermost-deck-add-menu";
    await fixture.click(trigger);
    await fixture.click(menu + ' [data-pane-add-kind="mentions"]');
    await expect.poll(async () => (await fixture.inspect())?.paneIds.length).toBe(3);
    expect((await fixture.inspect())?.paneSettings).toEqual([]);

    await fixture.click(trigger);
    await fixture.click(menu + ' [data-pane-add-kind="channelWatch"]');
    await expect.poll(async () => (await fixture.inspect())?.paneSettings).toEqual([
      { paneId: expect.any(String), visible: true, onTop: true },
    ]);
    const fresh = (await fixture.inspect())?.paneSettings[0].paneId;
    expect(fresh).not.toBe(before.paneIds[1]);
    await fixture.page.keyboard.press("Escape");
    await expect.poll(fixture.inspect).toMatchObject({ paneSettings: [], paneSetupActions: 1 });
    await fixture.click(".deck-pane-setup-empty button");
    await expect.poll(async () => (await fixture.inspect())?.paneSettings[0]?.paneId).toBe(fresh);
    await fixture.click(".deck-pane-settings .deck-watch-current");
    await expect.poll(fixture.inspect).toMatchObject({ paneSettings: [], paneSetupActions: 0 });

    await fixture.click(trigger);
    await fixture.click(menu + ' [data-pane-add-kind="channelWatch"]');
    await expect.poll(async () => (await fixture.inspect())?.paneSettings).toHaveLength(1);
    await fixture.page.reload();
    await expect.poll(fixture.inspect).toMatchObject({ paneSettings: [], paneSetupActions: 1 });
  } finally { await fixture.dispose(); }
});

test("an open settings popover leaves the Deck resize handle usable", async () => {
  const fixture = await firstUseFixture();
  try {
    await fixture.page.setViewportSize({ width: 1600, height: 600 });
    await fixture.set({ [layoutKey]: [{ id: "mentions", type: "mentions", width: 200 }],
      "mattermostDeck.preferredRailWidth.v1": "420" });
    await fixture.open();
    await expect.poll(fixture.inspect, { timeout: 20_000 }).toMatchObject({ paneIds: ["mentions"] });
    await fixture.click('[data-pane-id="mentions"] [data-pane-settings-toggle]');
    await expect.poll(fixture.inspect).toMatchObject({
      paneSettings: [{ paneId: "mentions", visible: true, onTop: true }],
      railHandle: { active: true },
    });
    const { x, y, width } = (await fixture.inspect())!.railHandle!;
    await fixture.page.mouse.move(x, y);
    await fixture.page.mouse.down();
    await fixture.page.mouse.move(x - 40, y, { steps: 4 });
    await fixture.page.mouse.up();
    await expect.poll(fixture.inspect).toMatchObject({ paneSettings: [], railHandle: { width: width + 40 } });
  } finally { await fixture.dispose(); }
});

test("removing a named pane requires confirmation and preserves other panes", async () => {
  const fixture = await firstUseFixture();
  const watch = '[data-pane-id="watch"]';
  try {
    await fixture.page.setViewportSize({ width: 1800, height: 880 });
    await fixture.set({ [layoutKey]: [
      { id: "watch", type: "channelWatch", teamId: team.id, channelId: channel.id, customTitle: "Release watch" },
      { id: "mentions", type: "mentions" },
    ], "mattermostDeck.preferredRailWidth.v1": "850" });
    await fixture.open();
    await expect.poll(fixture.inspect).toMatchObject({ paneIds: ["watch", "mentions"], paneRemoval: null });
    const storedBefore = (await fixture.read())[layoutKey];
    await fixture.click(watch + " [data-pane-settings-toggle]");
    await expect.poll(fixture.inspect).toMatchObject({ hasPaneOverflow: false, hasBottomRemove: true, paneRemoval: null });
    await fixture.click(watch + " .deck-pane-remove");
    await expect.poll(fixture.inspect).toMatchObject({
      paneIds: ["watch", "mentions"], paneRemoval: { text: expect.stringContaining("Release watch"), cancelFocused: true, centered: true, fits: true },
    });
    await fixture.page.setViewportSize({ width: 1040, height: 520 });
    await expect.poll(fixture.inspect).toMatchObject({ paneRemoval: { centered: true, fits: true, cancelFocused: true } });
    // Restore the wide fixture before canceling so the original settings anchor is still visible.
    await fixture.page.setViewportSize({ width: 1800, height: 880 });
    await expect.poll(fixture.inspect).toMatchObject({ paneRemoval: { centered: true, fits: true } });
    await fixture.page.keyboard.press("Escape");
    await expect.poll(fixture.inspect).toMatchObject({ paneRemoval: null, removeTriggerFocused: true, paneIds: ["watch", "mentions"], paneSettings: [expect.objectContaining({ paneId: "watch" })] });
    expect((await fixture.read())[layoutKey]).toEqual(storedBefore);
    await fixture.click(watch + " .deck-pane-remove");
    await fixture.click(".deck-pane-remove-confirm");
    await expect.poll(fixture.inspect).toMatchObject({ paneRemoval: null, paneIds: ["mentions"] });
    await expect.poll(async () => ((await fixture.read())[layoutKey] as Array<{id: string}>).map(pane => pane.id)).toEqual(["mentions"]);
    await fixture.page.reload();
    await expect.poll(fixture.inspect).toMatchObject({ paneIds: ["mentions"] });
  } finally { await fixture.dispose(); }
});

for (const version of ["1.5.0", "1.4.4", "1.3.2"] as const) {
  const legacyBuild = process.env["DECK_LEGACY_" + version.replaceAll(".", "_")];
  test(`preserves panes, row size and saved sets across a same-profile ${version} upgrade`, async () => {
    test.skip(!legacyBuild, "Set DECK_LEGACY_" + version.replaceAll(".", "_") + " to a build of the tagged release");
    const fixture = await firstUseFixture(legacyBuild);
    const modeKey = "mattermostDeck.layoutMode.v1";
    const splitKey = "mattermostDeck.rowSplit.v1";
    const paneConfig = [
      { id: "watch", type: "channelWatch", teamId: team.id, channelId: channel.id, width: 340, row: 0, customTitle: "Primary desk" },
      { id: "mentions", type: "mentions", row: 1 },
      { id: "favorites", type: "favorites", row: 1, customTitle: "Keep for later" },
    ];
    const saved = [{ id: "preset-a", name: "Older setup", columns: paneConfig, layoutMode: "twoRows", rowSplit: 63 }];
    try {
      await fixture.page.setViewportSize({ width: 1800, height: 950 });
      expect(await fixture.version()).toBe(version);
      const retained = { [layoutKey]: paneConfig, [viewsKey]: saved, [modeKey]: "twoRows", [splitKey]: 63,
        "mattermostDeck.postDisplayStyle.v1": "compact", "mattermostDeck.theme.v1": "dark" };
      await fixture.set(retained);
      await fixture.open();
      await expect.poll(fixture.inspect, { timeout: 25_000 }).toMatchObject({
        twoRows: true, titles: expect.arrayContaining(["Primary desk", "Keep for later"]),
      });
      const prior = await fixture.read();
      const extensionId = await fixture.upgrade();
      expect(await fixture.version()).toBe(APP_VERSION);
      await fixture.page.setViewportSize({ width: 1800, height: 950 });
      // Chromium does not dispatch the Store update notice for an unpacked version swap.
      // Assert the original extension identity and retained data instead.
      await fixture.open();
      await expect.poll(fixture.inspect, { timeout: 25_000 }).toMatchObject({
        twoRows: true, firstUseBanner: false, titles: expect.arrayContaining(["Primary desk", "Keep for later"]),
        paneIds: ["watch", "mentions", "favorites"], split: "63",
      });
      expect(extensionId.after).toBe(extensionId.before);
      const after = await fixture.read();
      for (const key of Object.keys(retained)) expect(after[key]).toEqual(prior[key]);
      expect(after[scopedLayout(fixture.origin)]).toBeUndefined();
    } finally { await fixture.dispose(); }
  });
}


test("1.6.2 existing scoped desk survives update and protects newer edits from split Undo", async ({}, info) => {
  const stockBuild = process.env.DECK_LEGACY_1_6_2;
  test.skip(!stockBuild, "Set DECK_LEGACY_1_6_2 to the verified Store archive extracted with its loopback QA grant");
  const fixture = await firstUseFixture(stockBuild);
  try {
    const key = scopedLayout(fixture.origin);
    const generation = "12345678-1234-4234-8234-123456789abc";
    const panes = [
      { id: "watch", type: "mergedWatch", teamId: team.id, channelIds: [channel.id, secondChannel.id], customTitle: "Existing watch",
        row: 0, width: 335, autoWidthLock: 315, autoWidthLockGeneration: generation },
      { id: "mentions", type: "mentions", customTitle: "Saved mentions", row: 1, width: 275 },
    ];
    const workspace = {
      [key]: panes, [key + ":mode"]: "twoRows", [key + ":rowSplit"]: 63,
      [key + ":autoFitPaneWidths"]: true, [key + ":autoFitPaneWidths:lockGeneration"]: generation,
      [viewsKey]: [{ id: "preset", name: "Working desk", columns: panes, layoutMode: "twoRows", rowSplit: 63, autoFitPaneWidths: true }],
      "mattermostDeck.preferredRailWidth.v1": "1040", "mattermostDeck.theme.v1": "dark",
    };
    const openDesk = async () => {
      await fixture.page.setViewportSize({ width: 1800, height: 950 });
      await fixture.open();
      await expect.poll(fixture.inspect, { timeout: 25_000 }).toMatchObject({
        twoRows: true, split: "63", autoPaneWidths: true, widthLocks: ["watch"], firstUseBanner: false,
        paneIds: ["watch", "mentions"], titles: expect.arrayContaining(["Existing watch", "@Saved mentions"]),
      });
    };
    expect(await fixture.version()).toBe("1.6.2");
    await fixture.set(workspace);
    await openDesk();
    const before = await fixture.read();
    expect(before[key]).toEqual(panes);
    const id = await fixture.upgrade(undefined, { refreshWorker: true });
    expect(id.before).toBe(id.after);
    expect(await fixture.version()).toBe(process.env.DECK_UPGRADE_TARGET_VERSION ?? APP_VERSION);
    await openDesk();
    const after = await fixture.read();
    for (const k of Object.keys(workspace)) expect(after[k], k).toEqual(before[k]);
    expect(after[layoutKey]).toBeUndefined();

    expect(await fixture.probeExistingLayout(key)).toMatchObject({ success: true, outcome: "exists" });
    const scope = '[data-pane-id="watch"]';
    await fixture.click(scope + " [data-pane-settings-toggle]");
    await expect.poll(fixture.inspect).toMatchObject({ paneSettings: [{ paneId: "watch", visible: true, onTop: true }], splitEnabled: true });
    await fixture.page.screenshot({ path: info.outputPath("before-split.png") });
    await fixture.click('[data-merged-watch-split="all"]');
    await fixture.page.screenshot({ path: info.outputPath("after-split.png") });
    await expect.poll(fixture.inspect).toMatchObject({ paneIds: ["watch", expect.not.stringMatching(/^(?:watch|mentions)$/), "mentions"] });
    const readPanes = async () => (await fixture.read())[key] as Array<{ id: string; channelId?: string; customTitle?: string }>;
    await expect.poll(async () => (await readPanes()).map(p => p.channelId ?? "-"))
      .toEqual([channel.id, secondChannel.id, "-"]);
    expect((await readPanes())[0]).toMatchObject({ id: "watch", width: 335, autoWidthLock: 315, row: 0 });

    const second = await fixture.openSecondTab();
    await expect.poll(second.inspect).toMatchObject({ paneIds: (await readPanes()).map(p => p.id), twoRows: true });
    await second.click('[data-pane-id="mentions"] [data-pane-settings-toggle]');
    await expect.poll(second.inspect).toMatchObject({ paneSettings: [{ paneId: "mentions", visible: true, onTop: true }] });
    await second.click('[data-pane-id="mentions"] .deck-pane-rename-action');
    await second.click('.deck-rename-dialog input');
    await second.page.keyboard.press("ControlOrMeta+a");
    await second.page.keyboard.insertText("Newer edit in tab B");
    await second.page.keyboard.press("Enter");
    await expect.poll(async () => (await readPanes()).find(p => p.id === "mentions")?.customTitle).toBe("Newer edit in tab B");
    const latest = await readPanes();

    await fixture.page.bringToFront();
    await fixture.click("[data-pane-merge-undo] button");
    await expect.poll(async () => (await fixture.inspect())?.undoConflict).toMatch(/\S/);
    expect(await readPanes()).toEqual(latest);
    await fixture.page.reload();
    await expect.poll(fixture.inspect).toMatchObject({
      paneIds: latest.map(p => p.id), twoRows: true, split: "63", widthLocks: ["watch"],
      titles: expect.arrayContaining(["@Newer edit in tab B"]),
    });
    const final = await fixture.read();
    expect(final[key]).toEqual(latest);
    for (const k of Object.keys(workspace).filter(k => k !== key)) expect(final[k], k).toEqual(before[k]);
    expect(final[layoutKey]).toBeUndefined();
  } finally { await fixture.dispose(); }
});


test("1.4.4 and the current build share old-representable state across a same-profile rollback round trip", async () => {
  const legacy = process.env.DECK_LEGACY_1_4_4;
  test.skip(!legacy, "Set DECK_LEGACY_1_4_4 to a build of the tagged release");
  test.setTimeout(120_000);
  const fixture = await firstUseFixture(legacy);
  const scope = `${encodeURIComponent(fixture.origin)}:${user.id}`;
  const favoriteKey = `mattermostDeck.favorites.v1:${scope}`;
  const prefix = `mattermostDeck.mentionReview.v1:${scope}:`;
  const postId = "m".repeat(26);
  const favorite = { id: postId, revision: "rollback-test", addedAt: Date.now() };
  const columns = [
    { id: "watch", type: "channelWatch", channelId: channel.id, teamId: team.id, width: 340 },
    { id: "mentions", type: "mentions", width: 320 },
  ];
  const saved = [{ id: "preset", name: "Rollback setup", columns, layoutMode: "row", rowSplit: 50 }];
  const decision = { [`${prefix}confirmed:${postId}`]: Date.now() };
  try {
    await fixture.page.setViewportSize({ width: 1800, height: 950 });
    await fixture.set({ [layoutKey]: columns, [viewsKey]: saved, [favoriteKey]: [favorite],
      "mattermostDeck.preferredRailWidth.v1": "850", "mattermostDeck.layoutMode.v1": "row" });
    expect(await fixture.review(prefix, decision)).toMatchObject({ success: true });
    await fixture.open();
    await expect.poll(fixture.inspect, { timeout: 25_000 }).toMatchObject({ paneIds: ["watch", "mentions"] });

    const up = await fixture.upgrade();
    await fixture.page.setViewportSize({ width: 1800, height: 950 });
    expect(up.after).toBe(up.before);
    expect(await fixture.version()).toBe(APP_VERSION);
    await fixture.open();
    await expect.poll(fixture.inspect, { timeout: 25_000 }).toMatchObject({ paneIds: ["watch", "mentions"] });
    const views = '#mattermost-deck-views-menu';
    await fixture.click(`button[aria-controls="${views.slice(1)}"]`);
    await fixture.click(`${views} .deck-reset-pane-widths`);
    await expect.poll(async () => (await fixture.read())[layoutKey]).toEqual(columns.map(({ width, ...col }) => col));
    await fixture.page.reload();
    await expect.poll(fixture.inspect).toMatchObject({ paneIds: ["watch", "mentions"] });

    for (const [build, version] of [[legacy, "1.4.4"], [undefined, APP_VERSION]] as const) {
      const next = await fixture.upgrade(build);
      expect(next.after).toBe(up.before);
      expect(await fixture.version()).toBe(version);
      await fixture.open();
      await expect.poll(fixture.inspect, { timeout: 25_000 }).toMatchObject({ paneIds: ["watch", "mentions"] });
      const retained = await fixture.read();
      expect(retained[layoutKey]).toEqual(columns.map(({ width, ...col }) => col));
      expect(retained[viewsKey]).toEqual(saved);
      expect(retained[favoriteKey]).toEqual([favorite]);
      expect(await fixture.review(prefix)).toMatchObject({ success: true, values: decision });
    }
  } finally { await fixture.dispose(); }
});

for (const compact of [false, true]) {
  test(`add popup stays above the panes with balanced spacing (${compact ? "compact" : "full"} header)`, async ({}, testInfo) => {
    const fixture = await firstUseFixture();
    try {
      await fixture.page.setViewportSize({ width: 1800, height: 950 });
      await fixture.set({ "mattermostDeck.preferredRailWidth.v1": compact ? "430" : "850" });
      await fixture.page.addInitScript(compact => {
        const colors = compact
          ? { bg: "#182237", panel: "rgba(35, 48, 71, .65)", text: "#f4f7fc", sidebarText: "#ffffff", button: "#2361d0" }
          : { bg: "#e6edf7", panel: "rgba(251, 253, 255, .65)", text: "#273547", sidebarText: "#273547", button: "#2361d0" };
        document.addEventListener("DOMContentLoaded", () => {
          for (const [k, v] of Object.entries({
            "--sidebar-bg": colors.bg, "--sidebar-text": colors.sidebarText, "--sidebar-text-80": colors.sidebarText,
            "--center-channel-bg": colors.panel, "--center-channel-color": colors.text,
            "--button-bg": colors.button, "--button-color": "#ffffff",
          })) document.documentElement.style.setProperty(k, v);
        });
      }, compact);
      await fixture.open();
      await expect.poll(fixture.inspect, { timeout: 15_000 }).toMatchObject({ titles: ["@Mentions", "Town Square"] });
      const selector = compact ? "#mattermost-deck-actions-menu" : "#mattermost-deck-add-menu";
      await fixture.click(`button[aria-controls="${selector.slice(1)}"]`);
      await expect.poll(async () => (await fixture.inspect())?.popup).toMatchObject({
        overlaps: true, inFront: true, opaque: true, paneGap: 6, paneLeft: 6, paneTopPadding: 6, drawerClickable: true,
      });
      const width = compact ? 430 : 850;
      await fixture.page.screenshot({ path: testInfo.outputPath("popup-over-panes.png"),
        clip: { x: 1800 - width, y: 0, width, height: 650 }, animations: "disabled" });
      if (!compact) {
        await fixture.page.keyboard.press("Escape");
        await fixture.click(".deck-column-tail .deck-row-add-button");
        await expect.poll(async () => (await fixture.inspect())?.popup).toMatchObject({
          overlaps: true, inFront: true, opaque: true, paneGap: 6,
        });
      }
    } finally { await fixture.dispose(); }
  });
}

for (const compact of [false, true]) {
  test("grouped A menus keep shortcuts and layout transfer usable (" + (compact ? "compact" : "full") + ")", async ({}) => {
    const fixture = await firstUseFixture();
    const addMenu = "#mattermost-deck-add-menu";
    const moreMenu = "#mattermost-deck-actions-menu";
    const addTrigger = 'button[aria-controls="mattermost-deck-add-menu"]';
    const moreTrigger = 'button[aria-controls="mattermost-deck-actions-menu"]';
    try {
      await fixture.page.setViewportSize({ width: 1600, height: 880 });
      await fixture.set({
        "mattermostDeck.preferredRailWidth.v1": compact ? "430" : "850",
        "mattermostDeck.recentTargets.v1": [{
          type: "channelWatch", teamId: team.id, teamLabel: team.display_name,
          channelId: secondChannel.id, channelLabel: secondChannel.display_name,
        }],
      });
      await fixture.open();
      await expect.poll(fixture.inspect).toMatchObject({ titles: ["@Mentions", "Town Square"] });
      await fixture.click(compact ? moreTrigger : addTrigger);
      await expect.poll(async () => (await fixture.inspect())?.headerMenu).toMatchObject({
        location: "Add to", locationAccessibleName: "Add to",
        groups: compact ? ["settings", "quick", "receive", "browse", "tools", "recent", "transfer"] : ["quick", "receive", "browse", "tools", "recent"],
        kinds: ["currentChannel", "mentions", "channelWatch", "mergedWatch", "dmWatch", "search", "favorites", "saved", "diagnostics"],
        quickAccent: true, actionsHaveHelp: true, recent: expect.stringContaining("Off Topic"),
      });
      if (!compact) {
        await fixture.page.keyboard.press("Escape");
        await fixture.click(moreTrigger);
        await expect.poll(async () => (await fixture.inspect())?.headerMenu).toMatchObject({
          groups: ["settings", "transfer"], commands: ["settings", "export", "import"], heading: "More", status: "2 panes",
        });
      } else {
        await expect.poll(async () => (await fixture.inspect())?.headerMenu).toMatchObject({
          commands: ["settings", "export", "import"], heading: "More", status: "2 panes",
        });
      }
      const context = fixture.page.context();
      const settingsCommand = moreMenu + ' [data-deck-menu-action="settings"]';
      const [settings] = await Promise.all([context.waitForEvent("page", { timeout: 10_000 }), fixture.click(settingsCommand)]);
      await expect(settings).toHaveURL(/^chrome-extension:\/\/[^/]+\/options\.html\?section=appearance$/);
      await expect(settings.locator(".options-app")).toHaveAttribute("data-loaded", "true");
      await expect(settings.getByTestId("options-nav-appearance")).toHaveAttribute("aria-current", "page");
      const slider = settings.getByTestId("appearance-font-size");
      const initial = Number(await slider.inputValue());
      const moveLeft = initial === Number(await slider.getAttribute("max"));
      await slider.press(moveLeft ? "ArrowLeft" : "ArrowRight");
      const savedSize = String(initial + (moveLeft ? -1 : 1));
      await expect(slider).toHaveValue(savedSize);
      await expect(settings.getByTestId("options-save-footer")).toHaveAttribute("data-state", "saved");
      const openedAt = await settings.evaluate(() => performance.timeOrigin);
      await fixture.page.bringToFront();
      await expect.poll(fixture.activeUrl).toBe(fixture.page.url());
      await fixture.click(moreTrigger);
      await fixture.click(settingsCommand);
      // Reopening keeps one tab with its current Undo history, not just
      // the persisted value that a newly loaded tab would also display.
      await expect.poll(fixture.activeUrl).toBe(settings.url());
      expect(context.pages().filter(tab => tab.url() === settings.url())).toHaveLength(1);
      expect(await settings.evaluate(() => performance.timeOrigin)).toBe(openedAt);
      await expect(slider).toHaveValue(savedSize);
      await settings.getByTestId("appearance-undo").click();
      await expect(slider).toHaveValue(String(initial));
      await expect(settings.getByTestId("options-save-footer")).toHaveAttribute("data-state", "saved");
      await settings.close();
      await fixture.page.bringToFront();
      await fixture.click(moreTrigger);
      const [download] = await Promise.all([
        fixture.page.waitForEvent("download", { timeout: 10_000 }),
        fixture.click(moreMenu + ' [data-deck-menu-action="export"]'),
      ]);
      expect(download.suggestedFilename()).toBe("mattermost-deck-layout.json");
      const exported = JSON.parse(await fs.readFile(await download.path(), "utf8"));
      expect(exported.columns.map((column: {type: string}) => column.type)).toEqual(["mentions", "channelWatch"]);
      await fixture.click(compact ? moreTrigger : addTrigger);
      await fixture.click((compact ? moreMenu : addMenu) + ' [data-deck-menu-section="recent"] button[aria-label$="Off Topic"]');
      await expect.poll(fixture.inspect).toMatchObject({ titles: ["@Mentions", "Town Square", "Off Topic"] });
      await fixture.click(moreTrigger);
      const [chooser] = await Promise.all([
        fixture.page.waitForEvent("filechooser", { timeout: 10_000 }),
        fixture.click(moreMenu + ' [data-deck-menu-action="import"]'),
      ]);
      await chooser.setFiles({ name: "layout-fixture.json", mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify({
          columns: [{ id: "imported-favorites", type: "favorites", width: 280 }],
          layoutMode: "row", autoFitPaneWidths: true,
        })),
      });
      await expect.poll(fixture.inspect).toMatchObject({ paneIds: ["imported-favorites"], autoPaneWidths: true });
    } finally { await fixture.dispose(); }
  });
}

test("Add and Views have matching widths and auto-fit keeps pane rows and order", async ({}, testInfo) => {
  const fixture = await firstUseFixture();
  try {
    await fixture.page.setViewportSize({ width: 1800, height: 950 });
    await fixture.set({
      "mattermostDeck.preferredRailWidth.v1": "850",
      "mattermostDeck.theme.v1": "light",
      "mattermostDeck.layoutMode.v1": "twoRows",
      [layoutKey]: [
        { id: "first", type: "mentions", width: 270, row: 0 },
        { id: "second", type: "channelWatch", channelId: channel.id, teamId: team.id, width: 310, row: 0 },
        { id: "third", type: "favorites", width: 250, row: 1 },
      ],
    });
    await fixture.open();
    await expect.poll(fixture.inspect).toMatchObject({ paneIds: ["first", "second", "third"], twoRows: true });
    await fixture.click('button[aria-controls="mattermost-deck-add-menu"]');
    await expect.poll(async () => (await fixture.inspect())?.popup?.width).toBe(320);
    await fixture.page.keyboard.press("Escape");
    await fixture.click('button[aria-controls="mattermost-deck-views-menu"]');
    await expect.poll(async () => (await fixture.inspect())?.popup?.width).toBe(320);
    await fixture.click(".deck-fit-pane-widths");
    const dimensions = async () => {
      const state = await fixture.inspect();
      return state?.bounds.map(pane => pane.width);
    };
    await expect.poll(dimensions).toEqual([expect.any(Number), expect.any(Number), expect.any(Number)]);
    const widths = (await dimensions())!;
    expect(widths[0]).toBe(widths[1]);
    expect(widths[0]).toBeGreaterThan(350);
    expect(widths[2]).toBeGreaterThan(700);
    const updated = (await fixture.read())[layoutKey] as Array<{ id: string; row: number; width: number }>;
    expect(updated.map(({ id, row }) => [id, row])).toEqual([["first", 0], ["second", 0], ["third", 1]]);
    expect(updated.map(({ width }) => width)).toEqual(widths);
    await fixture.page.reload();
    await expect.poll(dimensions).toEqual(widths);
    expect((await fixture.inspect())?.paneShadow).toBe("none");
    await fixture.click('button[aria-controls="mattermost-deck-views-menu"]');
    await fixture.page.screenshot({ path: testInfo.outputPath("auto-fit-views.png"),
      clip: { x: 950, y: 0, width: 850, height: 620 }, animations: "disabled" });
    await fixture.click('.deck-reset-pane-widths');
    await expect.poll(dimensions).toEqual([320, 320, 320]);
    await fixture.page.reload();
    await expect.poll(dimensions).toEqual([320, 320, 320]);
    const reset = (await fixture.read())[layoutKey] as Array<{ id: string; row: number; width?: number }>;
    expect(reset.map(({ id, row, width }) => [id, row, width])).toEqual([['first', 0, undefined], ['second', 0, undefined], ['third', 1, undefined]]);
  } finally { await fixture.dispose(); }
});

for (const compact of [false, true]) {
  test(`saved sets use a visible, keyboard-accessible Deck dialog (${compact ? "compact" : "full"} header)`, async ({}, testInfo) => {
    const fixture = await firstUseFixture();
    try {
      await fixture.page.setViewportSize({ width: 1800, height: 950 });
      await fixture.set({ "mattermostDeck.theme.v1": "light", "mattermostDeck.preferredRailWidth.v1": compact ? "430" : "850" });
      await fixture.open();
      await expect.poll(fixture.inspect, { timeout: 15_000 }).toMatchObject({ titles: ["@Mentions", "Town Square"] });
      const menu = compact ? "mattermost-deck-actions-menu" : "mattermost-deck-views-menu";
      const trigger = `button[aria-controls="${menu}"]`;
      const save = `#${menu} .deck-save-current-set`;
      await fixture.click(trigger);
      await fixture.click(`${save} .deck-saved-set-info`);
      await expect.poll(async () => (await fixture.inspect())?.saveDialog).toBe(true);
      await fixture.page.keyboard.press("Escape");
      await expect.poll(async () => (await fixture.inspect())?.saveDialog).toBe(false);
      expect((await fixture.read())[viewsKey]).toBeUndefined();
      await fixture.click(trigger);
      await fixture.click(save);
      await expect.poll(fixture.inspect).toMatchObject({ saveDialog: true, saveDialogCentered: true, saveNameFocused: true });
      await fixture.page.keyboard.insertText("  Morning layout  ");
      await fixture.page.screenshot({ path: testInfo.outputPath("save-layout-dialog.png"), animations: "disabled" });
      await fixture.page.keyboard.press("Enter");
      await expect.poll(async () => {
        const data = (await fixture.read())[viewsKey];
        return typeof data === "string" ? JSON.parse(data) : data;
      }).toMatchObject([{ name: "Morning layout", layoutMode: "row", columns: [{ type: "mentions" }, { type: "channelWatch" }] }]);
      await fixture.page.reload();
      await expect.poll(fixture.inspect).toMatchObject({ titles: ["@Mentions", "Town Square"] });
      await fixture.click(trigger);
      await fixture.click(`#${menu} .deck-add-item--recent`);
      await expect.poll(fixture.inspect).toMatchObject({ titles: ["@Mentions", "Town Square"] });
    } finally { await fixture.dispose(); }
  });
}

for (const compact of [false, true]) {
  test(`saved set deletion needs confirmation and preserves the active arrangement (${compact ? "compact" : "full"} header)`, async ({}, testInfo) => {
    const fixture = await firstUseFixture();
    try {
      await fixture.page.setViewportSize({ width: 1800, height: 950 });
      const columns = [{ id: "keep", type: "favorites" }];
      const saved = [{ id: "a", name: "Morning layout", columns }, { id: "b", name: "Evening layout", columns }];
      await fixture.set({
        "mattermostDeck.theme.v1": compact ? "dark" : "light",
        "mattermostDeck.preferredRailWidth.v1": compact ? "430" : "850",
        [layoutKey]: columns, [viewsKey]: saved,
      });
      await fixture.open();
      await expect.poll(fixture.inspect, { timeout: 15_000 }).toMatchObject({ paneIds: ["keep"] });
      const menu = compact ? "mattermost-deck-actions-menu" : "mattermost-deck-views-menu";
      const trigger = `button[aria-controls="${menu}"]`;
      const remove = `#${menu} .deck-saved-set-remove`;
      const readSets = async () => {
        const list = (await fixture.read())[viewsKey];
        return typeof list === "string" ? JSON.parse(list) : list;
      };
      await fixture.click(trigger);
      await expect.poll(fixture.inspect).toMatchObject({ setMenu: { icons: 5, centered: true, inlineInfo: true } });
      await fixture.hover(`#${menu} .deck-saved-set-info`);
      await expect.poll(fixture.inspect).toMatchObject({ setMenu: { tooltip: expect.stringContaining("Select it here to restore the layout") }, saveDialog: false });
      await fixture.page.mouse.move(20, 20);
      for (let index = 0; index < 10 && !(await fixture.inspect())?.setMenu?.helpFocused; index++) {
        await fixture.page.keyboard.press("Tab");
      }
      await expect.poll(fixture.inspect).toMatchObject({ setMenu: { helpFocused: true, tooltip: expect.stringContaining("Select it here to restore the layout") } });
      await fixture.page.keyboard.press("Escape");
      await expect.poll(fixture.inspect).toMatchObject({ setMenu: null });
      await fixture.click(trigger);
      await fixture.hover(`#${menu} .deck-saved-set-load`);
      await expect.poll(async () => (await fixture.inspect())?.setHover).toBe(true);
      await fixture.click(remove);
      await expect.poll(async () => (await fixture.inspect())?.removal).toMatchObject({ text: expect.stringContaining("Morning layout"), cancelFocused: true, centeredInDeck: true });
      await fixture.page.screenshot({ path: testInfo.outputPath("saved-set-delete-confirmation.png"), animations: "disabled" });
      expect(await readSets()).toEqual(saved);
      await fixture.page.keyboard.press("Enter");
      await expect.poll(async () => (await fixture.inspect())?.removal).toBeNull();
      expect(await readSets()).toEqual(saved);
      await fixture.click(trigger);
      await fixture.click(remove);
      await fixture.click(".deck-delete-view-dialog button[type=submit]");
      await expect.poll(readSets).toEqual([saved[1]]);
      await fixture.page.reload();
      await expect.poll(fixture.inspect).toMatchObject({ paneIds: ["keep"] });
      expect(await readSets()).toEqual([saved[1]]);
      expect((await fixture.read())[layoutKey]).toEqual(columns);
    } finally { await fixture.dispose(); }
  });
}

test("a skipped-release feature banner respects the installed version, settings, and dismissal", async () => {
  const futureBuild = await fs.mkdtemp(path.join(os.tmpdir(), "deck-feature-notices-"));
  let fixture: Awaited<ReturnType<typeof firstUseFixture>> | undefined;
  const releaseKey = "mattermostDeck.releaseNotice.v1";
  const postStyleKey = "mattermostDeck.postDisplayStyle.v1";
  const modernDismissal = "mattermostDeck.featureUpdateDismissed.v1:mattermost-post-style";
  const legacyDismissal = "mattermostDeck.postStyleNoticeSeen.v1";
  try {
    await replaceUnpackedFiles(path.resolve("dist"), futureBuild);
    const file = path.join(futureBuild, "manifest.json");
    const manifest = JSON.parse(await fs.readFile(file, "utf8"));
    // A test-only manifest version: never release or change the project version here.
    await fs.writeFile(file, JSON.stringify({ ...manifest, version: "1.5.2" }));
    fixture = await firstUseFixture(futureBuild);
    const qa = fixture;
    const originKey = "mattermostDeck.featureUpdateOrigin.v1";
    const installMarker = "mattermostDeck.postDisplayDefault.v1";
    expect(await qa.version()).toBe("1.5.2");
    expect((await qa.read())[originKey]).toBe("1.5.2");
    await qa.set({ [postStyleKey]: "compact", "mattermostDeck.theme.v1": "light" });
    await qa.open();
    await expect.poll(qa.inspect).toMatchObject({ titles: ["@Mentions", "Town Square"], featureNotice: null });

    // Simulate the payload after rollback and re-upgrade; a fresh store install
    // used to record the legacy marker alone. A real older install has neither.
    const reupgrade = { version: "1.5.2", previousVersion: "1.4.4", seen: true };
    await qa.set({ [releaseKey]: reupgrade });
    await qa.page.reload();
    await expect.poll(qa.inspect).toMatchObject({ titles: ["@Mentions", "Town Square"], featureNotice: null });
    await qa.remove([originKey]);
    await qa.page.reload();
    await expect.poll(qa.inspect).toMatchObject({ titles: ["@Mentions", "Town Square"], featureNotice: null });
    await qa.remove([installMarker]);
    await expect.poll(async () => (await qa.inspect())?.featureNotice).toContain("Try it");
    await expect.poll(async () => (await qa.inspect())?.featureNoticeSpacing).toEqual({ headerGap: 8, paneGap: 6 });
    await qa.click(".deck-feature-update .deck-layout-tip-try");
    await expect.poll(async () => (await qa.inspect())?.featureNotice).toContain("Undo");
    await qa.page.reload();
    await expect.poll(async () => (await qa.inspect())?.featureNotice).toContain("Undo");
    await qa.click(".deck-feature-update .deck-layout-tip-try");
    await expect.poll(async () => (await qa.inspect())?.featureNotice).toContain("Try it");

    // Model a newer release-notes record replacing the earlier one; the worker
    // preserves the first upgrade origin.
    await qa.set({ "mattermostDeck.featureUpdateOrigin.v1": "1.4.4", [releaseKey]: { version: "1.5.2", previousVersion: "1.5.1", seen: true } });
    await qa.page.reload();
    await expect.poll(async () => (await qa.inspect())?.featureNotice).toContain("Try it");
    await qa.click(".deck-feature-update .deck-layout-tip-dismiss");
    await expect.poll(async () => (await qa.read())[modernDismissal]).toBe(true);
    expect((await qa.read())[legacyDismissal]).toBe("1.5.0");
    await qa.page.reload();
    await expect.poll(qa.inspect).toMatchObject({ titles: ["@Mentions", "Town Square"], featureNotice: null });
  } finally {
    try { await fixture?.dispose(); }
    finally { await fs.rm(futureBuild, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
  }
});

const trialOriginKey = "mattermostDeck.featureUpdateOrigin.v1";
const trialModeKey = "mattermostDeck.autoFitPaneWidths.v1";
const trialLockGenerationKey = trialModeKey + ":lockGeneration";
const trialDismissalKey = "mattermostDeck.featureUpdateDismissed.v1:auto-pane-width";
const trialReleaseKey = "mattermostDeck.releaseNotice.v1";
const releaseManualWidthWriteKey = "deckqa.releaseManualWidthWrite";
const trialBar = ".deck-feature-update";
const trialPrimary = trialBar + " .deck-layout-tip-try:not(.deck-feature-update-secondary)";
const trialSecondary = trialBar + " .deck-feature-update-secondary";

async function withAutoWidthUpgrade(
  run: (fixture: Awaited<ReturnType<typeof firstUseFixture>>) => Promise<void>,
  { rejectKeepOnce = false, holdManualCommit = false } = {},
) {
  const futureBuild = await fs.mkdtemp(path.join(os.tmpdir(), "deck-auto-width-notice-"));
  let fixture: Awaited<ReturnType<typeof firstUseFixture>> | undefined;
  try {
    await replaceUnpackedFiles(path.resolve("dist"), futureBuild);
    const manifestFile = path.join(futureBuild, "manifest.json");
    const manifest = JSON.parse(await fs.readFile(manifestFile, "utf8"));
    if (holdManualCommit) {
      const workerFile = path.join(futureBuild, manifest.background.service_worker);
      const worker = await fs.readFile(workerFile, "utf8");
      await fs.writeFile(workerFile, `
        {
          const set = chrome.storage.local.set.bind(chrome.storage.local);
          chrome.storage.local.set = async values => {
            if (values["mattermostDeck.autoFitPaneWidths.v1"] === false) {
              const key = ${JSON.stringify(releaseManualWidthWriteKey)};
              await new Promise(resolve => {
                const resume = (changes, area) => {
                  if (area !== "local" || changes[key]?.newValue !== true) return;
                  chrome.storage.onChanged.removeListener(resume);
                  resolve();
                };
                chrome.storage.onChanged.addListener(resume);
                chrome.storage.local.get(key).then(values => {
                  if (values[key] === true) resume({ [key]: { newValue: true } }, "local");
                });
              });
            }
            return set(values);
          };
        }
        ${worker}
      `);
    }
    if (rejectKeepOnce) {
      manifest.content_scripts.unshift({ matches: ["http://127.0.0.1/*"], js: ["reject-keep-once.js"], run_at: "document_start" });
      await fs.writeFile(path.join(futureBuild, "reject-keep-once.js"), `
        (() => {
          let rejected = false;
          const send = chrome.runtime.sendMessage.bind(chrome.runtime);
          chrome.runtime.sendMessage = (message, ...rest) => {
            if (!rejected && message?.type === "mattermost-deck:pane-width-settings" &&
                message.operation === "accept") {
              rejected = true;
              return Promise.resolve({ success: false, error: "Injected keep failure" });
            }
            return send(message, ...rest);
          };
        })();
      `);
    }
    await fs.writeFile(manifestFile, JSON.stringify({ ...manifest, version: "1.6.2" }));
    fixture = await firstUseFixture(futureBuild);
    await fixture.page.setViewportSize({ width: 1680, height: 960 });
    await fixture.set({ "mattermostDeck.preferredRailWidth.v1": "850" });
    await run(fixture);
  } finally {
    try { await fixture?.dispose(); }
    finally { await fs.rm(futureBuild, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
  }
}

// An unpacked extension does not dispatch the Store update event on profile
// restart. Seed the exact record the worker writes for a Store upgrade.
const autoWidthUpgrade = {
  [trialOriginKey]: "1.6.1",
  [trialReleaseKey]: { version: "1.6.2", previousVersion: "1.6.1", seen: true },
};

test("the auto width notice only offers the trial to existing manual layouts with multiple panes", async () => {
  await withAutoWidthUpgrade(async qa => {
    const panes = [{ id: "mentions", type: "mentions" },
      { id: "watch", type: "channelWatch", teamId: team.id, channelId: channel.id }];
    expect(await qa.version()).toBe("1.6.2");
    expect((await qa.read())[trialOriginKey]).toBe("1.6.2");
    await qa.set({ [layoutKey]: panes, [trialModeKey]: false, "mattermostDeck.theme.v1": "dark", "mattermostDeck.paneGap.v1": "12" });
    await qa.open();
    await expect.poll(qa.inspect).toMatchObject({ paneIds: ["mentions", "watch"], featureNotice: null, autoPaneWidths: false });
    await qa.set({ ...autoWidthUpgrade, [trialModeKey]: true });
    await qa.page.reload();
    await expect.poll(qa.inspect).toMatchObject({ paneIds: ["mentions", "watch"], featureNotice: null, autoPaneWidths: true });
    await qa.set({ [layoutKey]: panes.slice(0, 1), [trialModeKey]: false });
    await qa.page.reload();
    await expect.poll(qa.inspect).toMatchObject({ paneIds: ["mentions"], featureNotice: null, autoPaneWidths: false });
    expect((await qa.read())[trialDismissalKey]).toBeUndefined();
    await qa.set({ [layoutKey]: panes });
    await qa.page.reload();
    await expect.poll(qa.inspect).toMatchObject({ paneIds: ["mentions", "watch"], featureNotice: expect.stringContaining("Try auto width"),
      featureNoticeSpacing: { headerGap: 8, paneGap: 12 } });

    await qa.click(trialPrimary);
    await expect.poll(qa.inspect).toMatchObject({ autoPaneWidths: true, featureNotice: expect.stringContaining("Keep auto width"),
      featureNoticeSpacing: { headerGap: 8, paneGap: 12 } });
    await qa.click(trialBar + " .deck-layout-tip-dismiss");
    await expect.poll(qa.inspect).toMatchObject({ autoPaneWidths: false, featureNotice: null });
    expect((await qa.read())[trialDismissalKey]).toBe(true);
    expect((await qa.read())[trialModeKey]).toBe(false);
    expect((await qa.read())[layoutKey]).toEqual(panes);
    await qa.page.reload();
    await expect.poll(qa.inspect).toMatchObject({ paneIds: ["mentions", "watch"], featureNotice: null, autoPaneWidths: false });
  });
});

test("the auto width trial preserves manual widths and locks until explicitly kept", async ({}, testInfo) => {
  await withAutoWidthUpgrade(async qa => {
    const panes = [
      { id: "tall", type: "mentions", fullHeight: true, row: 0, width: 235, autoWidthLock: 430 },
      { id: "watch", type: "channelWatch", teamId: team.id, channelId: channel.id, row: 0, width: 270, autoWidthLock: 390 },
      { id: "right", type: "favorites", row: 0, width: 340 },
      { id: "bottom", type: "saved", row: 1, width: 345 },
    ];
    const keys = { [layoutKey]: panes, [trialModeKey]: false, "mattermostDeck.layoutMode.v1": "twoRows", "mattermostDeck.rowSplit.v1": 61 };
    await qa.set({ ...autoWidthUpgrade, ...keys });
    await qa.open();
    const expectOffer = () => expect.poll(qa.inspect).toMatchObject({
      paneIds: panes.map(pane => pane.id), fullHeightPane: "tall", twoRows: true, split: "61",
      autoPaneWidths: false, widthHandles: 4, featureNotice: expect.stringContaining("Try auto width"),
    });
    const layoutState = async () => (await qa.inspect())?.bounds.map(({ left, width }) => ({ left, width }));
    const keepManualStored = async () => {
      const saved = await qa.read();
      for (const [key, value] of Object.entries(keys)) expect(saved[key], key).toEqual(value);
      expect(saved[trialDismissalKey]).toBeUndefined();
      expect(saved[trialLockGenerationKey]).toBeUndefined();
    };
    await expectOffer();
    const original = await layoutState();
    const tryWidth = async () => {
      await qa.click(trialPrimary);
      await expect.poll(qa.inspect).toMatchObject({
        paneIds: panes.map(pane => pane.id), fullHeightPane: "tall", twoRows: true, split: "61",
        autoPaneWidths: true, widthHandles: 0, widthLocks: [], featureNotice: expect.stringContaining("Undo"),
      });
      await expect.poll(async () => {
        const widths = (await layoutState() ?? []).map((rect: { width: number }) => Math.round(rect.width));
        const aligned = widths.length === 4 && Math.max(...widths.slice(0, 3)) - Math.min(...widths.slice(0, 3)) <= 1;
        return aligned && widths[3] > widths[1] ? "equal top panes and wider bottom pane" : widths.join(",");
      }).toBe("equal top panes and wider bottom pane");
      await keepManualStored();
    };
    await tryWidth();
    await qa.page.screenshot({ path: testInfo.outputPath("auto-width-trial.png"), animations: "disabled" });
    await qa.click(trialSecondary);
    await expectOffer();
    expect(await layoutState()).toEqual(original);
    await keepManualStored();

    await tryWidth();
    await qa.page.reload();
    await expectOffer();
    expect(await layoutState()).toEqual(original);
    await keepManualStored();

    // The existing View control can leave the preview without writing widths.
    await tryWidth();
    const views = 'button[aria-controls="mattermost-deck-views-menu"]';
    await qa.click(views);
    await expect.poll(qa.inspect).toMatchObject({ paneWidthMode: "auto" });
    await qa.click('[data-pane-width-mode="manual"]');
    await expectOffer();
    await expect.poll(qa.inspect).toMatchObject({ paneWidthMode: "manual" });
    await keepManualStored();
    await qa.click(views);

    await tryWidth();
    const fitted = await layoutState();
    await qa.click(trialPrimary);
    await expect.poll(qa.inspect).toMatchObject({ autoPaneWidths: true, widthLocks: [], featureNotice: null });
    expect(await layoutState()).toEqual(fitted);
    await expect.poll(async () => {
      const saved = await qa.read();
      return { mode: saved[trialModeKey], dismissed: saved[trialDismissalKey], layout: saved[layoutKey], generation: saved[trialLockGenerationKey] };
    }).toEqual({ mode: true, dismissed: true, layout: panes, generation: expect.any(String) });
    await qa.page.reload();
    await expect.poll(qa.inspect).toMatchObject({ paneIds: panes.map(pane => pane.id), fullHeightPane: "tall",
      split: "61", autoPaneWidths: true, widthLocks: [], featureNotice: null });
    await qa.click(views);
    await qa.click('[data-pane-width-mode="manual"]');
    await expect.poll(qa.inspect).toMatchObject({ autoPaneWidths: false, featureNotice: null });
    expect(await layoutState()).toEqual(original);
  });
});

test("keeping the auto width trial retains pane edits from another tab", async () => {
  await withAutoWidthUpgrade(async qa => {
    const panes = [{ id: "mentions", type: "mentions", width: 290, autoWidthLock: 430 },
      { id: "watch", type: "channelWatch", teamId: team.id, channelId: channel.id, width: 300 }];
    await qa.set({ ...autoWidthUpgrade, [layoutKey]: panes, [trialModeKey]: false, "mattermostDeck.railWidth.v1": 850 });
    await qa.open();
    await expect.poll(qa.inspect).toMatchObject({ paneIds: ["mentions", "watch"], featureNotice: expect.stringContaining("Try auto width") });
    await qa.click(trialPrimary);
    await expect.poll(qa.inspect).toMatchObject({ autoPaneWidths: true, widthLocks: [], featureNotice: expect.stringContaining("Keep auto width") });

    const otherTab = await qa.openSecondTab();
    const add = 'button[aria-controls="mattermost-deck-add-menu"]';
    const addMentions = '#mattermost-deck-add-menu [data-pane-add-kind="mentions"]';
    await expect.poll(otherTab.inspect).toMatchObject({ paneIds: ["mentions", "watch"] });
    await otherTab.click(add);
    await otherTab.click(addMentions);
    const storedPanes = async () => (await qa.read())[layoutKey] as { id: string }[];
    await expect.poll(async () => (await storedPanes()).map(pane => pane.id)).toEqual(["mentions", "watch", expect.any(String)]);
    const edited = await storedPanes();
    const editedIds = edited.map(pane => pane.id);

    await qa.page.bringToFront();
    await qa.click(trialPrimary);
    await expect.poll(qa.inspect).toMatchObject({ autoPaneWidths: true, featureNotice: null, widthLocks: [], paneIds: editedIds });
    await expect.poll(otherTab.inspect).toMatchObject({ autoPaneWidths: true, featureNotice: null, widthLocks: [], paneIds: editedIds });
    expect(await storedPanes()).toEqual(edited);
    await otherTab.reload();
    await expect.poll(otherTab.inspect).toMatchObject({ autoPaneWidths: true, paneIds: editedIds });

    // A's next edit must also start from the refreshed list, not the old trial's two panes.
    await qa.page.bringToFront();
    await qa.click(add);
    await qa.click(addMentions);
    await expect.poll(async () => (await storedPanes()).map(pane => pane.id)).toEqual([...editedIds, expect.any(String)]);

    // A new per-pane lock is in the new generation and survives reload.
    await qa.click('[data-pane-id="mentions"] .deck-column-resize');
    await qa.page.keyboard.press("ArrowRight");
    await expect.poll(qa.inspect).toMatchObject({ widthLocks: ["mentions"] });
    await expect.poll(async () => (await storedPanes())[0]).toMatchObject({
      width: 290, autoWidthLock: expect.any(Number), autoWidthLockGeneration: (await qa.read())[trialLockGenerationKey],
    });
    await qa.page.reload();
    await expect.poll(qa.inspect).toMatchObject({ autoPaneWidths: true, widthLocks: ["mentions"] });

    // The normal View command shares the same width-only reset.
    const allPanes = await storedPanes();
    await qa.click('button[aria-controls="mattermost-deck-views-menu"]');
    await qa.click('[data-pane-width-mode="manual"]');
    await expect.poll(qa.inspect).toMatchObject({ autoPaneWidths: false, paneWidthMode: "manual" });
    await qa.click('[data-pane-width-mode="auto"]');
    await expect.poll(qa.inspect).toMatchObject({ autoPaneWidths: true, paneWidthMode: "auto", widthLocks: [] });
    expect(await storedPanes()).toEqual(allPanes);
  });
});

test("a failed auto width keep leaves the original mode and the trial can be retried", async () => {
  await withAutoWidthUpgrade(async qa => {
    const panes = [{ id: "mentions", type: "mentions", width: 280, autoWidthLock: 430 },
      { id: "watch", type: "channelWatch", teamId: team.id, channelId: channel.id }];
    await qa.set({ ...autoWidthUpgrade, [layoutKey]: panes, [trialModeKey]: false });
    await qa.open();
    await expect.poll(qa.inspect).toMatchObject({ featureNotice: expect.stringContaining("Try auto width"), autoPaneWidths: false });
    await qa.click(trialPrimary);
    await expect.poll(qa.inspect).toMatchObject({ featureNotice: expect.stringContaining("Keep auto width"), autoPaneWidths: true });
    await qa.click(trialPrimary);
    await expect.poll(qa.inspect).toMatchObject({
      featureNotice: expect.stringContaining("Keep auto width"), autoPaneWidths: true,
      storageAlert: expect.stringContaining("Settings could not be loaded or saved"),
    });
    const afterFailure = await qa.read();
    expect(afterFailure[layoutKey]).toEqual(panes);
    expect(afterFailure[trialModeKey]).toBe(false);
    expect(afterFailure[trialDismissalKey]).toBeUndefined();
    expect(afterFailure[trialLockGenerationKey]).toBeUndefined();
    await qa.click('.deck-favorites-error[role="alert"] button:last-child');
    await qa.click(trialPrimary);
    await expect.poll(qa.inspect).toMatchObject({ featureNotice: null, autoPaneWidths: true, widthLocks: [] });
    await expect.poll(async () => (await qa.read())[trialModeKey]).toBe(true);
    expect((await qa.read())[layoutKey]).toEqual(panes);
  }, { rejectKeepOnce: true });
});


test("repeated mouse or keyboard activation cannot save an auto width trial", async () => {
  await withAutoWidthUpgrade(async qa => {
    const panes = [{ id: "mentions", type: "mentions", width: 280, autoWidthLock: 430 },
      { id: "watch", type: "channelWatch", teamId: team.id, channelId: channel.id }];
    await qa.set({ ...autoWidthUpgrade, [layoutKey]: panes, [trialModeKey]: false });
    const unchanged = async () => {
      const stored = await qa.read();
      expect(stored[trialModeKey]).toBe(false);
      expect(stored[trialDismissalKey]).toBeUndefined();
      expect(stored[trialLockGenerationKey]).toBeUndefined();
      expect(stored[layoutKey]).toEqual(panes);
    };
    await qa.open();
    await expect.poll(qa.inspect).toMatchObject({ featureNotice: expect.stringContaining("Try auto width") });
    await qa.doubleClick(trialPrimary);
    await expect.poll(qa.inspect).toMatchObject({ featureNotice: expect.stringContaining("Keep auto width") });
    await unchanged();
    await qa.click(trialSecondary);
    await expect.poll(qa.inspect).toMatchObject({ featureNotice: expect.stringContaining("Try auto width") });
    await qa.focus(trialPrimary);
    await qa.page.keyboard.press("Enter");
    await expect.poll(qa.inspect).toMatchObject({ featureNotice: expect.stringContaining("Keep auto width") });
    await qa.page.keyboard.press("Enter");
    await unchanged();
    await qa.page.keyboard.press("Tab");
    await qa.page.keyboard.press("Enter");
    await expect.poll(qa.inspect).toMatchObject({ featureNotice: null, autoPaneWidths: true });
  });
});

test("a rapid Manual then Auto choice is not dropped while the first save is pending", async () => {
  await withAutoWidthUpgrade(async qa => {
    const panes = [{ id: "mentions", type: "mentions", width: 280, autoWidthLock: 430 },
      { id: "watch", type: "channelWatch", teamId: team.id, channelId: channel.id }];
    await qa.set({ [layoutKey]: panes, [trialModeKey]: true });
    await qa.open();
    await expect.poll(qa.inspect).toMatchObject({ paneIds: ["mentions", "watch"], autoPaneWidths: true, widthLocks: ["mentions"] });
    await qa.click('button[aria-controls="mattermost-deck-views-menu"]');
    await qa.click('[data-pane-width-mode="manual"]');
    // Reading the UI before the delayed write proves the first click has not
    // rendered yet; the second click targets the still-pressed Auto button.
    expect(await qa.inspect()).toMatchObject({ paneWidthMode: "auto", autoPaneWidths: true });
    await qa.click('[data-pane-width-mode="auto"]');
    await qa.set({ [releaseManualWidthWriteKey]: true });
    await expect.poll(async () => (await qa.read())[trialLockGenerationKey]).toEqual(expect.any(String));
    await expect.poll(qa.inspect).toMatchObject({ paneWidthMode: "auto", autoPaneWidths: true, widthLocks: [] });
    expect((await qa.read())[layoutKey]).toEqual(panes);
    await qa.page.reload();
    await expect.poll(qa.inspect).toMatchObject({ autoPaneWidths: true, widthLocks: [] });
  }, { holdManualCommit: true });
});
