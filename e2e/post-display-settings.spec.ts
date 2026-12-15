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
    const styles = page.locator('[role="radiogroup"][aria-labelledby="post-display-style-label"]');
    const radio = (name: string) => styles.getByRole("radio", { name, exact: true });
    const orders = page.locator('button[aria-labelledby="reversed-post-order-label"]');
    await expect(radio("Mattermost-style")).toBeChecked();
    await expect(orders).toContainText("Newest at the bottom");
    await expect(orders).toBeDisabled();
    await expect(styles.getByRole("radio")).toHaveCount(3);
    for (const name of ["Mattermost-style", "Cards", "Compact"]) await expect(radio(name)).toBeVisible();
    await radio("Compact").check();
    await expect(orders).toContainText("Newest at the top");
    await orders.click();
    await page.getByRole("option", { name: "Newest at the bottom" }).click();
    await radio("Mattermost-style").check();
    await expect(orders).toBeDisabled();
    await radio("Cards").check();
    await expect(orders).toContainText("Newest at the bottom");
    await expect(orders).toBeEnabled();
    await expect(page.getByTestId("options-save")).toHaveCount(0);
    await expect.poll(() => worker.evaluate(async () => Object.entries(await chrome.storage.local.get(null))
      .some(([key, value]) => key.startsWith("mattermostDeck.postDisplayStyle.v1") && value === "standard"))).toBe(true);
    await page.reload();
    await page.getByTestId("options-nav-appearance").click();
    await page.getByTestId("appearance-post-details").locator("summary").click();
    await expect(radio("Cards")).toBeChecked();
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
    await expect(radio("Compact")).toBeChecked();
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
    await expect(radio("Mattermost\u98a8")).toBeChecked();
    await expect(orders).toBeDisabled();
    await expect(radio("\u30b3\u30f3\u30d1\u30af\u30c8")).toBeVisible();
    await page.screenshot({ path: info.outputPath("Deck-post-display-style-ja.png"), animations: "disabled" });
  } finally {
    await context.close();
    await fs.rm(folder, { recursive: true, force: true });
  }
});

test("the narrow Appearance deep link focuses the saved choice and preserves selection after Tab in forced colors", async ({}, info) => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), "deck-post-style-focus-"));
  const extension = path.resolve("dist");
  const context = await chromium.launchPersistentContext(folder, {
    channel: "chromium", headless: true, viewport: { width: 320, height: 840 },
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  try {
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    const page = await context.newPage();
    await worker.evaluate(() => chrome.storage.local.set({
      "mattermostDeck.language.v1": "en",
      "mattermostDeck.theme.v1": "mm-denim",
      "mattermostDeck.postDisplayStyle.v1": "standard",
    }));
    const url = new URL("options.html", worker.url());
    url.searchParams.set("section", "post-style");
    const group = page.locator('[role="radiogroup"][aria-labelledby="post-display-style-label"]');
    const cards = group.getByRole("radio", { name: "Cards", exact: true });
    const compact = group.getByRole("radio", { name: "Compact", exact: true });
    const geometry = () => group.locator("label > span").evaluateAll(labels => labels.map(label => {
      const bounds = label.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(label);
      const word = range.getBoundingClientRect();
      return { width: bounds.width, error: Math.abs((word.left + word.right - bounds.left - bounds.right) / 2) };
    }));
    for (const forcedColors of ["none", "active"] as const) {
      await page.emulateMedia({ forcedColors });
      await worker.evaluate(async () => {
        const base = "mattermostDeck.postDisplayStyle.v1";
        const scoped = Object.keys(await chrome.storage.local.get(null)).filter(key => key.startsWith(base + ".profile."));
        await chrome.storage.local.set(Object.fromEntries([base, ...scoped].map(key => [key, "standard"])));
      });
      await page.goto(url.href);
      await expect(page.locator(".options-app")).toHaveAttribute("data-loaded", "true");
      await expect(cards).toBeChecked();
      await expect(cards).toBeFocused();
      const before = await geometry();
      expect(before.every(item => item.error <= 0.5)).toBe(true);
      await cards.press("ArrowRight");
      await expect(compact).toBeChecked();
      await expect(compact).toBeFocused();
      await compact.press("Tab");
      await expect(compact).not.toBeFocused();
      await expect(compact).toBeChecked();
      expect(await geometry()).toEqual(before);
      expect(await group.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      if (forcedColors === "active") {
        const option = compact.locator("xpath=..").locator("span");
        await expect(option).toHaveCSS("outline-offset", "-2px");
        await expect(option).toHaveCSS("outline-style", "solid");
        await group.screenshot({ path: info.outputPath("post-style-forced-colors.png") });
      }
    }
  } finally {
    await context.close();
    await fs.rm(folder, { recursive: true, force: true });
  }
});
