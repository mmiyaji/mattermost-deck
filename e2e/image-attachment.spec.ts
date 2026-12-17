import { test, expect, chromium } from "@playwright/test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";
import { croppedFineScanPdf, mixedPreviewPdf, MIXED_PREVIEW_PAGE_COUNT } from "./pdf-preview-fixture";

const baseUrl = process.env.MATTERMOST_BASE_URL ?? "http://127.0.0.1:8066";
const stateFile =
  process.env.MM95_STATE_FILE ??
  process.env.CAB_MATTERMOST_E2E_STATE_FILE ??
  path.resolve("e2e/mm95-state.json");

// Valid 24 x 16 RGBA PNG, with matching IDAT checksum.
const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAABgAAAAQCAYAAAAMJL+VAAAB2UlEQVR42hXNoW6YQAAA0H1JzcwZDAaDwWAwGMwZzBkqLk1IGkQxZ5ggS0iqqqqqqqqq9hH7oe0hnn4/HtLffz8JVNQ0tHT0DIxMRGYSC5mVjZ3CwcnFj4dHAYGKmoaWjp6BkYnITGIhs7KxUzg4uR7v4ElAoKKmoaWjZ2BkIjKTWMisbOwUDk6upzt4FhCoqGlo6egZGJmIzCQWMisbO4WDk+v5Dl4EBCpqGlo6egZGJiIziYXMysZO4eDkermDIiBQUdPQ0tEzMDIRmUksZFY2dgoHJ1e5g18CAhU1DS0dPQMjE5GZxEJmZWOncHBy/bqD3wICFTUNLR09AyMTkZnEQmZlY6dwcHL9voNXAYGKmoaWjp6BkYnITGIhs7KxUzg4uV7v4E1AoKKmoaWjZ2BkIjKTWMisbOwUDk6utzt4FxCoqGlo6egZGJmIzCQWMisbO4WDk+v9Dj4EBCpqGlo6egZGJiIziYXMysZO4eDk+riDTwGBipqGlo6egZGJyExiIbOysVM4OLk+7+BLQKCipqGlo2dgZCIyk1jIrGzsFA5Orq87+BYQqKhpaOnoGRiZiMwkFjIrGzuFg5Pr+w7+CAhU1DS0dPQMjExEZhILmZWNncLBycV/btwWfQrVnA4AAAAASUVORK5CYII=";

function makeTestPdf(): Blob {
  const lines = ["(First page) Tj", "(Second page) Tj"];
  const stream = (content: string) => "BT /F1 18 Tf 30 90 Td " + content + " ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 150] /Resources << /Font << /F1 7 0 R >> >> /Contents 4 0 R >>",
    "<< /Length " + stream(lines[0]).length + " >>\nstream\n" + stream(lines[0]) + "\nendstream",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 600] /Resources << /Font << /F1 7 0 R >> >> /Contents 6 0 R >>",
    "<< /Length " + stream(lines[1]).length + " >>\nstream\n" + stream(lines[1]) + "\nendstream",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets = objects.map((value, index) => {
    const offset = body.length;
    body += (index + 1) + " 0 obj\n" + value + "\nendobj\n";
    return String(offset).padStart(10, "0") + " 00000 n \n";
  });
  const xref = body.length;
  body += "xref\n0 " + (objects.length + 1) + "\n0000000000 65535 f \n" + offsets.join("");
  body += "trailer\n<< /Size " + (objects.length + 1) + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n";
  return new Blob([body], { type: "application/pdf" });
}

const RUN_ID = Date.now();
const TEST_CHANNEL_NAME = `e2e-imgtest-${RUN_ID}`;
const TEST_CHANNEL_DISPLAY = `E2E Image ${RUN_ID}`;

interface E2EState {
  team: { id: string; name: string; display_name?: string };
  memberUser: { id: string; username: string; password: string; token: string };
}

async function apiGet<T>(token: string, pathname: string): Promise<T> {
  const res = await fetch(`${baseUrl}/api/v4${pathname}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error(`GET ${pathname} failed: ${res.status}`);
  }
  return res.json() as Promise<T>;
}

async function apiPost<T>(token: string, pathname: string, body: unknown): Promise<T> {
  const res = await fetch(`${baseUrl}/api/v4${pathname}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`POST ${pathname} failed: ${res.status}: ${text}`);
  }
  return res.json() as Promise<T>;
}

async function apiDelete(token: string, pathname: string): Promise<void> {
  await fetch(`${baseUrl}/api/v4${pathname}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });
}

async function uploadFile(
  token: string, channelId: string, name = "test-image.png",
  file = new Blob([Buffer.from(TINY_PNG_BASE64, "base64")], { type: "image/png" }),
): Promise<string> {
  const formData = new FormData();
  formData.set("channel_id", channelId);
  formData.set("files", file, name);

  const res = await fetch(`${baseUrl}/api/v4/files`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`File upload failed: ${res.status}: ${text}`);
  }
  const data = await res.json() as { file_infos: Array<{ id: string }> };
  return data.file_infos[0].id;
}

async function login(page: import("@playwright/test").Page, username: string, password: string) {
  await page.goto(`${baseUrl}/landing#/login`);
  const browserChoice = page.getByText("View in Browser");
  const loginId = page.locator('input[name="loginId"]');

  await Promise.race([
    browserChoice.waitFor({ state: "visible", timeout: 15_000 }).catch(() => undefined),
    loginId.waitFor({ state: "visible", timeout: 15_000 }).catch(() => undefined),
  ]);
  if (await browserChoice.isVisible().catch(() => false)) {
    await browserChoice.click();
  }

  await loginId.waitFor({ state: "visible", timeout: 30_000 });
  await loginId.fill(username);
  await page.locator('input[name="password-input"]').fill(password);
  await page.getByRole("button", { name: /log in/i }).click();
  await page.waitForURL(/channels|messages/, { timeout: 30_000 });
}

async function debugRequest<T>(
  page: import("@playwright/test").Page,
  action: string,
  payload?: Record<string, unknown>,
): Promise<T | null> {
  return await page.evaluate(({ action, payload }) => {
    return new Promise<T | null>((resolve) => {
      const timer = window.setTimeout(() => {
        window.removeEventListener("mattermost-deck-debug-response", handleResponse as EventListener);
        resolve(null);
      }, 400);
      const id = `deck-debug-${Math.random().toString(36).slice(2)}`;
      const handleResponse = (event: Event) => {
        const customEvent = event as CustomEvent<{ id?: string; result?: T }>;
        if (customEvent.detail?.id !== id) {
          return;
        }
        window.clearTimeout(timer);
        window.removeEventListener("mattermost-deck-debug-response", handleResponse as EventListener);
        resolve(customEvent.detail?.result as T);
      };
      window.addEventListener("mattermost-deck-debug-response", handleResponse as EventListener);
      window.dispatchEvent(new CustomEvent("mattermost-deck-debug-request", {
        detail: { id, action, payload },
      }));
    });
  }, { action, payload });
}

test("image and file attachments preserve their controls in a narrow channel pane", async ({}, testInfo) => {
  testInfo.setTimeout(180_000);
  const state = JSON.parse(await fs.readFile(stateFile, "utf8")) as E2EState;
  const { token } = state.memberUser;

  const allChannels = await apiGet<Array<{ id: string; name: string }>>(token, `/users/me/teams/${state.team.id}/channels`);
  for (const channelEntry of allChannels.filter((entry) => entry.name.startsWith("e2e-imgtest-"))) {
    await apiDelete(token, `/channels/${channelEntry.id}`).catch(() => undefined);
  }

  const channel = await apiPost<{ id: string; name: string; display_name: string }>(token, "/channels", {
    team_id: state.team.id,
    name: TEST_CHANNEL_NAME,
    display_name: TEST_CHANNEL_DISPLAY,
    type: "O",
  });

  let createdPostId = "";

  try {
    const fileId = await uploadFile(token, channel.id);
    const longName = "リリース前にレビューする案内と運用引き継ぎチェックリストの長いファイル名.txt";
    const textFileId = await uploadFile(token, channel.id, longName, new Blob(["a".repeat(4096)], { type: "text/plain" }));
    const pdfId = await uploadFile(token, channel.id, "two-page-preview.pdf", makeTestPdf());
    const readmeFileId = await uploadFile(token, channel.id, "README", new Blob(["hello"], { type: "text/plain" }));
    const patchId = await uploadFile(token, channel.id, "layout-fix.patch", new Blob([
      "--- before\n+++ after\n@@ -1 +1 @@\n-width=320\n+width=400\n",
    ], { type: "text/plain" }));
    expect(readmeFileId).toBeTruthy();
    const post = await apiPost<{ id: string }>(token, "/posts", {
      channel_id: channel.id,
      message: "E2E test: image attachment",
      file_ids: [fileId, textFileId, readmeFileId, pdfId, patchId],
    });
    createdPostId = post.id;

    const extensionPath = path.resolve("./dist");
    const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "mattermost-deck-img-"));
    const context = await chromium.launchPersistentContext(userDataDir, {
      channel: "chromium",
      headless: true,
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`,
      ],
    });

    try {
      await context.grantPermissions(["notifications"], { origin: baseUrl });
      const [existingSw] = context.serviceWorkers();
      const sw = existingSw ?? await context.waitForEvent("serviceworker", { timeout: 15_000 });
      const installed = await waitForInstalledOptions(context, sw);
      const columnId = "attachment-watch";
      // Start with an already configured pane. A debug add followed by a
      // second update can race profile initialization; this case is about
      // fetching and showing the attachment in a real configured channel.
      await sw.evaluate(({ url, id, teamId, channelId }) => chrome.storage.local.set({
        "mattermostDeck.serverUrl.v1": url,
        "mattermostDeck.layout.v1": [{ id, type: "channelWatch", teamId, channelId, width: 200 }],
        "mattermostDeck.preferredRailWidth.v1": 690,
        "mattermostDeck.postDisplayStyle.v1": "mattermost",
      }), { url: baseUrl, id: columnId, teamId: state.team.id, channelId: channel.id });

      await installed.close();
      const page = await context.newPage();
      await page.bringToFront();
      let pdfRequests = 0;
      page.on("request", request => { if (new URL(request.url()).pathname === "/api/v4/files/" + pdfId) pdfRequests++; });
      await page.addInitScript(() => {
        window.localStorage.setItem("mattermostDeck.debugLogs", "1");
      });
      const activeUser = await apiGet<{ id: string; username: string }>(token, "/users/me");
      await login(page, activeUser.username, state.memberUser.password);

      await expect(page.locator("#mattermost-deck-root")).toBeAttached({ timeout: 20_000 });
      await expect(page.locator("body")).toHaveClass(/mattermost-deck-body-offset/, { timeout: 10_000 });
      await expect
        .poll(async () => {
          const result = await debugRequest<{ stateStatus?: string }>(page, "getState");
          return result?.stateStatus ?? "missing";
        }, { timeout: 60_000 })
        .toBe("ready");

      await expect
        .poll(async () => {
          return await debugRequest<{
            kind?: string;
            channelStatus?: string;
            selectedTeamId?: string | null;
            selectedChannelId?: string | null;
          } | null>(page, "getColumnState", { id: columnId });
        }, { timeout: 30_000 })
        .toMatchObject({
          kind: "channelWatch",
          channelStatus: "ready",
          selectedTeamId: state.team.id,
          selectedChannelId: channel.id,
        });

      await expect.poll(async () => sw.evaluate(async ({ url, columnId, postId, fileId }) => {
        const tab = (await chrome.tabs.query({})).find(({ url: openUrl }) => openUrl === url);
        if (tab?.id === undefined) return null;
        const [frame] = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          args: [{ columnId, postId, fileId }],
          func: ({ columnId, postId, fileId }) => {
            const host = document.getElementById("mattermost-deck-root");
            if (!host) return null;
            const root = (chrome as typeof chrome & {
              dom: { openOrClosedShadowRoot(el: Element): ShadowRoot | null };
            }).dom.openOrClosedShadowRoot(host);
            const pane = root?.querySelector('[data-pane-id="' + columnId + '"]');
            const post = pane?.querySelector('[data-deck-post-id="' + postId + '"]');
            if (!post) return null;
            post.scrollIntoView({ block: "nearest", inline: "nearest" });
            const image = post.querySelector<HTMLImageElement>("img.deck-file-thumb");
            if (!image) return null;
            const style = getComputedStyle(image);
            const size = image.getBoundingClientRect();
            return {
              borderWidth: style.borderTopWidth,
              borderStyle: style.borderTopStyle,
              visibleBorder: !["transparent", "rgba(0, 0, 0, 0)"].includes(style.borderTopColor),
              outerWidth: size.width,
              outerHeight: size.height,
              name: image.alt,
              sourceMatchesAttachment: image.currentSrc.includes("/api/v4/files/" + fileId),
              decoded: image.complete && image.naturalWidth > 0 && image.naturalHeight > 0,
            };
          },
        });
        return frame?.result ?? null;
      }, { url: page.url(), columnId, postId: createdPostId, fileId }), {
        timeout: 30_000,
        message: "The uploaded file decodes as a thumbnail in the configured Deck pane",
      }).toEqual({
        name: "test-image.png", sourceMatchesAttachment: true, decoded: true,
        borderWidth: "1px", borderStyle: "solid", visibleBorder: true, outerWidth: 80, outerHeight: 60,
      });

      const inspectFileCards = async (open = false) => sw.evaluate(async ({ url, columnId, name, open }) => {
        const tab = (await chrome.tabs.query({})).find(({ url: openUrl }) => openUrl === url);
        if (tab?.id === undefined) return null;
        const [frame] = await chrome.scripting.executeScript({
          target: { tabId: tab.id }, args: [{ columnId, name, open }],
          func: ({ columnId, name, open }) => {
            const host = document.getElementById("mattermost-deck-root");
            const root = host && chrome.dom.openOrClosedShadowRoot(host);
            const pane = root?.querySelector('[data-pane-id="' + columnId + '"]');
            const cards = [...pane?.querySelectorAll<HTMLButtonElement>("button.deck-file-card") ?? []];
            const txt = cards.find(card => card.querySelector(".deck-file-name")?.textContent === name);
            const extensionless = cards.find(card => card.querySelector(".deck-file-name")?.textContent === "README");
            const patch = cards.find(card => card.querySelector(".deck-file-name")?.textContent === "layout-fix.patch");
            const patchIcon = patch?.querySelector<HTMLElement>(".deck-file-icon");
            const title = txt?.querySelector<HTMLElement>(".deck-file-name");
            const meta = txt?.querySelector<HTMLElement>(".deck-file-meta");
            const ext = txt?.querySelector<HTMLElement>(".deck-file-extension");
            const size = txt?.querySelector<HTMLElement>(".deck-file-size");
            if (!txt || !title || !meta || !ext || !size || !extensionless) return null;
            if (open) txt.click();
            const r = (el: HTMLElement) => el.getBoundingClientRect();
            return {
              fullNameTooltip: txt.dataset.deckTooltip, filename: title.textContent, extension: ext.textContent, size: size.textContent,
              filenameTruncates: title.scrollWidth > title.clientWidth && getComputedStyle(title).textOverflow === "ellipsis",
              sizeIsVisible: size.scrollWidth <= size.clientWidth && r(size).right <= r(meta).right + 0.5,
              twoLines: r(meta).top >= r(title).bottom - 0.5 && Math.abs(r(ext).top - r(size).top) <= 1,
              metadataIsSmaller: parseFloat(getComputedStyle(meta).fontSize) < parseFloat(getComputedStyle(title).fontSize),
              width: Math.round(pane!.getBoundingClientRect().width),
              noExtension: !extensionless.querySelector(".deck-file-extension"), extensionlessSize: extensionless.querySelector(".deck-file-size")?.textContent,
              patchKind: patchIcon?.dataset.fileKind, patchTone: patchIcon?.dataset.fileTone,
              patchHasGlyph: patchIcon?.querySelector("svg[aria-hidden='true']") != null,
            };
          },
        });
        return frame?.result ?? null;
      }, { url: page.url(), columnId, name: longName, open });

      await expect.poll(() => inspectFileCards()).toEqual({
        filename: longName, fullNameTooltip: longName, extension: "TXT", size: "4 KB", filenameTruncates: true,
        sizeIsVisible: true, twoLines: true, metadataIsSmaller: true, width: 200, noExtension: true, extensionlessSize: "5 B",
        patchKind: "diff", patchTone: "standard", patchHasGlyph: true,
      });
      await debugRequest(page, "updateColumn", { id: columnId, patch: { width: 320 } });
      await expect.poll(() => inspectFileCards()).toMatchObject({ width: 320, twoLines: false, sizeIsVisible: true });
      await debugRequest(page, "updateColumn", { id: columnId, patch: { width: 200 } });
      await expect.poll(() => inspectFileCards()).toMatchObject({ width: 200, twoLines: true, filenameTruncates: true, sizeIsVisible: true });


      // An explicit click is the only path that fetches the PDF body.
      expect(pdfRequests).toBe(0);
      const viewer = async (action = "read") => sw.evaluate(async ({ url, columnId, action }) => {
        const tab = (await chrome.tabs.query({})).find(item => item.url === url);
        if (tab?.id === undefined) return null;
        const [frame] = await chrome.scripting.executeScript({
          target: { tabId: tab.id }, args: [columnId, action], func: (columnId, action) => {
            const host = document.getElementById("mattermost-deck-root");
            const root = host && chrome.dom.openOrClosedShadowRoot(host);
            const pane = root?.querySelector('[data-pane-id="' + columnId + '"]');
            const dialog = root?.querySelector(".deck-lightbox-backdrop");
            if (action === "pdf") {
              const card = pane?.querySelector<HTMLElement>('[data-preview-file="pdf"]');
              card?.focus({ preventScroll: true });
              card?.click();
            } else if (action === "image") {
              const thumb = pane?.querySelector<HTMLElement>("button.deck-file-thumb-wrap");
              thumb?.focus({ preventScroll: true });
              thumb?.click();
            } else if (action === "toggle") dialog?.querySelector<HTMLElement>("[data-deck-preview-toggle]")?.click();
            else if (action === "next") dialog?.querySelectorAll<HTMLButtonElement>(".deck-pdf-nav button")[1]?.click();
            const pdfCard = pane?.querySelector('[data-preview-file="pdf"]');
            const imageThumb = pane?.querySelector("button.deck-file-thumb-wrap");
            const pointOf = (el?: Element | null) => {
              const bounds = el?.getBoundingClientRect();
              return bounds ? { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 } : null;
            };
            const overlayState = (opener?: Element | null) => {
              const button = opener?.parentElement?.querySelector(".deck-attachment-download");
              if (!button) return null;
              const style = getComputedStyle(button);
              return style.opacity === "1" && style.pointerEvents === "auto";
            };
            const pdfBounds = pdfCard?.getBoundingClientRect();
            const listBounds = pdfCard?.closest(".deck-post-files")?.getBoundingClientRect();
            const pdfText = pdfCard?.querySelector(".deck-file-details")?.getBoundingClientRect();
            const pdfOverlay = pdfCard?.nextElementSibling?.getBoundingClientRect();
            const img = dialog?.querySelector<HTMLImageElement>(".deck-pdf-page, .deck-lightbox-img");
            const stage = dialog?.querySelector(".deck-pdf-stage");
            const stageBox = stage?.getBoundingClientRect();
            const pageBox = img?.getBoundingClientRect();
            const nextButton = dialog?.querySelector(".deck-pdf-nav button:last-child");
            const background = (element?: Element | null) => element && getComputedStyle(element).backgroundColor;
            const toggle = dialog?.querySelector("[data-deck-preview-toggle]")?.getBoundingClientRect();
            const togglePoint = toggle ? { x: toggle.x + toggle.width / 2, y: toggle.y + toggle.height / 2 } : null;
            return {
              open: !!dialog, rendered: !!img?.naturalWidth, imageAlt: img?.alt,
              mode: dialog?.getAttribute("data-preview-scope"),
              page: dialog?.querySelector("[data-deck-pdf-page-count]")?.textContent,
              fullTab: dialog?.getBoundingClientRect().width === innerWidth,
              backdrop: background(dialog),
              previewHeaderBackground: background(dialog?.querySelector(".deck-lightbox-toolbar")),
              previewFooterBackground: background(dialog?.querySelector(".deck-lightbox-controls")),
              previewAuthor: dialog?.querySelector(".deck-lightbox-author-name")?.textContent,
              previewAvatar: dialog?.querySelector(".deck-lightbox-author-avatar")?.getAttribute("src"),
              previewAvatarLoaded: !!dialog?.querySelector<HTMLImageElement>(".deck-lightbox-author-avatar")?.naturalWidth,
              postAuthor: pdfCard?.closest("[data-deck-post-id]")?.querySelector(".deck-card-author-label")?.textContent,
              pdfZoomLabel: dialog?.querySelector("[data-deck-pdf-zoom]")?.textContent?.trim(),
              pdfZoomIn: pointOf(dialog?.querySelector(".deck-pdf-zoom button:last-child")),
              pdfZoomOut: pointOf(dialog?.querySelector(".deck-pdf-zoom button:first-child")),
              pdfZoomReset: pointOf(dialog?.querySelector("[data-deck-pdf-zoom]")),
              pdfNext: pointOf(nextButton),
              pdfPrevious: pointOf(dialog?.querySelector(".deck-pdf-nav button:first-child")),
              pdfPageCount: pointOf(dialog?.querySelector("[data-deck-pdf-page-count]")),
              previewClose: pointOf(dialog?.querySelector(".deck-lightbox-btn--close")),
              imageZoomReset: pointOf(dialog?.querySelector(".deck-lightbox-ctrl--scale")),
              tooltip: [...(root?.querySelectorAll<HTMLElement>('.deck-pointer-tooltip[role="tooltip"]') ?? [])]
                .find(node => node.style.visibility === "visible")?.textContent,
              pdfNextUnavailableFocused: nextButton?.getAttribute("aria-disabled") === "true" && nextButton === root?.activeElement,
              previewFooterPoint: pointOf(dialog?.querySelector(".deck-lightbox-filename")),
              imageTop: pageBox?.top ?? 0,
              imageLeft: pageBox?.left ?? 0,
              pdfWidth: pageBox?.width ?? 0,
              rasterWidth: img?.naturalWidth ?? 0,
              pdfScrollableX: !!stage && stage.scrollWidth > stage.clientWidth,
              previewToolbar: Array.from(dialog?.querySelectorAll(".deck-lightbox-toolbar button") ?? [], button => ({
                label: button.getAttribute("aria-label"), width: button.getBoundingClientRect().width,
                icon: button.querySelector("svg")?.getAttribute("viewBox"),
              })),
              footerFilename: dialog?.querySelector(".deck-lightbox-controls .deck-lightbox-filename")?.textContent,
              imageScale: dialog?.querySelector(".deck-lightbox-ctrl--scale")?.textContent?.trim(),
              imageBackgroundPoint: (() => {
                const bounds = dialog?.querySelector(".deck-lightbox-stage")?.getBoundingClientRect();
                return bounds ? { x: bounds.left + 6, y: bounds.top + 6 } : null;
              })(),
              pdfNavBackground: background(dialog?.querySelector(".deck-pdf-nav")),
              pdfPageBackground: background(dialog?.querySelector(".deck-pdf-page")),
              pdfPageOpaque: img && getComputedStyle(img).opacity === "1",
              pageCentered: !!(stageBox && pageBox && pageBox.height < stageBox.height - 24 &&
                Math.abs((stageBox.top + stageBox.bottom) - (pageBox.top + pageBox.bottom)) <= 2),
              tallPageStartsAtTop: !!(stageBox && pageBox && pageBox.height > stageBox.height &&
                Math.abs(pageBox.top - stageBox.top - 12) <= 1),
              pdfStageScrolled: (stage?.scrollTop ?? 0) > 0,
              pdfScrollLeft: stage?.scrollLeft ?? 0,
              pdfScrollTop: stage?.scrollTop ?? 0,
              paperTop: pageBox?.top ?? 0,
              pagePoint: pointOf(img),
              stagePoint: pointOf(stage),
              pdfBackgroundPoint: stageBox ? { x: stageBox.left + stageBox.width / 2, y: stageBox.top + 5 } : null,
              focusOnPdf: root?.activeElement?.getAttribute("data-preview-file") === "pdf",
              postDialogOpen: !!root?.querySelector(".deck-post-open-dialog[open]"), togglePoint,
              pdfOverlay: overlayState(pdfCard),
              imageOverlay: overlayState(imageThumb),
              hasThumbnail: !!imageThumb,
              pdfPoint: (() => {
                const point = pointOf(pdfCard);
                return point && host && document.elementFromPoint(point.x, point.y) === host &&
                  pdfCard?.contains(root?.elementFromPoint(point.x, point.y) ?? null) ? point : null;
              })(),
              pdfIconPoint: pointOf(pdfCard?.nextElementSibling),
              pdfIconBackground: background(pdfCard?.nextElementSibling),
              pdfIconAligned: !!(pdfOverlay && pdfText && Math.abs((pdfOverlay.top + pdfOverlay.bottom) - (pdfText.top + pdfText.bottom)) < 2),
              focusOnImage: !!imageThumb && root?.activeElement === imageThumb,
              focusOnPdfDownload: !!pdfCard && root?.activeElement === pdfCard.nextElementSibling,
              pdfRightGutter: pdfBounds && listBounds ? Math.round(listBounds.right - pdfBounds.right) : null,
              pdfTextClearsOverlay: pdfText && pdfOverlay ? pdfText.right <= pdfOverlay.left : null,
            };
          },
        });
        return frame?.result ?? null;
      }, { url: page.url(), columnId, action });

      // The old fixture can prompt to change its existing manual offline
      // status. Keep it unchanged so the native modal cannot swallow a click.
      const offlinePrompt = page.locator("#confirmModal").filter({ hasText: 'Your Status is Set to "Offline"' });
      const dismissOfflinePrompt = async () => {
        if (!(await offlinePrompt.isVisible())) return false;
        await offlinePrompt.getByLabel("Do not ask me again").check();
        await offlinePrompt.getByRole("button", { name: /keep it as/i }).click();
        await offlinePrompt.waitFor({ state: "hidden" });
        return true;
      };
      await viewer("pdf");
      await expect.poll(() => viewer(), { timeout: 20_000 }).toMatchObject({
        open: true, rendered: true, mode: "deck", page: "1 / 2", fullTab: false,
        backdrop: "rgba(0, 0, 0, 0.84)", previewHeaderBackground: "rgb(20, 22, 27)", previewFooterBackground: "rgb(20, 22, 27)",
        pdfNavBackground: "rgba(0, 0, 0, 0)", pdfPageBackground: "rgb(255, 255, 255)", pdfPageOpaque: true,
        pageCentered: true, footerFilename: "two-page-preview.pdf",
      });
      expect(pdfRequests).toBe(1);
      await dismissOfflinePrompt();
      const firstPdf = await viewer();
      if (!firstPdf?.pagePoint || !firstPdf.pdfBackgroundPoint || !firstPdf.pdfZoomIn ||
          !firstPdf.pdfZoomOut || !firstPdf.pdfZoomReset) throw new Error("Missing PDF preview controls or surrounding space");
      expect(firstPdf.previewAuthor).toBe(firstPdf.postAuthor);
      expect(firstPdf.previewAvatar).toContain("/api/v4/users/" + activeUser.id + "/image");
      await expect.poll(() => viewer()).toMatchObject({ previewAvatarLoaded: true, pdfZoomLabel: "100%" });

      type PreviewControl = "pdfPrevious" | "pdfNext" | "pdfPageCount" | "pdfZoomIn" |
        "pdfZoomOut" | "pdfZoomReset" | "previewClose" | "imageZoomReset";
      const currentPreviewPoint = async (key: PreviewControl) => {
        const point = (await viewer())?.[key];
        if (!point) throw new Error("Missing preview control: " + key);
        return point;
      };
      const expectHoverHint = async (key: PreviewControl, label: string) => {
        await expect(async () => {
          const point = await currentPreviewPoint(key);
          await page.mouse.move(point.x, point.y);
          await expect.poll(async () => (await viewer())?.tooltip, { timeout: 950 }).toBe(label);
        }).toPass({ timeout: 5_000 });
      };
      const clickPreviewControl = async (key: PreviewControl) => {
        const point = await currentPreviewPoint(key);
        await page.mouse.click(point.x, point.y);
      };
      await expectHoverHint("pdfPrevious", "Previous page (PageUp)");
      await expectHoverHint("pdfNext", "Next page (PageDown)");
      await expectHoverHint("pdfPageCount", "First page (Home) / Last page (End)");
      await expectHoverHint("pdfZoomIn", "Zoom in (+ / =)");
      await expectHoverHint("pdfZoomOut", "Zoom out (-)");
      await expectHoverHint("pdfZoomReset", "Fit to screen (0)");
      await expectHoverHint("previewClose", "Close (Esc)");
      await clickPreviewControl("pdfZoomIn");
      if (await dismissOfflinePrompt()) await clickPreviewControl("pdfZoomIn");
      await expect.poll(() => viewer()).toMatchObject({ open: true, pdfZoomLabel: "125%", pdfScrollableX: true });
      await expect.poll(async () => (await viewer())?.rasterWidth ?? 0).toBeGreaterThan(firstPdf.rasterWidth);
      await expect.poll(async () => (await viewer())?.pdfWidth ?? 0).toBeGreaterThan(firstPdf.pdfWidth);
      await clickPreviewControl("pdfZoomReset");
      await expect.poll(() => viewer()).toMatchObject({ pdfZoomLabel: "100%", pageCentered: true, pdfScrollableX: false });
      await page.mouse.move(firstPdf.pagePoint.x, firstPdf.pagePoint.y);
      await page.mouse.wheel(0, -96);
      await expect.poll(() => viewer()).toMatchObject({ pdfZoomLabel: "125%", pdfScrollableX: true });
      const beforePdfPan = (await viewer())?.pdfScrollLeft ?? 0;
      await page.mouse.down();
      await page.mouse.move(firstPdf.pagePoint.x - 32, firstPdf.pagePoint.y, { steps: 6 });
      await page.mouse.up();
      await expect.poll(async () => (await viewer())?.pdfScrollLeft ?? 0).toBeGreaterThan(beforePdfPan);
      await page.mouse.wheel(0, 96);
      await expect.poll(() => viewer()).toMatchObject({ pdfZoomLabel: "100%", pdfScrollableX: false });
      await clickPreviewControl("pdfZoomOut");
      await expect.poll(() => viewer()).toMatchObject({ pdfZoomLabel: "80%", pageCentered: true });
      await expect.poll(async () => (await viewer())?.pdfWidth ?? 0).toBeLessThan(firstPdf.pdfWidth);
      await page.keyboard.press("0");
      await expect.poll(() => viewer()).toMatchObject({ pdfZoomLabel: "100%", pageCentered: true });
      expect(pdfRequests).toBe(1);
      await page.mouse.click(firstPdf.pagePoint.x, firstPdf.pagePoint.y);
      if (await dismissOfflinePrompt()) await page.mouse.click(firstPdf.pagePoint.x, firstPdf.pagePoint.y);
      await expect.poll(() => viewer()).toMatchObject({ open: true, pageCentered: true, postDialogOpen: false });
      await page.mouse.move(firstPdf.pagePoint.x, firstPdf.pagePoint.y);
      await page.mouse.down();
      await page.mouse.move(firstPdf.pdfBackgroundPoint.x, firstPdf.pdfBackgroundPoint.y, { steps: 6 });
      await page.mouse.up();
      await expect.poll(() => viewer()).toMatchObject({ open: true, postDialogOpen: false });
      await expect.poll(async () => (await viewer())?.paperTop ?? 0).toBeLessThan(firstPdf.paperTop - 10);
      await page.keyboard.press("0");
      await expect.poll(() => viewer()).toMatchObject({ pageCentered: true });
      await page.mouse.click(firstPdf.pdfBackgroundPoint.x, firstPdf.pdfBackgroundPoint.y);
      await expect.poll(() => viewer()).toMatchObject({ open: false, focusOnPdf: true, postDialogOpen: false });
      await viewer("pdf");
      await expect.poll(() => viewer(), { timeout: 20_000 }).toMatchObject({ open: true, mode: "deck", pageCentered: true });
      const nextPage = (await viewer())?.pdfNext;
      if (!nextPage) throw new Error("Missing PDF next-page control");
      await page.mouse.click(nextPage.x, nextPage.y);
      await expect.poll(() => viewer(), { timeout: 20_000 }).toMatchObject({
        page: "2 / 2", pdfNextUnavailableFocused: true,
      });
      await page.keyboard.press("Escape");
      await expect.poll(() => viewer()).toMatchObject({ open: false, focusOnPdf: true, postDialogOpen: false });
      await viewer("pdf");
      await expect.poll(() => viewer(), { timeout: 20_000 }).toMatchObject({ open: true, mode: "deck", pageCentered: true });
      await page.keyboard.press("PageDown");
      await expect.poll(() => viewer(), { timeout: 20_000 }).toMatchObject({
        page: "2 / 2", rendered: true, imageAlt: "two-page-preview.pdf 2 / 2", tallPageStartsAtTop: true,
      });
      const stage = (await viewer())?.stagePoint;
      if (!stage) throw new Error("Missing PDF stage");
      await page.mouse.move(stage.x, stage.y);
      await page.mouse.down();
      await page.mouse.move(stage.x, stage.y - 110, { steps: 8 });
      await page.mouse.up();
      await expect.poll(() => viewer()).toMatchObject({ open: true, pdfStageScrolled: true });
      const pdfScrollTop = (await viewer())?.pdfScrollTop ?? 0;
      await page.keyboard.press("ArrowDown");
      await expect.poll(async () => (await viewer())?.pdfScrollTop ?? 0).toBeGreaterThan(pdfScrollTop);
      await page.keyboard.press("PageUp");
      await expect.poll(() => viewer()).toMatchObject({ page: "2 / 2", pdfScrollTop: 0 });
      await page.keyboard.press("PageDown");
      await expect.poll(() => viewer()).toMatchObject({ page: "2 / 2", pdfStageScrolled: true });
      expect(pdfRequests).toBe(3);
      const toggle = (await viewer())?.togglePoint;
      if (!toggle) throw new Error("Missing preview size toggle");
      await page.mouse.click(toggle.x, toggle.y);
      if (await dismissOfflinePrompt()) await page.mouse.click(toggle.x, toggle.y);
      await expect.poll(() => viewer()).toMatchObject({
        mode: "tab", fullTab: true, postDialogOpen: false,
        backdrop: "rgba(0, 0, 0, 0.9)", pdfPageBackground: "rgb(255, 255, 255)", pdfPageOpaque: true,
        previewHeaderBackground: "rgb(20, 22, 27)", previewFooterBackground: "rgb(20, 22, 27)",
      });
      await page.keyboard.press("Escape");
      await expect.poll(() => viewer()).toMatchObject({ open: false, focusOnPdf: true, pdfOverlay: false, postDialogOpen: false, pdfIconAligned: true });
      // Restoring focus to the preview opener must not reveal the download
      // control. It should still be discoverable via Tab and mouse hover.
      await page.keyboard.press("Tab");
      await expect.poll(() => viewer()).toMatchObject({ focusOnPdfDownload: true, pdfOverlay: true });
      await page.keyboard.press("Shift+Tab");
      await expect.poll(() => viewer()).toMatchObject({ focusOnPdf: true, pdfOverlay: false });
      await debugRequest(page, "updateColumn", { id: columnId, patch: { width: 320 } });
      await expect.poll(() => inspectFileCards()).toMatchObject({ width: 320 });
      await expect.poll(() => viewer()).toMatchObject({ pdfRightGutter: 0 });
      // The width update can move the post while the list restores its read
      // anchor. Aim at the current hit-tested card, not an obsolete rectangle.
      await expect(async () => {
        const point = (await viewer())?.pdfPoint;
        expect(point).toBeTruthy();
        await page.mouse.move(point!.x, point!.y);
        expect(await viewer()).toMatchObject({ pdfOverlay: true, pdfRightGutter: 0, pdfTextClearsOverlay: true, pdfIconAligned: true });
      }).toPass({ timeout: 5_000 });
      const cardHover = await viewer();
      if (!cardHover?.pdfIconPoint) throw new Error("Missing attachment download button");
      await page.mouse.move(cardHover.pdfIconPoint.x, cardHover.pdfIconPoint.y);
      await expect.poll(async () => (await viewer())?.pdfIconBackground).not.toBe(cardHover.pdfIconBackground);
      await page.mouse.move(toggle.x, toggle.y);
      await expect.poll(() => viewer()).toMatchObject({ pdfOverlay: false });
      // A click on the empty stage, unlike a click or drag on the paper,
      // closes the preview and restores focus without activating the post.
      await viewer("pdf");
      await expect.poll(() => viewer(), { timeout: 20_000 }).toMatchObject({
        open: true, rendered: true, mode: "tab", pageCentered: true,
      });
      const pdfTab = await viewer();
      const outside = pdfTab?.pdfBackgroundPoint;
      if (!outside || !pdfTab) throw new Error("Missing letterboxed background");
      expect(pdfTab.previewToolbar.map(button => button.width)).toEqual([36, 36, 36, 36]);
      if (!pdfTab.previewFooterPoint) throw new Error("Missing PDF footer");
      await page.mouse.click(pdfTab.previewFooterPoint.x, pdfTab.previewFooterPoint.y);
      await expect.poll(() => viewer()).toMatchObject({ open: true, page: "1 / 2" });
      await page.mouse.move(outside.x, outside.y);
      await page.mouse.down();
      await page.mouse.move(outside.x + 35, outside.y, { steps: 3 });
      await page.mouse.move(outside.x, outside.y, { steps: 3 });
      await page.mouse.up();
      await expect.poll(() => viewer()).toMatchObject({ open: true, page: "1 / 2" });
      await page.mouse.click(outside.x, outside.y);
      await expect.poll(() => viewer()).toMatchObject({ open: false, focusOnPdf: true, pdfOverlay: false, postDialogOpen: false, pdfIconAligned: true });
      await viewer("image");
      await expect.poll(() => viewer(), { timeout: 15_000 }).toMatchObject({
        open: true, rendered: true, mode: "tab", fullTab: true, backdrop: "rgba(0, 0, 0, 0.88)",
        previewHeaderBackground: "rgb(20, 22, 27)", previewFooterBackground: "rgb(20, 22, 27)", previewToolbar: pdfTab.previewToolbar, footerFilename: "test-image.png",
        previewAuthor: pdfTab.previewAuthor, previewAvatar: pdfTab.previewAvatar, previewAvatarLoaded: true,
      });
      const imagePreview = await viewer();
      await expectHoverHint("imageZoomReset", "Fit to screen (0)");
      await expectHoverHint("previewClose", "Close (Esc)");
      if (!imagePreview?.pagePoint || !imagePreview.imageScale) throw new Error("Missing image zoom");
      await page.mouse.move(imagePreview.pagePoint.x, imagePreview.pagePoint.y);
      await page.mouse.wheel(0, -96);
      await expect.poll(async () => (await viewer())?.imageScale).not.toBe(imagePreview.imageScale);
      await page.mouse.wheel(0, 96);
      await expect.poll(async () => (await viewer())?.imageScale).toBe(imagePreview.imageScale);
      await page.keyboard.press("+");
      await expect.poll(async () => (await viewer())?.imageScale).not.toBe(imagePreview.imageScale);
      await page.keyboard.press("0");
      await expect.poll(async () => (await viewer())?.imageScale).toBe(imagePreview.imageScale);
      await page.mouse.move(imagePreview.pagePoint.x, imagePreview.pagePoint.y);
      await page.mouse.down();
      await page.mouse.move(imagePreview.pagePoint.x + 35, imagePreview.pagePoint.y + 24, { steps: 6 });
      await page.mouse.up();
      await expect.poll(() => viewer()).toMatchObject({ open: true, imageScale: imagePreview.imageScale });
      await expect.poll(async () => (await viewer())?.imageLeft ?? 0).toBeGreaterThan(imagePreview.imageLeft + 20);
      await page.keyboard.press("ArrowDown");
      await expect.poll(async () => (await viewer())?.imageTop ?? 0).toBeLessThan(imagePreview.imageTop + 12);
      await page.keyboard.press("0");
      await expect.poll(() => viewer()).toMatchObject({
        open: true, imageScale: imagePreview.imageScale, imageTop: imagePreview.imageTop, imageLeft: imagePreview.imageLeft,
      });
      await page.mouse.click(imagePreview.pagePoint.x, imagePreview.pagePoint.y);
      await expect.poll(async () => (await viewer())?.imageScale).not.toBe(imagePreview.imageScale);
      await page.keyboard.press("0");
      await viewer("toggle");
      await expect.poll(() => viewer()).toMatchObject({ mode: "deck", fullTab: false });
      const imageOutside = (await viewer())?.imageBackgroundPoint;
      if (!imageOutside) throw new Error("Missing image backdrop");
      await page.mouse.move(imageOutside.x, imageOutside.y);
      await page.mouse.down();
      await page.mouse.move(imageOutside.x + 20, imageOutside.y, { steps: 3 });
      await page.mouse.move(imageOutside.x, imageOutside.y, { steps: 3 });
      await page.mouse.up();
      await expect.poll(() => viewer()).toMatchObject({ open: true, imageScale: imagePreview.imageScale });
      await page.mouse.click(imageOutside.x, imageOutside.y);
      await expect.poll(() => viewer()).toMatchObject({ open: false, focusOnImage: true, imageOverlay: false });

      // Appearance changes can close an open image, but must not restore it.
      await viewer("image");
      await expect.poll(() => viewer()).toMatchObject({ open: true, hasThumbnail: true });
      const appearance = await context.newPage();
      await appearance.goto("chrome-extension://" + new URL(sw.url()).host + "/options.html?section=appearance");
      const showImages = appearance.getByTestId("image-previews");
      await expect(showImages).toBeChecked();
      await showImages.uncheck();
      await expect.poll(() => viewer()).toMatchObject({ open: false, hasThumbnail: false });
      await showImages.check();
      await expect.poll(() => viewer()).toMatchObject({ open: false, hasThumbnail: true });
      const activePdfDocument = () => sw.evaluate(async () => {
        const contexts = await chrome.runtime.getContexts({
          contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
          documentUrls: [chrome.runtime.getURL("pdf-renderer.html")],
        });
        return contexts[0]?.documentId ?? null;
      });
      await page.bringToFront();
      await viewer("pdf");
      await expect.poll(() => viewer()).toMatchObject({ open: true, rendered: true, page: "1 / 2" });
      const docBefore = await activePdfDocument();
      expect(docBefore).toBeTruthy();
      const downloadCountBefore = pdfRequests;
      // Chrome can stop an idle MV3 worker even while a long-lived port is
      // open. Force the same lifecycle transition in this isolated browser.
      const cdp = await context.newCDPSession(appearance);
      const workers = new Map<string, { scriptURL: string; runningStatus: string }>();
      cdp.on("ServiceWorker.workerVersionUpdated", ({ versions }) => {
        for (const version of versions) workers.set(version.versionId, version);
      });
      await cdp.send("ServiceWorker.enable");
      const currentVersion = () => [...workers.entries()].find(([, version]) =>
        version.scriptURL === sw.url() && version.runningStatus === "running")?.[0];
      await expect.poll(currentVersion).toBeDefined();
      const versionId = currentVersion()!;
      await cdp.send("ServiceWorker.stopWorker", { versionId });
      await expect.poll(() => workers.get(versionId)?.runningStatus).toBe("stopped");
      await page.keyboard.press("PageDown");
      await expect.poll(() => viewer(), { timeout: 20_000 }).toMatchObject({
        open: true, rendered: true, page: "2 / 2", imageAlt: "two-page-preview.pdf 2 / 2",
      });
      const docAfter = await activePdfDocument();
      expect(docAfter).toBeTruthy();
      expect(docAfter).not.toBe(docBefore);
      expect(pdfRequests).toBe(downloadCountBefore);
      await page.keyboard.press("Escape");
      await expect.poll(() => viewer()).toMatchObject({ open: false });
      await expect.poll(activePdfDocument).toBeNull();
      await cdp.detach();
      await appearance.close();
      await page.bringToFront();

      // A file response may download without committing a tab navigation.
      // Observe the real extension call while still letting Chrome open it.
      await sw.evaluate(() => {
        const original = chrome.tabs.create;
        let opened = "";
        chrome.tabs.create = ((properties: chrome.tabs.CreateProperties) => {
          opened = properties.url ?? "";
          return Reflect.apply(original, chrome.tabs, [properties]);
        }) as typeof chrome.tabs.create;
        Object.defineProperty(globalThis, "__e2eAttachmentOpened", { get: () => opened, configurable: true });
      });
      await inspectFileCards(true);
      await expect.poll(() => sw.evaluate(() => Reflect.get(globalThis, "__e2eAttachmentOpened")))
        .toBe(baseUrl + "/api/v4/files/" + textFileId);
    } finally {
      await context.close();
      await fs.rm(userDataDir, { recursive: true, force: true });
    }
  } finally {
    if (createdPostId) {
      await apiDelete(token, `/posts/${createdPostId}`).catch(() => undefined);
    }
    await apiDelete(token, `/channels/${channel.id}`).catch(() => undefined);
  }
});

test("mixed PDF scans render or explicitly fall back without hiding valid pages", async () => {
  const { team, memberUser } = JSON.parse(await fs.readFile(stateFile, "utf8")) as E2EState;
  const { token } = memberUser;
  const channel = await apiPost<{ id: string }>(token, "/channels", {
    team_id: team.id, name: "e2e-pdf-" + RUN_ID, display_name: "E2E PDF " + RUN_ID, type: "O",
  });
  let postId: string | undefined;
  let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
  try {
    const pdf = mixedPreviewPdf();
    const id = await uploadFile(token, channel.id, "mixed-scans.pdf", pdf);
    postId = (await apiPost<{ id: string }>(token, "/posts", {
      channel_id: channel.id, message: "E2E PDF", file_ids: [id],
    })).id;
    const extension = path.resolve("dist");
    context = await chromium.launchPersistentContext("", {
      channel: "chromium", headless: true, executablePath: process.env.MM_DECK_CHROME_EXECUTABLE,
      args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension],
    });
    await context.grantPermissions(["notifications"], { origin: baseUrl });
    const sw = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    const installed = await waitForInstalledOptions(context, sw);
    await sw.evaluate(({ baseUrl, teamId, channelId }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": baseUrl, "mattermostDeck.language.v1": "en",
      "mattermostDeck.layout.v1": [{ id: "scan", type: "channelWatch", teamId, channelId, width: 350 }],
      "mattermostDeck.preferredRailWidth.v1": 560, "mattermostDeck.drawerOpen.v1": 1,
    }), { baseUrl, teamId: team.id, channelId: channel.id });
    const page = await context.newPage();
    await installed.close();
    let requests = 0;
    page.on("request", request => { if (new URL(request.url()).pathname === "/api/v4/files/" + id) requests++; });
    await login(page, (await apiGet<{ username: string }>(token, "/users/me")).username, memberUser.password);
    const read = () => sw.evaluate(async ({ url, id }) => {
      const tab = (await chrome.tabs.query({})).find(item => item.url === url);
      if (tab?.id === undefined) return null;
      const [frame] = await chrome.scripting.executeScript({
        target: { tabId: tab.id }, args: [id], func: id => {
          const host = document.getElementById("mattermost-deck-root");
          const root = host && chrome.dom.openOrClosedShadowRoot(host);
          const card = root?.querySelector('[data-deck-attachment-id="' + id + '"]');
          const pdf = root?.querySelector(".deck-pdf-viewer");
          const point = (node?: Element | null) => {
            const box = node?.getBoundingClientRect();
            return box && { x: box.left + box.width / 2, y: box.top + box.height / 2 };
          };
          const img = pdf?.querySelector<HTMLImageElement>(".deck-pdf-page");
          // Pixel checks are for this known fixture only, never the production guard.
          let sample: number[] | undefined;
          if (img?.naturalWidth) {
            const canvas = document.createElement("canvas");
            canvas.width = 4; canvas.height = 2;
            const ctx = canvas.getContext("2d")!;
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(img, 0, 0, 4, 2);
            sample = [0, 2].flatMap(x => Array.from(ctx.getImageData(x, 0, 1, 1).data.slice(0, 3)));
          }
          return {
            card: point(card), open: !!pdf, focused: !!card && root?.activeElement === card,
            count: pdf?.querySelector("[data-deck-pdf-page-count]")?.textContent,
            next: point(pdf?.querySelector(".deck-pdf-nav button:last-child")),
            status: pdf?.querySelector(".deck-pdf-status")?.textContent, image: !!img, sample,
            originalControls: pdf?.querySelectorAll(".deck-lightbox-toolbar-actions button").length,
          };
        },
      });
      return frame?.result;
    }, { url: page.url(), id });
    const click = async (key: "card" | "next") => {
      const target = (await read())?.[key];
      if (!target) throw new Error("Missing PDF control " + key);
      await page.mouse.click(target.x, target.y);
    };
    const check = (number: number, sample?: number[]) => expect.poll(read, { timeout: 15_000 }).toMatchObject({
      open: true, count: number + " / " + MIXED_PREVIEW_PAGE_COUNT, originalControls: 4,
      ...(sample ? { image: true, sample } : { image: false, status: /[Oo]pen.*download/ }),
    });
    await expect.poll(async () => (await read())?.card, { timeout: 20_000 }).toBeTruthy();
    expect(requests).toBe(0);
    await click("card");
    await check(1, [0, 0, 255, 0, 0, 255]);
    const scan = [0, 0, 0, 255, 255, 255];
    await click("next"); await check(2, scan);
    await click("next"); await check(3, scan);
    await click("next"); await check(4); // Caption AND omitted image.
    await click("next"); await check(5, [255, 255, 255, 255, 255, 255]); // Intentionally blank.
    await click("next"); await check(6); // Omitted image alone.
    await click("next"); await check(7, [255, 0, 0, 255, 0, 0]);
    await click("next"); await check(8, scan); // Baseline JPEG with black/white halves.
    await click("next"); await check(9, scan); // 7.1 MP still renders, not the size-limit fallback.
    await page.keyboard.press("Home");
    await check(1, [0, 0, 255, 0, 0, 255]);
    for (let n = 0; n < 3; n++) await page.keyboard.press("PageDown");
    await check(4);
    await page.keyboard.press("End");
    await check(9, scan);
    expect(requests).toBe(1);
    await page.keyboard.press("Escape");
    await expect.poll(read).toMatchObject({ open: false, focused: true });
    await expect.poll(() => sw.evaluate(async () => (await chrome.runtime.getContexts({
      contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
    })).length)).toBe(0);
  } finally {
    await context?.close();
    if (postId) await apiDelete(token, "/posts/" + postId);
    await apiDelete(token, "/channels/" + channel.id);
  }
});

test("maximum PDF zoom retains fine detail inside a narrow CropBox", async ({}, testInfo) => {
  const { team, memberUser } = JSON.parse(await fs.readFile(stateFile, "utf8")) as E2EState;
  const { token } = memberUser;
  const name = "e2e-fine-scan-" + RUN_ID;
  const channel = await apiPost<{ id: string }>(token, "/channels", {
    team_id: team.id, name, display_name: "E2E Cropped Scan " + RUN_ID, type: "O",
  });
  let postId: string | undefined;
  let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
  try {
    const id = await uploadFile(token, channel.id, "fine-cropped-scan.pdf", croppedFineScanPdf());
    postId = (await apiPost<{ id: string }>(token, "/posts", {
      channel_id: channel.id, message: "E2E Cropped Scan", file_ids: [id],
    })).id;
    const extension = path.resolve(process.env.DECK_PDF_TEST_BUILD ?? "dist");
    context = await chromium.launchPersistentContext("", {
      channel: "chromium", headless: true, executablePath: process.env.MM_DECK_CHROME_EXECUTABLE,
      viewport: { width: 1600, height: 900 },
      args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension],
    });
    await context.grantPermissions(["notifications"], { origin: baseUrl });
    const sw = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    const installed = await waitForInstalledOptions(context, sw);
    await context.addCookies([
      { name: "MMAUTHTOKEN", value: token, url: baseUrl, httpOnly: true },
      { name: "MMUSERID", value: memberUser.id, url: baseUrl },
    ]);
    await sw.evaluate(({ baseUrl, teamId, channelId }) => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": baseUrl, "mattermostDeck.language.v1": "en",
      "mattermostDeck.layout.v1": [{ id: "crop", type: "channelWatch", teamId, channelId, width: 350 }],
      "mattermostDeck.preferredRailWidth.v1": 560, "mattermostDeck.drawerOpen.v1": 1,
    }), { baseUrl, teamId: team.id, channelId: channel.id });
    const page = await context.newPage();
    await installed.close();
    let requests = 0;
    page.on("request", request => { if (new URL(request.url()).pathname === "/api/v4/files/" + id) requests++; });
    await page.goto(new URL(`${team.name}/channels/${name}`, baseUrl + "/").href);
    const offline = page.locator("#confirmModal").filter({ hasText: 'Your Status is Set to "Offline"' });
    if (await offline.isVisible()) await offline.getByRole("button", { name: /keep it as/i }).click();
    const read = () => sw.evaluate(async ({ url, id }) => {
      const tab = (await chrome.tabs.query({})).find(item => item.url === url);
      if (tab?.id === undefined) return null;
      const [frame] = await chrome.scripting.executeScript({
        target: { tabId: tab.id }, args: [id], func: id => {
          const host = document.getElementById("mattermost-deck-root");
          const root = host && chrome.dom.openOrClosedShadowRoot(host);
          const pdf = root?.querySelector(".deck-pdf-viewer");
          const img = pdf?.querySelector<HTMLImageElement>(".deck-pdf-page");
          const card = root?.querySelector(`[data-deck-attachment-id="${id}"]`);
          const box = card?.getBoundingClientRect();
          let stripeCenters: number[] | undefined;
          if (img?.naturalWidth === 1560 && img.naturalHeight === 1560) {
            const canvas = document.createElement("canvas");
            canvas.width = 1560;
            canvas.height = 1;
            const ctx = canvas.getContext("2d")!;
            ctx.drawImage(img, 0, 780, 1560, 1, 0, 0, 1560, 1);
            const rgba = ctx.getImageData(0, 0, 1560, 1).data;
            stripeCenters = Array.from({ length: 64 }, (_, line) => rgba[((line + 32) * 6 + 3) * 4]);
          }
          return { width: img?.naturalWidth, height: img?.naturalHeight, stripeCenters,
            zoom: pdf?.querySelector("[data-deck-pdf-zoom]")?.textContent,
            point: (() => {
              if (!box || box.width <= 0 || box.height <= 0) return undefined;
              const point = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
              return document.elementFromPoint(point.x, point.y) === host &&
                card?.contains(root?.elementFromPoint(point.x, point.y) ?? null) ? point : undefined;
            })(),
          };
        },
      });
      return frame?.result;
    }, { url: page.url(), id });
    // The host's offline modal and the virtual post layout can settle
    // after navigation. Click only a currently reachable PDF card.
    let point: { x: number; y: number } | undefined;
    await expect.poll(async () => {
      if (await offline.isVisible()) await offline.getByRole("button", { name: /keep it as/i }).click();
      point = (await read())?.point;
      if (!point) return false;
      const settled = (await read())?.point;
      return settled?.x === point.x && settled?.y === point.y;
    }, { timeout: 20_000 }).toBe(true);
    expect(requests).toBe(0);
    await page.mouse.click(point!.x, point!.y);
    await expect.poll(async () => (await read())?.width ?? 0, { timeout: 20_000 }).toBeGreaterThan(0);
    for (let i = 0; i < 5; i++) await page.keyboard.press("Equal");
    await expect.poll(read, { timeout: 20_000 }).toMatchObject({ zoom: "300%", width: 1560, height: 1560 });
    const { stripeCenters } = (await read())!;
    expect(stripeCenters).toHaveLength(64);
    const correctLines = stripeCenters!.filter((value, line) => line % 2 === 0 ? value < 48 : value > 207).length;
    await testInfo.attach("crop-detail", {
      body: JSON.stringify({ version: await sw.evaluate(() => chrome.runtime.getManifest().version), correctLines, stripeCenters }),
      contentType: "application/json",
    });
    // Permit a bit of raster variability but reject low-contrast or aliased
    // lines that would hide thin engineering marks/small text in the crop.
    expect(correctLines, "dark and light source lines at 300%").toBeGreaterThanOrEqual(60);
    expect(requests).toBe(1);
  } finally {
    await context?.close();
    if (postId) await apiDelete(token, "/posts/" + postId);
    await apiDelete(token, "/channels/" + channel.id);
  }
});
