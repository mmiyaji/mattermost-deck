import { chromium, expect, test } from "@playwright/test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

test("language recovery stays readable and system mode persists", async ({}, info) => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), "deck-language-recovery-"));
  const extension = path.resolve("dist");
  const context = await chromium.launchPersistentContext(folder, {
    channel: "chromium", headless: true, viewport: { width: 1024, height: 800 },
    args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension],
  });
  try {
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    const page = await waitForInstalledOptions(context, worker);
    await worker.evaluate(() => chrome.storage.local.set({
      "mattermostDeck.language.v1": "ru", "mattermostDeck.serverUrl.v1": "http://127.0.0.1:18066",
    }));
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", "ru");
    const shortcut = page.getByRole("button", { name: "Language", exact: true });
    await shortcut.click();
    await expect(page.getByTestId("options-nav-appearance")).toHaveAttribute("aria-current", "page");
    await expect(page.locator("#language-label")).toContainText("Language");
    const language = page.locator('button[aria-labelledby="language-label"]');
    await expect(language).toBeFocused();
    await language.click();
    await page.screenshot({path: info.outputPath("Deck-language-recovery.png"), animations:"disabled"});
    await page.getByRole("option", { name: /English/ }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    const appearanceFooter = page.getByTestId("options-save-footer");
    await expect(appearanceFooter).toHaveAttribute("data-state", "saved");
    await expect(page.locator("#options-save-status")).toHaveText("Saved");
    await language.click();
    await page.getByRole("option", { name: "Follow system", exact: true }).click();
    const detected = await worker.evaluate(() => chrome.i18n.getUILanguage());
    if (detected.startsWith("en")) await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(appearanceFooter).toHaveAttribute("data-state", "saved");
    await expect.poll(() => worker.evaluate(async () =>
      Object.entries(await chrome.storage.local.get(null)).some(([key,value]) =>
        key.startsWith("mattermostDeck.language.v1.profile.") && value === "system"))).toBe(true);
    await page.reload();
    await shortcut.click();
    await expect(language).toContainText("Follow system");
  } finally {
    await context.close();
    await fs.rm(folder, { recursive: true, force: true });
  }
});
