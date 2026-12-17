import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

type Point = { x: number; y: number };
test.describe.configure({ mode: "parallel" });
const scenarios = [
  { name: "same row before", input: "title", source: "b", target: "a", kind: "before", rail: 940 },
  { name: "same row after", input: "header", source: "a", target: "b", kind: "after", rail: 940 },
  { name: "change rows (auto-fit)", input: "header", source: "b", target: "e", kind: "after", rail: 940, auto: true },
  { name: "empty auto-fit destination", input: "header", source: "b", target: "empty", kind: "empty", rail: 760, auto: true },
  { name: "third row, compact", input: "title", source: "g", target: "e", kind: "before", rail: 940, compact: true, three: true },
  { name: "swap full height", input: "header", source: "e", target: "tall", kind: "swap", rail: 900, tall: true },
  { name: "swap full height under a 415px rail", input: "title", source: "e", target: "tall", kind: "swap", rail: 415, tall: true, compact: true },
  { name: "leave target and drop outside", input: "header", source: "e", target: "tall", kind: "outside", rail: 900, tall: true },
  { name: "Escape while over a valid target", input: "title", source: "e", target: "tall", kind: "escape", rail: 900, tall: true },
  { name: "edge scroll, then cancel", input: "header", source: "a", target: "b", kind: "edge", rail: 510 },
  { name: "release in the original slot", input: "title", source: "b", target: "b", kind: "same", rail: 940 },
  { name: "resize window during an auto-fit swap", input: "title", source: "e", target: "tall", kind: "swap", rail: 900, tall: true, auto: true, resize: true },
  { name: "moving the tall pane itself is a view-only action", input: "title", source: "tall", target: "e", kind: "tallSource", rail: 920, tall: true },
] as const;

for (const base of scenarios) {
  const scene: typeof base & { auto?: boolean; tall?: boolean; compact?: boolean; three?: boolean; resize?: boolean } = base;
  test("pane move parity: " + scene.name, async ({}, info) => {
    const user = { id: "u".repeat(26), username: "deck-qa", notify_props: {} };
    const team = { id: "t".repeat(26), name: "qa", display_name: "Deck QA" };
    const channel = { id: "c".repeat(26), name: "general", display_name: "Channel QA", type: "O", team_id: team.id };
    // Keep the source incompatible with the other panes. Same-team channel
    // bodies now have a separate swap gesture covered by pane-header-merge.
    const otherTeam = { id: "q".repeat(26), name: "other", display_name: "Other QA" };
    const otherChannel = { ...channel, id: "d".repeat(26), team_id: otherTeam.id };
    const post = { id: "p".repeat(26), user_id: user.id, channel_id: channel.id, create_at: Date.now(), message: "Drag reading position fixture" };
    const server = createServer((req, res) => {
      const p = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
      if (!p.startsWith("/api/v4/")) {
        res.setHeader("Content-Type", "text/html;charset=utf-8");
        res.end('<!doctype html><body class="app__body"><main id="root" class="app__content">Pane move fixture</main></body>');
        return;
      }
      let data: unknown = [];
      if (p.endsWith("/system/ping")) data = { status: "OK" };
      else if (p.endsWith("/users/me")) data = user;
      else if (p.endsWith("/users/ids")) data = [user];
      else if (p.endsWith("/users/me/teams")) data = [team, otherTeam];
      else if (p.endsWith("/channels") || p.endsWith("/channels/ids")) data = [channel, otherChannel];
      else if (p.endsWith("/channels/" + otherChannel.id)) data = otherChannel;
      else if (p.includes("/channels/name/") || p.endsWith("/channels/" + channel.id)) data = channel;
      else if (p.includes("/posts")) data = { order: [post.id], posts: { [post.id]: post } };
      else if (p.includes("/config/client")) data = { CollapsedThreads: "disabled" };
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(data));
    });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
    const tmp = path.resolve(os.tmpdir());
    const profile = await fs.mkdtemp(path.join(tmp, "deck-move-parity-"));
    const extension = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
    let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
    try {
      context = await chromium.launchPersistentContext(profile, {
        channel: "chromium", headless: true, viewport: { width: 1600, height: 900 },
        args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension],
      });
      const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
      await (await waitForInstalledOptions(context, worker)).close();
      const paneLayout = (id: string, row: number, fullHeight = false) => ({
        id, type: "channelWatch", teamId: id === scene.source ? otherTeam.id : team.id,
        channelId: id === scene.source ? otherChannel.id : channel.id,
        row, customTitle: id === "tall" ? "Full-height channel" : "Pane " + id.toUpperCase(), width: 215, ...(fullHeight ? { fullHeight } : {}),
      });
      const layout = [
        ...(scene.tall ? [paneLayout("tall", 0, true)] : []),
        ...[..."abcd"].map(id => paneLayout(id, 0)),
        ...(scene.kind === "empty" ? [] : [..."ef"].map(id => paneLayout(id, 1))),
        ...(scene.three ? [..."gh"].map(id => paneLayout(id, 2)) : []),
      ];
      const url = origin + "/qa/channels/general";
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      const reset = async () => {
        await worker.evaluate(({ origin, layout, auto, rail, compact }) => chrome.storage.local.set({
          "mattermostDeck.serverUrl.v1": origin, "mattermostDeck.language.v1": "en",
          "mattermostDeck.theme.v1": "mm-denim", "mattermostDeck.postDisplayStyle.v1": compact ? "compact" : "mattermost",
          "mattermostDeck.drawerOpen.v1": 1, "mattermostDeck.pollingIntervalSeconds.v1": 3600,
          "mattermostDeck.railWidth.v1": rail, "mattermostDeck.preferredRailWidth.v1": String(rail),
          "mattermostDeck.layoutMode.v1": "twoRows", "mattermostDeck.layout.v1": layout,
          "mattermostDeck.autoFitPaneWidths.v1": auto,
        }), { origin, layout, auto: scene.auto ?? false, rail: scene.rail, compact: scene.compact ?? false });
        await page.goto(url);
        await page.bringToFront();
      };
      const read = (selector = "", reveal = false) => worker.evaluate(async ({ url, selector, reveal }) => {
        const tab = (await chrome.tabs.query({})).find(t => t.url === url);
        if (tab?.id === undefined) return null;
        const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, args: [{ selector, reveal }], func: ({ selector, reveal }) => {
          const host = document.getElementById("mattermost-deck-root");
          const root = host && chrome.dom.openOrClosedShadowRoot(host);
          const grid = root?.querySelector<HTMLElement>(".deck-columns");
          const viewport = grid?.closest<HTMLElement>(".deck-scroll-wrap");
          if (!root || !grid || !viewport) return null;
          const queried = selector ? root.querySelector<HTMLElement>(selector) : null;
          if (queried && reveal) queried.scrollIntoView({ block: "nearest", inline: "nearest" });
          const rect = (e: Element) => e.getBoundingClientRect().toJSON() as { left: number; right: number; top: number; bottom: number; width: number; height: number };
          const v = rect(viewport);
          let point: { x: number; y: number } | null = null;
          if (queried) {
            const r = rect(queried), y = r.top + r.height / 2;
            // Find an actual hit-tested point even when a pane is partially clipped by horizontal scroll.
            for (const x of [r.left + r.width / 2, r.left + 12, r.right - 12, Math.max(r.left, v.left) + 12]) {
              if (x >= 0 && x < innerWidth && queried.contains(root.elementFromPoint(x, y))) { point = { x, y }; break; }
            }
          }
          const rows = [...grid.querySelectorAll<HTMLElement>(".deck-row-scroll")];
          const panes = [...grid.querySelectorAll<HTMLElement>(".deck-pane-frame")];
          const order = rows.map(row => [...row.querySelectorAll<HTMLElement>(":scope > .deck-pane-frame")].map(p => p.dataset.paneId!));
          const ghost = grid.querySelector<HTMLElement>(".deck-drag-ghost");
          const slot = grid.querySelector<HTMLElement>(".deck-drop-placeholder");
          const shade = grid.querySelector<HTMLElement>(".deck-pane-full-height-swap-hint");
          const highlighted = shade?.parentElement;
          const css = (e: HTMLElement | null) => {
            if (!e) return null;
            const c = getComputedStyle(e);
            return { background: c.backgroundColor, borderColor: c.borderColor, borderStyle: c.borderStyle, opacity: c.opacity, pointerEvents: c.pointerEvents };
          };
          const visual = ghost && slot ? {
            ghost: { text: ghost.textContent, outside: ghost.classList.contains("deck-drag-ghost--outside"), style: css(ghost) },
            slot: { text: slot.textContent, row: rows.indexOf(slot.parentElement!), outside: slot.classList.contains("deck-drop-placeholder--outside"), style: css(slot) },
            shade: shade ? { text: shade.textContent, style: css(shade), target: highlighted?.dataset.paneId,
              covers: !!highlighted && ["top", "right", "bottom", "left"].every(edge => {
                const a = rect(shade) as Record<string, number>, b = rect(highlighted) as Record<string, number>;
                // The visible overlay has a 2 CSS px inset so it does not replace the pane border.
                return Math.abs(a[edge] - b[edge]) <= 2.1;
              }) } : null,
          } : null;
          return {
            mode: grid.hasAttribute("data-pane-reordering"), dragging: !!ghost, visual, point,
            settings: !!root.querySelector(".deck-pane-settings:popover-open"),
            addMenu: !!root.querySelector("#mattermost-deck-rail-add-menu"),
            emptyAddDisplay: (() => {
              const surface = rows[1]?.querySelector(".deck-empty-add-surface");
              return surface ? getComputedStyle(surface).display : "none";
            })(),
            slotGeometry: slot?.parentElement ? { inlineOffset: rect(slot).left - rect(slot.parentElement).left, width: rect(slot).width } : null,
            tall: panes.find(p => p.hasAttribute("data-pane-full-height"))?.dataset.paneId ?? null,
            order, v, outerX: viewport.scrollLeft, paneCount: new Set(panes.map(p => p.dataset.paneId)).size,
            rows: rows.map(r => ({ ...rect(r), x: r.scrollLeft, max: r.scrollWidth - r.clientWidth })),
            boxes: Object.fromEntries(panes.map(p => [p.dataset.paneId!, rect(p)])),
          };
        } });
        return result ?? null;
      }, { url, selector, reveal });
      const saved = () => worker.evaluate(async () => {
        const raw = (await chrome.storage.local.get("mattermostDeck.layout.v1"))["mattermostDeck.layout.v1"];
        return typeof raw === "string" ? JSON.parse(raw) as unknown : raw as unknown;
      });
      const select = (id: string) => '[data-pane-id="' + id + '"]';
      const where = async (selector: string, reveal?: boolean) => {
        await expect.poll(async () => (await read(selector, reveal))?.point, { message: "reachable: " + selector }).not.toBeNull();
        return (await read(selector))!.point!;
      };
      const click = async (selector: string) => {
        const at = await where(selector);
        await page.mouse.click(at.x, at.y);
      };
      const go = (at: Point) => page.mouse.move(at.x, at.y, { steps: 10 });
      const orderOf = (state: NonNullable<Awaited<ReturnType<typeof read>>>) => ({ rows: state.order, tall: state.tall });
      const emptyAdd = '[data-deck-add-context="empty"][data-add-row="1"]';
      const clickEmptyAdd = async () => {
        await click(emptyAdd);
        await expect.poll(read).toMatchObject({ addMenu: true });
        await page.keyboard.press("Escape");
        await expect.poll(read).toMatchObject({ addMenu: false });
      };
      const scrollPositions = (state: NonNullable<Awaited<ReturnType<typeof read>>>) => [state.outerX, ...state.rows.map(row => row.x)];
      const observations = [];
      for (const mode of ["header", "view"] as const) {
        await page.setViewportSize({ width: 1600, height: 900 });
        await reset();
        await expect.poll(read, { timeout: 15_000 }).toMatchObject({ paneCount: layout.length, mode: false, dragging: false });
        const initial = (await read())!;
        const initialSaved = await saved();
        if (scene.kind === "empty") {
          expect(initial.rows[0].max, "Include an independently scrollable source row").toBeGreaterThan(40);
          if (mode === "header") await clickEmptyAdd();
        }
        if (mode === "view") {
          const normalViews = (await read(".deck-views-wrap > button"))?.point;
          await click(normalViews ? ".deck-views-wrap > button" : ".deck-actions-button");
          await click("[data-view-pane-reorder]");
          await expect.poll(read).toMatchObject({ mode: true });
        }
        const sourceSelector = mode === "view" ? " [data-pane-order-grip]" : scene.input === "header"
          ? " .deck-column-header" : " [data-pane-reorder-trigger]";
        const at = await where(select(scene.source) + sourceSelector, true);
        const before = (await read())!;
        const targetRow = scene.kind === "empty" ? 1 : before.order.findIndex(row => row.includes(scene.target));
        const targetBox = scene.kind === "empty" ? before.rows[targetRow] : before.boxes[scene.target];
        const target = { x: Math.min(before.v.right - 20, targetBox.left + targetBox.width * (scene.kind === "after" ? .72 : .25)),
          y: (targetBox.top + targetBox.bottom) / 2 };
        if (scene.kind === "edge") {
          const row = before.rows[0];
          expect(row.max).toBeGreaterThan(40);
          target.x = Math.min(row.right, before.v.right) - 7;
          target.y = (row.top + row.bottom) / 2;
        }
        const beginDrag = async () => {
          await page.mouse.move(at.x, at.y);
          await page.mouse.down();
          await page.mouse.move(at.x - 3, at.y);
          expect((await read())?.dragging).toBe(false);
          if (scene.kind === "empty" && mode === "header") expect((await read())?.emptyAddDisplay).not.toBe("none");
          await go(target);
        };
        await beginDrag();
        let emptyPreviewGeometry;
        if (scene.kind === "empty") {
          const destinationPreview = async () => {
            await expect.poll(read).toMatchObject({ dragging: true, visual: { slot: { row: 1 } } });
            const state = (await read())!;
            expect(state.slotGeometry!.inlineOffset, "Preview must use the first empty-row slot, not sit after the Add card").toBeCloseTo(0, 0);
            expect(state.slotGeometry!.width).toBeCloseTo(before.boxes.b.width, 0);
            expect(state.emptyAddDisplay).toBe("none");
            expect(scrollPositions(state)).toEqual(scrollPositions(before));
            return state.slotGeometry;
          };
          emptyPreviewGeometry = await destinationPreview();
          if (mode === "header") {
            await page.keyboard.press("Escape");
            await page.mouse.up();
            await expect.poll(read).toMatchObject({ dragging: false, mode: false, visual: null, order: initial.order });
            expect(await saved()).toEqual(initialSaved);
            expect(scrollPositions((await read())!)).toEqual(scrollPositions(before));
            await clickEmptyAdd(); // Real click after cancellation must restore the CTA.
            await beginDrag();
            expect(await destinationPreview()).toEqual(emptyPreviewGeometry);
          }
        }
        if (scene.kind === "tallSource" && mode === "header") {
          await page.mouse.up();
          await expect.poll(read).toMatchObject({ mode: false, dragging: false, visual: null, tall: "tall", settings: false });
          expect(orderOf((await read())!)).toEqual(orderOf(initial));
          expect(await saved()).toEqual(initialSaved);
          continue;
        }
        await expect.poll(read).toMatchObject({ dragging: true });
        if (scene.kind === "edge") {
          await expect.poll(async () => (await read())!.rows[0].x).toBeGreaterThan(before.rows[0].x + 20);
          const moving = (await read())!;
          expect(moving.rows[1].x).toBe(before.rows[1].x);
          expect(moving.outerX).toBe(before.outerX);
        }
        if (scene.kind === "tallSource") {
          await expect.poll(read).toMatchObject({ visual: { slot: { row: targetRow, text: expect.stringContaining("Drop here to return to normal height.") } } });
        } else if (scene.tall) {
          await expect.poll(read).toMatchObject({ visual: { shade: {
            text: "Drop here to swap panes.", target: "tall", covers: true, style: { pointerEvents: "none" },
          }, slot: { text: expect.stringContaining("Full-height channel") } } });
          if (scene.resize) {
            // Resize with the button still down. Retarget the same pane at its
            // new coordinates rather than dropping at obsolete window pixels.
            await page.setViewportSize({ width: 1050, height: 760 });
            await expect.poll(async () => (await read())!.v.width).toBeLessThan(before.v.width);
            const smaller = (await read())!;
            const moved = smaller.boxes[scene.target];
            await go({
              x: (Math.max(smaller.v.left + 25, moved.left) + Math.min(smaller.v.right - 25, moved.right)) / 2,
              y: (Math.max(smaller.v.top, moved.top) + Math.min(smaller.v.bottom, moved.bottom)) / 2,
            });
            await expect.poll(read).toMatchObject({ dragging: true, visual: { shade: { target: "tall", covers: true } } });
            expect(await saved()).toEqual(initialSaved);
          }
          if (scene.kind === "swap") await page.screenshot({ path: info.outputPath(mode + "-swap.png") });
        }
        const preview = (await read())!.visual;
        expect(preview?.ghost.outside).toBe(false);
        if (!scene.tall && scene.kind !== "edge") expect(preview?.slot.row).toBe(targetRow);
        expect(await saved()).toEqual(initialSaved);

        let outside: typeof preview = null;
        if (scene.kind === "outside") {
          await go({ x: before.v.left - 72, y: target.y });
          await expect.poll(read).toMatchObject({ visual: { shade: null, ghost: { outside: true }, slot: { outside: true } } });
          outside = (await read())!.visual;
        }
        const canceled = ["outside", "escape", "edge", "same"].includes(scene.kind);
        if (scene.kind === "escape" || scene.kind === "edge") await page.keyboard.press("Escape");
        await page.mouse.up();
        await expect.poll(read).toMatchObject({ dragging: false, visual: null, settings: false });
        const dropped = (await read())!;
        if (canceled) {
          expect(orderOf(dropped)).toEqual(orderOf(initial));
          expect(await saved()).toEqual(initialSaved);
        } else {
          if (scene.kind === "tallSource") {
            expect(dropped.tall).toBeNull();
            expect(dropped.order[targetRow]).toContain("tall");
          } else if (scene.kind === "swap") {
            expect(dropped.tall).toBe(scene.source);
            expect(dropped.order[1]).toEqual(["tall", "f"]);
          } else if (scene.kind === "empty") {
            expect(dropped.order).toEqual([["a", "c", "d"], ["b"]]);
            expect(scrollPositions(dropped)).toEqual(scrollPositions(before));
          } else {
            const row = dropped.order[targetRow];
            const a = row.indexOf(scene.source), b = row.indexOf(scene.target);
            expect(a).toBeGreaterThanOrEqual(0);
            expect(a).toBe(b + (scene.kind === "before" ? -1 : 1));
          }
        }
        if (mode === "view" && dropped.mode) {
          expect(await saved()).toEqual(initialSaved);
          if (canceled) await click("[data-pane-order-cancel]");
          else await click("[data-pane-order-done]");
        }
        const expected = orderOf(dropped);
        await expect.poll(async () => {
          const state = (await read())!;
          return { ...orderOf(state), mode: state.mode };
        }).toEqual({ ...expected, mode: false });
        if (!canceled) await expect.poll(saved).not.toEqual(initialSaved);
        await page.reload();
        await expect.poll(async () => {
          const s = await read();
          return s ? orderOf(s) : null;
        }).toEqual(expected);
        const comparable = (visual: typeof preview) => {
          if (!visual) return null;
          const title = scene.source === "tall" ? "Full-height channel" : "Pane " + scene.source.toUpperCase();
          expect(visual.ghost.text).toBe(mode === "view" ? "Move source: " + title : title);
          return { ...visual, ghost: { ...visual.ghost, text: title } };
        };
        const normalizedPreview = comparable(preview);
        observations.push({
          preview: scene.kind === "edge" && normalizedPreview
            ? { ...normalizedPreview, slot: { ...normalizedPreview.slot, text: "" } } : normalizedPreview,
          emptyPreviewGeometry, outside: comparable(outside), final: expected,
        });
      }
      if (scene.kind !== "tallSource") expect(observations[1]).toEqual(observations[0]);
      expect(errors).toEqual([]);
    } finally {
      await context?.close();
      await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
      if (path.dirname(path.resolve(profile)) === tmp && path.basename(profile).startsWith("deck-move-parity-")) {
        await fs.rm(profile, { recursive: true, force: true });
      }
    }
  });
}
