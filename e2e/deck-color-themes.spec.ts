import { chromium, expect, test, type Page, type Worker } from "@playwright/test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

const baseUrl = process.env.MATTERMOST_BASE_URL ?? "http://127.0.0.1:8066";
const stateFile = process.env.MM95_STATE_FILE ?? path.resolve("e2e/mm95-state.json");
const themeSelector = 'button[aria-labelledby="theme-label"]';

async function setTheme(page: Page, name: string) {
  await page.locator(themeSelector).click();
  await page.getByRole("listbox").getByRole("option", { name, exact: true }).click();
}

async function readDeckTheme(worker: Worker, url: string) {
  return worker.evaluate(async url => {
    const tab = (await chrome.tabs.query({})).find(tab => tab.url === url);
    if (tab?.id === undefined) return null;
    const [sample] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      injectImmediately: true,
      func: () => {
        const extensionRoot = document.getElementById("mattermost-deck-root");
        if (!extensionRoot) return null;
        const dom = chrome as typeof chrome & { dom: { openOrClosedShadowRoot: (host: Element) => ShadowRoot | null } };
        const root = dom.dom.openOrClosedShadowRoot(extensionRoot);
        const shell = root?.querySelector(".deck-shell");
        const bar = root?.querySelector(".deck-topbar");
        return shell && bar ? {
          theme: shell.getAttribute("data-theme"),
          preset: shell.getAttribute("data-theme-preset"),
          header: getComputedStyle(bar).backgroundColor,
        } : null;
      },
    });
    return sample.result;
  }, url);
}

test("preset picker previews, applies, persists and returns to live Mattermost colors", async ({}, testInfo) => {
  test.setTimeout(180_000);
  const state = JSON.parse(await fs.readFile(stateFile, "utf8")) as { memberUser: { username: string; password: string } };
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "deck-color-presets-"));
  const extension = path.resolve("dist");
  const context = await chromium.launchPersistentContext(directory, {
    channel: "chromium", headless: true, viewport: { width: 1440, height: 960 },
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  try {
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    const options = await waitForInstalledOptions(context, worker);
    await worker.evaluate(baseUrl => chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": baseUrl,
      "mattermostDeck.language.v1": "ja",
      "mattermostDeck.optionsTheme.v1": "light",
    }), baseUrl);
    await options.reload();
    await expect(options.locator(".options-app")).toHaveAttribute("data-loaded", "true");
    await options.getByTestId("options-nav-appearance").click();
    await expect(options.locator(themeSelector)).toHaveText("Mattermostに追随（自動）");

    await options.locator(themeSelector).click();
    const list = options.getByRole("listbox");
    await expect(list.getByRole("option")).toHaveCount(13);
    await expect(list.locator(".mm-custom-select-group-title")).toHaveText(["Mattermost 標準", "人気テーマから"]);
    await expect(list.getByRole("option", { name: "Sapphire", exact: true }).locator(".mm-custom-select-swatches > span")).toHaveCount(3);
    await options.screenshot({ path: testInfo.outputPath("theme-picker-ja.png"), animations: "disabled" });
    await options.getByRole("searchbox").press("Escape");

    const host = await context.newPage();
    await host.goto(baseUrl + "/landing#/login");
    const login = host.locator('input[name="loginId"]');
    const browser = host.getByText("View in Browser");
    await expect(login.or(browser).first()).toBeVisible({ timeout: 30_000 });
    if (await browser.isVisible()) await browser.click();
    await login.fill(state.memberUser.username);
    await host.locator('input[name="password-input"]').fill(state.memberUser.password);
    await host.getByRole("button", { name: /log in/i }).click();
    await host.waitForURL(/channels|messages/, { timeout: 30_000 });
    const deckTheme = () => readDeckTheme(worker, host.url());
    await expect.poll(deckTheme, { timeout: 20_000 }).toMatchObject({ theme: "mattermost", preset: null });

    const hostHeader = (color: string) => host.evaluate(value => {
      document.documentElement.style.setProperty("--sidebar-teambar-bg", value);
    }, color);
    await hostHeader("rgb(44, 57, 83)");
    await expect.poll(deckTheme, { timeout: 20_000 }).toMatchObject({ header: "rgb(44, 57, 83)" });

    await options.locator(themeSelector).click();
    const search = options.getByRole("searchbox");
    await search.fill("dracula");
    await expect(list.getByRole("option")).toHaveCount(1);
    // Filtering is a preview; choosing a preset is the save gesture.
    await expect.poll(deckTheme, { timeout: 20_000 }).toMatchObject({ theme: "mattermost", preset: null });
    await search.press("Enter");
    await expect(options.locator(themeSelector)).toHaveText("Dracula");
    const preview = options.getByTestId("appearance-preview-deck");
    await expect(preview).toHaveCSS("background-color", "rgb(33, 34, 44)");
    await expect(options.getByTestId("appearance-preview-pane").first()).toHaveCSS("background-color", "rgb(40, 42, 54)");
    const appearanceFooter = options.getByTestId("options-save-footer");
    await expect(appearanceFooter).toHaveAttribute("data-state", "saved");
    await expect.poll(deckTheme, { timeout: 20_000 }).toMatchObject({ theme: "preset", preset: "community-dracula", header: "rgb(33, 34, 44)" });
    await hostHeader("rgb(72, 40, 60)");
    await expect(host.locator("html")).toHaveCSS("--sidebar-teambar-bg", "rgb(72, 40, 60)");
    await expect.poll(deckTheme, { timeout: 20_000 }).toMatchObject({ header: "rgb(33, 34, 44)" });
    await host.screenshot({ path: testInfo.outputPath("deck-dracula.png"), animations: "disabled" });

    await options.reload();
    await expect(options.locator(".options-app")).toHaveAttribute("data-loaded", "true");
    await options.getByTestId("options-nav-appearance").click();
    await expect(options.locator(themeSelector)).toHaveText("Dracula");
    await host.reload();
    await expect.poll(deckTheme, { timeout: 20_000 }).toMatchObject({ theme: "preset", preset: "community-dracula", header: "rgb(33, 34, 44)" });
    await setTheme(options, "Quartz");
    await expect(preview).toHaveCSS("background-color", "rgb(229, 231, 235)");
    await expect(appearanceFooter).toHaveAttribute("data-state", "saved");
    await expect.poll(deckTheme, { timeout: 20_000 }).toMatchObject({ theme: "preset", preset: "mm-quartz", header: "rgb(229, 231, 235)" });
    await host.screenshot({ path: testInfo.outputPath("deck-quartz.png"), animations: "disabled" });

    await setTheme(options, "Mattermostに追随（自動）");
    await expect(appearanceFooter).toHaveAttribute("data-state", "saved");
    await expect.poll(deckTheme, { timeout: 20_000 }).toMatchObject({ theme: "mattermost", preset: null });
    await hostHeader("rgb(72, 40, 60)");
    await expect.poll(deckTheme, { timeout: 20_000 }).toMatchObject({ header: "rgb(72, 40, 60)" });
  } finally {
    await context.close();
    await fs.rm(directory, { recursive: true, force: true });
  }
});
