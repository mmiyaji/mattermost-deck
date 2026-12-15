import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

const user = { id: "u".repeat(26), username: "qauser" };
const partner = { id: "p".repeat(26), username: "partner" };
const alpha = { id: "a".repeat(26), name: "alpha", display_name: "Alpha" };
const beta = { id: "b".repeat(26), name: "beta", display_name: "Beta" };
const channel = { id: "c".repeat(26), name: "town-square", display_name: "Town Square", team_id: alpha.id, type: "O" };
const dm = { id: "d".repeat(26), name: [user.id, partner.id].sort().join("__"), display_name: "Partner", type: "D", team_id: "" };
const columns = [
  { id: "mentions", type: "mentions", width: 200, row: 0 },
  { id: "review", type: "mentions", mentionReview: true, width: 200, row: 0 },
  { id: "channel", type: "channelWatch", teamId: alpha.id, channelId: channel.id, width: 200, row: 0 },
  { id: "dm", type: "dmWatch", channelId: dm.id, width: 200, row: 1 },
  { id: "search", type: "search", teamId: alpha.id, query: "release", width: 200, row: 1 },
];

for (const theme of ["mm-denim", "mm-onyx"] as const) {
  test("pane target filters match their option surface in " + theme, async ({}, info) => {
    const server = createServer((req, res) => {
      const p = new URL(req.url ?? "/", "http://localhost").pathname;
      if (!p.startsWith("/api/v4/")) {
        res.setHeader("Content-Type", "text/html;charset=utf-8");
        res.end('<!doctype html><body class="app__body"><main id="root" class="app__content">Synthetic filter test</main>');
        return;
      }
      let data: unknown = [];
      if (p.endsWith("/system/ping")) data = { status: "OK" };
      else if (p.endsWith("/users/me")) data = user;
      else if (p.endsWith("/users/ids")) data = [user, partner];
      else if (p.endsWith("/users/me/teams")) data = [alpha, beta];
      else if (p.endsWith("/users/me/channels")) data = [dm];
      else if (p.endsWith("/channels/stats/member_count")) data = { [channel.id]: 2 };
      else if (p.includes("/config/client")) data = { CollapsedThreads: "disabled" };
      else if (p.endsWith("/channels/" + dm.id)) data = dm;
      else if (p.endsWith("/channels/" + channel.id) || p.includes("/channels/name/")) data = channel;
      else if (p.endsWith("/channels") || p.endsWith("/channels/ids")) data = [channel];
      else if (p.includes("/posts")) data = { order: [], posts: {} };
      else if (p.includes("/threads")) data = { total: 0, threads: [] };
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(data));
    });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
    const profile = await fs.mkdtemp(path.join(os.tmpdir(), "deck-target-filter-"));
    const ext = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
    let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
    try {
      context = await chromium.launchPersistentContext(profile, {
        channel: "chromium", headless: true, hasTouch: theme === "mm-onyx", viewport: { width: 1500, height: 1000 },
        args: ["--disable-extensions-except=" + ext, "--load-extension=" + ext],
      });
      const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
      const options = await waitForInstalledOptions(context, worker);
      await worker.evaluate(({ origin, theme, columns }) => chrome.storage.local.set({
        "mattermostDeck.serverUrl.v1": origin, "mattermostDeck.language.v1": "en", "mattermostDeck.theme.v1": theme,
        "mattermostDeck.preferredRailWidth.v1": "850", "mattermostDeck.layoutMode.v1": "twoRows",
        "mattermostDeck.drawerOpen.v1": 1, "mattermostDeck.layout.v1": columns, "mattermostDeck.pollingIntervalSeconds.v1": 3600,
      }), { origin, theme, columns });
      const page = await context.newPage();
      await page.goto(origin + "/alpha/channels/town-square");
      await options.close();
      const probe = (paneId: string, picker: number) => worker.evaluate(async ({ origin, paneId, picker }) => {
        const tab = (await chrome.tabs.query({})).find(tab => tab.url?.startsWith(origin + "/alpha/"));
        if (tab?.id == null) return null;
        const [script] = await chrome.scripting.executeScript({
          target: { tabId: tab.id }, args: [paneId, picker], func: (paneId: string, picker: number) => {
            const host = document.getElementById("mattermost-deck-root");
            const root = host && chrome.dom.openOrClosedShadowRoot(host);
            const pane = root?.querySelector('[data-pane-id="' + paneId + '"]');
            if (!root || !pane) return null;
            const settings = pane.querySelector(".deck-pane-settings:popover-open");
            const title = pane.querySelector("[data-pane-settings-toggle]");
            const button = settings?.querySelectorAll<HTMLButtonElement>(".mm-custom-select-button")[picker];
            const menu = button?.nextElementSibling;
            const input = menu?.querySelector<HTMLInputElement>('[role="searchbox"]');
            const row = menu?.querySelector('[role="option"]');
            const caption = row?.querySelector(".mm-custom-select-option-caption");
            const box = (el: Element) => {
              const rect = el.getBoundingClientRect();
              return { x: rect.x, y: rect.y, w: rect.width, h: rect.height, right: rect.right };
            };
            const color = (style: CSSStyleDeclaration) => style.color;
            const rgb = (value: string) => value.match(/[\d.]+/g)?.slice(0, 3).map(Number) ?? [];
            const luma = (value: string) => rgb(value).reduce((sum, n, i) => {
              const norm = n / 255;
              return sum + [0.2126, 0.7152, 0.0722][i] * (norm <= .04045 ? norm / 12.92 : ((norm + .055) / 1.055) ** 2.4);
            }, 0);
            const ratio = (a: string, b: string) => {
              const la = luma(a), lb = luma(b);
              return (Math.max(la, lb) + .05) / (Math.min(la, lb) + .05);
            };
            let filter = null;
            if (button && input && row && caption) {
              const style = getComputedStyle(input);
              const a = box(input), b = box(row), c = box(caption);
              filter = {
                paneTarget: menu?.classList.contains("mm-custom-select-menu--pane-target"),
                singlePresentation: !menu?.querySelector(".mm-custom-select-current, .mm-custom-select-clear-action"),
                focused: root.activeElement === input,
                sameFill: style.backgroundColor === getComputedStyle(button).backgroundColor,
                lightFill: luma(style.backgroundColor) > .5,
                textContrast: ratio(color(style), style.backgroundColor),
                hintContrast: ratio(color(getComputedStyle(input, "::placeholder")), style.backgroundColor),
                alignedOuter: Math.abs(a.x - b.x) <= 1 && Math.abs(a.right - b.right) <= 1,
                alignedText: Math.abs(a.x + parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth) - c.x) <= 1,
                height: a.h, coarse: matchMedia("(pointer: coarse)").matches,
                focusWidth: style.outlineWidth, focusStyle: style.outlineStyle,
                labels: [...menu!.querySelectorAll('[role="option"]')].map(option => option.textContent?.trim()),
              };
            }
            return {
              title: title && box(title), settings: settings && box(settings), button: button && box(button),
              disabled: button?.disabled, option: button?.textContent?.trim(),
              pickerOpen: button?.getAttribute("aria-expanded"), filter,
              inputOpen: !!input, labelled: !!button?.getAttribute("aria-labelledby"),
              buttonFocused: root.activeElement === button,
            };
          },
        });
        return script.result;
      }, { origin, paneId, picker });
      const click = async (b: {x: number; y: number; w: number; h: number}) => page.mouse.click(b.x + b.w / 2, b.y + b.h / 2);
      for (const [pane, picker] of [["mentions", 0], ["review", 0], ["channel", 0], ["channel", 1], ["dm", 0], ["search", 0]] as const) {
        await test.step(pane + " / " + picker, async () => {
          await expect.poll(async () => (await probe(pane, picker))?.title).toBeTruthy();
          await click((await probe(pane, picker))!.title!);
          await expect.poll(async () => (await probe(pane, picker))?.settings).toBeTruthy();
          await expect.poll(() => probe(pane, picker)).toMatchObject({ button: expect.anything(), disabled: false, labelled: true });
          await click((await probe(pane, picker))!.button!);
          await expect.poll(async () => (await probe(pane, picker))?.filter).toMatchObject({
            paneTarget: true, focused: true, sameFill: true, lightFill: theme === "mm-denim",
            alignedOuter: true, alignedText: true, focusWidth: "2px", focusStyle: "solid",
          });
          const state = (await probe(pane, picker))!;
          const filter = state.filter!;
          expect(filter.height).toBeGreaterThanOrEqual(filter.coarse ? 44 : 36);
          expect(filter.textContrast).toBeGreaterThanOrEqual(4.5);
          expect(filter.hintContrast).toBeGreaterThanOrEqual(4.5);
          if (pane === "mentions") {
            expect(filter.singlePresentation).toBe(true);
            expect(filter.labels).toEqual(["All teams", "Alpha", "Beta"]);
            await page.screenshot({ path: info.outputPath("mentions-filter-" + theme + ".png"), animations: "disabled" });
            await page.keyboard.type("Beta");
            await expect.poll(async () => (await probe(pane, picker))?.filter?.labels).toEqual(["Beta"]);
            await page.keyboard.press("Enter");
            await expect.poll(() => probe(pane, picker)).toMatchObject({ inputOpen: false, buttonFocused: true, option: "Beta" });
            // The normal mentions pane has left the Review pane's shared
            // feed. The next key must still act on the same settings field.
            await page.keyboard.press("Enter");
            await expect.poll(async () => (await probe(pane, picker))?.filter?.focused).toBe(true);
            await page.keyboard.type("All teams");
            await expect.poll(async () => (await probe(pane, picker))?.filter?.labels).toEqual(["All teams"]);
            await page.keyboard.press("Enter");
            await expect.poll(() => probe(pane, picker)).toMatchObject({ inputOpen: false, buttonFocused: true, option: "All teams" });
          } else {
            await page.keyboard.press("Escape");
            await expect.poll(() => probe(pane, picker)).toMatchObject({ inputOpen: false, buttonFocused: true });
          }
          await page.keyboard.press("Escape");
          await expect.poll(async () => (await probe(pane, picker))?.settings).toBeNull();
        });
      }
    } finally {
      await context?.close();
      await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
      const abs = path.resolve(profile);
      if (abs.startsWith(path.resolve(os.tmpdir()) + path.sep) && path.basename(abs).startsWith("deck-target-filter-")) {
        await fs.rm(abs, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      }
    }
  });
}
