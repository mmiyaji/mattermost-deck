import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

const rows = 4;
const panesPerRow = 3;
const postsPerPane = 32;
const sweeps = 3;
const stepsPerLeg = 18;
const dragInputs = sweeps * stepsPerLeg * 2;
const viewportInputs = 12;
const initialViewport = { width: 1860, height: 1250 };

test("automatic pane widths remain bounded under sustained resize and go idle", async ({}, testInfo) => {
  const user = { id: "u".repeat(26), username: "resizeqa", first_name: "Resize", last_name: "QA", notify_props: {} };
  const team = { id: "t".repeat(26), name: "resizeqa", display_name: "Resize QA" };
  const numberId = (number: number) => number.toString(36).padStart(26, "0");
  const channels = Array.from({ length: rows * panesPerRow }, (_, index) => ({
    id: numberId(100 + index), name: "channel-" + index,
    display_name: "Resize performance channel " + (index + 1), team_id: team.id, type: "O",
  }));
  const fixtures = new Map(channels.map((channel, index) => {
    const posts = Array.from({ length: postsPerPane }, (_, postIndex) => ({
      id: numberId(1000 + index * postsPerPane + postIndex), channel_id: channel.id, user_id: user.id,
      create_at: 1700000000000 - postIndex * 25000, update_at: 1700000000000 - postIndex * 25000,
      delete_at: 0, root_id: "", type: "", props: {},
      message: "Fixed message " + postIndex + ". A report with enough ordinary words to wrap as the pane narrows. Review the release note and the updated settings before merging.",
    }));
    return [channel.id, { order: posts.map(post => post.id), posts: Object.fromEntries(posts.map(post => [post.id, post])) }];
  }));
  const columnWidths = [240, 300, 360];
  const columns = channels.map((c, index) => ({
    id: "perf-pane-" + index, type: "channelWatch", teamId: team.id, channelId: c.id,
    teamLabel: team.display_name, channelLabel: c.display_name,
    row: Math.floor(index / panesPerRow), width: columnWidths[index % panesPerRow],
  }));
  let postRequests = 0;
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const p = url.pathname.replace(/^\/api\/v4/, "");
    if (p === url.pathname) {
      res.setHeader("Content-Type", "text/html;charset=utf-8");
      res.end('<!doctype html><body class="app__body"><div id="root"><main class="app__content">Resize performance fixture</main></div></body>');
      return;
    }
    res.setHeader("Content-Type", "application/json");
    const channelId = /^\/channels\/([a-z0-9]{26})(?:\/|$)/.exec(p)?.[1];
    let result: unknown = [];
    if (p === "/system/ping") result = { status: "OK" };
    else if (p === "/users/me") result = user;
    else if (p === "/users/ids") result = [user];
    else if (p === "/users/me/teams") result = [team];
    else if (p.startsWith("/config/client")) result = { CollapsedThreads: "disabled" };
    else if (channelId && p.endsWith("/posts")) {
      if (fixtures.has(channelId)) postRequests++;
      result = fixtures.get(channelId) ?? { order: [], posts: {} };
    } else if (channelId && p.endsWith("/members/" + user.id)) {
      result = { channel_id: channelId, user_id: user.id, last_viewed_at: 0 };
    } else if (p.includes("/channels/name/")) result = channels[0];
    else if (channelId) result = channels.find(c => c.id === channelId) ?? {};
    else if (p.endsWith("/channels") || p === "/channels/ids") result = channels;
    else if (p.includes("/threads")) result = { total: 0, threads: [] };
    res.end(JSON.stringify(result));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), "deck-width-perf-"));
  const extension = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
  let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
  try {
    context = await chromium.launchPersistentContext(profile, {
      channel: "chromium", headless: true, viewport: initialViewport,
      args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension],
    });
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    await (await waitForInstalledOptions(context, worker)).close();
    await worker.evaluate(({ origin, columns }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": origin, "mattermostDeck.language.v1": "en", "mattermostDeck.theme.v1": "light",
      "mattermostDeck.drawerOpen.v1": 1, "mattermostDeck.railWidth.v1": 1160,
      "mattermostDeck.preferredRailWidth.v1": "1160", "mattermostDeck.layoutMode.v1": "twoRows",
      // Keep background polls outside the test; numeric storage falls back to 45s.
      "mattermostDeck.layout.v1": columns, "mattermostDeck.pollingIntervalSeconds.v1": "300",
      "mattermostDeck.postDisplayStyle.v1": "mattermost",
    }), { origin, columns });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => {
      if (/ResizeObserver loop/i.test(message.text())) errors.push(message.text());
    });
    await page.addInitScript(() => {
      // A ResizeObserver feedback loop is reported on the window and can
      // otherwise be invisible in Chromium's normal console events.
      window.addEventListener("error", event => {
        if (/ResizeObserver loop/i.test(event.message)) {
          const root = document.documentElement;
          if (root) root.dataset.resizeLoopError = event.message + " (" + (root.dataset.resizeTestPhase ?? "startup") + ")";
        }
      });
    });
    await page.goto(origin + "/resizeqa/channels/channel-0");
    const cdp = await context.newCDPSession(page);
    await cdp.send("Performance.enable");
    const inspect = (selector = "") => worker.evaluate(async ({ origin, selector }) => {
      const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin + "/resizeqa/"));
      if (tab?.id === undefined) return null;
      const [script] = await chrome.scripting.executeScript({
        target: { tabId: tab.id }, args: [selector], func: selector => {
          const host = document.getElementById("mattermost-deck-root");
          const shadow = host && chrome.dom.openOrClosedShadowRoot(host);
          const shell = shadow?.querySelector(".deck-shell");
          if (!shadow || !shell || !host) return null;
          const element = selector ? shadow.querySelector<HTMLButtonElement>(selector) : null;
          const box = element?.getBoundingClientRect();
          const lane = shadow.querySelector(".deck-columns");
          const rowScroll = [...(lane?.querySelectorAll(".deck-row-scroll") ?? [])];
          const frames = rowScroll.map(row => [...row.querySelectorAll(":scope > .deck-pane-frame")]);
          return {
            style: shell.getAttribute("data-post-style"),
            auto: !!lane?.hasAttribute("data-auto-pane-widths"),
            rail: Math.round(host.getBoundingClientRect().width),
            widths: frames.map(group => group.map(frame => Math.round(frame.getBoundingClientRect().width))),
            renderedPanes: frames.flat().filter(frame => frame.querySelector("[data-deck-post-id]")).length,
            mountedPostRows: lane?.querySelectorAll("[data-deck-post-id]").length ?? 0,
            target: box && box.width > 0 && !element?.disabled ? {x: box.x + box.width / 2, y: box.y + box.height / 2} : null,
          };
        },
      });
      return script.result ?? null;
    }, { origin, selector });
    const point = async (selector: string) => {
      await expect.poll(async () => (await inspect(selector))?.target, { message: selector }).toBeTruthy();
      return (await inspect(selector))!.target!;
    };
    const click = async (selector: string) => { const {x,y} = await point(selector); await page.mouse.click(x,y); };
    const launcher = ".deck-views-wrap > button";
    const ensureMode = async (enabled: boolean) => {
      if ((await inspect())?.auto !== enabled) {
        await click(launcher);
        await click('[data-pane-width-mode="' + (enabled ? "auto" : "manual") + '"]');
        await click(launcher);
      }
      await expect.poll(inspect).toMatchObject({ auto: enabled, renderedPanes: rows * panesPerRow });
    };
    const metricNames = ["LayoutCount", "RecalcStyleCount", "LayoutDuration", "RecalcStyleDuration", "ScriptDuration", "TaskDuration"] as const;
    const sample = async () => {
      const { metrics } = await cdp.send("Performance.getMetrics");
      const values = Object.fromEntries(metrics.map(({name, value}) => [name, value]));
      for (const name of metricNames) expect(Number.isFinite(values[name]), name).toBe(true);
      return values;
    };
    const delta = (before: Record<string, number>, after: Record<string, number>) =>
      Object.fromEntries(metricNames.map(name => [name, Number(((after[name] - before[name]) * (name.endsWith("Duration") ? 1000 : 1)).toFixed(2))]));
    const paneStorage = () => worker.evaluate(async () =>
      Object.fromEntries(Object.entries(await chrome.storage.local.get(null)).filter(([key]) =>
        key.startsWith("mattermostDeck.layout.v1") && !key.includes("autoFitPaneWidths"))));
    const previewTrace = (reset = false) => worker.evaluate(async ({ origin, reset }) => {
      const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin + "/resizeqa/"));
      if (tab?.id === undefined) throw new Error("Missing resize performance tab");
      const [script] = await chrome.scripting.executeScript({
        target: { tabId: tab.id }, args: [reset], func: reset => {
          const host = document.getElementById("mattermost-deck-root");
          const root = host && chrome.dom.openOrClosedShadowRoot(host);
          if (!root) throw new Error("Missing Deck for preview trace");
          type Trace = { observer: MutationObserver; probes: number; duringDrag: number; provisional: number;
            lastFrame: number | null; frameCount: number; peakPerFrame: number; peakPer50ms: number; recent: number[] };
          const surface = window as Window & { __deckWidthPreviewTrace?: Trace };
          if (reset) {
            surface.__deckWidthPreviewTrace?.observer.disconnect();
            const counters: Trace = { probes: 0, duringDrag: 0, provisional: 0,
              lastFrame: null, frameCount: 0, peakPerFrame: 0, peakPer50ms: 0, recent: [], observer: new MutationObserver(records => {
              const dragging = Boolean(root.querySelector(".deck-resizer--active, .deck-column-resize[data-resizing]"));
              for (const rec of records) {
                if (!(rec.target instanceof HTMLElement)) continue;
                if (rec.target.classList.contains("deck-post-disclosure-probe")) {
                  counters.probes++;
                  // Count new probe widths, not each DOM write made by the binary search.
                  const frame = document.timeline.currentTime as number;
                  if (counters.lastFrame !== frame) {
                    counters.lastFrame = frame;
                    counters.frameCount = 0;
                  }
                  counters.peakPerFrame = Math.max(counters.peakPerFrame, ++counters.frameCount);
                  const now = performance.now();
                  while (counters.recent.length && counters.recent[0] <= now - 50) counters.recent.shift();
                  counters.recent.push(now);
                  counters.peakPer50ms = Math.max(counters.peakPer50ms, counters.recent.length);
                  if (dragging) counters.duringDrag++;
                } else if (rec.attributeName === "data-deck-preview-provisional" && rec.target.hasAttribute(rec.attributeName)) counters.provisional++;
              }
            }) };
            counters.observer.observe(root, { subtree: true, attributes: true, attributeFilter: ["style", "data-deck-preview-provisional"] });
            surface.__deckWidthPreviewTrace = counters;
          }
          const trace = surface.__deckWidthPreviewTrace;
          return trace && { probes: trace.probes, duringDrag: trace.duringDrag, provisional: trace.provisional,
            peakPerFrame: trace.peakPerFrame, peakPer50ms: trace.peakPer50ms };
        },
      });
      return script.result!;
    }, { origin, reset });
    const stablePreview = () => worker.evaluate(async origin => {
      const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin + "/resizeqa/"));
      if (tab?.id === undefined) return null;
      const [script] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => {
        const host = document.getElementById("mattermost-deck-root");
        const root = host && chrome.dom.openOrClosedShadowRoot(host);
        if (!root) return null;
        const row = root.querySelector('[data-pane-id="perf-pane-0"] [data-deck-post-id]');
        const body = row?.querySelector(".deck-post-disclosure-body:not(.deck-post-disclosure-probe)");
        if (!body) return null;
        return {
          textLength: body.querySelector(".deck-post-disclosure-content")?.textContent?.length ?? 0,
          hasMore: body.querySelector(".deck-post-disclosure-toggle")?.getAttribute("aria-expanded") === "false",
          fits: body.getBoundingClientRect().height <= parseFloat(getComputedStyle(body).lineHeight) * 3 + 1,
          pending: root.querySelectorAll("[data-deck-preview-provisional]").length,
          viewportResizing: host.hasAttribute("data-deck-viewport-resizing"),
        };
      } });
      return script.result ?? null;
    }, origin);
    const settledCompact = () => worker.evaluate(async origin => {
      const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin + "/resizeqa/"));
      if (tab?.id === undefined) return null;
      const [script] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => {
        const host = document.getElementById("mattermost-deck-root");
        const root = host && chrome.dom.openOrClosedShadowRoot(host);
        if (!root || host.hasAttribute("data-deck-viewport-resizing")) return null;
        const lists = [...root.querySelectorAll(".deck-virtual-list--compact")];
        const items = lists.flatMap(list => [...list.querySelectorAll<HTMLElement>("[data-known-size]")]);
        return {
          count: lists.length, filled: lists.every(list => list.querySelector("[data-deck-post-id]")),
          stale: items.filter(item => Number(item.dataset.knownSize) !== Math.round(item.getBoundingClientRect().height)).length,
          measured: items.length,
        };
      } });
      return script.result ?? null;
    }, origin);
    const phase = (name: string) => page.evaluate(name => { document.documentElement.dataset.resizeTestPhase = name; }, name);
    const resize = async (auto: boolean) => {
      const mode = ((await inspect())?.style ?? "") + " " + (auto ? "auto" : "manual");
      await phase(mode + " mode switch");
      await ensureMode(auto);
      const starting = (await inspect())!;
      expect(starting.widths.map(widths => widths.length)).toEqual(Array(rows).fill(panesPerRow));
      const stored = await paneStorage();
      expect(Object.keys(stored).length).toBeGreaterThan(0);
      await page.waitForTimeout(400); // keep startup, layout restore and menu close out of the measurements
      await previewTrace(true);
      const before = await sample();
      const requestsBefore = postRequests;
      await phase(mode + " drag");
      let peak = starting;
      for (let i = 0; i < sweeps; i++) {
        const handle = await point(".deck-resizer");
        await page.mouse.move(handle.x, handle.y);
        await page.mouse.down();
        await page.mouse.move(handle.x + 345, handle.y, { steps: stepsPerLeg });
        await expect.poll(async () => (await inspect())?.rail ?? starting.rail).toBeLessThan(starting.rail - 200);
        peak = (await inspect())!;
        await page.mouse.move(handle.x, handle.y, { steps: stepsPerLeg });
        await page.mouse.up();
        await expect.poll(async () => Math.abs(((await inspect())?.rail ?? 0) - starting.rail)).toBeLessThanOrEqual(2);
      }
      const afterDrag = await sample();
      const dragPreview = await previewTrace();
      await phase(mode + " viewport resize");
      for (let i = 0; i < viewportInputs; i++) {
        await page.setViewportSize({ ...initialViewport, width: i % 2 === 0 ? 1050 + i * 8 : initialViewport.width });
      }
      await expect.poll(async () => Math.abs(((await inspect())?.rail ?? 0) - starting.rail)).toBeLessThanOrEqual(2);
      const afterViewport = await sample();
      const viewportPreview = await previewTrace();
      await phase(mode + " settling");
      await page.waitForTimeout(350); // exclude already scheduled work from the idle sample
      const idleStart = await sample();
      await page.waitForTimeout(1100);
      const idleEnd = await sample();
      const summary = {
        drag: delta(before, afterDrag), viewport: delta(afterDrag, afterViewport), idle: delta(idleStart, idleEnd),
        startWidth: starting.widths[0], narrowWidth: peak.widths[0], mountedPostRows: starting.mountedPostRows,
        postsRefetched: postRequests - requestsBefore,
        dragPreview, viewportPreview, endPreview: await previewTrace(),
      };
      console.log(JSON.stringify({ style: starting.style, auto, ...summary }));
      await testInfo.attach((starting.style ?? "unknown") + (auto ? "-auto" : "-manual"), {
        contentType: "application/json", body: JSON.stringify(summary, null, 2),
      });
      expect(summary.dragPreview.duringDrag).toBe(0);
      expect(summary.viewportPreview.probes - summary.dragPreview.probes).toBe(0);
      expect(summary.drag.LayoutCount).toBeGreaterThan(3);
      expect(summary.drag.LayoutCount).toBeLessThanOrEqual(dragInputs * 5);
      // Compact uses wrapping flex previews rather than measured rich text.
      // Fit budgets account for native per-row/container-query reflow,
      // separately from probing (zero in motion) and idle loop detection.
      const dense = starting.style === "compact";
      expect(summary.drag.RecalcStyleCount).toBeLessThanOrEqual(dragInputs * (dense ? 2 * rows + 2 : 5));
      expect(summary.viewport.LayoutCount).toBeLessThanOrEqual(viewportInputs * (dense ? 5 * rows + 2 : 12));
      const stylePassesPerPane = dense ? 4 : 2;
      expect(summary.viewport.RecalcStyleCount).toBeLessThanOrEqual(viewportInputs * (stylePassesPerPane * rows * panesPerRow + 4));
      expect(summary.idle.LayoutCount).toBeLessThanOrEqual(4);
      expect(summary.idle.RecalcStyleCount).toBeLessThanOrEqual(4);
      expect(summary.postsRefetched).toBe(0);
      expect(await paneStorage()).toEqual(stored);
      if (auto) {
        for (const row of [...starting.widths, ...peak.widths]) expect(Math.max(...row) - Math.min(...row)).toBeLessThanOrEqual(1);
        expect(starting.widths[0][0] - peak.widths[0][0]).toBeGreaterThan(40);
      } else {
        expect(starting.widths).toEqual(Array(rows).fill(columnWidths));
        expect(peak.widths).toEqual(starting.widths);
      }
      return summary;
    };
    for (const style of ["mattermost", "compact"] as const) {
      if (style === "compact") await worker.evaluate(() => chrome.storage.local.set({ "mattermostDeck.postDisplayStyle.v1": "compact" }));
      await expect.poll(inspect).toMatchObject({ style, renderedPanes: rows * panesPerRow });
      const manual = await resize(false);
      const auto = await resize(true);
      // Auto-fit legitimately lays out the post contents again; this rejects
      // unbounded work without asserting platform-specific millisecond timings.
      if (style === "compact") {
        expect(auto.drag.LayoutCount - manual.drag.LayoutCount).toBeLessThanOrEqual(dragInputs / 2);
        expect(auto.viewport.LayoutCount - manual.viewport.LayoutCount).toBeLessThanOrEqual(viewportInputs * rows);
      } else {
        expect(auto.drag.LayoutCount).toBeLessThanOrEqual(manual.drag.LayoutCount * 3 + 30);
        expect(auto.viewport.LayoutCount).toBeLessThanOrEqual(manual.viewport.LayoutCount * 3 + 18);
      }
      if (style === "mattermost") {
        await phase("Mattermost final width and preview restoration");
        const wide = await stablePreview();
        expect(wide?.textLength ?? 0).toBeGreaterThan(0);
        // Stop at a new width rather than only returning to a cached width.
        await previewTrace(true);
        await page.setViewportSize({ ...initialViewport, width: 1080 });
        await expect.poll(async () => (await inspect())?.widths[0]?.[0] ?? Infinity).toBeLessThan(280);
        await expect.poll(async () => {
          const p = await stablePreview();
          return !!p && p.textLength < wide!.textLength && p.pending === 0 && p.fits && p.hasMore && !p.viewportResizing;
        }).toBe(true);
        await page.waitForTimeout(500); // Include later panes, not just the first available cut.
        const freshWidth = await previewTrace();
        console.log("Fresh width", JSON.stringify(freshWidth));
        await testInfo.attach("preview-fresh-width", { contentType: "application/json", body: JSON.stringify(freshWidth) });
        expect(freshWidth.probes).toBeGreaterThan(0);
        expect(freshWidth.peakPerFrame).toBeLessThanOrEqual(6);
        await page.setViewportSize(initialViewport);
        await expect.poll(stablePreview).toMatchObject({ textLength: wide!.textLength, pending: 0, viewportResizing: false });
      }
      if (style === "compact") {
        // Stop at an uncached narrow width. A round trip alone can hide
        // virtual rows that never committed their final wrapped height.
        for (const width of [930, initialViewport.width]) {
          await page.setViewportSize({ ...initialViewport, width });
          const target = width === initialViewport.width ? auto.startWidth[0] : 200;
          await expect.poll(async () => (await inspect())?.widths[0]?.[0]).toBe(target);
          await page.evaluate(() => {
            const track = window as Window & { releasePeak?: number };
            let last = performance.now();
            track.releasePeak = 0;
            const next = () => {
              if (track.releasePeak === undefined) return;
              const now = performance.now();
              track.releasePeak = Math.max(track.releasePeak, now - last);
              last = now;
              requestAnimationFrame(next);
            };
            requestAnimationFrame(next);
          });
          const release = await sample();
          await expect.poll(settledCompact).toMatchObject({ count: rows * panesPerRow, stale: 0, filled: true });
          await page.waitForTimeout(250);
          const framePeakMs = await page.evaluate(() => {
            const track = window as Window & { releasePeak?: number };
            const peak = track.releasePeak;
            delete track.releasePeak;
            return Math.round(peak ?? 0);
          });
          const stats = { ...delta(release, await sample()), ...await settledCompact(), framePeakMs };
          console.log("Compact release", width, JSON.stringify(stats));
          expect(stats.measured).toBeGreaterThan(rows * panesPerRow);
          expect(stats.stale).toBe(0);
        }
      }
      // The width option remains usable after the stress, and preserves all hand-set widths.
      await phase(style + " restore manual");
      await ensureMode(false);
      expect((await inspect())!.widths).toEqual(Array(rows).fill(columnWidths));
    }
    // Also drag one pane in manual mode: it owns a different pointer
    // handler from the Deck boundary and must not save intermediate widths.
    await worker.evaluate(() => chrome.storage.local.set({ "mattermostDeck.postDisplayStyle.v1": "mattermost" }));
    await expect.poll(inspect).toMatchObject({ style: "mattermost", auto: false, renderedPanes: rows * panesPerRow });
    await expect.poll(stablePreview).toMatchObject({ pending: 0, viewportResizing: false });
    await phase("manual single-pane resize");
    // Use the physical grip in the gutter, not the hit target's overlap with the next pane.
    const handle = await point('[data-pane-id="perf-pane-0"] .deck-column-resize > span');
    const manualStart = (await inspect())!.widths;
    const storedBeforeManualDrag = await paneStorage();
    const manualRequests = postRequests;
    await previewTrace(true);
    const manualMetrics = await sample();
    await page.mouse.move(handle.x, handle.y);
    await page.mouse.down();
    await page.mouse.move(handle.x + 160, handle.y, { steps: 28 });
    await expect.poll(async () => (await inspect())?.widths[0]?.[0]).toBe(400);
    await page.mouse.move(handle.x + 95, handle.y, { steps: 28 });
    await expect.poll(async () => (await inspect())?.widths[0]?.[0]).toBe(335);
    expect(await paneStorage()).toEqual(storedBeforeManualDrag);
    await page.mouse.up();
    await expect.poll(paneStorage).not.toEqual(storedBeforeManualDrag);
    const latest = (await inspect())!.widths;
    expect(latest).toEqual([[335, 300, 360], ...manualStart.slice(1)]);
    const afterManualDrag = await sample();
    // Measure a bounded, one-time settlement separately from sustained idle.
    const settleStart = performance.now();
    const settlingBudget = 2500;
    await expect.poll(async () => {
      const before = await sample();
      await page.waitForTimeout(300);
      const interval = delta(before, await sample());
      return interval.LayoutCount <= 2 && interval.RecalcStyleCount <= 2;
    }, { timeout: settlingBudget, intervals: [100, 100, 150] }).toBe(true);
    const settlementMs = Math.round(performance.now() - settleStart);
    const manualTrace = await previewTrace();
    const manualIdleStart = await sample();
    await page.waitForTimeout(1100);
    const manualIdleEnd = await sample();
    const manualSummary = { drag: delta(manualMetrics, afterManualDrag),
      idle: delta(manualIdleStart, manualIdleEnd), settlementMs, preview: manualTrace, postsRefetched: postRequests - manualRequests };
    console.log(JSON.stringify({ style: "mattermost", singlePane: true, ...manualSummary }));
    await testInfo.attach("manual-single-pane", { contentType: "application/json", body: JSON.stringify(manualSummary, null, 2) });
    expect(manualSummary.drag.LayoutCount).toBeLessThanOrEqual(56 * 5);
    expect(manualSummary.preview.duringDrag).toBe(0);
    expect(manualSummary.idle.LayoutCount).toBeLessThanOrEqual(4);
    expect(manualSummary.idle.RecalcStyleCount).toBeLessThanOrEqual(4);
    expect(manualSummary.postsRefetched).toBe(0);
    await expect(page.locator("html")).not.toHaveAttribute("data-resize-loop-error", /.+/);
    expect(errors).toEqual([]);
  } finally {
    try { await context?.close(); } finally {
      await new Promise<void>(resolve => server.close(() => resolve()));
      // profile is an isolated directory returned by mkdtemp above.
      await fs.rm(profile, { recursive: true, force: true }).catch(() => {});
    }
  }
});
