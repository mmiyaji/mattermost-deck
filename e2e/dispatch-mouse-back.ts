import type { Page } from "@playwright/test";

/** Chromium-native side button, including the default history navigation. */
export async function dispatchMouseBack(page: Page, x: number, y: number): Promise<void> {
  const session = await page.context().newCDPSession(page);
  try {
    await page.mouse.move(x, y);
    await session.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "back", buttons: 8, clickCount: 1 });
    await session.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "back", buttons: 0, clickCount: 1 });
  } finally {
    await session.detach();
  }
}
