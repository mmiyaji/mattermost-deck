import { waitForInstalledOptions } from "./extension-install";
import { expect, test, chromium, type BrowserContext, type Page, type Worker } from "@playwright/test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { normaliseDeckLanguage } from "../src/ui/language";

const baseUrl = process.env.MATTERMOST_BASE_URL ?? "http://127.0.0.1:8066";
const stateFile = process.env.MM95_STATE_FILE ?? path.resolve("e2e/mm95-state.json");
const profileId = "e2e-localization-profile";

interface E2EState {
  memberUser: { username: string; password: string };
}

async function readState(): Promise<E2EState> {
  return JSON.parse(await fs.readFile(stateFile, "utf8")) as E2EState;
}

async function launchExtension(locale?: string): Promise<{ context: BrowserContext; serviceWorker: Worker; userDataDir: string }> {
  const extensionPath = path.resolve("./dist");
  const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "mattermost-deck-locale-"));
  const context = await chromium.launchPersistentContext(userDataDir, {
    channel: "chromium",
    headless: true,
    ...(locale ? { locale } : {}),
    args: [
      ...(locale ? [`--lang=${locale}`] : []),
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
    ],
  });
  const [existingWorker] = context.serviceWorkers();
  const serviceWorker = existingWorker ?? await context.waitForEvent("serviceworker", { timeout: 15_000 });
  await waitForInstalledOptions(context, serviceWorker);
  return { context, serviceWorker, userDataDir };
}

async function configureExtension(serviceWorker: Worker, language: string): Promise<void> {
  await serviceWorker.evaluate(({ serverUrl, profile, locale }) => new Promise<void>((resolve) => {
    chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1": serverUrl,
      [`mattermostDeck.serverUrl.v1.profile.${profile}`]: serverUrl,
      [`mattermostDeck.language.v1.profile.${profile}`]: locale,
      "mattermostDeck.profiles.v1": {
        version: 1,
        profiles: [{
          id: profile,
          name: "Localization E2E",
          origin: serverUrl,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        }],
        activeProfileIdByOrigin: { [serverUrl]: profile },
        lastActiveProfileId: profile,
      },
    }, () => resolve());
  }), { serverUrl: baseUrl, profile: profileId, locale: language });
}

async function setLanguage(serviceWorker: Worker, language: string): Promise<void> {
  await serviceWorker.evaluate(({ profile, locale }) => new Promise<void>((resolve) => {
    chrome.storage.local.set({ [`mattermostDeck.language.v1.profile.${profile}`]: locale }, () => resolve());
  }), { profile: profileId, locale: language });
}

async function login(page: Page, username: string, password: string): Promise<void> {
  await page.goto(`${baseUrl}/landing#/login`);
  const browserChoice = page.getByText("View in Browser");
  const loginId = page.locator('input[name="loginId"]');
  await Promise.race([
    browserChoice.waitFor({ state: "visible", timeout: 15_000 }).catch(() => undefined),
    loginId.waitFor({ state: "visible", timeout: 15_000 }).catch(() => undefined),
  ]);
  if (await browserChoice.isVisible().catch(() => false)) await browserChoice.click();
  await loginId.waitFor({ state: "visible", timeout: 30_000 });
  await loginId.fill(username);
  await page.locator('input[name="password-input"]').fill(password);
  await page.getByRole("button", { name: /log in/i }).click();
  await page.waitForURL(/channels|messages/, { timeout: 30_000 });
}

async function debugRequest<T>(page: Page, action: string, payload?: Record<string, unknown>): Promise<T> {
  return page.evaluate(({ action, payload }) => new Promise<T>((resolve) => {
    const id = `deck-debug-${Math.random().toString(36).slice(2)}`;
    const handleResponse = (event: Event) => {
      const detail = (event as CustomEvent<{ id?: string; result?: T }>).detail;
      if (detail?.id !== id) return;
      window.removeEventListener("mattermost-deck-debug-response", handleResponse as EventListener);
      resolve(detail.result as T);
    };
    window.addEventListener("mattermost-deck-debug-response", handleResponse as EventListener);
    window.dispatchEvent(new CustomEvent("mattermost-deck-debug-request", { detail: { id, action, payload } }));
  }), { action, payload });
}

test("empty language storage uses one browser-derived language across every extension surface", async () => {
  const state = await readState();
  const { context, serviceWorker, userDataDir } = await launchExtension();
  try {
    await serviceWorker.evaluate(() => chrome.storage.local.clear());
    const uiLanguage = await serviceWorker.evaluate(() => chrome.i18n.getUILanguage());
    // Playwright locale emulation affects pages but not extension workers on Linux.
    // Use the actual browser UI language to test cross-surface consistency.
    const expectedLanguage = normaliseDeckLanguage(uiLanguage) ?? "en";
    const expectedTitles = {
      en: "Mattermost Deck Settings",
      ja: "Mattermost Deck 設定",
      de: "Mattermost Deck – Einstellungen",
      fr: "Paramètres de Mattermost Deck",
      "zh-CN": "Mattermost Deck 设置",
      ru: "Настройки Mattermost Deck",
      uk: "Налаштування Mattermost Deck",
      es: "Configuración de Mattermost Deck",
      ko: "Mattermost Deck 설정",
    } as const;
    const expectedPopupLabels = {
      en: "Install Mattermost app",
      ja: "Mattermost アプリをインストール",
      de: "Mattermost-App installieren",
      fr: "Installer l’application Mattermost",
      "zh-CN": "安装 Mattermost 应用",
      ru: "Установить приложение Mattermost",
      uk: "Установити застосунок Mattermost",
      es: "Instalar la aplicación de Mattermost",
      ko: "Mattermost 앱 설치",
    } as const;
    const expectedDefaultProfileNames = {
      en: "Default",
      ja: "既定",
      de: "Standard",
      fr: "Par défaut",
      "zh-CN": "默认",
      ru: "По умолчанию",
      uk: "За умовчанням",
      es: "Predeterminado",
      ko: "기본값",
    } as const;
    const extensionId = new URL(serviceWorker.url()).host;
    const optionsPage = await context.newPage();
    await optionsPage.goto(`chrome-extension://${extensionId}/options.html`);
    await expect(optionsPage.locator("html")).toHaveAttribute("lang", expectedLanguage);
    await expect(optionsPage).toHaveTitle(expectedTitles[expectedLanguage]);
    const hasSavedLanguage = await serviceWorker.evaluate(() => new Promise<boolean>((resolve) => {
      chrome.storage.local.get(null, (values) => {
        resolve(Object.keys(values).some((key) => key.startsWith("mattermostDeck.language.v1")));
      });
    }));
    expect(hasSavedLanguage).toBe(false);

    for (const [language, title] of Object.entries(expectedTitles)) {
      await serviceWorker.evaluate((selectedLanguage) => new Promise<void>((resolve) => {
        chrome.storage.local.set({
          "mattermostDeck.language.v1": selectedLanguage,
        }, () => resolve());
      }), language);
      await optionsPage.reload();
      await expect(optionsPage.locator("html")).toHaveAttribute("lang", language);
      await expect(optionsPage).toHaveTitle(title);
      await optionsPage.getByTestId("options-nav-profiles").click();
      await expect(
        optionsPage.locator('[aria-labelledby="current-profile-label"][role="combobox"]'),
      ).toContainText(expectedDefaultProfileNames[language as keyof typeof expectedDefaultProfileNames]);
      const renameProfile = optionsPage.locator('input[aria-labelledby="manage-profile-label"]');
      await expect(renameProfile).toHaveValue(
        expectedDefaultProfileNames[language as keyof typeof expectedDefaultProfileNames],
      );
      await expect(renameProfile.locator("xpath=following-sibling::button")).toBeDisabled();
    }
    await serviceWorker.evaluate(() => chrome.storage.local.remove("mattermostDeck.language.v1"));
    await optionsPage.reload();
    await expect(optionsPage.locator("html")).toHaveAttribute("lang", expectedLanguage);

    await serviceWorker.evaluate((serverUrl) => new Promise<void>((resolve) => {
      chrome.storage.local.set({ "mattermostDeck.serverUrl.v1": serverUrl }, () => resolve());
    }), baseUrl);

    const mattermostPage = context.pages()[0] ?? await context.newPage();
    await mattermostPage.addInitScript(() => window.localStorage.setItem("mattermostDeck.debugLogs", "1"));
    await login(mattermostPage, state.memberUser.username, state.memberUser.password);
    await expect(mattermostPage.locator("#mattermost-deck-root")).toBeAttached({ timeout: 20_000 });
    await expect.poll(async () => (
      await debugRequest<{ initialLanguage?: string }>(mattermostPage, "getState")
    ).initialLanguage, { timeout: 10_000 }).toBe(expectedLanguage);

    const popupPage = await context.newPage();
    await popupPage.goto(`chrome-extension://${extensionId}/popup.html`);
    await expect(popupPage.locator("html")).toHaveAttribute("lang", expectedLanguage);
    await expect(popupPage.locator("#label-install")).toHaveText(expectedPopupLabels[expectedLanguage]);
    const installPagePromise = context.waitForEvent("page");
    await popupPage.locator("#btn-install").click();
    const installPage = await installPagePromise;
    await expect(installPage.locator("html")).toHaveAttribute(
      "data-mattermost-deck-install-language",
      expectedLanguage,
      { timeout: 15_000 },
    );
  } finally {
    await context.close();
    await fs.rm(userDataDir, { recursive: true, force: true });
  }
});

test("Deck and popup follow every supported configured language", async () => {
  const state = await readState();
  const { context, serviceWorker, userDataDir } = await launchExtension();
  try {
    await configureExtension(serviceWorker, "en");
    const extensionId = new URL(serviceWorker.url()).host;
    const mattermostPage = context.pages()[0] ?? await context.newPage();
    await mattermostPage.setViewportSize({ width: 1800, height: 900 });
    await serviceWorker.evaluate(({ profile }) => chrome.storage.local.set({
      [`mattermostDeck.preferredRailWidth.v1.profile.${profile}`]: "850",
    }), { profile: profileId });
    await mattermostPage.addInitScript(() => window.localStorage.setItem("mattermostDeck.debugLogs", "1"));
    // Seed a saved layout explicitly. This tests language changes, not the
    // race between first-use layout hydration and a debug add-column call.
    await serviceWorker.evaluate(() => chrome.storage.local.set({
      "mattermostDeck.layout.v1": [{ id: "localization-diagnostics", type: "diagnostics" }],
    }));
    await login(mattermostPage, state.memberUser.username, state.memberUser.password);
    await expect(mattermostPage.locator("#mattermost-deck-root")).toBeAttached({ timeout: 20_000 });
    await expect.poll(async () => (await debugRequest<{ stateStatus?: string }>(mattermostPage, "getState")).stateStatus, { timeout: 20_000 }).toBe("ready");
    const diagnosticsHeading = () => serviceWorker.evaluate(async url => {
      const tab = (await chrome.tabs.query({})).find(item => item.url === url);
      if (tab?.id === undefined) return null;
      const [entry] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => {
        const host = document.getElementById("mattermost-deck-root");
        const root = host && chrome.dom.openOrClosedShadowRoot(host);
        return root?.querySelector(".deck-column--diagnostics .deck-title-with-icon > span:last-child")?.textContent?.trim() ?? null;
      } });
      return entry.result ?? null;
    }, mattermostPage.url());
    await expect.poll(diagnosticsHeading, { timeout: 10_000 }).toBe("Diagnostics");

    const popupPage = await context.newPage();
    const expectations = [
      { language: "en", diagnostics: "Diagnostics", popup: "Install Mattermost app" },
      { language: "ja", diagnostics: "診断", popup: "Mattermost アプリをインストール" },
      { language: "de", diagnostics: "Diagnose", popup: "Mattermost-App installieren" },
      { language: "fr", diagnostics: "Diagnostic", popup: "Installer l’application Mattermost" },
      { language: "zh-CN", diagnostics: "诊断", popup: "安装 Mattermost 应用" },
      { language: "ru", diagnostics: "Диагностика", popup: "Установить приложение Mattermost" },
      { language: "uk", diagnostics: "Діагностика", popup: "Установити застосунок Mattermost" },
      { language: "es", diagnostics: "Diagnóstico", popup: "Instalar la aplicación de Mattermost" },
      { language: "ko", diagnostics: "진단", popup: "Mattermost 앱 설치" },
    ];

    for (const expected of expectations) {
      await setLanguage(serviceWorker, expected.language);
      const locale = JSON.parse(await fs.readFile(new URL(`../src/ui/locales/${expected.language}.json`, import.meta.url), "utf8"));
      await expect.poll(() => serviceWorker.evaluate(async url => {
        const tab = (await chrome.tabs.query({})).find(item => item.url === url);
        if (tab?.id === undefined) return null;
        const [entry] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => {
          const host = document.getElementById("mattermost-deck-root");
          const root = host && chrome.dom.openOrClosedShadowRoot(host);
          return root?.querySelector('button[aria-controls="mattermost-deck-views-menu"] .deck-button-label')?.textContent;
        } });
        return entry.result ?? null;
      }, mattermostPage.url()), { timeout: 10_000 }).toBe(locale.deck.viewsLabel);
      await expect.poll(diagnosticsHeading, { timeout: 10_000 }).toBe(expected.diagnostics);
      await popupPage.goto(`chrome-extension://${extensionId}/popup.html`);
      await expect(popupPage.locator("#label-install")).toHaveText(expected.popup);
      await expect(popupPage.locator("html")).toHaveAttribute("lang", expected.language);
    }
  } finally {
    await context.close();
    await fs.rm(userDataDir, { recursive: true, force: true });
  }
});

test("PWA install guide appears immediately and accepts a late install event", async () => {
  const { context, serviceWorker, userDataDir } = await launchExtension();
  try {
    await configureExtension(serviceWorker, "en");
    const installPage = context.pages()[0] ?? await context.newPage();
    await installPage.addInitScript(() => {
      const blocker = (event: Event) => {
        event.preventDefault();
        event.stopImmediatePropagation();
      };
      (window as Window & { __mmdE2eInstallBlocker?: EventListener }).__mmdE2eInstallBlocker = blocker;
      window.addEventListener("beforeinstallprompt", blocker, true);
    });
    await installPage.addInitScript({ path: path.resolve("dist/pwa-install.js") });
    await installPage.goto(baseUrl);
    await installPage.waitForLoadState("load");
    await expect(installPage.locator("#mmd-install-fallback-title")).toHaveText("Install Mattermost manually", { timeout: 15_000 });
    await expect(installPage.locator("#mmd-install-fallback")).toContainText(/Chrome:.*Install page as app/i);

    await installPage.evaluate(() => {
      const testWindow = window as Window & { __mmdE2eInstallBlocker?: EventListener };
      if (testWindow.__mmdE2eInstallBlocker) {
        window.removeEventListener("beforeinstallprompt", testWindow.__mmdE2eInstallBlocker, true);
        delete testWindow.__mmdE2eInstallBlocker;
      }
      const event = new Event("beforeinstallprompt", { cancelable: true }) as Event & {
        prompt: () => Promise<void>;
        userChoice: Promise<{ outcome: "dismissed" }>;
      };
      event.prompt = async () => undefined;
      event.userChoice = Promise.resolve({ outcome: "dismissed" });
      const returnTarget = document.createElement("button");
      returnTarget.id = "mmd-install-focus-return";
      returnTarget.textContent = "Return target";
      document.body.appendChild(returnTarget);
      returnTarget.focus();
      window.dispatchEvent(event);
    });
    const overlay = installPage.locator("#mmd-install-overlay");
    await expect(overlay).toBeVisible();
    await expect(installPage.locator("#mmd-install-title")).toHaveText("Install Mattermost");
    await expect(installPage.locator("#mmd-install-fallback")).toHaveCount(0);
    const installButton = overlay.getByRole("button", { name: "Install", exact: true });
    const cancelButton = overlay.getByRole("button", { name: "Cancel", exact: true });
    await expect(installButton).toBeFocused();
    await installPage.keyboard.press("Shift+Tab");
    await expect(cancelButton).toBeFocused();
    await installPage.keyboard.press("Tab");
    await expect(installButton).toBeFocused();
    await installPage.keyboard.press("Escape");
    await expect(overlay).toHaveCount(0);
    await expect(installPage.locator("#mmd-install-focus-return")).toBeFocused();
  } finally {
    await context.close();
    await fs.rm(userDataDir, { recursive: true, force: true });
  }
});

test("PWA install guide follows every configured Deck language", async () => {
  const { context, serviceWorker, userDataDir } = await launchExtension();
  try {
    await configureExtension(serviceWorker, "en");
    await context.addInitScript(() => {
      window.addEventListener("beforeinstallprompt", (event) => {
        event.preventDefault();
        event.stopImmediatePropagation();
      }, true);
    });
    const extensionId = new URL(serviceWorker.url()).host;
    const controlPage = context.pages()[0] ?? await context.newPage();
    await controlPage.goto(`chrome-extension://${extensionId}/popup.html`);
    const expectations = [
      { language: "en", titles: ["Install Mattermost manually", "Install Mattermost"] },
      { language: "ja", titles: ["Mattermost を手動でインストール", "Mattermost をインストール"] },
      { language: "de", titles: ["Mattermost manuell installieren", "Mattermost installieren"] },
      { language: "fr", titles: ["Installer Mattermost manuellement", "Installer Mattermost"] },
      { language: "zh-CN", titles: ["手动安装 Mattermost", "安装 Mattermost"] },
      { language: "ru", titles: ["Установить Mattermost вручную", "Установить Mattermost"] },
      { language: "uk", titles: ["Установити Mattermost вручну", "Установити Mattermost"] },
      { language: "es", titles: ["Instalar Mattermost manualmente", "Instalar Mattermost"] },
      { language: "ko", titles: ["Mattermost 수동 설치", "Mattermost 설치"] },
    ];

    for (const expected of expectations) {
      await setLanguage(serviceWorker, expected.language);
      const installPagePromise = context.waitForEvent("page", { timeout: 15_000 });
      const response = await controlPage.evaluate((url) => chrome.runtime.sendMessage({
        type: "mattermost-deck:install-pwa",
        url,
      }) as Promise<{ success?: boolean } | undefined>, baseUrl);
      expect(response?.success).toBe(true);

      const installPage = await installPagePromise;
      const title = installPage.locator("#mmd-install-fallback-title, #mmd-install-title");
      await expect(title).toHaveCount(1, { timeout: 15_000 });
      expect(expected.titles).toContain(await title.textContent());
      await expect(installPage.locator("html")).toHaveAttribute("data-mattermost-deck-install-language", expected.language);
      await expect.poll(
        () => serviceWorker.evaluate(async () => {
          const scripts = await chrome.scripting.getRegisteredContentScripts({
            ids: ["mattermost-deck-pwa-install-config", "mattermost-deck-pwa-install"],
          });
          return scripts.length;
        }),
        { timeout: 10_000 },
      ).toBe(0);
      await installPage.close();
    }
  } finally {
    await context.close();
    await fs.rm(userDataDir, { recursive: true, force: true });
  }
});
