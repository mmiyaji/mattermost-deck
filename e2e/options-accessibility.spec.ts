import { chromium, expect, test, type BrowserContext, type Page, type Worker } from "@playwright/test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";
import { appendTraceEntries } from "./trace-storage";

type OptionsFixture = {
  context: BrowserContext;
  page: Page;
  worker: Worker;
  userDataDir: string;
};

async function openOptions(): Promise<OptionsFixture> {
  const extensionPath = path.resolve("./dist");
  const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "mattermost-deck-options-a11y-"));
  const context = await chromium.launchPersistentContext(userDataDir, {
    channel: "chromium",
    headless: true,
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
    ],
  });
  const serviceWorker = context.serviceWorkers()[0]
    ?? await context.waitForEvent("serviceworker", { timeout: 15_000 });
  const extensionId = new URL(serviceWorker.url()).host;
  const page = await waitForInstalledOptions(context, serviceWorker);
  await serviceWorker.evaluate(async () => {
    await chrome.storage.local.set({
      "mattermostDeck.language.v1": "en",
    });
  });
  await appendTraceEntries(context,serviceWorker,[
        {
          id:"a11y-seeded-api-request",
          timestamp: Date.now(),
          source: "api",
          level: "info",
          event: "request.complete",
          payload: {
            method: "GET",
            path: "/users/me/teams",
            fullPath: "/api/v4/users/me/teams",
            purpose: "Joined teams",
            status: 200,
            durationMs: 42,
            queueWaitMs: 3,
            failed: false,
          },
        },
      ]);

  await page.addInitScript(() => {
    (window as typeof window & { __optionsInvalidBeforeLoaded?: boolean }).__optionsInvalidBeforeLoaded = false;
    const observer = new MutationObserver(() => {
      const app = document.querySelector(".options-app");
      const invalidInput = document.querySelector('[aria-invalid="true"]');
      if (app?.getAttribute("data-loaded") !== "true" && invalidInput) {
        (window as typeof window & { __optionsInvalidBeforeLoaded?: boolean }).__optionsInvalidBeforeLoaded = true;
      }
    });
    observer.observe(document, { childList: true, subtree: true, attributes: true });
  });
  await page.goto(`chrome-extension://${extensionId}/options.html`, {
    waitUntil: "domcontentloaded",
  });
  await expect(page.locator(".options-app")).toHaveAttribute("data-loaded", "true", {
    timeout: 10_000,
  });
  return { context, page, worker:serviceWorker, userDataDir };
}

async function closeOptions(fixture: OptionsFixture): Promise<void> {
  await fixture.context.close();
  await fs.rm(fixture.userDataDir, { recursive: true, force: true });
}

async function seedProfiles(page: Page) {
  await page.evaluate(async () => {
    const origin = "https://mattermost.example.test";
    const profiles = ["alpha", "beta"].map((id) => ({ id, name: id, origin, createdAt: 1, updatedAt: 1 }));
    await chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": origin,
      "mattermostDeck.profiles.v1": { version: 1, profiles, activeProfileIdByOrigin: { [origin]: "alpha" }, lastActiveProfileId: "alpha" },
      ...Object.fromEntries(profiles.flatMap(({ id }) => [
        [`mattermostDeck.serverUrl.v1.profile.${id}`, origin],
        [`mattermostDeck.language.v1.profile.${id}`, "en"],
        [`mattermostDeck.theme.v1.profile.${id}`, "light"],
        [`mattermostDeck.fontScalePercent.v1.profile.${id}`, "100"],
      ])),
    });
  });
  await page.reload();
  await expect(page.locator(".options-app")).toHaveAttribute("data-loaded", "true");
  await expect(page.locator(".options-editing-target")).toContainText("alpha");
}

async function editFont(page: Page, value: string) {
  await page.getByTestId("options-nav-appearance").click();
  await page.getByRole("spinbutton", { name: /^Font Size/ }).fill(value);
}

async function editTeam(page: Page, value: string) {
  await page.getByTestId("options-nav-conn").click();
  await page.getByRole("textbox", { name: "Team (optional)", exact: true }).fill(value);
}

async function chooseProfile(page: Page, name: string) {
  await page.getByTestId("options-nav-profiles").click();
  await page.locator('[aria-labelledby="current-profile-label"][role="combobox"]').click();
  await page.getByRole("option", { name, exact: true }).click();
}

test("appearance saves without committing connection drafts and previews sizes and colors", async () => {
  const fixture = await openOptions();
  const { page } = fixture;
  try {
    await seedProfiles(page);
    await expect(page.getByTestId("options-save")).toBeDisabled();
    await editFont(page, "120");
    await expect(page.locator("#options-save-status")).toContainText("Preview only");
    await expect(page.getByTestId("appearance-preview-deck")).toHaveCSS("font-size", "16.8px");
    const widths = page.getByTestId("appearance-width-details");
    await expect(widths).not.toHaveAttribute("open", "");
    await widths.locator("summary").click();
    await page.getByTestId("appearance-preview-actual-size").check();
    await page.getByRole("spinbutton", { name: /^Whole Deck width/ }).fill("900");
    await page.getByRole("spinbutton", { name: /^Individual pane width/ }).fill("400");
    await expect(page.getByTestId("appearance-preview-deck")).toHaveCSS("width", "900px");
    await expect(page.getByTestId("appearance-preview-pane").first()).toHaveCSS("width", "400px");
    for (const width of ["200", "800"]) {
      await page.getByRole("spinbutton", { name: /^Individual pane width/ }).fill(width);
      await expect(page.getByTestId("appearance-preview-pane").first()).toHaveCSS("width", `${width}px`);
    }
    await page.locator('[aria-labelledby="theme-label"]').click();
    await page.getByRole("option", { name: "Dark", exact: true }).click();
    await expect(page.getByTestId("appearance-preview-deck")).toHaveAttribute("data-theme", "dark");
    await page.locator('.options-color-grid input[type="color"]').first().fill("#123456");
    await page.locator(".options-subsection").filter({ has: page.locator(".options-color-grid") }).getByRole("switch").check();
    await expect(page.getByTestId("appearance-preview-type-icon").first()).toHaveCSS("color", "rgb(18, 52, 86)");
    await page.locator('.options-color-grid input[type="color"]').nth(2).fill("#654321");
    await expect(page.getByTestId("appearance-preview-pane").first()).toContainText("DM");
    await expect(page.getByTestId("appearance-preview-type-icon").first()).toHaveCSS("color", "rgb(101, 67, 33)");
    await page.getByTestId("options-nav-conn").click();
    await page.getByRole("textbox", { name: "Team (optional)", exact: true }).fill("design");
    await page.getByRole("button", { name: "Discard changes", exact: true }).click();
    await expect(page.getByRole("textbox", { name: "Team (optional)", exact: true })).toHaveValue("");
    await expect(page.getByTestId("options-save")).toBeDisabled();
    await page.getByTestId("options-nav-appearance").click();
    await expect(page.getByRole("spinbutton", { name: /^Font Size/ })).toHaveValue("120");
    await expect(page.locator('[aria-labelledby="theme-label"]')).toHaveText("Dark");
    await page.getByTestId("appearance-preview-actual-size").check();
    await expect(page.getByTestId("appearance-preview-deck")).toHaveCSS("width", "900px");
    await expect(page.getByTestId("appearance-preview-pane").first()).toHaveCSS("width", "800px");
    await expect(page.locator('.options-color-grid input[type="color"]').first()).toHaveValue("#123456");
    await page.setViewportSize({ width: 390, height: 844 });
    const bounds = await page.locator(".options-preview-scroll").boundingBox();
    expect(bounds).not.toBeNull();
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(390);
    const saveBounds = await page.getByTestId("options-save-footer").boundingBox();
    expect(saveBounds!.x + saveBounds!.width).toBeLessThanOrEqual(390);
  } finally { await closeOptions(fixture); }
});

test("each clickable default resets only its own appearance setting and autosaves it", async () => {
  const f = await openOptions();
  const { page } = f;
  try {
    await seedProfiles(page);
    await editTeam(page, "keep-this-draft");
    await page.getByTestId("options-nav-appearance").click();
    const footer = page.getByTestId("options-save-footer");
    const reset = (id: string) => page.locator("button.options-default-value").filter({ has: page.locator("#" + id + "-default") });
    await expect(reset("theme")).toBeEnabled();
    await reset("theme").click();
    await expect(page.locator('button[aria-labelledby="theme-label"]')).toHaveText("Mattermost (auto)");
    await expect(reset("theme")).toBeDisabled();
    await expect(page.getByTestId("appearance-font-size")).toHaveValue("100");
    await expect(footer).toHaveAttribute("data-state", "saved");

    await reset("appearance-font-size").focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("spinbutton", { name: /^Font Size/ })).toHaveValue("95");
    const reactions = page.getByTestId("post-reactions");
    await reactions.uncheck();
    await reset("post-reactions").click();
    await expect(reactions).toBeChecked();
    await expect(reset("post-reactions")).toBeDisabled();

    const gap = page.getByTestId("pane-gap");
    await gap.press("Home");
    await expect(gap).toHaveValue("2");
    await gap.press("End");
    await expect(gap).toHaveValue("15");
    await expect(page.getByTestId("appearance-preview-deck")).toHaveCSS("padding", "15px");
    await reset("pane-gap").click();
    await expect(gap).toHaveValue("6");
    await expect(page.getByTestId("appearance-preview-deck")).toHaveCSS("padding", "6px");
    await expect(footer).toHaveAttribute("data-state", "saved");

    await page.getByTestId("appearance-post-details").locator("summary").click();
    const clock = page.locator('button[aria-labelledby="clock-display-label"]');
    await clock.click();
    await page.getByRole("option", { name: "24-hour (16:00)", exact: true }).click();
    await reset("clock-display").click();
    await expect(clock).toHaveText("Follow Mattermost");

    await page.getByTestId("options-nav-conn").click();
    await expect(page.getByRole("textbox", { name: "Team (optional)", exact: true })).toHaveValue("keep-this-draft");
    await page.getByRole("button", { name: "Discard changes", exact: true }).click();
    await page.reload();
    await page.getByTestId("options-nav-appearance").click();
    await expect(page.locator('button[aria-labelledby="theme-label"]')).toHaveText("Mattermost (auto)");
    await expect(page.getByTestId("appearance-font-size")).toHaveValue("95");
    await expect(gap).toHaveValue("6");
    await expect(reactions).toBeChecked();
  } finally { await closeOptions(f); }
});

test("appearance autosaves scoped values, previews the slider until release, and supports Undo", async () => {
  const fixture = await openOptions();
  const { page, worker } = fixture;
  try {
    await seedProfiles(page);
    const read = () => worker.evaluate(async () => {
      const s = await chrome.storage.local.get(null);
      return {
        server: s["mattermostDeck.serverUrl.v1"],
        team: s["mattermostDeck.teamSlug.v1.profile.alpha"] ?? null,
        gap: s["mattermostDeck.paneGap.v1.profile.alpha"] ?? null,
        otherGap: s["mattermostDeck.paneGap.v1.profile.beta"] ?? null,
        image: s["mattermostDeck.showImagePreviews.v1.profile.alpha"] ?? null,
        reactions: s["mattermostDeck.showPostReactions.v1.profile.alpha"] ?? null,
      };
    });
    await page.getByRole("textbox", { name: "Team (optional)", exact: true }).fill("connection-draft");
    await page.getByTestId("options-nav-appearance").click();
    const footer = page.getByTestId("options-save-footer");
    const preview = page.getByTestId("appearance-preview-deck");
    const view = page.getByTestId("appearance-preview-viewport");
    const gap = page.getByTestId("pane-gap");
    const media = page.getByTestId("image-previews");
    const undo = page.getByTestId("appearance-undo");
    await expect(page.getByTestId("options-save")).toHaveCount(0);
    await expect(footer).toContainText("Appearance changes save automatically");
    await expect(gap).toHaveAccessibleDescription(/Default: 6px/);
    await expect(page.getByTestId("appearance-font-size")).toHaveAccessibleDescription(/Default: 95%/);
    await expect(page.getByTestId("appearance-rail-width")).toBeHidden();
    await expect(view).toHaveAttribute("data-actual-size", "false");
    await expect.poll(() => view.evaluate(node => node.scrollWidth - node.clientWidth)).toBe(0);
    await expect(page.getByTestId("appearance-preview-thumbnail")).toHaveCount(2);
    await expect(page.getByTestId("appearance-preview-thumbnail").first()).toHaveJSProperty("complete", true);

    const before = await read();
    await gap.scrollIntoViewIfNeeded();
    const rect = (await gap.boundingBox())!;
    const y = rect.y + rect.height / 2;
    await page.mouse.move(rect.x + rect.width * .29, y);
    await page.mouse.down();
    await page.mouse.move(rect.x + rect.width * .88, y, { steps: 16 });
    await expect(gap).not.toHaveValue("6");
    const changed = await gap.inputValue();
    await expect(preview).toHaveCSS("gap", changed + "px");
    await expect(footer).toHaveAttribute("data-state", "preview");
    await expect(page.getByText("Unsaved preview", { exact: true })).toBeVisible();
    // Even a pause while holding the thumb must not write intermediate widths.
    await page.waitForTimeout(320);
    expect(await read()).toEqual(before);
    await page.mouse.up();
    await expect(footer).toHaveAttribute("data-state", "saved");
    expect(await read()).toEqual({ ...before, gap: changed });
    await undo.click();
    await expect(gap).toHaveValue("6");
    await expect.poll(read).toEqual({ ...before, gap: "6" });
    await expect(undo).toHaveCount(0);
    await gap.press("ArrowRight");
    await expect.poll(read).toEqual({ ...before, gap: "7" });

    await page.getByTestId("post-reactions").uncheck();
    await media.uncheck();
    await expect(page.getByTestId("appearance-preview-reactions")).toHaveCount(0);
    await expect(page.getByTestId("appearance-preview-thumbnail")).toHaveCount(0);
    await expect(page.getByTestId("appearance-preview-file")).toHaveCount(2);
    await expect.poll(read).toEqual({ ...before, gap: "7", image: "false", reactions: "false" });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(undo).toBeInViewport();
    await page.getByRole("button", { name: "Collapse", exact: true }).click();
    await expect(view).toBeHidden();
    await expect(undo).toBeInViewport();
    await page.getByRole("button", { name: "Show", exact: true }).click();
    await expect(view).toBeVisible();
    await page.getByTestId("options-nav-conn").click();
    await expect(page.getByRole("textbox", { name: "Team (optional)", exact: true })).toHaveValue("connection-draft");
    await expect(page.getByTestId("options-save")).toBeEnabled();
    await page.getByRole("button", { name: "Discard changes", exact: true }).click();
    await page.reload();
    await page.getByTestId("options-nav-appearance").click();
    await expect(gap).toHaveValue("7");
    await expect(media).not.toBeChecked();
  } finally { await closeOptions(fixture); }
});

test("appearance save errors can be retried without asking for a host permission", async () => {
  const f = await openOptions();
  const { page } = f;
  try {
    await seedProfiles(page);
    await page.evaluate(() => {
      const saved = chrome.storage.local.set.bind(chrome.storage.local);
      chrome.storage.local.set = (async (values: Record<string, unknown>) => {
        if (Object.keys(values).some(key => key.startsWith("mattermostDeck.showPostReactions.v1"))) {
          chrome.storage.local.set = saved;
          throw new Error("test write rejection");
        }
        return saved(values);
      }) as typeof chrome.storage.local.set;
      chrome.permissions.request = async () => { throw new Error("appearance must not ask for permissions"); };
    });
    await page.getByTestId("options-nav-appearance").click();
    const reactions = page.getByTestId("post-reactions");
    await reactions.uncheck();
    await expect(page.locator("#options-save-status")).toHaveAttribute("role", "alert");
    await expect(page.locator("#options-save-status")).toHaveText(/Couldn't save/);
    expect(await page.evaluate(async () => (await chrome.storage.local.get("mattermostDeck.showPostReactions.v1.profile.alpha"))["mattermostDeck.showPostReactions.v1.profile.alpha"] ?? null)).toBeNull();
    await page.getByRole("button", { name: "Retry", exact: true }).click();
    await expect(page.getByTestId("options-save-footer")).toHaveAttribute("data-state", "saved");
    await expect(reactions).not.toBeChecked();
    expect(await page.evaluate(async () => (await chrome.storage.local.get("mattermostDeck.showPostReactions.v1.profile.alpha"))["mattermostDeck.showPostReactions.v1.profile.alpha"])).toBe("false");
  } finally { await closeOptions(f); }
});

test("saved appearance controls cannot be edited before local settings finish loading", async () => {
  const fixture = await openOptions();
  const { page } = fixture;
  try {
    await seedProfiles(page);
    await page.addInitScript(() => {
      if (location.protocol !== "chrome-extension:" || !chrome.storage?.local) return;
      const area = chrome.storage.local;
      const realGet = area.get.bind(area);
      const ready = new Promise<void>((resolve) => window.addEventListener("deck-test-release-settings", () => resolve(), { once: true }));
      area.get = ((...args: unknown[]) => ready.then(() => Reflect.apply(realGet, area, args))) as typeof area.get;
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    const app = page.locator(".options-app");
    await expect(app).toHaveAttribute("data-loaded", "false");
    await page.getByTestId("options-nav-appearance").click();
    const toggle = page.getByTestId("auto-adjust-thread-layout");
    await expect(toggle).toBeAttached();
    const canEdit = await toggle.evaluate((element) => !element.closest("[inert]"));
    await page.evaluate(() => window.dispatchEvent(new Event("deck-test-release-settings")));
    expect(canEdit).toBe(false);
    await expect(app).toHaveAttribute("data-loaded", "true");
    await page.getByTestId("appearance-width-details").locator("summary").click();
    await expect(toggle).toBeChecked();
    await toggle.uncheck();
    await expect(page.getByTestId("options-save-footer")).toHaveAttribute("data-state", "saved");
  } finally { await closeOptions(fixture); }
});

test("normal save establishes a new undo baseline and prevents edits during an in-flight save", async () => {
  const fixture = await openOptions();
  const { page } = fixture;
  try {
    await seedProfiles(page);
    await editTeam(page, "saved-team");
    await page.evaluate(() => {
      chrome.permissions.request = () => new Promise<boolean>((resolve) => {
        (window as typeof window & { finishSettingsSave?: () => void }).finishSettingsSave = () => resolve(true);
      });
    });
    await page.getByTestId("options-save").click();
    await expect(page.getByTestId("options-save")).toBeDisabled();
    await expect(page.locator(".options-panel-scroll")).toHaveAttribute("inert", "");
    await page.evaluate(() => (window as typeof window & { finishSettingsSave?: () => void }).finishSettingsSave?.());
    await expect(page.locator("#options-save-status")).toHaveAttribute("data-status-code", "saved");
    await expect(page.getByTestId("options-save")).toBeDisabled();
    await editTeam(page, "other-draft");
    await page.getByRole("button", { name: "Discard changes", exact: true }).click();
    await expect(page.getByRole("textbox", { name: "Team (optional)", exact: true })).toHaveValue("saved-team");
    await expect(page.getByTestId("options-save")).toBeDisabled();
    await page.reload();
    await page.getByTestId("options-nav-conn").click();
    await expect(page.getByRole("textbox", { name: "Team (optional)", exact: true })).toHaveValue("saved-team");
  } finally { await closeOptions(fixture); }
});

test("profile switch cancel and discard keep the correct draft and saved profile", async () => {
  const fixture = await openOptions();
  const { page } = fixture;
  try {
    await seedProfiles(page);
    await editTeam(page, "source-draft");
    await chooseProfile(page, "beta");
    const dialog = page.getByRole("dialog", { name: "Save changes before switching?" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Cancel", exact: true })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();
    await expect(page.locator('[aria-labelledby="current-profile-label"]')).toBeFocused();
    await expect(page.locator(".options-editing-target")).toContainText("alpha");
    await page.getByTestId("options-nav-conn").click();
    await expect(page.getByRole("textbox", { name: "Team (optional)", exact: true })).toHaveValue("source-draft");
    await chooseProfile(page, "beta");
    await dialog.getByRole("button", { name: "Discard and switch", exact: true }).click();
    await expect(dialog).not.toBeVisible();
    await expect(page.locator(".options-editing-target")).toContainText("beta");
    await expect(page.getByTestId("options-save")).toBeDisabled();
    await chooseProfile(page, "alpha");
    await expect(dialog).not.toBeVisible();
    await page.getByTestId("options-nav-conn").click();
    await expect(page.getByRole("textbox", { name: "Team (optional)", exact: true })).toHaveValue("");
  } finally { await closeOptions(fixture); }
});

test("save and switch does not switch on permission or storage failure, and persists only the source draft", async () => {
  const fixture = await openOptions();
  const { page } = fixture;
  try {
    await seedProfiles(page);
    await editTeam(page, "saved-source");
    await chooseProfile(page, "beta");
    const dialog = page.getByRole("dialog", { name: "Save changes before switching?" });
    await page.evaluate(() => { chrome.permissions.request = async () => false; });
    await dialog.getByRole("button", { name: "Save and switch", exact: true }).click();
    await expect(dialog.getByRole("alert")).toBeVisible();
    await expect(page.locator(".options-editing-target")).toContainText("alpha");
    await page.evaluate(() => {
      chrome.permissions.request = async () => true;
      const original = chrome.storage.session.remove.bind(chrome.storage.session);
      chrome.storage.session.remove = async () => {
        chrome.storage.session.remove = original;
        throw new Error("simulated write failure");
      };
    });
    await dialog.getByRole("button", { name: "Save and switch", exact: true }).click();
    await expect(dialog.getByRole("alert")).toContainText("Unable to save settings");
    await expect(page.locator(".options-editing-target")).toContainText("alpha");
    await dialog.getByRole("button", { name: "Save and switch", exact: true }).click();
    await expect(dialog).not.toBeVisible();
    await expect(page.locator(".options-editing-target")).toContainText("beta");
    await page.getByTestId("options-nav-conn").click();
    await expect(page.getByRole("textbox", { name: "Team (optional)", exact: true })).toHaveValue("");
    await chooseProfile(page, "alpha");
    await page.getByTestId("options-nav-conn").click();
    await expect(page.getByRole("textbox", { name: "Team (optional)", exact: true })).toHaveValue("saved-source");
    await expect(page.getByTestId("options-save")).toBeDisabled();
    await page.reload();
    await page.getByTestId("options-nav-conn").click();
    await expect(page.getByRole("textbox", { name: "Team (optional)", exact: true })).toHaveValue("saved-source");
  } finally { await closeOptions(fixture); }
});

test("update method shows saved state, hides optional token settings, and target stays visible on narrow screens", async () => {
  const fixture = await openOptions();
  const { page } = fixture;
  try {
    await seedProfiles(page);
    await page.getByTestId("options-nav-realtime").click();
    await expect(page.getByRole("heading", { name: "Update method", exact: true })).toBeVisible();
    await expect(page.locator(".options-method-status")).toContainText("45s");
    await expect(page.locator('[aria-labelledby="pat-label"]')).not.toBeVisible();
    await page.locator(".options-realtime-details summary").press("Enter");
    await page.locator('[aria-labelledby="pat-label"]').fill("local-test-token");
    await expect(page.locator(".options-method-status")).toContainText("45s");
    await page.getByRole("button", { name: "Discard changes", exact: true }).click();
    await expect(page.locator('[aria-labelledby="pat-label"]')).toHaveValue("");
    await expect(page.getByTestId("options-save")).toBeDisabled();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator(".options-editing-target")).toBeInViewport();
    await expect(page.getByRole("button", { name: "Save", exact: true })).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally { await closeOptions(fixture); }
});

test("settings controls expose stable labels, errors, and combobox semantics", async ({}, testInfo) => {
  const fixture = await openOptions();
  const { page } = fixture;

  try {
    expect(await page.evaluate(
      () => (window as typeof window & { __optionsInvalidBeforeLoaded?: boolean }).__optionsInvalidBeforeLoaded,
    )).toBe(false);
    await expect(page.locator("label label")).toHaveCount(0);

    await page.getByTestId("options-nav-appearance").click();
    const themeCombobox = page.locator('[aria-labelledby="theme-label"][role="combobox"]');
    await expect(themeCombobox).toHaveAttribute("aria-expanded", "false");
    await themeCombobox.click();

    const listbox = page.getByRole("listbox");
    const searchbox = page.getByRole("searchbox");
    await expect(listbox).toBeVisible();
    await expect(searchbox).toBeFocused();
    await expect(listbox.getByRole("option", { selected: true })).toHaveCount(1);

    await searchbox.press("ArrowDown");
    const activeDescendant = await searchbox.getAttribute("aria-activedescendant");
    expect(activeDescendant).toBeTruthy();
    await expect(page.locator(`#${activeDescendant}`)).toHaveAttribute("role", "option");
    await searchbox.press("Escape");
    await expect(themeCombobox).toBeFocused();
    await expect(themeCombobox).toHaveAttribute("aria-expanded", "false");
    await themeCombobox.click();
    const reopenedSearchbox = page.getByRole("searchbox");
    await reopenedSearchbox.press("ArrowDown");
    await reopenedSearchbox.press("Enter");
    await expect(themeCombobox).toBeFocused();
    await expect(themeCombobox).toHaveAttribute("aria-expanded", "false");

    await page.getByTestId("options-nav-conn").click();
    const serverUrl = page.locator("#mattermost-server-url");
    await expect(page.getByTestId("options-required-note")).toContainText("indicates a required field");
    await expect(page.getByTestId("server-url-required-marker")).toHaveText("*");
    await expect(page.getByTestId("server-url-required-marker")).toHaveAttribute("aria-hidden", "true");
    await expect(serverUrl).toHaveAttribute("aria-required", "true");
    await expect(serverUrl).toHaveAttribute("required", "");
    await expect(page.locator('[aria-labelledby="mattermost-team-label"]')).not.toHaveAttribute("aria-required", "true");
    for (const theme of ["light", "dark"] as const) {
      await page.getByTestId(`settings-theme-${theme}`).click();
      await expect(page.locator("body")).toHaveAttribute("data-theme", theme);
      await expect(page.getByTestId("server-url-required-marker")).toHaveCSS("color", theme === "light" ? "rgb(179, 58, 53)" : "rgb(255, 181, 175)");
      await page.screenshot({ path: testInfo.outputPath(`required-fields-${theme}.png`), animations: "disabled" });
    }
    await serverUrl.fill("not-a-mattermost-url");
    await page.getByTestId("options-save").click();
    await expect(page.locator("#options-save-status")).toHaveAttribute("role", "alert");
    await expect(serverUrl).toHaveAttribute("aria-invalid", "true");
    const errorId = await serverUrl.getAttribute("aria-describedby");
    expect(errorId).toBe("mattermost-server-url-error");
    await expect(page.locator(`#${errorId}`)).toContainText("HTTPS");

    const permissionRequestPatched = await page.evaluate(() => {
      const replacement = async () => {
        throw new Error("simulated permission API failure");
      };
      try {
        chrome.permissions.request = replacement;
        return chrome.permissions.request === replacement;
      } catch {
        return false;
      }
    });
    expect(permissionRequestPatched).toBe(true);
    await serverUrl.fill("https://mattermost.example.test");
    await page.getByTestId("options-save").click();
    await expect(page.locator("#options-save-status")).toContainText("Unable to save settings");
    await expect(page.locator("#options-save-status")).toHaveAttribute("role", "alert");
  } finally {
    await closeOptions(fixture);
  }
});

test("performance tables retain their meaning and important links at narrow widths", async () => {
  const fixture = await openOptions();
  const { page } = fixture;

  try {
    await page.getByTestId("options-nav-performance").click();
    const endpointTable = page.locator(".options-table").first();
    await expect(endpointTable).toBeVisible();
    await expect(endpointTable.locator("tbody tr").first().locator("td").nth(0)).toHaveText("Joined teams");
    await expect(endpointTable.locator("tbody tr").first().locator("td").nth(1)).toContainText("/users/me/teams");
    await expect(endpointTable.locator('th[aria-sort="descending"]')).toContainText("Requests");

    const purposeHeader = endpointTable.getByRole("button", { name: "Purpose" });
    await purposeHeader.click();
    await expect(purposeHeader.locator("xpath=..")).toHaveAttribute("aria-sort", "descending");
    await purposeHeader.click();
    await expect(purposeHeader.locator("xpath=..")).toHaveAttribute("aria-sort", "ascending");
    expect(await endpointTable.evaluate((element) => Number.parseFloat(getComputedStyle(element).minWidth))).toBeGreaterThanOrEqual(720);

    await page.setViewportSize({ width: 600, height: 800 });
    const mobileLinks = page.locator(".options-mobile-links");
    await expect(mobileLinks).toBeVisible();
    await expect(mobileLinks.getByRole("link", { name: "Official website" })).toBeVisible();

    await page.emulateMedia({ reducedMotion: "reduce" });
    const transitionDuration = await page.getByTestId("options-nav-performance").evaluate(
      (element) => getComputedStyle(element).transitionDuration,
    );
    expect(Number.parseFloat(transitionDuration)).toBeLessThanOrEqual(0.00001);
  } finally {
    await closeOptions(fixture);
  }
});

test("performance purposes and the settings title follow the selected language", async () => {
  const fixture = await openOptions();
  const { page } = fixture;

  try {
    await page.evaluate(() => new Promise<void>((resolve) => {
      chrome.storage.local.set({ "mattermostDeck.language.v1": "ja" }, () => resolve());
    }));
    await page.reload();
    await expect(page).toHaveTitle("Mattermost Deck 設定");
    await page.getByTestId("options-nav-performance").click();
    const endpointTable = page.locator(".options-table").first();
    await expect(endpointTable.locator("tbody tr").first().locator("td").nth(0)).toHaveText("参加中のチーム");
    await expect(page.getByTestId("performance-failed-metric")).toContainText("失敗 / 全リクエスト");
  } finally {
    await closeOptions(fixture);
  }
});

test("all settings tabs use the same header rhythm and align their switch rows", async ({}, testInfo) => {
  const f = await openOptions();
  const { page } = f;
  try {
    await seedProfiles(page);
    const tabs = ["conn", "profiles", "realtime", "behavior", "appearance", "performance", "security", "guide"];
    for (const [width, theme] of [[3440, "light"], [390, "dark"]] as const) {
      await page.setViewportSize({ width, height: 850 });
      await page.getByTestId("settings-theme-" + theme).click();
      await expect(page.locator("body")).toHaveAttribute("data-theme", theme);
      const headers = [];
      for (const tab of tabs) {
        await page.getByTestId("options-nav-" + tab).click();
        const header = page.locator(".options-panel-header");
        await expect(header.getByRole("heading", { level: 2 })).toBeVisible();
        await expect(header.locator(".options-panel-header-copy > p")).not.toBeEmpty();
        headers.push(await header.evaluate(element => {
          const h = element.querySelector("h2")!, box = h.getBoundingClientRect(), style = getComputedStyle(h);
          return { left: Math.round(box.left), width: Math.round(element.getBoundingClientRect().width), font: style.fontSize, weight: style.fontWeight };
        }));
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
      }
      expect(new Set(headers.map(value => JSON.stringify(value))).size).toBe(1);
      await page.getByTestId("options-nav-behavior").click();
      const switches = page.getByRole("switch");
      await expect(switches).toHaveCount(4);
      const bounds = await switches.evaluateAll(nodes => nodes.map(node => {
        const box = node.getBoundingClientRect();
        return { x: box.x, width: box.width, height: box.height };
      }));
      expect(new Set(bounds.map(box => Math.round(box.x))).size).toBe(1);
      expect(bounds.every(box => box.width === 42 && box.height === 24)).toBe(true);
      const arrivals = page.locator("#pane-arrivals");
      const wasChecked = await arrivals.isChecked();
      await arrivals.focus();
      await page.keyboard.press("Space");
      await expect(arrivals).toBeChecked({ checked: !wasChecked });
      await expect(page.getByTestId("options-save-footer")).toHaveAttribute("data-state", "dirty");
      await page.getByRole("button", { name: "Discard changes", exact: true }).click();
      await expect(arrivals).toBeChecked({ checked: wasChecked });
      await page.getByTestId("options-nav-appearance").click();
      const reactions = page.getByTestId("post-reactions");
      await expect(reactions).toHaveRole("switch");
      await expect(reactions).toHaveCSS("inline-size", "42px");
      await reactions.uncheck();
      await expect(page.getByTestId("options-save")).toHaveCount(0);
      await expect(page.getByTestId("options-save-footer")).toHaveAttribute("data-state", "saved");
      await page.getByTestId("appearance-undo").click();
      await expect(reactions).toBeChecked();
      await expect(page.getByTestId("options-save-footer")).toHaveAttribute("data-state", "saved");
      await page.screenshot({ path: testInfo.outputPath("appearance-" + theme + ".png"), animations: "disabled" });
    }
  } finally { await closeOptions(f); }
});

test("Save and Discard stay beside the settings' left edge on ultrawide and narrow screens", async () => {
  const fixture = await openOptions();
  const { page } = fixture;
  try {
    await seedProfiles(page);
    const footer = page.getByTestId("options-save-footer");
    const save = page.getByTestId("options-save");
    const discard = footer.getByRole("button", { name: "Discard changes", exact: true });
    const heading = page.locator(".options-panel-header h2");
    await editTeam(page, "layout-test");
    await expect(footer).toHaveAttribute("data-state", "dirty");
    for (const width of [3440, 1440, 390]) {
      await page.setViewportSize({ width, height: 850 });
      await expect(save).toBeInViewport();
      await expect(discard).toBeInViewport();
      const [left, keep, remove, bar] = await Promise.all([
        heading.boundingBox(), save.boundingBox(), discard.boundingBox(), footer.boundingBox(),
      ]);
      expect(Math.abs(keep!.x - left!.x)).toBeLessThanOrEqual(2);
      expect(remove!.x - (keep!.x + keep!.width)).toBeGreaterThanOrEqual(4);
      expect(remove!.x - (keep!.x + keep!.width)).toBeLessThanOrEqual(12);
      expect(Math.abs(remove!.y - keep!.y)).toBeLessThanOrEqual(1);
      expect(Math.abs(bar!.y + bar!.height - 850)).toBeLessThanOrEqual(2);
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
    }
    await save.focus();
    await page.keyboard.press("Tab");
    await expect(discard).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("textbox", { name: "Team (optional)", exact: true })).toHaveValue("");
    await expect(save).toBeDisabled();
    await expect(discard).toBeDisabled();

    await page.setViewportSize({ width: 3440, height: 850 });
    await page.getByTestId("options-nav-appearance").click();
    await page.getByTestId("post-reactions").uncheck();
    const undo = page.getByTestId("appearance-undo");
    await expect(undo).toBeEnabled();
    await expect(save).toHaveCount(0);
    expect(Math.abs((await undo.boundingBox())!.x - (await heading.boundingBox())!.x)).toBeLessThanOrEqual(2);
  } finally { await closeOptions(fixture); }
});

test("Guide teaches setup and layout with a local screenshot, working shortcuts and no narrow overflow", async () => {
  const fixture = await openOptions();
  const { page, context } = fixture;
  try {
    const guide = page.getByTestId("options-nav-guide");
    await guide.click();
    const setup = page.getByRole("region", { name: "Get started" });
    const panels = page.getByRole("region", { name: "Pane types" });
    const daily = page.getByRole("region", { name: "Make Deck yours" });
    const screenshot = page.locator(".options-guide-screenshot img:visible");
    await expect(setup.getByRole("listitem")).toHaveCount(3);
    await expect(panels.getByRole("listitem")).toHaveCount(7);
    await expect(panels.locator('[data-guide-pane="mergedWatch"]')).toContainText("Merged watch");
    await expect(setup.getByRole("button", { name: "Open Mattermost" })).toBeDisabled();
    await expect(page.getByTestId("options-save-footer")).toHaveCount(0);
    await setup.getByRole("button", { name: "Connection" }).click();
    await expect(page.locator("#mattermost-server-url")).toBeFocused();

    await seedProfiles(page);
    await guide.click();
    await page.getByTestId("settings-theme-light").click();
    await screenshot.scrollIntoViewIfNeeded();
    await expect(screenshot).toHaveAttribute("src", "./assets/guide/deck-light-en.webp");
    await expect.poll(() => screenshot.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(1720);
    await page.getByTestId("settings-theme-dark").click();
    await expect(screenshot).toHaveAttribute("src", "./assets/guide/deck-dark-en.webp");
    for (const width of [1440, 760, 390]) {
      await page.setViewportSize({ width, height: 850 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
      const box = (await screenshot.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
    }
    await daily.getByRole("button", { name: "Update method" }).click();
    await expect(page.getByTestId("options-nav-realtime")).toHaveAttribute("aria-current", "page");
    await guide.click();
    await daily.getByRole("button", { name: "Appearance" }).click();
    await expect(page.getByTestId("options-nav-appearance")).toHaveAttribute("aria-current", "page");
    await page.getByTestId("options-nav-conn").click();
    await page.locator("#mattermost-server-url").fill("https://not-saved.example.test");
    await guide.click();
    await context.route("https://mattermost.example.test/**", route => route.fulfill({ body: "Guide fixture" }));
    const opened = context.waitForEvent("page");
    await setup.getByRole("button", { name: "Open Mattermost" }).click();
    const target = await opened;
    await expect(target).toHaveURL("https://mattermost.example.test/");
    await target.close();
    await page.getByRole("button", { name: "Discard changes", exact: true }).click();
  } finally { await closeOptions(fixture); }
});

test("read-only panels drop the save footer but keep it while a draft is pending", async () => {
  const fixture = await openOptions();
  const { page } = fixture;
  try {
    const footer = page.locator(".options-save-footer");
    await page.getByTestId("options-nav-behavior").click();
    await expect(footer).toBeVisible();

    // Nothing on these panels is saved: the trace switch writes immediately.
    for (const panel of ["guide", "security"]) {
      await page.getByTestId(`options-nav-${panel}`).click();
      await expect(footer).toHaveCount(0);
    }

    // Performance has editable advanced settings and therefore keeps Save.
    await page.getByTestId("options-nav-performance").click();
    await expect(footer).toBeVisible();

    // An edit made elsewhere must stay reachable from every panel, or the
    // draft would be stranded behind the navigation.
    await editTeam(page, "manual-draft");
    await expect(page.locator("#options-save-status")).toHaveText(/unsaved/i);
    await page.getByTestId("options-nav-security").click();
    await expect(footer).toBeVisible();

    await page.getByRole("button", { name: /discard/i }).click();
    await expect(footer).toHaveCount(0);

    // The security panel names where the storage-related settings live.
    await page.getByRole("button", { name: /Mention cache/i }).click();
    await expect(page.getByTestId("performance-cache-purpose")).toBeVisible();
    await page.getByTestId("options-nav-security").click();
    await page.getByRole("button", { name: /Token storage/i }).click();
    await expect(page.getByRole("textbox", { name: /Access Token|Personal Access Token/i }).first()).toBeVisible();
  } finally {
    await closeOptions(fixture);
  }
});
