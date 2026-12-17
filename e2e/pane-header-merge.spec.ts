import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

const scenarios = [
  { name: "fixed", autoWidth: false, targetWidth: 287, fullHeight: false },
  { name: "tools and notice", autoWidth: false, targetWidth: 340, fullHeight: false },
  { name: "auto", autoWidth: true, targetWidth: 287, fullHeight: false },
  { name: "narrow", autoWidth: false, targetWidth: 218, fullHeight: false },
  { name: "full height", autoWidth: false, targetWidth: 260, fullHeight: true },
  { name: "unavailable source", autoWidth: false, targetWidth: 287, fullHeight: false },
  { name: "existing merged watch", autoWidth: false, targetWidth: 340, fullHeight: false },
  { name: "stale direct edits", autoWidth: false, targetWidth: 287, fullHeight: false },
  { name: "same-tab write fence", autoWidth: false, targetWidth: 287, fullHeight: false },
];
for (const { name, autoWidth, targetWidth, fullHeight } of scenarios) test("channel drop: header merges and body swaps (" + name + " widths)", async ({}, info) => {
  const user = { id: "u".repeat(26), username: "aki", first_name: "Aki" };
  const team = { id: "t".repeat(26), name: "qa", display_name: name === "narrow" ? "開発・運用チーム長い名前" : "開発チーム" };
  const channels = ["開発", "障害対応", "雑談"].map((display_name, i) => (
        { id: ["a", "b", "c"][i].repeat(26), name: ["dev", "incidents", "chat"][i],
      display_name: name === "narrow" && i === 1 ? display_name + " / " + "Incident response ".repeat(7).trim() : display_name,
      team_id: team.id, type: "O" }
  ));
  const messages = ["レビューをお願いします。", "復旧を確認しました。", "今週もお疲れさまです。"];
  const server = createServer((req, res) => {
    const p = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
    if (!p.startsWith("/api/v4/")) {
      res.setHeader("Content-Type", "text/html;charset=utf-8");
      res.end('<!doctype html><html lang="ja"><body class="app__body"><main id="root" class="app__content">Mattermost QA</main></body></html>');
      return;
    }
    if (p === "/api/v4/users/" + user.id + "/image") {
      res.setHeader("content-type", "image/svg+xml");
      res.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="16" fill="#8652a3"/><text x="16" y="22" fill="white" text-anchor="middle" font-size="17" font-family="sans-serif">A</text></svg>');
      return;
    }
    const feed = channels.find(channel => p === "/api/v4/channels/" + channel.id + "/posts");
    let data: unknown = [];
    if (p.endsWith("/users/me")) data = user;
    else if (p.endsWith("/users/ids")) data = [user];
    else if (p.endsWith("/users/me/teams")) data = [team];
    else if (p.endsWith("/system/ping")) data = { status: "OK" };
    else if (p.endsWith("/channels") || p.endsWith("/channels/ids")) data = channels;
    else if (p.includes("/channels/name/")) data = channels[0];
    else if (p.endsWith("/members/me") || p.endsWith("/members/" + user.id)) data = { last_viewed_at: Date.now() - 60_000 };
    else if (feed) {
      const index = channels.indexOf(feed);
      const post = { id: ["x", "y", "z"][index].repeat(26), channel_id: feed.id, user_id: user.id,
        create_at: Date.now() - 1000, message: messages[index] };
      data = { order: [post.id], posts: { [post.id]: post } };
    } else data = channels.find(channel => p.endsWith("/channels/" + channel.id)) ?? [];
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(data));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const profile = await fs.mkdtemp(path.resolve(os.tmpdir(), "deck-pane-merge-"));
  const extension = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
  let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
  try {
    context = await chromium.launchPersistentContext(profile, { channel: "chromium", headless: true,
      viewport: { width: 1440, height: 900 }, args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension] });
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    await (await waitForInstalledOptions(context, worker)).close();
    const channelPanes = channels.map((channel, i) => ({ id: ["source", "target", "unrelated"][i], type: name === "narrow" && i === 2 ? "mentions" : "channelWatch",
      teamId: team.id, channelId: channel.id, channelLabel: channel.display_name, width: [248, targetWidth, 215][i],
      ...(fullHeight ? { row: i === 2 ? 1 : 0, ...(i === 1 ? { fullHeight: true } : {}) } : {}),
      ...(name === "unavailable source" && i === 1 ? { type: "mergedWatch", channelId: undefined, channelIds: [channel.id, "d".repeat(26)] } : {}) }));
    const initial = name === "existing merged watch" ? [
      { ...channelPanes[1], type: "mergedWatch", channelId: undefined, channelIds: [channels[0].id, channels[1].id] },
      { ...channelPanes[0], channelId: channels[1].id, channelLabel: channels[1].display_name, width: targetWidth },
      channelPanes[2],
    ] : channelPanes;
    const rail = fullHeight ? 505 : 1000;
    await worker.evaluate(({ origin, initial, autoWidth, fullHeight, rail }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": origin, "mattermostDeck.language.v1": "ja", "mattermostDeck.theme.v1": autoWidth ? "mm-denim" : "mm-onyx",
      "mattermostDeck.postDisplayStyle.v1": "mattermost", "mattermostDeck.drawerOpen.v1": 1,
      "mattermostDeck.railWidth.v1": rail, "mattermostDeck.preferredRailWidth.v1": String(rail),
      "mattermostDeck.layoutMode.v1": fullHeight ? "twoRows" : "row",
      "mattermostDeck.pollingIntervalSeconds.v1": 3600, "mattermostDeck.autoFitPaneWidths.v1": autoWidth,
      "mattermostDeck.layout.v1": initial,
    }), { origin, initial, autoWidth, fullHeight, rail });
    const url = origin + "/qa/channels/dev";
    const page = await context.newPage();
    await page.goto(url);
    await page.bringToFront();
    const inspect = (action?: "undo", inspectUrl = url) => worker.evaluate(async ({ url, action }) => {
      const tab = (await chrome.tabs.query({})).find(t => t.url === url);
      if (tab?.id === undefined) return null;
      const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, args: [action ?? null], func: action => {
        const host = document.getElementById("mattermost-deck-root");
        const root = host && chrome.dom.openOrClosedShadowRoot(host);
        if (!root) return null;
        if (action === "undo") root.querySelector<HTMLButtonElement>("[data-pane-merge-undo] button")?.click();
        const panes = [...root.querySelectorAll<HTMLElement>(".deck-row-scroll > .deck-pane-frame")];
        const rect = (e: Element | null | undefined) => e?.getBoundingClientRect().toJSON() as
          { x: number; y: number; width: number; height: number } | undefined;
        const source = root.querySelector('[data-pane-id="source"] [data-pane-reorder-trigger]');
        const target = root.querySelector('[data-pane-id="target"]');
        const header = target?.querySelector(".deck-column-header");
        const column = target?.querySelector(".deck-column");
        const preview = root.querySelector("[data-pane-merge-header] > .deck-pane-merge-preview");
        const cue = root.querySelector<HTMLElement>("[data-pane-pair-action=swap] .deck-pane-merge-preview");
        const bodyOverlay = root.querySelector<HTMLElement>(".deck-pane-pair-body-preview");
        const activePair = bodyOverlay?.closest<HTMLElement>("[data-pane-pair-action]");
        const identity = globalThis as typeof globalThis & { deckQaBodyOverlay?: Element; deckQaBodyNumber?: number };
        if (bodyOverlay && identity.deckQaBodyOverlay !== bodyOverlay) {
          identity.deckQaBodyOverlay = bodyOverlay;
          identity.deckQaBodyNumber = (identity.deckQaBodyNumber ?? 0) + 1;
        }
        const mergeLegend = root.querySelector(".deck-pane-merge-labels");
        const cueLabel = cue?.querySelector(".deck-pane-merge-labels > strong > span:last-child");
        const bodyHint = bodyOverlay?.querySelector(".deck-pane-merge-body-hint");
        const pairOutline = activePair && getComputedStyle(activePair, "::after");
        const vacancy = root.querySelector(".deck-drop-placeholder");
        const vacancyStyle = vacancy && getComputedStyle(vacancy);
        const ringMetrics = (style: CSSStyleDeclaration) => ({
          widths: [style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth],
          radius: style.borderRadius, sizing: style.boxSizing,
        });
        const splitControls = [...root.querySelectorAll<HTMLButtonElement>("[data-merged-watch-split]")];
        const sourceMenus = [...root.querySelectorAll<HTMLButtonElement>("[data-merged-watch-source-menu]")];
        const removeAction = root.querySelector<HTMLButtonElement>("[data-merged-watch-remove]");
        const cursorHint = root.querySelector<HTMLElement>(".deck-pane-pair-cursor");
        const cursorDestination = cursorHint?.querySelector<HTMLElement>(".deck-pane-pair-cursor-destination");
        const dragGhost = root.querySelector<HTMLElement>(".deck-drag-ghost");
        const cardStyle = (element: HTMLElement | null) => {
          if (!element) return null;
          const style = getComputedStyle(element);
          return [style.backgroundColor, style.color, style.border, style.borderRadius,
            style.padding, style.fontSize, style.fontWeight, style.fontFamily, style.boxShadow];
        };
        const notice = root.querySelector("[data-pane-duplicate-header]")?.textContent;
        const feedback = root.querySelector("[data-pane-merge-undo]");
        const measureTools = (paneHeader: Element | null | undefined, paneColumn: Element | null | undefined) => {
          const actions = [...(paneHeader?.querySelectorAll(".deck-column-actions > .deck-icon-button") ?? [])];
          const tool = actions.at(-1);
          if (!paneHeader || !paneColumn || !tool?.getClientRects().length) return null;
          const b = tool.getBoundingClientRect(), c = paneColumn.getBoundingClientRect();
          const painted = getComputedStyle(tool, "::before");
          const py = (b.height - parseFloat(painted.height)) / 2;
          const px = (b.width - parseFloat(painted.width)) / 2;
          const divider = paneHeader.getBoundingClientRect().bottom - parseFloat(getComputedStyle(paneHeader, "::after").bottom);
          return { top: b.top + py - c.top - paneColumn.clientTop, bottom: divider - b.bottom + py,
            right: c.right - paneColumn.clientLeft - b.right + px, size: b.width, paintedSize: [painted.width, painted.height], radius: painted.borderRadius,
            x: b.x + b.width / 2, y: b.y + b.height / 2, paint: painted.backgroundColor, hovered: tool.matches(":hover"),
            aligned: new Set(actions.map(a => a.getBoundingClientRect().top)).size === 1 };
        };
        const toolMetrics = measureTools(header, column);
        const sourceToolMetrics = measureTools(source?.closest(".deck-column-header"), source?.closest(".deck-column"));
        return { subtitle: header?.querySelector("[data-pane-channel-subtitle]")?.textContent,
          teamContext: target?.querySelector("[data-pane-team-context] strong")?.textContent,
          stacked: !!root.querySelector(".deck-columns--two-rows"), inlineRoster: !!header?.querySelector("[data-pane-members-toggle]"), notice, toolMetrics, sourceToolMetrics, feedbackBg: feedback && getComputedStyle(feedback).backgroundColor, paneIds: panes.map(p => p.dataset.paneId), animating: panes.some(p => !!p.style.transform), source: rect(source), header: rect(header), target: rect(target),
          preview: rect(preview), previewText: preview?.textContent, shell: rect(root.querySelector(".deck-shell")),
          column: rect(column), columnClip: column && getComputedStyle(column).overflow,
          columnRadius: column && getComputedStyle(column).borderTopLeftRadius,
          inactiveHeaderFill: cue && getComputedStyle(cue).backgroundImage,
          activeHeaderFill: preview && getComputedStyle(preview).backgroundImage,
          firstPost: rect(target?.querySelector("[data-deck-post-id]")),
          dragging: !!root.querySelector(".deck-drag-ghost"),
          tooltipText: root.querySelector(".deck-pointer-tooltip")?.textContent,
          ghost: dragGhost?.textContent, ghostStyle: cardStyle(dragGhost),
          ghostVisible: dragGhost && getComputedStyle(dragGhost).visibility === "visible",
          swapTarget: root.querySelector<HTMLElement>("[data-pane-pair-swap-target]")?.dataset.paneId,
          cueTarget: cue?.closest<HTMLElement>(".deck-pane-frame")?.dataset.paneId,
          pairCount: root.querySelectorAll("[data-pane-pair-action]").length,
          pairTarget: activePair?.dataset.paneId, pairAction: activePair?.dataset.panePairAction,
          bodyId: bodyOverlay && identity.deckQaBodyNumber, bodyText: bodyHint?.lastElementChild?.textContent,
          bodyHintBorder: bodyHint && getComputedStyle(bodyHint).borderTopWidth,
          bodyStyle: bodyOverlay && getComputedStyle(bodyOverlay).backgroundColor,
          bodyInsetStroke: bodyOverlay && getComputedStyle(bodyOverlay).boxShadow,
          seam: (cue ?? preview) && getComputedStyle((cue ?? preview)!).boxShadow,
          bodyPointerEvents: bodyOverlay && getComputedStyle(bodyOverlay).pointerEvents, bodyBox: rect(bodyOverlay),
          pairRing: pairOutline?.content === '""' ? { ...ringMetrics(pairOutline),
            inset: [pairOutline.top, pairOutline.right, pairOutline.bottom, pairOutline.left],
            width: parseFloat(pairOutline.width), height: parseFloat(pairOutline.height),
            pointerEvents: pairOutline.pointerEvents } : null,
          moveRing: vacancyStyle && ringMetrics(vacancyStyle),
          edgeLights: root.querySelectorAll(".deck-drag-scroll-edges").length,
          fullHeightScrollable: root.querySelector(".deck-scroll-wrap")?.hasAttribute("data-full-height-scroll"),
          tallPane: root.querySelector<HTMLElement>(".deck-full-height-slot > [data-pane-full-height]")?.dataset.paneId,
          highlighted: [...root.querySelectorAll<HTMLElement>("[data-pane-pair-swap-target], [data-pane-full-height-swap-target], [data-drop-side]")]
            .map(el => el.dataset.paneId),
          cueText: cueLabel?.textContent, cueBox: rect(cue), cuePointerEvents: cue && getComputedStyle(cue).pointerEvents,
          cueAriaHidden: cue?.getAttribute("aria-hidden"),
          mergeLegendBox: rect(mergeLegend), bodyLegendBox: rect(bodyHint),
          cueFits: cueLabel && cueLabel.scrollWidth <= cueLabel.clientWidth + 1,
          titleBox: rect(target?.querySelector("h2")),
          boxes: Object.fromEntries(panes.map(p => [p.dataset.paneId!, rect(p)])),
          headerBoxes: Object.fromEntries(panes.map(p => [p.dataset.paneId!, rect(p.querySelector("[data-pane-reorder-trigger]"))])),
          settingsToggle: rect(target?.querySelector("[data-pane-settings-toggle]")),
          reorderView: rect(root.querySelector(".deck-views-wrap > button")),
          reorderEntry: rect(root.querySelector("[data-view-pane-reorder]")),
          reorderDone: rect(root.querySelector("[data-pane-order-done]")),
          reorderDoneEnabled: root.querySelector<HTMLButtonElement>("[data-pane-order-done]")?.disabled === false,
          reorderCancel: rect(root.querySelector("[data-pane-order-cancel]")),
          sourceGrip: rect(root.querySelector('[data-pane-id="source"] [data-pane-order-grip]')),
          targetGripOpacity: target?.querySelector("[data-pane-order-grip]") &&
            getComputedStyle(target.querySelector("[data-pane-order-grip]")!).opacity,
          splitControls: Object.fromEntries(splitControls.map(b => [b.dataset.mergedWatchSplit!, {
            rect: rect(b), disabled: b.disabled, name: b.getAttribute("aria-label") ?? b.textContent,
          }])),
          splitUnavailable: root.querySelector(".deck-merged-watch-split-unavailable")?.textContent,
          watchHeading: root.querySelector(".deck-merged-watch-source-heading")?.textContent,
          sourceMenus: Object.fromEntries(sourceMenus.map(b => [b.dataset.mergedWatchSourceMenu!, rect(b)])),
          removeAction: rect(removeAction), removeText: removeAction?.textContent,
          menuItemFocused: !!removeAction && root.activeElement === removeAction,
          menuTriggerFocused: root.activeElement?.getAttribute("data-merged-watch-source-menu"),
          conflict: root.querySelector("[data-pane-undo-conflict] [role=status]")?.textContent,
          cursorHint: cursorHint ? { rect: rect(cursorHint), action: cursorHint.dataset.panePairCursorAction,
            text: cursorHint.querySelector(".deck-pane-pair-cursor-action")?.textContent,
            destination: cursorDestination?.textContent,
            destinationTruncated: !!cursorDestination && cursorDestination.scrollWidth > cursorDestination.clientWidth,
            ariaHidden: cursorHint.getAttribute("aria-hidden"),
            pointerEvents: getComputedStyle(cursorHint).pointerEvents, style: cardStyle(cursorHint),
            visible: getComputedStyle(cursorHint).visibility === "visible" } : undefined,
          merged: !!target?.querySelector("[data-deck-merged-watch]"),
          targetPosts: target?.textContent ?? "", status: root.querySelector("[data-pane-merge-undo] [role=status]")?.textContent,
          undoLabel: root.querySelector("[data-pane-merge-undo] button")?.textContent,
          focus: root.activeElement?.closest<HTMLElement>(".deck-pane-frame")?.dataset.paneId };
      } });
      return result ?? null;
    }, { url: inspectUrl, action });
    const saved = () => worker.evaluate(async () => {
      const raw = (await chrome.storage.local.get("mattermostDeck.layout.v1"))["mattermostDeck.layout.v1"];
      return typeof raw === "string" ? JSON.parse(raw) : raw;
    });
    if (name === "existing merged watch") {
      await expect.poll(async () => (await inspect())?.targetPosts).toContain(messages[1]);
      const snapshot = await saved();
      const hoverHeaderFrom = async (id: string) => {
        await expect.poll(inspect).toMatchObject({ animating: false });
        const { headerBoxes, header } = (await inspect())!;
        const from = headerBoxes[id]!;
        await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
        await page.mouse.down();
        await page.mouse.move(header!.x + header!.width / 2, header!.y + header!.height / 2, { steps: 5 });
        await expect.poll(inspect).toMatchObject({ dragging: true });
      };
      const metrics = await inspect();
      const checkHover = async (key: "toolMetrics" | "sourceToolMetrics") => {
        const tools = metrics?.[key];
        expect(tools?.paintedSize).toEqual(["28px", "28px"]);
        expect(tools?.size).toBe(36);
        await page.mouse.move(tools!.x - 65, tools!.y);
        await page.mouse.move(tools!.x, tools!.y, { steps: 8 });
        await expect.poll(async () => (await inspect())?.[key]?.hovered).toBe(true);
        return (await inspect())?.[key];
      };
      const mergedHover = await checkHover("toolMetrics");
      const channelHover = await checkHover("sourceToolMetrics");
      expect(mergedHover?.paint).toBe(channelHover?.paint);
      expect(mergedHover?.radius).toBe(channelHover?.radius);
      expect(Math.abs(mergedHover!.top - channelHover!.top)).toBeLessThan(1);
      expect(Math.abs(mergedHover!.right - channelHover!.right)).toBeLessThan(1);
      const duplicateLabel = "チャンネルは追加済み";
      await hoverHeaderFrom("source");
      await expect.poll(inspect).toMatchObject({ notice: duplicateLabel, pairAction: "duplicate",
        cursorHint: { action: "duplicate", text: duplicateLabel } });
      await page.mouse.up();
      await expect.poll(inspect).toMatchObject({ dragging: false, paneIds: ["target", "source", "unrelated"] });
      expect(await saved()).toEqual(snapshot);
      await hoverHeaderFrom("source");
      const { header, target } = (await inspect())!;
      const x = header!.x + header!.width / 2, headerY = header!.y + header!.height / 2;
      const bodyY = target!.y + target!.height / 2;
      await page.mouse.move(x, bodyY);
      await expect.poll(inspect).toMatchObject({ notice: duplicateLabel, pairAction: "swap", swapTarget: "target",
        cursorHint: { action: "swap", text: "入れ替える" } });
      await page.mouse.move(x, headerY);
      await expect.poll(inspect).toMatchObject({ pairAction: "duplicate", cursorHint: { action: "duplicate" } });
      await page.mouse.move(x, bodyY);
      await page.mouse.up();
      await expect.poll(inspect).toMatchObject({ dragging: false, paneIds: ["source", "target", "unrelated"] });
      await expect.poll(saved).toEqual([snapshot[1], snapshot[0], snapshot[2]]);
      await hoverHeaderFrom("unrelated");
      await expect.poll(inspect).toMatchObject({ pairTarget: "target", pairAction: "merge" });
      await page.mouse.up();
      await expect.poll(saved).toEqual([
        expect.objectContaining({ id: "source", channelId: channels[1].id }),
        expect.objectContaining({ id: "target", type: "mergedWatch", channelIds: channels.map(c => c.id) }),
      ]);
      return;
    }
    if (name === "unavailable source") {
      await expect.poll(inspect).toMatchObject({ merged: true });
      const snapshot = await saved();
      const toggle = (await inspect())!.settingsToggle!;
      await page.mouse.click(toggle.x + toggle.width / 2, toggle.y + toggle.height / 2);
      await expect.poll(inspect).toMatchObject({
        splitControls: { all: { disabled: true }, [channels[1].id]: { disabled: true } },
        splitUnavailable: "すべてのチャンネルを確認できるときに分けられます。",
      });
      expect(await saved()).toEqual(snapshot);
      return;
    }
    await expect.poll(async () => (await inspect())?.targetPosts, { timeout: 15_000 }).toContain(messages[1]);
    const before = (await inspect())!;
    const initialStored = await saved();
    const moveToHeader = async (stage: string) => {
      // Do not compute a drop coordinate from a pane still moving after Undo.
      await expect.poll(inspect).toMatchObject({ animating: false });
      const { source, header } = (await inspect())!;
      await page.mouse.move(source!.x + (fullHeight ? Math.min(28, source!.width / 2) : source!.width / 2), source!.y + source!.height / 2);
      await page.mouse.down();
      await page.mouse.move(header!.x + header!.width / 2, header!.y + header!.height / 2);
      await expect.poll(async () => (await inspect())?.previewText ?? "", { message: stage }).toContain("ペインをまとめる");
    };

    if (name === "stale direct edits") {
      const replaceStored = (next: typeof initialStored) => worker.evaluate(next =>
        chrome.storage.local.set({ "mattermostDeck.layout.v1": next }), next);
      const click = (box: NonNullable<typeof before.settingsToggle>) =>
        page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      for (const action of ["merge", "swap", "split"] as const) {
        await replaceStored(initialStored);
        await page.reload();
        await expect.poll(inspect).toMatchObject({ paneIds: ["source", "target", "unrelated"] });
        if (action === "split") {
          await moveToHeader("seed a real merge for the split");
          await page.mouse.up();
          await expect.poll(inspect).toMatchObject({ merged: true, dragging: false });
        }
        const old = await saved();
        const newer = old.map((col: { id: string }) => col.id === "target" ? { ...col, customTitle: "QA companion tab rename" } : col);
        await replaceStored(newer);
        expect((await inspect())?.targetPosts).not.toContain("QA companion tab rename");
        if (action === "split") {
          await click((await inspect())!.settingsToggle!);
          await expect.poll(async () => (await inspect())?.splitControls.all?.disabled).toBe(false);
          await click((await inspect())!.splitControls.all!.rect!);
        } else {
          const { source, target, header } = (await inspect())!;
          await page.mouse.move(source!.x + source!.width / 2, source!.y + source!.height / 2);
          await page.mouse.down();
          await page.mouse.move(header!.x + header!.width / 2, action === "merge" ? header!.y + header!.height / 2 : target!.y + target!.height / 2);
          await expect.poll(inspect).toMatchObject({ pairAction: action });
          await page.mouse.up();
        }
        await expect.poll(async () => (await inspect())?.conflict).toBeTruthy();
        await expect.poll(async () => (await inspect())?.targetPosts).toContain("QA companion tab rename");
        expect(await saved()).toEqual(newer);
      }
      await replaceStored(initialStored);
      await page.reload();
      await expect.poll(inspect).toMatchObject({ paneIds: ["source", "target", "unrelated"] });
      const storedStack = (await saved()).map((col: { id: string }, i: number) => ({ ...col, row: i === 2 ? 1 : 0 }));
      await worker.evaluate(columns => chrome.storage.local.set({
        "mattermostDeck.layoutMode.v1": "twoRows", "mattermostDeck.layout.v1": columns,
      }), storedStack);
      expect((await inspect())?.stacked).toBe(false);
      await moveToHeader("mode changed in another tab");
      await page.mouse.up();
      await expect.poll(inspect).toMatchObject({ stacked: true, merged: false, conflict: expect.any(String) });
      expect(await saved()).toEqual(storedStack);
      return;
    }

    if (name === "same-tab write fence") {
      const control = (action: "install" | "waiting" | "release" | "focus" | "failReplace") => worker.evaluate(async ({ url, action }) => {
        const tab = (await chrome.tabs.query({})).find(t => t.url === url);
        const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab!.id! }, args: [action], func: action => {
          const global = globalThis as typeof globalThis & { deckQAFence?: { waiting: boolean; release: () => void; failReplace: boolean } };
          if (action === "install") {
            const response = chrome.runtime.sendMessage.bind(chrome.runtime);
            const state: NonNullable<typeof global.deckQAFence> = global.deckQAFence = { waiting: false, release: () => {}, failReplace: false };
            let delay = true;
            chrome.runtime.sendMessage = (async (message: { type?: string; operation?: string }) => {
              if (message?.type === "mattermost-deck:write-layout") {
                if (state.failReplace && message.operation === "replace") {
                  state.failReplace = false;
                  return { success: false };
                }
                if (delay && message.operation === "undo") {
                  delay = false;
                  const result = await response(message);
                  state.waiting = true;
                  await new Promise<void>(resolve => { state.release = resolve; });
                  return result;
                }
              }
              return response(message);
            }) as typeof chrome.runtime.sendMessage;
            return true;
          }
          const state = global.deckQAFence!;
          if (action === "waiting") return state.waiting;
          if (action === "release") { state.release(); return true; }
          if (action === "failReplace") { state.failReplace = true; return true; }
          const host = document.getElementById("mattermost-deck-root");
          const root = host && chrome.dom.openOrClosedShadowRoot(host);
          root?.querySelector<HTMLButtonElement>('[data-pane-id="unrelated"] [data-pane-settings-toggle]')?.focus();
          return !!root?.activeElement;
        }});
        return result;
      }, { url, action });
      const rename = async (name: string) => {
        expect(await control("focus")).toBe(true);
        await page.keyboard.press("F2");
        await page.keyboard.press("Control+a");
        await page.keyboard.insertText(name);
        await page.keyboard.press("Enter");
      };
      expect(await control("install")).toBe(true);
      await moveToHeader("merge before rapid rename");
      await page.mouse.up();
      await expect.poll(() => control("waiting")).toBe(true);
      const mergedOnDisk = await saved();
      expect(mergedOnDisk.map((p: { id: string }) => p.id)).toEqual(["target", "unrelated"]);
      expect((await inspect())?.paneIds).toEqual(["source", "target", "unrelated"]);
      await rename("Same-tab update");
      expect(await saved()).toEqual(mergedOnDisk);
      const otherTabEdit = [{ ...mergedOnDisk[0], customTitle: "Other-tab update" }, mergedOnDisk[1]];
      await worker.evaluate(columns => chrome.storage.local.set({ "mattermostDeck.layout.v1": columns }), otherTabEdit);
      await control("release");
      await expect.poll(saved).toMatchObject([{ id: "target", type: "mergedWatch", customTitle: "Other-tab update" },
        { id: "unrelated", customTitle: "Same-tab update" }]);
      await expect.poll(inspect).toMatchObject({ paneIds: ["target", "unrelated"], merged: true });

      // A failed optimistic rename must not leave a permanently rejected
      // promise in front of future guarded requests.
      await control("failReplace");
      await rename("Not persisted");
      const storedBeforeSplit = await saved();
      expect(storedBeforeSplit[1].customTitle).toBe("Same-tab update");
      const splitAll = async () => {
        const target = (await inspect())!.settingsToggle!;
        if (!(await inspect())?.splitControls.all) await page.mouse.click(target.x + target.width / 2, target.y + target.height / 2);
        await expect.poll(async () => (await inspect())?.splitControls.all?.disabled).toBe(false);
        const p = (await inspect())!.splitControls.all!.rect!;
        await page.mouse.click(p.x + p.width / 2, p.y + p.height / 2);
      };
      await splitAll();
      await expect.poll(inspect).toMatchObject({ conflict: expect.any(String), merged: true });
      expect(await saved()).toEqual(storedBeforeSplit);
      await splitAll();
      await expect.poll(inspect).toMatchObject({ merged: false });
      await expect.poll(async () => (await saved()).at(-1)?.customTitle).toBe("Same-tab update");
      return;
    }

    if (name === "tools and notice") {
      expect(before.subtitle).toBeUndefined();
      expect(before.inlineRoster).toBe(false);
      const m = before.toolMetrics!;
      expect(m.aligned).toBe(true);
      expect(m.size).toBeGreaterThanOrEqual(36);
      expect(Math.abs(m.top - m.bottom)).toBeLessThan(1);
      expect(Math.abs(m.top - m.right)).toBeLessThan(1);
      await page.mouse.move(m.x - 72, m.y);
      await page.mouse.move(m.x, m.y, { steps: 8 });
      await expect.poll(async () => (await inspect())?.toolMetrics?.hovered).toBe(true);
      const afterHover = (await inspect())!.toolMetrics!;
      expect(afterHover.paint).not.toBe("rgba(0, 0, 0, 0)");
      expect({ ...afterHover, paint: m.paint, hovered: m.hovered }).toEqual(m);
      const settings = before.settingsToggle!;
      await page.mouse.click(settings.x + settings.width / 2, settings.y + settings.height / 2);
      await expect.poll(async () => (await inspect())?.teamContext).toBe(team.display_name);
      await page.keyboard.press("Escape");
      await expect.poll(async () => (await inspect())?.teamContext).toBeUndefined();
      await moveToHeader("merge feedback");
      await page.mouse.up();
      await expect.poll(inspect).toMatchObject({ merged: true });
      await expect.poll(async () => (await inspect())?.feedbackBg).toMatch(/^rgb\(/);
      return;
    }

    if (name === "fixed") {
      const clickControl = async (key: "reorderView" | "reorderEntry" | "reorderDone" | "reorderCancel") => {
        await expect.poll(async () => !!(await inspect())?.[key]).toBe(true);
        const box = (await inspect())![key]!;
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      };
      const stageMerge = async (showBodyFirst: boolean) => {
        await clickControl("reorderView");
        await clickControl("reorderEntry");
        await expect.poll(async () => !!(await inspect())?.sourceGrip).toBe(true);
        const { sourceGrip, header, target } = (await inspect())!;
        await page.mouse.move(sourceGrip!.x + sourceGrip!.width / 2, sourceGrip!.y + sourceGrip!.height / 2);
        await page.mouse.down();
        const x = header!.x + header!.width / 2;
        if (showBodyFirst) {
          await page.mouse.move(x, target!.y + target!.height / 2);
          await expect.poll(inspect).toMatchObject({ pairAction: "swap", targetGripOpacity: "0" });
        }
        const bodyRing = showBodyFirst ? (await inspect())!.pairRing : undefined;
        await page.mouse.move(x, header!.y + header!.height / 2);
        await expect.poll(inspect).toMatchObject({ pairAction: "merge", edgeLights: 0, targetGripOpacity: "0" });
        if (showBodyFirst) {
          expect(bodyRing).not.toBeNull();
          expect((await inspect())!.pairRing).toEqual(bodyRing);
        }
        await page.mouse.up();
        await expect.poll(inspect).toMatchObject({ paneIds: ["target", "unrelated"], merged: true, dragging: false });
        expect(await saved()).toEqual(initialStored);
      };
      await stageMerge(true);
      await clickControl("reorderCancel");
      await expect.poll(inspect).toMatchObject({ paneIds: ["source", "target", "unrelated"], merged: false });
      expect(await saved()).toEqual(initialStored);
      await stageMerge(false);
      // A transport/storage failure must leave the staged merge retryable.
      await worker.evaluate(() => {
        const storage = chrome.storage.local;
        const original = storage.set;
        storage.set = (async (values: Record<string, unknown>) => {
          if (Object.hasOwn(values, "mattermostDeck.layout.v1")) {
            storage.set = original;
            (globalThis as typeof globalThis & { rejectedDraftWrite?: boolean }).rejectedDraftWrite = true;
            throw new Error("QA failed layout write");
          }
          await (original as (values: Record<string, unknown>) => Promise<void>).call(storage, values);
        }) as typeof original;
      });
      await clickControl("reorderDone");
      await expect.poll(() => worker.evaluate(() => Boolean(
        (globalThis as typeof globalThis & { rejectedDraftWrite?: boolean }).rejectedDraftWrite))).toBe(true);
      await expect.poll(inspect).toMatchObject({ paneIds: ["target", "unrelated"], merged: true, reorderDoneEnabled: true });
      expect(await saved()).toEqual(initialStored);

      // Submit an actual unchanged title, introducing a new local array with
      // the same stored value after the first merge captured the draft base.
      await worker.evaluate(async url => {
        const tab = (await chrome.tabs.query({})).find(t => t.url === url);
        const storage = chrome.storage.local;
        const original = storage.set;
        storage.set = (async (values: Record<string, unknown>) => {
          if (Object.hasOwn(values, "mattermostDeck.layout.v1")) {
            storage.set = original;
            (globalThis as typeof globalThis & { unchangedTitleWrite?: boolean }).unchangedTitleWrite = true;
          }
          await (original as (values: Record<string, unknown>) => Promise<void>).call(storage, values);
        }) as typeof original;
        await chrome.scripting.executeScript({ target: { tabId: tab!.id! }, func: () => {
          const host = document.getElementById("mattermost-deck-root");
          const root = host && chrome.dom.openOrClosedShadowRoot(host);
          root?.querySelector('[data-pane-id="unrelated"] [data-pane-reorder-trigger]')?.dispatchEvent(
            new KeyboardEvent("keydown", { key: "F2", bubbles: true, composed: true }));
        }});
      }, url);
      await page.keyboard.press("Enter");
      await expect.poll(() => worker.evaluate(() => Boolean(
        (globalThis as typeof globalThis & { unchangedTitleWrite?: boolean }).unchangedTitleWrite))).toBe(true);
      expect(await saved()).toEqual(initialStored);
      await expect.poll(inspect).toMatchObject({ paneIds: ["target", "unrelated"], merged: true });

      // Hold the service-worker write to exercise intermediate frames, not
      // just the final saved layout. The old pane positions must not flash.
      await worker.evaluate(() => {
        const testWorker = globalThis as typeof globalThis & { releaseLayoutWrite?: boolean; layoutWriteWaiting?: boolean };
        const storage = chrome.storage.local;
        const original = storage.set;
        storage.set = (async (values: Record<string, unknown>) => {
          if (Object.hasOwn(values, "mattermostDeck.layout.v1")) {
            testWorker.layoutWriteWaiting = true;
            while (!testWorker.releaseLayoutWrite) await new Promise(resolve => setTimeout(resolve, 10));
            storage.set = original;
          }
          await (original as (values: Record<string, unknown>) => Promise<void>).call(storage, values);
        }) as typeof original;
      });
      try {
        await clickControl("reorderDone");
        await expect.poll(() => worker.evaluate(() => Boolean(
          (globalThis as typeof globalThis & { layoutWriteWaiting?: boolean }).layoutWriteWaiting))).toBe(true);
        expect(await inspect()).toMatchObject({ paneIds: ["target", "unrelated"], merged: true });
        expect(await saved()).toEqual(initialStored);
      } finally {
        await worker.evaluate(() => {
          (globalThis as typeof globalThis & { releaseLayoutWrite?: boolean }).releaseLayoutWrite = true;
        });
      }
      await expect.poll(saved).toEqual([
        expect.objectContaining({ id: "target", type: "mergedWatch", channelIds: [channels[1].id, channels[0].id] }),
        expect.objectContaining({ id: "unrelated" }),
      ]);
      await expect.poll(inspect).toMatchObject({ merged: true, status: "2チャンネルを1ペインにまとめました" });
      expect((await inspect())?.undoLabel).toBe("レイアウト変更を元に戻す");
      expect((await inspect())?.feedbackBg).toMatch(/^rgb\(/);
      await inspect("undo");
      await expect.poll(inspect).toMatchObject({ paneIds: ["source", "target", "unrelated"], merged: false });
      await expect.poll(saved).toEqual(initialStored);

      // Staging a merge is not permission to overwrite newer layout edits.
      await stageMerge(false);
      const renamed = (initialStored as typeof initial).map(column => column.id === "target"
        ? { ...column, customTitle: "Newer target" } : column);
      await worker.evaluate(renamed => chrome.storage.local.set({ "mattermostDeck.layout.v1": renamed }), renamed);
      await clickControl("reorderDone");
      await expect.poll(inspect).toMatchObject({ merged: false,
        conflict: "別のタブでレイアウトが変わったため、今回の変更は保存しませんでした。" });
      expect(await saved()).toEqual(renamed);
      await worker.evaluate(initial => chrome.storage.local.set({ "mattermostDeck.layout.v1": initial }), initialStored);
      await page.reload();
      await expect.poll(inspect, { timeout: 15_000 }).toMatchObject({ paneIds: ["source", "target", "unrelated"], merged: false });
      await expect.poll(async () => (await inspect())?.targetPosts, { timeout: 15_000 }).toContain(messages[1]);
    }

    await moveToHeader("initial preview");
    const hovering = (await inspect())!;
    expect(hovering.header).toEqual(before.header);
    expect(before.firstPost).toBeDefined();
    expect(hovering.firstPost).toEqual(before.firstPost);
    expect(hovering.preview!.width).toBeCloseTo(hovering.target!.width - 2, 0);
    expect(hovering.columnClip).toBe("hidden");
    expect(parseFloat(hovering.columnRadius!)).toBeGreaterThan(0);
    expect(hovering.preview!.y).toBeCloseTo(hovering.column!.y + 1, 0);
    expect(hovering.preview!.x).toBeCloseTo(hovering.column!.x + 1, 0);
    expect(hovering.preview!.y + hovering.preview!.height).toBeCloseTo(hovering.bodyBox!.y, 0);
    expect(hovering.previewText).toContain("2チャンネルを1ペインに");
    expect(hovering.previewText).toContain("障害対応");
    expect(hovering.edgeLights).toBe(0);
    expect(hovering.highlighted).toEqual([]);
    expect(hovering).toMatchObject({ pairCount: 1, pairTarget: "target", pairAction: "merge",
      bodyText: "ペインを入れ替える", bodyPointerEvents: "none", bodyHintBorder: "0px" });
    expect(hovering.bodyBox!.y).toBeCloseTo(hovering.header!.y + hovering.header!.height, 0);
    expect(hovering.bodyStyle).toMatch(/\/ 0\.18\)/);
    expect(hovering.activeHeaderFill).toMatch(/\/ 0\.36\)/);
    const expectCentred = (legend: typeof hovering.mergeLegendBox, zone: typeof hovering.preview) => {
      expect(legend!.x + legend!.width / 2).toBeCloseTo(zone!.x + zone!.width / 2, 0);
      expect(legend!.y + legend!.height / 2).toBeCloseTo(zone!.y + zone!.height / 2, 0);
    };
    expectCentred(hovering.mergeLegendBox, hovering.preview);
    expectCentred(hovering.bodyLegendBox, hovering.bodyBox);
    const expectCursorLegible = (state: typeof hovering, action: "merge" | "swap") => {
      expect(state.cursorHint).toMatchObject({ action, text: action === "merge" ? "まとめる" : "入れ替える",
        destination: channels[1].display_name, destinationTruncated: name === "narrow",
        ariaHidden: "true", pointerEvents: "none", visible: true });
      expect(state.ghostStyle).toBeTruthy();
      expect(state.cursorHint!.style).toEqual(state.ghostStyle);
      expect(state.ghostVisible).toBe(false);
      const hint = state.cursorHint!.rect!;
      for (const legend of [state.mergeLegendBox!, state.bodyLegendBox!]) {
        const intersects = hint.x < legend.x + legend.width && legend.x < hint.x + hint.width &&
          hint.y < legend.y + legend.height && legend.y < hint.y + hint.height;
        expect(intersects).toBe(false);
      }
    };
    expectCursorLegible(hovering, "merge");
    if (name === "narrow") {
      const edge = hovering.column!;
      await page.mouse.move(edge.x + 7, edge.y + 4);
      await expect.poll(inspect).toMatchObject({ pairTarget: "target", pairAction: "merge" });
      expectCursorLegible((await inspect())!, "merge");
      await page.mouse.move(hovering.header!.x + hovering.header!.width / 2, hovering.header!.y + hovering.header!.height / 2);
      await expect.poll(inspect).toMatchObject({ pairTarget: "target", pairAction: "merge" });
    }
    expect(await saved()).toEqual(initialStored);
    if (fullHeight) {
      expect(hovering).toMatchObject({ tallPane: "target", fullHeightScrollable: true, edgeLights: 0, pairAction: "merge" });
      const header = hovering.header!, frame = hovering.target!;
      await page.mouse.move(header.x + header.width / 2, frame.y + frame.height / 2);
      await expect.poll(inspect).toMatchObject({ tallPane: "target", edgeLights: 0, pairTarget: "target",
        pairAction: "swap", cueText: "ペインをまとめる", bodyText: "ペインを入れ替える", highlighted: ["target"] });
      await page.mouse.up();
      await expect.poll(inspect).toMatchObject({ tallPane: "source", edgeLights: 0, pairCount: 0 });
      await expect.poll(saved).toEqual([
        expect.objectContaining({ id: "target", type: "channelWatch", row: 0, width: targetWidth }),
        expect.objectContaining({ id: "source", type: "channelWatch", row: 0, fullHeight: true, width: 248 }),
        expect.objectContaining({ id: "unrelated", type: "channelWatch", row: 1 }),
      ]);
      return;
    }
    const screenshot = await page.screenshot({ path: info.outputPath("pane-header-merge-preview.png"), clip: hovering.shell });
    await info.attach("pane-header-merge-preview", { body: screenshot, contentType: "image/png" });

    await page.keyboard.press("Escape");
    await page.mouse.up();
    await expect.poll(inspect).toMatchObject({ paneIds: ["source", "target", "unrelated"], dragging: false, merged: false });
    expect(await saved()).toEqual(initialStored);

    await moveToHeader("preview after Escape");
    await page.mouse.up();
    await expect.poll(inspect).toMatchObject({ paneIds: ["target", "unrelated"], dragging: false, merged: true,
      status: "2チャンネルを1ペインにまとめました", focus: "target" });
    await expect.poll(saved).toEqual([
      expect.objectContaining({ id: "target", type: "mergedWatch", width: targetWidth, teamId: team.id, channelIds: [channels[1].id, channels[0].id] }),
      expect.objectContaining({ id: "unrelated", type: name === "narrow" ? "mentions" : "channelWatch" }),
    ]);
    await expect.poll(async () => (await inspect())?.targetPosts).toContain(messages[0]);
    await expect.poll(async () => (await inspect())?.targetPosts, { timeout: 15_000 }).toContain(messages[1]);

    await inspect("undo");
    await expect.poll(inspect).toMatchObject({ paneIds: ["source", "target", "unrelated"], merged: false, focus: "source" });
    await expect.poll(saved).toEqual(initialStored);
    await moveToHeader("preview after Undo");
    const armed = (await inspect())!;
    const returnX = armed.header!.x + armed.header!.width / 2;
    const returnY = armed.header!.y + armed.header!.height / 2;
    // Drag outside the Deck, then back to the same header. Both zones must
    // reappear for the current target, with no stale outline while outside.
    await page.mouse.move(armed.shell!.x - 25, returnY);
    await expect.poll(inspect).toMatchObject({ pairCount: 0, pairRing: null, highlighted: [] });
    await page.mouse.move(returnX, returnY);
    await expect.poll(inspect).toMatchObject({ pairTarget: "target", pairAction: "merge" });
    const fromHeader = (await inspect())!;
    const destination = fromHeader.target!;
    const sameX = fromHeader.header!.x + fromHeader.header!.width / 2;
    const bodyY = destination.y + destination.height / 2;
    await page.mouse.move(sameX, bodyY, { steps: 12 });
    await expect.poll(inspect).toMatchObject({ swapTarget: "target", ghost: "開発",
      cueTarget: "target", cueText: "ペインをまとめる", cuePointerEvents: "none", cueAriaHidden: "true" });
    const bodyCue = (await inspect())!;
    expect(bodyCue.header).toEqual(fromHeader.header);
    expect(bodyCue.edgeLights).toBe(0);
    expect(bodyCue.highlighted).toEqual(["target"]);
    expect(bodyCue).toMatchObject({ pairCount: 1, pairTarget: "target", pairAction: "swap",
      bodyText: "ペインを入れ替える", bodyPointerEvents: "none", bodyId: fromHeader.bodyId, bodyBox: fromHeader.bodyBox });
    expect(bodyCue.pairRing).toEqual(fromHeader.pairRing);
    expect(bodyCue.seam).toEqual(fromHeader.seam);
    expect(bodyCue.seam).not.toBe("none");
    expect([fromHeader.bodyInsetStroke, bodyCue.bodyInsetStroke]).toEqual(["none", "none"]);
    expect(fromHeader.pairRing).toMatchObject({ widths: ["2px", "2px", "2px", "2px"], radius: "12px",
      sizing: "border-box", inset: ["0px", "0px", "0px", "0px"], pointerEvents: "none" });
    expect(fromHeader.pairRing!.width).toBeCloseTo(fromHeader.target!.width, 0);
    expect(fromHeader.pairRing!.height).toBeCloseTo(fromHeader.target!.height, 0);
    expect(bodyCue.bodyStyle).not.toBe(fromHeader.bodyStyle);
    expect(bodyCue.bodyStyle).toMatch(/\/ 0\.36\)/);
    expect(bodyCue.inactiveHeaderFill).toMatch(/\/ 0\.18\)/);
    expect(bodyCue.cueBox).toEqual(fromHeader.preview);
    expect(bodyCue.mergeLegendBox).toEqual(fromHeader.mergeLegendBox);
    expectCentred(bodyCue.mergeLegendBox, bodyCue.cueBox);
    expectCentred(bodyCue.bodyLegendBox, bodyCue.bodyBox);
    expectCursorLegible(bodyCue, "swap");
    expect(bodyCue.titleBox).toEqual(fromHeader.titleBox);
    expect(bodyCue.firstPost).toEqual(fromHeader.firstPost);
    expect(bodyCue.cueBox!.width).toBeGreaterThan(32);
    expect(bodyCue.cueFits).toBe(true);
    {
      if (autoWidth) {
        // Crossing a resize grip en route from the header must never leave
        // its delayed tooltip covering either drop-zone legend.
        await page.waitForTimeout(500);
        expect((await inspect())?.tooltipText).toBeUndefined();
      }
      const cueScreenshot = await page.screenshot({ path: info.outputPath("pane-header-merge-available.png"), clip: bodyCue.shell });
      await info.attach("pane-header-merge-available", { body: cueScreenshot, contentType: "image/png" });
    }
    await page.mouse.move(sameX, fromHeader.header!.y + fromHeader.header!.height / 2, { steps: 12 });
    await expect.poll(async () => (await inspect())?.previewText ?? "").toContain("ペインをまとめる");
    expect((await inspect())?.swapTarget).toBeUndefined();
    expect((await inspect())?.cueText).toBeUndefined();
    expect((await inspect())?.bodyId).toBe(fromHeader.bodyId);
    expect((await inspect())?.bodyStyle).toBe(fromHeader.bodyStyle);
    expectCursorLegible((await inspect())!, "merge");
    await page.mouse.move(sameX, fromHeader.column!.y + 3);
    await expect.poll(inspect).toMatchObject({ pairAction: "merge", bodyId: fromHeader.bodyId });
    await page.mouse.move(sameX, bodyY, { steps: 12 });
    await expect.poll(inspect).toMatchObject({ swapTarget: "target", ghost: "開発" });
    expect((await inspect())?.previewText).toBeUndefined();
    expect((await inspect())?.target).toEqual(destination);
    const { widths, radius, sizing } = fromHeader.pairRing!;
    const headerGeometry = { widths, radius, sizing };
    expect(await saved()).toEqual(initialStored);
    await page.mouse.up();
    await expect.poll(inspect).toMatchObject({ paneIds: ["target", "source", "unrelated"], dragging: false, merged: false });

    if (name === "narrow") {
      // Mentions can still be moved relative to a channel, but never show the
      // eligible-pair treatments and cannot be merged by dropping on its header.
      await expect.poll(inspect).toMatchObject({ animating: false });
      const { source, boxes } = (await inspect())!;
      const other = boxes.unrelated!;
      await page.mouse.move(source!.x + source!.width / 2, source!.y + source!.height / 2);
      await page.mouse.down();
      await page.mouse.move(other.x + other.width * .75, other.y + other.height / 2);
      await expect.poll(inspect).toMatchObject({ dragging: true, pairCount: 0, edgeLights: 0 });
      expect((await inspect())?.bodyStyle).toBeNull();
      expect((await inspect())?.cursorHint).toBeUndefined();
      await page.mouse.move(other.x + other.width * .75, other.y + 18);
      await expect.poll(inspect).toMatchObject({ dragging: true, pairCount: 0, edgeLights: 0 });
      expect((await inspect())?.previewText).toBeUndefined();
      await page.mouse.up();
      await expect.poll(inspect).toMatchObject({ paneIds: ["target", "unrelated", "source"], dragging: false, merged: false });
      expect((await saved()).find((pane: { id: string }) => pane.id === "unrelated").type).toBe("mentions");
      return;
    }

    // Direct body drops work on the near, centre and far halves without
    // first visiting the marked header. Include a non-adjacent exact swap.
    const directBody = async (target: string, within: number, order: string[]) => {
      await expect.poll(inspect).toMatchObject({ animating: false });
      const { source, boxes } = (await inspect())!;
      const box = boxes[target]!;
      await page.mouse.move(source!.x + source!.width / 2, source!.y + source!.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * within, box.y + box.height / 2, { steps: 12 });
      await expect.poll(inspect).toMatchObject({ swapTarget: target, dragging: true,
        cueTarget: target, cueText: "ペインをまとめる" });
      expect((await inspect())?.previewText).toBeUndefined();
      await page.mouse.up();
      await expect.poll(inspect).toMatchObject({ paneIds: order, dragging: false, merged: false });
    };
    await directBody("unrelated", .03, ["target", "unrelated", "source"]);
    await directBody("target", .5, ["source", "unrelated", "target"]);
    await directBody("target", .97, ["target", "unrelated", "source"]);

    await expect.poll(inspect).toMatchObject({ animating: false });
    const { source, boxes } = (await inspect())!;
    const left = boxes.target!, right = boxes.unrelated!;
    const gap = (left.x + left.width + right.x) / 2;
    expect(right.x - (left.x + left.width)).toBeGreaterThan(1);
    await page.mouse.move(source!.x + source!.width / 2, source!.y + source!.height / 2);
    await page.mouse.down();
    await page.mouse.move(gap, left.y + left.height / 2);
    await expect.poll(inspect).toMatchObject({ dragging: true, pairRing: null });
    expect((await inspect())?.moveRing).toEqual(headerGeometry);
    expect((await inspect())?.swapTarget).toBeUndefined();
    expect((await inspect())?.previewText).toBeUndefined();
    expect((await inspect())?.cueText).toBeUndefined();
    await page.mouse.up();
    await expect.poll(inspect).toMatchObject({ paneIds: ["target", "source", "unrelated"], dragging: false, merged: false });

    const savedAfterGap = await saved();
    await expect.poll(inspect).toMatchObject({ animating: false });
    const ready = (await inspect())!;
    const other = ready.boxes.unrelated!;
    await page.mouse.move(ready.source!.x + ready.source!.width / 2, ready.source!.y + ready.source!.height / 2);
    await page.mouse.down();
    await page.mouse.move(other.x + other.width / 2, other.y + other.height / 2);
    await expect.poll(inspect).toMatchObject({ swapTarget: "unrelated", cueTarget: "unrelated" });
    await page.keyboard.press("Escape");
    await page.mouse.up();
    const cancelled = (await inspect())!;
    expect(cancelled.cueTarget).toBeUndefined();
    expect(cancelled.swapTarget).toBeUndefined();
    expect(cancelled.dragging).toBe(false);
    expect(cancelled.edgeLights).toBe(0);
    expect(cancelled.highlighted).toEqual([]);
    expect(cancelled.pairCount).toBe(0);
    expect(cancelled.bodyText).toBeUndefined();
    expect(cancelled.cursorHint).toBeUndefined();
    expect(await saved()).toEqual(savedAfterGap);

    if (name === "fixed") {
      await moveToHeader("merge for split settings");
      await page.mouse.up();
      await expect.poll(inspect).toMatchObject({ merged: true, focus: "target" });
      const clickCentre = async (box: NonNullable<typeof before.settingsToggle>) => page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      const openSources = async () => {
        await expect.poll(inspect).toMatchObject({ animating: false });
        await clickCentre((await inspect())!.settingsToggle!);
        await expect.poll(inspect).toMatchObject({ watchHeading: "監視中のチャンネル（2件）",
          splitControls: { all: { disabled: false, name: "2件を別々のペインに" } } });
      };
      const mergedLayout = await saved();
      await openSources();
      const sources = (await inspect())!;
      expect(sources.splitControls[channels[0].id]).toMatchObject({ name: "開発を別ペインに分ける", disabled: false });
      expect(sources.removeAction).toBeUndefined();
      const splitShot = await page.screenshot({ path: info.outputPath("merged-watch-split-settings.png"), clip: sources.shell });
      await info.attach("merged-watch-split-settings", { body: splitShot, contentType: "image/png" });
      await clickCentre(sources.sourceMenus[channels[0].id]!);
      await expect.poll(inspect).toMatchObject({ removeText: "監視対象から外す", menuItemFocused: true });
      const menuShot = await page.screenshot({ path: info.outputPath("merged-watch-source-menu.png"), clip: sources.shell });
      await info.attach("merged-watch-source-menu", { body: menuShot, contentType: "image/png" });
      expect(await saved()).toEqual(mergedLayout);
      await page.keyboard.press("Escape");
      await expect.poll(inspect).toMatchObject({ menuTriggerFocused: channels[0].id, watchHeading: "監視中のチャンネル（2件）" });
      expect((await inspect())?.removeAction).toBeUndefined();
      await clickCentre(sources.splitControls[channels[0].id]!.rect!);
      await expect.poll(inspect).toMatchObject({ merged: false, status: "チャンネルを別ペインに分けました", focus: "target" });
      const splitLayout = await saved();
      expect(splitLayout).toEqual([
        expect.objectContaining({ id: "target", type: "channelWatch", channelId: channels[1].id, channelLabel: channels[1].display_name, width: targetWidth }),
        expect.objectContaining({ id: expect.not.stringMatching(/^(target|source|unrelated)$/), type: "channelWatch", channelId: channels[0].id, channelLabel: channels[0].display_name }),
        expect.objectContaining({ id: "unrelated", type: "channelWatch", channelId: channels[2].id }),
      ]);
      await expect.poll(async () => (await inspect())?.targetPosts, { timeout: 15_000 }).toContain(messages[1]);
      await inspect("undo");
      await expect.poll(saved).toEqual(mergedLayout);
      await openSources();
      await clickCentre((await inspect())!.splitControls.all!.rect!);
      await expect.poll(inspect).toMatchObject({ merged: false, status: "チャンネルを別ペインに分けました" });
      await expect.poll(async () => (await saved()).map((p: { channelId: string }) => p.channelId))
        .toEqual([channels[1].id, channels[0].id, channels[2].id]);
      const postSplitLayout = await saved();

      // Tab B edits the same active layout while tab A still offers Undo.
      const secondUrl = url + "?tab=other";
      const second = await context.newPage();
      await second.goto(secondUrl);
      await second.bringToFront();
      const secondState = () => inspect(undefined, secondUrl);
      await expect.poll(secondState).toMatchObject({ paneIds: postSplitLayout.map((p: { id: string }) => p.id) });
      const otherSide = (await secondState())!;
      const secondHeader = otherSide.headerBoxes.target!;
      const secondDestination = otherSide.boxes.unrelated!;
      await second.mouse.move(secondHeader.x + secondHeader.width / 2, secondHeader.y + secondHeader.height / 2);
      await second.mouse.down();
      await second.mouse.move(secondDestination.x + secondDestination.width / 2, secondDestination.y + secondDestination.height / 2);
      await expect.poll(secondState).toMatchObject({ pairAction: "swap", pairTarget: "unrelated",
        cursorHint: { destination: channels[2].display_name } });
      await second.mouse.up();
      await expect.poll(async () => (await saved()).map((p: { id: string }) => p.id))
        .toEqual(["unrelated", postSplitLayout[1].id, "target"]);
      const newest = await saved();
      await page.bringToFront();
      await inspect("undo");
      await expect.poll(async () => (await inspect())?.conflict).toContain("元に戻せませんでした");
      expect((await inspect())?.status).toBeUndefined();
      expect(await saved()).toEqual(newest);
      await expect.poll(inspect).toMatchObject({ paneIds: newest.map((pane: { id: string }) => pane.id) });
    }
  } finally {
    await context?.close();
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await fs.rm(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 150 });
  }
});

