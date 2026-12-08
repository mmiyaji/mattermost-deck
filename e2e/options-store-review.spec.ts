import { chromium, expect, test } from "@playwright/test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

const reviewsUrl = "https://chromewebstore.google.com/detail/mattermost-deck/imbnblgiedelpebcfkenbhomcibomdpi/reviews";
const cases = [
  { language: "ja", theme: "light", width: 1280, title: "Deckへの感想", label: "ストアのレビューを開く" },
  { language: "en", theme: "dark", width: 420, title: "Feedback on Deck", label: "Open Store reviews" },
] as const;

for (const { language, theme, width, title, label } of cases) {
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
        const card = footer.locator(".options-store-review");
        await expect(card.locator("strong")).toHaveText(title);
        await expect(card.locator("p")).toBeVisible();
        await expect(card.locator("svg")).toHaveCount(2);
        const layout = await card.evaluate(element => {
          const button = element.querySelector("a")!;
          const within = (child: Element, parent: Element) => {
            const c = child.getBoundingClientRect();
            const p = parent.getBoundingClientRect();
            return c.left >= p.left && c.right <= p.right;
          };
          return {
            cardFits: within(element, element.parentElement!),
            buttonFits: within(button, element),
            noTextOverflow: [element, button, button.firstElementChild!].every(node => node.scrollWidth <= node.clientWidth),
            noPageOverflow: document.documentElement.scrollWidth <= window.innerWidth,
          };
        });
        expect(layout).toEqual({ cardFits: true, buttonFits: true, noTextOverflow: true, noPageOverflow: true });

        await page.screenshot({ path: testInfo.outputPath(`store-review-${language}-${theme}.png`) });

        const store = footer.locator(`a[href="${reviewsUrl.slice(0, -"/reviews".length)}"]`);
        await store.focus();
        await page.keyboard.press("Shift+Tab");
        await expect(link).toBeFocused();
        const focus = await link.evaluate(element => ({
          style: getComputedStyle(element).outlineStyle,
          width: getComputedStyle(element).outlineWidth,
        }));
        expect(focus.style).not.toBe("none");
        expect(focus.width).not.toBe("0px");
        const contrast = await card.evaluate(element => {
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = 1;
          const ctx = canvas.getContext("2d")!;
          const luminance = (color: string) => {
            ctx.clearRect(0, 0, 1, 1);
            ctx.fillStyle = color;
            ctx.fillRect(0, 0, 1, 1);
            const srgb = (channel: number) => {
              const x = channel / 255;
              return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4;
            };
            const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
            return .2126 * srgb(r) + .7152 * srgb(g) + .0722 * srgb(b);
          };
          const ratio = (a: string, b: string) => {
            const l = [luminance(a), luminance(b)].sort((a, b) => b - a);
            return (l[0] + .05) / (l[1] + .05);
          };
          const cardColor = getComputedStyle(element).backgroundColor;
          const button = getComputedStyle(element.querySelector("a")!);
          return {
            title: ratio(getComputedStyle(element.querySelector("strong")!).color, cardColor),
            description: ratio(getComputedStyle(element.querySelector("p")!).color, cardColor),
            action: ratio(button.color, button.backgroundColor),
            focus: ratio(button.outlineColor, cardColor),
          };
        });
        expect(contrast.title).toBeGreaterThanOrEqual(4.5);
        expect(contrast.description).toBeGreaterThanOrEqual(4.5);
        expect(contrast.action).toBeGreaterThanOrEqual(4.5);
        expect(contrast.focus).toBeGreaterThanOrEqual(3);
        testInfo.annotations.push({ type: "measured-contrast", description: JSON.stringify(contrast) });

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
