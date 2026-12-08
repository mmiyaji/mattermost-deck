import { chromium, expect, test } from "@playwright/test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

const reviewsUrl = "https://chromewebstore.google.com/detail/mattermost-deck/imbnblgiedelpebcfkenbhomcibomdpi/reviews";
const cases = [
  { language: "ja", theme: "light", width: 1280, label: "Chrome ウェブストアで評価・レビュー" },
  { language: "en", theme: "dark", width: 420, label: "Rate or review on Chrome Web Store" },
] as const;

for (const { language, theme, width, label } of cases) {
  test(`the ${language} Store review link is optional, keyboard-accessible and opens reviews (${width}px ${theme})`, async ({}, testInfo) => {
    const extension = path.resolve("dist");
    const profile = await fs.mkdtemp(path.join(os.tmpdir(), "mattermost-deck-store-review-"));
    try {
      const context = await chromium.launchPersistentContext(profile, {
        channel: "chromium", headless: true, viewport: { width, height: 840 },
        args: [
          `--disable-extensions-except=${extension}`, `--load-extension=${extension}`,
          "--disable-quic", "--proxy-server=http://127.0.0.1:1", "--proxy-bypass-list=<-loopback>",
          "--host-resolver-rules=MAP * ~NOTFOUND",
        ],
      });
      try {
        const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker", { timeout: 15_000 });
        const page = await waitForInstalledOptions(context, worker);
        let navigations = 0;
        // Context routing intercepts the newly opened tab's very first request.
        // No live Store traffic, account, or submission is needed for this test.
        await context.route("https://**/*", route => {
          if (route.request().url() !== reviewsUrl) return route.abort();
          navigations += 1;
          return route.abort();
        });
        await worker.evaluate(({ language, theme }) => chrome.storage.local.set({
          "mattermostDeck.language.v1": language,
          "mattermostDeck.optionsTheme.v1": theme,
        }), { language, theme });
        await page.reload();
        await expect(page.locator("body")).toHaveAttribute("data-theme", theme);

        const link = page.getByRole("link", { name: label, exact: true });
        await expect(link).toHaveCount(1);
        await expect(link).toHaveAttribute("href", reviewsUrl);
        await expect(link).toHaveAttribute("target", "_blank");
        await expect(link).toHaveAttribute("rel", /\bnoopener\b/);
        await expect(link).toHaveAttribute("rel", /\bnoreferrer\b/);
        expect(navigations).toBe(0);
        expect(context.pages().some(tab => tab.url().startsWith("https://chromewebstore.google.com/"))).toBe(false);

        await link.scrollIntoViewIfNeeded();
        const box = (await link.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);

        const footer = page.locator(width > 720 ? ".options-sidebar-footer" : ".options-mobile-links");
        const store = footer.locator(`a[href="${reviewsUrl.slice(0, -"/reviews".length)}"]`);
        await store.focus();
        await page.keyboard.press("Tab");
        await expect(link).toBeFocused();
        const focus = await link.evaluate(element => ({
          style: getComputedStyle(element).outlineStyle,
          width: getComputedStyle(element).outlineWidth,
        }));
        expect(focus.style).not.toBe("none");
        expect(focus.width).not.toBe("0px");
        await page.screenshot({ path: testInfo.outputPath(`store-review-${language}-${theme}.png`) });

        const [reviews] = await Promise.all([context.waitForEvent("page"), page.keyboard.press("Enter")]);
        expect(reviews).not.toBe(page);
        await expect.poll(() => navigations).toBe(1);
        expect(await reviews.evaluate(() => window.opener)).toBeNull();
        expect(page.url()).toContain("/options.html");
        expect(navigations).toBe(1);
      } finally {
        await context.close();
      }
    } finally {
      await fs.rm(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 });
    }
  });
}
