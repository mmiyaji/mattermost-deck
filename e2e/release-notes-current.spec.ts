import { test, expect, chromium } from "@playwright/test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

test("current package exposes the 1.6.1 localized release notes in all supported languages", async ({}, info) => {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), "deck-release161-"));
  const extension = path.resolve(process.env.STORE_BUILD_PATH ?? "dist");
  const context = await chromium.launchPersistentContext(profile, { channel: "chromium", headless: true,
    viewport: { width: 900, height: 900 }, args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`] });
  try {
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    const page = await waitForInstalledOptions(context, worker);
    const packageVersion = JSON.parse(await fs.readFile(path.resolve("package.json"), "utf8")).version as string;
    expect(packageVersion).toBe("1.6.1");
    expect(await worker.evaluate(() => chrome.runtime.getManifest().version)).toBe(packageVersion);
    for (const language of ["ja", "en", "de", "es", "fr", "ko", "ru", "uk", "zh-CN"]) {
      const resource = JSON.parse(await fs.readFile(path.resolve(`src/ui/locales/${language}.json`), "utf8"));
      await worker.evaluate(language => chrome.storage.local.set({ "mattermostDeck.language.v1": language,
        "mattermostDeck.releaseNotice.v1": { version: "1.6.1", previousVersion: "1.6.0", seen: false } }), language);
      await page.goto(new URL("options.html", worker.url()).href);
      await expect(page.locator(".options-app")).toHaveAttribute("data-loaded", "true");
      await expect(page.locator(".options-version")).toContainText(packageVersion);
      const banner = page.locator(".options-release-banner");
      await banner.locator(".options-release-banner-actions button").first().click();
      const dialog = page.getByRole("dialog", { name: "v1.6.1" });
      await expect(dialog).toBeVisible();
      for (const key of ["releaseNote161Saved", "releaseNote161Markdown", "releaseNote161Tall",
        "releaseNote161Replies", "releaseNote161Narrow", "releaseNote161Movement"]) {
        expect(resource.options[key]?.trim()).toBeTruthy();
        await expect(dialog).toContainText(resource.options[key]);
      }
      if (language === "ja") await page.screenshot({ path: info.outputPath("release161-ja.png"), animations: "disabled" });
    }
  } finally { await context.close(); await fs.rm(profile, { recursive: true, force: true }); }
});
