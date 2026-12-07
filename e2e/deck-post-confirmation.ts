import { expect, type Page, type Worker } from "@playwright/test";

/** Click the extension's accessible confirmation in its closed shadow root. */
export async function respondToDeckPostConfirmation(page: Page, worker: Worker, action: "cancel" | "open"): Promise<void> {
  const inspect = () => worker.evaluate(async ({ url, action }) => {
    const tab = (await chrome.tabs.query({})).find(tab => tab.url === url);
    if (!tab?.id) return null;
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (action) => {
        const host = document.getElementById("mattermost-deck-root");
        const dom = chrome as typeof chrome & { dom: { openOrClosedShadowRoot(el: Element): ShadowRoot | null } };
        const root = host && dom.dom.openOrClosedShadowRoot(host);
        const button = root?.querySelector<HTMLElement>(
          ".deck-post-open-dialog[open] .deck-post-open-actions button:" + (action === "cancel" ? "first-child" : "last-child"),
        );
        if (!button) return null;
        const rect = button.getBoundingClientRect();
        const x = rect.left + rect.width / 2;
        const y = rect.top + rect.height / 2;
        const hit = root?.elementFromPoint(x, y);
        return hit && button.contains(hit) ? { x, y } : null;
      },
      args: [action],
    });
    return result.result ?? null;
  }, { url: page.url(), action });
  await expect.poll(inspect, { timeout: 8_000, message: "Deck confirmation is visible and reachable" }).not.toBeNull();
  const point = (await inspect())!;
  await page.mouse.click(point.x, point.y);
  await expect.poll(inspect, { timeout: 8_000 }).toBeNull();
}
