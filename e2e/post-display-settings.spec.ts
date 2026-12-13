import { chromium, expect, test } from "@playwright/test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

test("post display and order share one screen, retain choices, and preserve existing installations", async ({}, info) => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), "deck-post-display-settings-"));
  const extension = path.resolve("dist");
  const context = await chromium.launchPersistentContext(folder, {
    channel: "chromium", headless: true, viewport: { width: 1200, height: 950 },
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  try {
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    const page = await waitForInstalledOptions(context, worker);
    await worker.evaluate(() => chrome.storage.local.set({
      "mattermostDeck.language.v1": "en",
      "mattermostDeck.serverUrl.v1": "http://127.0.0.1:18066",
    }));
    await page.reload();
    await expect(page.locator(".options-app")).toHaveAttribute("data-loaded", "true");
    await page.getByTestId("options-nav-appearance").click();
    await page.getByTestId("appearance-post-details").locator("summary").click();
    const styles = page.locator('button[aria-labelledby="post-display-style-label"]');
    const orders = page.locator('button[aria-labelledby="reversed-post-order-label"]');
    await expect(styles).toContainText("Mattermost-style");
    await expect(orders).toContainText("Newest at the bottom");
    await expect(orders).toBeDisabled();
    await styles.click();
    const styleOptions = page.locator('[role="listbox"][aria-labelledby="post-display-style-label"]').getByRole("option");
    await expect(styleOptions).toHaveText(["Standard (cards)", "Compact", "Mattermost-style"]);
    await page.getByRole("option", { name: "Compact", exact: true }).click();
    await expect(orders).toContainText("Newest at the top");
    await orders.click();
    await page.getByRole("option", { name: "Newest at the bottom" }).click();
    await styles.click();
    await page.getByRole("option", { name: "Mattermost-style", exact: true }).click();
    await expect(orders).toBeDisabled();
    await styles.click();
    await page.getByRole("option", { name: "Standard (cards)", exact: true }).click();
    await expect(orders).toContainText("Newest at the bottom");
    await expect(orders).toBeEnabled();
    await page.getByTestId("options-save").click();
    await expect.poll(() => worker.evaluate(async () => Object.entries(await chrome.storage.local.get(null))
      .some(([key, value]) => key.startsWith("mattermostDeck.postDisplayStyle.v1") && value === "standard"))).toBe(true);
    await page.reload();
    await page.getByTestId("options-nav-appearance").click();
    await page.getByTestId("appearance-post-details").locator("summary").click();
    await expect(styles).toContainText("Standard (cards)");
    await expect(orders).toContainText("Newest at the bottom");
    await page.getByTestId("options-nav-appearance").click();
    await expect(page.locator("#compact-mode-label")).toHaveCount(0);
    const groupIDs = await page.locator(".options-appearance-controls > section").evaluateAll(products => products.map(node => node.getAttribute("aria-labelledby")));
    expect(groupIDs).toEqual(["appearance-theme-group", "appearance-posts-group", "appearance-layout-group", "appearance-pane-identity-group"]);
    await expect(page.locator("#appearance-posts-group")).toBeVisible();
    await page.getByTestId("options-nav-behavior").click();
    await expect(styles).toHaveCount(0);
    await expect(orders).toHaveCount(0);

    // Simulate a pre-upgrade profile; no install-only marker and only legacy settings.
    await worker.evaluate(async () => {
      const keys = Object.keys(await chrome.storage.local.get(null));
      await chrome.storage.local.remove(keys.filter(key => key.startsWith("mattermostDeck.postDisplay") || key.includes("profileSettingsInitialized")));
      await chrome.storage.local.set({"mattermostDeck.compactMode.v1": "true", "mattermostDeck.mattermostPostStyle.v1": "false"});
    });
    await page.reload();
    await page.getByTestId("options-nav-appearance").click();
    await page.getByTestId("appearance-post-details").locator("summary").click();
    await expect(styles).toContainText("Compact");
    await expect(orders).toBeEnabled();

    await worker.evaluate(async () => {
      const keys = Object.keys(await chrome.storage.local.get(null));
      await chrome.storage.local.remove(keys.filter(key => key.startsWith("mattermostDeck.language.v1.profile.")));
      await chrome.storage.local.set({
        "mattermostDeck.language.v1": "ja",
        "mattermostDeck.compactMode.v1": "false",
        "mattermostDeck.mattermostPostStyle.v1": "true",
      });
    });
    await page.reload();
    await page.getByTestId("options-nav-appearance").click();
    await page.getByTestId("appearance-post-details").locator("summary").click();
    await expect(styles).toContainText("Mattermost\u98a8");
    await expect(orders).toBeDisabled();
    await styles.click();
    await page.getByRole("option", { name: "\u30b3\u30f3\u30d1\u30af\u30c8", exact: true }).waitFor();
    await page.screenshot({ path: info.outputPath("Deck-post-display-style-ja.png"), animations: "disabled" });
  } finally {
    await context.close();
    await fs.rm(folder, { recursive: true, force: true });
  }
});
