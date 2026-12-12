import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

for (const [language, style, surroundingLabel, savedLabel] of [
  ["de", "compact", "Beiträge davor und danach anzeigen", "Aus Gespeichert entfernen"],
  ["fr", "standard", "Voir les messages autour", "Retirer des messages enregistrés"],
] as const) test(language + " post actions stay readable outside a 200px pane", async ({}, info) => {
  const viewer = { id: "u".repeat(26), username: "deckqa", notify_props: {} };
  const author = { id: "m".repeat(26), username: "mika", first_name: "Mika" };
  const team = { id: "t".repeat(26), name: "qa", display_name: "Deck QA" };
  const channel = { id: "c".repeat(26), name: "release", display_name: "Release", type: "O", team_id: team.id };
  const anchorId = "a".repeat(26);
  const at = Date.now() - 60_000;
  const anchor = { id: anchorId, channel_id: channel.id, user_id: author.id, root_id: "", create_at: at, message: "QA menu anchor" };
  const above = { ...anchor, id: "b".repeat(26), create_at: at - 1000, message: "QA surrounding before" };
  const below = { ...anchor, id: "e".repeat(26), create_at: at + 1000, message: "QA surrounding after" };
  const pack = (posts: typeof anchor[]) => ({ order: posts.map(post => post.id), posts: Object.fromEntries(posts.map(post => [post.id, post])) });
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const p = url.pathname;
    if (!p.startsWith("/api/v4/")) {
      res.setHeader("Content-Type", "text/html;charset=utf-8");
      res.end('<!doctype html><body class="app__body"><main id="root" class="app__content">Deck QA fixture</main></body>');
      return;
    }
    let data: unknown = [];
    if (p.endsWith("/system/ping")) data = { status: "OK" };
    else if (p.endsWith("/users/me")) data = viewer;
    else if (p.endsWith("/users/ids")) data = [viewer, author];
    else if (p.endsWith("/users/me/teams")) data = [team];
    else if (p.endsWith("/preferences/flagged_post")) data = [{ user_id: viewer.id, category: "flagged_post", name: anchorId, value: "true" }];
    else if (p.endsWith("/posts/search")) data = pack([anchor]);
    else if (p === "/api/v4/posts/" + anchorId) data = anchor;
    else if (p.endsWith("/posts/ids")) data = [anchor];
    else if (p.endsWith("/posts")) data = pack(url.searchParams.has("before") ? [above] : url.searchParams.has("after") ? [below] : []);
    else if (p.endsWith("/channels") || p.endsWith("/channels/ids")) data = [channel];
    else if (p.includes("/channels/name/") || p.endsWith("/channels/" + channel.id)) data = channel;
    else if (p.includes("/config/client")) data = { CollapsedThreads: "disabled" };
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(data));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const tmp = path.resolve(os.tmpdir());
  const profile = await fs.mkdtemp(path.join(tmp, "deck-post-menu-locale-"));
  const extension = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
  let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
  try {
    context = await chromium.launchPersistentContext(profile, {
      channel: "chromium", headless: true, viewport: { width: 1060, height: 650 },
      args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension],
    });
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    const options = await waitForInstalledOptions(context, worker);
    await worker.evaluate(({ origin, teamId, language, style }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": origin, "mattermostDeck.language.v1": language, "mattermostDeck.theme.v1": "mm-denim",
      "mattermostDeck.fontScalePercent.v1": "140", "mattermostDeck.postDisplayStyle.v1": style,
      "mattermostDeck.drawerOpen.v1": 1, "mattermostDeck.railWidth.v1": 410,
      "mattermostDeck.layout.v1": [{ id: "query", type: "search", teamId, query: "QA", width: 200 }],
    }), { origin, teamId: team.id, language, style });
    const page = await context.newPage();
    await page.goto(origin + "/qa/channels/release");
    await options.close();
    await page.bringToFront();
    const read = (open = false) => worker.evaluate(async ({ origin, anchorId, open }) => {
      const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
      if (tab?.id == null) return null;
      return (await chrome.scripting.executeScript({ target: { tabId: tab.id }, args: [anchorId, open], func: (postId, open) => {
        const host = document.getElementById("mattermost-deck-root");
        const root = host && chrome.dom.openOrClosedShadowRoot(host);
        const pane = root?.querySelector('[data-pane-id="query"]');
        if (!root || !pane) return null;
        const trigger = pane.querySelector<HTMLButtonElement>('[data-deck-post-menu="' + postId + '"]');
        if (open && trigger) {
          trigger.focus({ preventScroll: true });
          trigger.click();
        }
        const paneBox = pane.getBoundingClientRect();
        const popup = root.querySelector("[data-deck-post-actions-popup]");
        const popupBox = popup?.getBoundingClientRect();
        const surrounding = popup?.querySelector("[data-deck-post-surrounding-action]");
        const saved = popup?.querySelector("[data-deck-native-save]");
        const width = document.documentElement.clientWidth, height = document.documentElement.clientHeight;
        const interactivePartOutsidePane = (button?: Element | null) => {
          if (!button || !popupBox) return null;
          const area = button.getBoundingClientRect();
          const y = (Math.max(area.top, popupBox.top, 0) + Math.min(area.bottom, popupBox.bottom, height)) / 2;
          const left = Math.max(area.left, popupBox.left, 0), right = Math.min(area.right, popupBox.right, width);
          for (const [from, to] of [[left, Math.min(right, paneBox.left)], [Math.max(left, paneBox.right), right]]) {
            if (to - from < 4 || y < area.top || y > area.bottom) continue;
            const x = (from + to) / 2;
            if (button.contains(root.elementFromPoint(x, y))) return { x, y };
          }
          return null;
        };
        const labelFits = (button?: Element | null) => {
          if (!button || !popupBox) return false;
          const box = button.getBoundingClientRect();
          const iterator = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
          let node: Node | null, seen = false;
          while ((node = iterator.nextNode())) {
            if (!node.textContent?.trim()) continue;
            seen = true;
            const range = document.createRange();
            range.selectNodeContents(node);
            if ([...range.getClientRects()].some(line => line.left < Math.max(box.left, popupBox.left) - 1 ||
              line.right > Math.min(box.right, popupBox.right) + 1 || line.top < Math.max(box.top, popupBox.top) - 1 ||
              line.bottom > Math.min(box.bottom, popupBox.bottom) + 1)) return false;
          }
          return seen;
        };
        return { trigger: Boolean(trigger), paneWidth: paneBox.width,
          fontScale: parseFloat(getComputedStyle(pane).getPropertyValue("--deck-font-scale")),
          popup: popupBox?.toJSON() ?? null,
          popupInsideWindow: Boolean(popupBox && popupBox.left >= 0 && popupBox.top >= 0 && popupBox.right <= width && popupBox.bottom <= height),
          surrounding: surrounding?.textContent?.trim(), surroundingFits: labelFits(surrounding),
          saved: saved?.textContent?.trim(), savedStatus: saved?.getAttribute("data-deck-native-save-status"), savedFits: labelFits(saved),
          escapedHit: interactivePartOutsidePane(surrounding),
          triggerFocused: root.activeElement === trigger,
          contextText: pane.querySelector("[data-deck-post-surrounding]")?.textContent ?? null };
      } }))[0]?.result ?? null;
    }, { origin, anchorId, open });
    await expect.poll(() => read(), { timeout: 15_000 }).toMatchObject({ trigger: true, fontScale: 1.4, paneWidth: 200 });
    await read(true);
    await expect.poll(async () => (await read())?.popup?.width ?? 0,
      { message: "The popup must remain >=235px instead of shrinking to the pane" }).toBeGreaterThanOrEqual(235);
    await expect.poll(() => read()).toMatchObject({
      popupInsideWindow: true, surrounding: surroundingLabel, surroundingFits: true,
      saved: savedLabel, savedStatus: "saved", savedFits: true, escapedHit: expect.any(Object),
    });
    const opened = (await read())!;
    await page.screenshot({ path: info.outputPath("wide-post-menu-" + language + ".png"),
      clip: { x: Math.floor(opened.popup.x), y: Math.floor(opened.popup.y), width: Math.floor(opened.popup.width), height: Math.floor(opened.popup.height) } });
    await page.keyboard.press("Escape");
    await expect.poll(() => read()).toMatchObject({ popup: null, triggerFocused: true });
    await read(true);
    await expect.poll(async () => (await read())?.escapedHit ?? null).not.toBeNull();
    const target = (await read())!.escapedHit!;
    await page.mouse.click(target.x, target.y);
    await expect.poll(async () => (await read())?.contextText).toContain(below.message);
  } finally {
    await context?.close();
    await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
    if (path.dirname(path.resolve(profile)) === tmp && path.basename(profile).startsWith("deck-post-menu-locale-")) {
      await fs.rm(profile, { recursive: true, force: true });
    }
  }
});
