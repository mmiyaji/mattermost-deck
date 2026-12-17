import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

for (const variant of ["mm-denim", "mm-onyx", "follow-light", "follow-dark"] as const)
for (const style of ["mattermost", "standard", "compact"] as const)
test(`pane header divider paints in ${variant} / ${style}`, async ({}, info) => {
  const followsHost = variant.startsWith("follow-");
  const theme = followsHost ? "mattermost" : variant;
  const dark = variant.endsWith("dark");
  const palette = followsHost
    ? `<style>:root { --sidebar-bg: #172745; --sidebar-text: #f0f0f0; --center-channel-bg: ${dark ? "#171e2b" : "#ffffff"}; --center-channel-color: ${dark ? "#e4e6ed" : "#323744"}; --center-channel-color-16: ${dark ? "rgba(228,230,237,.025)" : "rgba(50,55,68,.025)"}; --button-bg:#1c58d9; --button-color:#ffffff; }</style>`
    : "";
  const user = { id: "u".repeat(26), username: "qauser", notify_props: {} };
  const partner = { id: "p".repeat(26), username: "partner" };
  const team = { id: "t".repeat(26), name: "deckqa", display_name: "Deck QA" };
  const channel = { id: "a".repeat(26), name: "town-square", display_name: "Town Square", team_id: team.id, type: "O" };
  const dm = { id: "d".repeat(26), name: [user.id, partner.id].sort().join("__"), display_name: "Partner", type: "D", team_id: "" };
  const start = [
    { id: "channel", type: "channelWatch", teamId: team.id, channelId: channel.id, channelLabel: channel.display_name, width: 330, row: 0 },
    { id: "search", type: "search", teamId: team.id, query: "release", width: 200, row: 0 },
    { id: "mentions", type: "mentions", teamId: team.id, width: 222, row: 0 },
    { id: "diagnostics", type: "diagnostics", width: 265, row: 1 },
    { id: "search-empty", type: "search", width: 200, row: 1 },
    { id: "saved", type: "saved", width: 222, row: 1 },
  ];
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (!url.pathname.startsWith("/api/v4/")) {
      res.setHeader("Content-Type", "text/html;charset=utf-8");
      res.end('<!doctype html>' + palette + '<body class="app__body"><main id="root" class="app__content">Synthetic Deck test</main>');
      return;
    }
    const p = url.pathname.slice(7);
    let result: unknown = [];
    if (p === "/system/ping") result = { status: "OK" };
    else if (p === "/users/me") result = user;
    else if (p === "/users/ids") result = [user, partner];
    else if (p === "/users/me/teams") result = [team];
    else if (p === "/users/me/channels") result = [dm];
    else if (p === "/channels/stats/member_count") result = { [channel.id]: 3 };
    else if (p === "/channels/" + channel.id || p.includes("/channels/name/")) result = channel;
    else if (p === "/channels/" + dm.id) result = dm;
    else if (p === "/channels/ids" || p.endsWith("/channels")) result = [channel];
    else if (p.includes("/posts")) result = { order: [], posts: {} };
    else if (p.includes("/threads")) result = { total: 0, threads: [] };
    else if (p.startsWith("/config/client")) result = { CollapsedThreads: "disabled" };
    else if (p.endsWith("/members/" + user.id)) result = { user_id: user.id, channel_id: channel.id, last_viewed_at: 0 };
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(result));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), "deck-header-divider-"));
  const ext = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
  const context = await chromium.launchPersistentContext(profile, {
    channel: "chromium", headless: true, deviceScaleFactor: 1, viewport: { width: 1800, height: 740 },
    args: ["--disable-extensions-except=" + ext, "--load-extension=" + ext],
  });
  try {
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    const options = await waitForInstalledOptions(context, worker);
    await worker.evaluate(({ origin, start, theme, style }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": origin, "mattermostDeck.language.v1": "en", "mattermostDeck.theme.v1": theme, "mattermostDeck.postDisplayStyle.v1": style,
      "mattermostDeck.drawerOpen.v1": 1, "mattermostDeck.railWidth.v1": 900, "mattermostDeck.layoutMode.v1": "twoRows",
      "mattermostDeck.fontScalePercent.v1": style === "standard" ? "120" : "95",
      "mattermostDeck.layout.v1": start, "mattermostDeck.pollingIntervalSeconds.v1": 3600,
    }), { origin, start, theme, style });
    const page = await context.newPage();
    await options.close();
    await page.bringToFront();
    await page.goto(origin + "/deckqa/channels/town-square");
    const measure = (paneId: string) => worker.evaluate(async ({ origin, paneId }) => {
      const tab = (await chrome.tabs.query({})).find(tab => tab.url?.startsWith(origin + "/deckqa/"));
      if (tab?.id === undefined) return null;
      const [script] = await chrome.scripting.executeScript({
        target: { tabId: tab.id }, args: [paneId], func: id => {
          const host = document.getElementById("mattermost-deck-root");
          const root = host && chrome.dom.openOrClosedShadowRoot(host);
          const column = root?.querySelector(`[data-pane-id="${id}"] .deck-column`);
          const header = column?.querySelector<HTMLElement>(":scope > .deck-column-header");
          const content = column?.querySelector<HTMLElement>(":scope > .deck-column-body");
          if (!column || !header || !content) return null;
          const c = column.getBoundingClientRect();
          const h = header.getBoundingClientRect();
          return { x: Math.ceil(c.x), y: Math.ceil(c.y), w: Math.floor(c.width - 1),
            bodyOffset: content.getBoundingClientRect().top - c.top,
            singleLine: header.hasAttribute("data-pane-single-line"),
            subtitleOverflows: [...header.querySelectorAll("p")].some(p => p.scrollHeight > p.clientHeight + 1),
            subtitleIndentDelta: (() => {
              const subtitle = header.querySelector(".deck-column-heading > p, .deck-mention-subtitle > p");
              const glyph = header.querySelector("h2 .deck-title-type-glyph");
              return subtitle && glyph
                ? subtitle.getBoundingClientRect().left + parseFloat(getComputedStyle(subtitle).paddingLeft) -
                  glyph.getBoundingClientRect().left
                : null;
            })(),
            glyphInset: header.querySelector("h2 .deck-title-type-glyph")!.getBoundingClientRect().left - h.left,
            dividerY: h.bottom + parseFloat(getComputedStyle(column).rowGap) / 2,
            titleCenter: (() => {
              const t=header.querySelector("h2")!.getBoundingClientRect();
              return t.top + t.height / 2;
            })(),
            // Hover controls intentionally use part of the pane's inline padding.
            // The header's layout box is not the clipping boundary; the pane is.
            overflow: column.scrollWidth - column.clientWidth,
            headerOverrun: h.left + header.scrollWidth - c.right };
        },
      });
      return script.result ?? null;
    }, { origin, paneId });
    const positions = new Map<string, NonNullable<Awaited<ReturnType<typeof measure>>>>();
    for (const { id } of start) {
      await expect.poll(() => measure(id), { timeout: 15_000 }).not.toBeNull();
      positions.set(id, (await measure(id))!);
    }
    const metaHeight = Math.max(16, 16 * (style === "standard" ? 1.2 : 0.95) + 1);
    for (const row of [0, 1]) {
      const aligned = start.filter(pane => pane.row === row).map(pane => positions.get(pane.id)!);
      const twoLineEquivalent = aligned.map(p => p.dividerY + (p.singleLine ? metaHeight : 0));
      expect(Math.max(...twoLineEquivalent) - Math.min(...twoLineEquivalent),
        "dividers differ only by the metadata row intentionally omitted on a one-line channel").toBeLessThan(0.1);
      expect(Math.max(...aligned.map(p => p.titleCenter)) - Math.min(...aligned.map(p => p.titleCenter)),
        "same-row pane titles share one baseline slot").toBeLessThan(0.5);
    }
    for (const { id } of start) {
      const m = positions.get(id)!;
      expect(m.overflow, id + " pane has no horizontal overflow").toBeLessThanOrEqual(1);
      expect(m.headerOverrun, id + " header controls fit within the pane border").toBeLessThanOrEqual(0);
      expect(m.subtitleOverflows, "a full subtitle line still fits at the configured font size").toBe(false);
      if (m.subtitleIndentDelta !== null) {
        expect(Math.abs(m.subtitleIndentDelta), "subtitle aligns with the icon's leading edge").toBeLessThan(0.5);
      }
      expect(m.glyphInset, "the shared leading edge is inset without moving the separator")
        .toBeGreaterThanOrEqual(5);
      expect(m.singleLine, id + " reserves a subtitle only when it needs one").toBe(id === "channel");
      expect(m.bodyOffset, "header and divider stay within their reserved slots")
        .toBeCloseTo(1 + 6 + 30 + (m.singleLine ? 0 : metaHeight) + 6, 0);
      const shot = info.outputPath(`Pane-divider-${variant}-${style}-${id}.png`);
      const buf = await page.screenshot({ path: shot, clip: { x: m.x, y: m.y, width: m.w, height: Math.ceil(m.dividerY) - m.y + 80 } });
      const band = Math.round(m.dividerY) - m.y - 1;
      const actual = await page.evaluate(async ({ screenshot, band }) => {
        const image = await createImageBitmap(new Blob([Uint8Array.from(screenshot)], { type: "image/png" }));
        const canvas = new OffscreenCanvas(image.width, image.height);
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(image, 0, 0);
        const pixels = ctx.getImageData(0, 0, image.width, image.height).data;
        const rowColor = (x: number, y: number) => Array.from(pixels.slice((y * image.width + x) * 4, (y * image.width + x) * 4 + 3));
        // Sample the clear gap before the pane body; +4 can hit a loading card border.
        const base = rowColor(Math.floor(image.width / 2), band + 2);
        const candidates = [band - 1, band, band + 1];
        return Math.max(...candidates.map(y => {
          const samples = [4, 9, image.width >> 1, image.width - 10, image.width - 5].map(x => rowColor(x, y));
          // A single edge-to-edge line must differ from the pane surface across the row.
          if (samples.some(sample => sample.some((c, i) => Math.abs(c - samples[2][i]) > 5))) return 0;
          return Math.min(...samples.map(sample => Math.max(...sample.map((c, i) => Math.abs(c - base[i])))));
        }));
      }, { screenshot: Array.from(buf), band });
      await info.attach("header-divider-" + id, { path: shot, contentType: "image/png" });
      expect(actual, "one-pixel line should be visible end-to-end, with no extra horizontal overflow").toBeGreaterThanOrEqual(26);
    }
  } finally {
    await context.close();
    await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
    const tmp = path.resolve(os.tmpdir());
    if (path.dirname(path.resolve(profile)) === tmp && path.basename(profile).startsWith("deck-header-divider-")) {
      await fs.rm(profile, { recursive: true, force: true });
    }
  }
});
