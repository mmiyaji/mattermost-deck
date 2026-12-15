import { test, expect, chromium } from "@playwright/test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";
import { DECK_LANGUAGE_CODES } from "../src/ui/language";

test("current package exposes the 1.6.2 localized release notes in all supported languages", async ({}, info) => {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), "deck-release162-"));
  const extension = path.resolve(process.env.STORE_BUILD_PATH ?? "dist");
  const context = await chromium.launchPersistentContext(profile, { channel: "chromium", headless: true,
    viewport: { width: 900, height: 900 }, args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`] });
  try {
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    const page = await waitForInstalledOptions(context, worker);
    const packageVersion = JSON.parse(await fs.readFile(path.resolve("package.json"), "utf8")).version as string;
    expect(packageVersion).toBe("1.6.2");
    expect(await worker.evaluate(() => chrome.runtime.getManifest().version)).toBe(packageVersion);
    for (const language of DECK_LANGUAGE_CODES) {
      const resource = JSON.parse(await fs.readFile(path.resolve(`src/ui/locales/${language}.json`), "utf8"));
      await worker.evaluate(({ language, packageVersion }) => chrome.storage.local.set({ "mattermostDeck.language.v1": language,
        "mattermostDeck.releaseNotice.v1": { version: packageVersion, previousVersion: "1.6.1", seen: false } }), { language, packageVersion });
      await page.goto(new URL("options.html", worker.url()).href);
      await expect(page.locator(".options-app")).toHaveAttribute("data-loaded", "true");
      await expect(page.locator(".options-version")).toContainText(packageVersion);
      const banner = page.locator(".options-release-banner");
      await banner.getByRole("button", { name: resource.options.releaseNotesView, exact: true }).click();
      const dialog = page.getByRole("dialog", { name: `v${packageVersion}`, exact: true });
      await expect(dialog).toBeVisible();
      for (const key of ["releaseNote162AutoWidth", "releaseNote162PaneTools", "releaseNote162Mentions",
        "releaseNote162PdfMemory", "releaseNote162ReviewMemory", "releaseNote162Appearance", "releaseNote162Hover"]) {
        expect(resource.options[key]?.trim()).toBeTruthy();
        await expect(dialog).toContainText(resource.options[key]);
      }
      if (language === "ja") await page.screenshot({ path: info.outputPath("release162-ja.png"), animations: "disabled" });
    }

    await worker.evaluate(() => chrome.storage.local.set({ "mattermostDeck.language.v1": "en",
      "mattermostDeck.releaseNotice.v1": { version: "1.6.1", previousVersion: "1.6.0", seen: false } }));
    await page.goto(new URL("options.html", worker.url()).href);
    await expect(page.locator(".options-app")).toHaveAttribute("data-loaded", "true");
    const priorResource = JSON.parse(await fs.readFile(path.resolve("src/ui/locales/en.json"), "utf8"));
    await page.locator(".options-release-banner").getByRole("button", { name: priorResource.options.releaseNotesView, exact: true }).click();
    const priorDialog = page.getByRole("dialog", { name: "v1.6.1", exact: true });
    await expect(priorDialog).toContainText(priorResource.options.releaseNote161Saved);
    await expect(priorDialog).not.toContainText(priorResource.options.releaseNote162AutoWidth);
  } finally { await context.close(); await fs.rm(profile, { recursive: true, force: true }); }
});
