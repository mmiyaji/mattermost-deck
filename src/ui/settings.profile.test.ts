import { DECK_THEME_PRESET_IDS } from "./deckThemePresets";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_SETTINGS,
  SETTINGS_KEYS,
  POST_DISPLAY_DEFAULT_STORAGE_KEY,
  POST_FOLD_DISABLED,
  resolvePostDisplayStyle,
  changeDeckServerUrl,
  loadDeckSettings,
  normaliseAllowedRouteKinds,
  normalisePostFoldLines,
  normaliseServerUrl,
  originToPermissionPattern,
  saveDeckAppearance,
  saveDeckSettings,
  subscribeDeckSettings,
} from "./settings";
import {
  createDeckProfile,
  duplicateDeckProfile,
  deleteDeckProfile,
  getProfileStorageKey,
  loadDeckProfiles,
  PROFILE_SETTINGS_INITIALIZED_KEY,
  PROFILES_STORAGE_KEY,
  switchDeckProfile,
} from "./profiles";
import { PERFORMANCE_DEFAULTS, PERFORMANCE_LIMITS, RESPONSIVE_PERFORMANCE_PRESET, type PerformanceSettings } from "../performanceSettings";

let localValues: Map<string, unknown>;
let sessionValues: Map<string, unknown>;

function createStorageArea(values: Map<string, unknown>) {
  return {
    get: vi.fn(async (keys?: string | string[] | Record<string, unknown> | null) => {
      const result: Record<string, unknown> = {};
      if (keys == null) {
        for (const [key, value] of values) result[key] = value;
      } else if (typeof keys === "string") {
        if (values.has(keys)) result[keys] = values.get(keys);
      } else if (Array.isArray(keys)) {
        for (const key of keys) if (values.has(key)) result[key] = values.get(key);
      } else {
        for (const [key, fallback] of Object.entries(keys)) result[key] = values.get(key) ?? fallback;
      }
      return result;
    }),
    set: vi.fn(async (items: Record<string, unknown>) => {
      for (const [key, value] of Object.entries(items)) values.set(key, value);
    }),
    remove: vi.fn(async (keys: string | string[]) => {
      for (const key of typeof keys === "string" ? [keys] : keys) values.delete(key);
    }),
  };
}

describe("server URL normalization", () => {
  it("preserves supported Mattermost subpaths", () => {
    expect(normaliseServerUrl("https://example.test/company/mattermost/"))
      .toBe("https://example.test/company/mattermost");
    expect(originToPermissionPattern("https://example.test/company/mattermost"))
      .toBe("https://example.test/*");
  });

  it("allows loopback HTTP but rejects remote clear-text servers", () => {
    expect(normaliseServerUrl("http://127.0.0.1:8065/mattermost"))
      .toBe("http://127.0.0.1:8065/mattermost");
    expect(originToPermissionPattern("http://127.0.0.1:8065/mattermost"))
      .toBe("http://127.0.0.1/*");
    expect(normaliseServerUrl("http://mattermost.example.test"))
      .toBe("");
  });

  it("omits non-default ports from Chrome host permission patterns", () => {
    expect(originToPermissionPattern("https://example.test:8443/company/mattermost"))
      .toBe("https://example.test/*");
  });

  it("rejects Mattermost screen URLs instead of treating them as Site URLs", () => {
    expect(normaliseServerUrl("https://example.test/company/mattermost/team/channels/town-square"))
      .toBe("");
    expect(normaliseServerUrl("https://example.test/company/mattermost/team/pl/post-id"))
      .toBe("");
    expect(normaliseServerUrl("https://example.test/company/threads"))
      .toBe("https://example.test/company/threads");
    expect(normaliseServerUrl("https://example.test/company/mattermost/team/threads/thread-id"))
      .toBe("");
    expect(normaliseServerUrl("https://example.test/#/team/messages/@alice"))
      .toBe("");
  });

  it("does not strip arbitrary supported deployment subpaths", () => {
    expect(normaliseServerUrl("https://example.test/company/mattermost/tenant-a"))
      .toBe("https://example.test/company/mattermost/tenant-a");
  });
});

describe("post folding height preferences", () => {
  it("defaults to six and normalizes the stored line limit", () => {
    expect(DEFAULT_SETTINGS.postFoldLines).toBe(6);
    expect([undefined, null, "", "broken", "2", "7.4", "20", "21", "22", "100"].map(normalisePostFoldLines))
      .toEqual([6, 6, 6, 6, 3, 7, 20, POST_FOLD_DISABLED, 20, 20]);
  });
});

describe("post display migration", () => {
  it.each([
    [null, null, null, null, "standard"],
    [null, null, null, "mattermost", "mattermost"],
    [null, "true", null, null, "compact"],
    [null, "true", "true", null, "mattermost"],
    [null, "false", "false", "mattermost", "standard"],
    ["standard", "true", "true", "mattermost", "standard"],
    ["compact", null, "true", "mattermost", "compact"],
  ])("resolves %s, legacy compact %s, legacy Mattermost %s and install default %s", (style, compact, mattermost, fresh, expected) => {
    expect(resolvePostDisplayStyle(style, compact, mattermost, fresh)).toBe(expected);
  });
});

describe("allowed Mattermost routes", () => {
  it("keeps the team Threads screen enabled by default without changing explicit route choices", () => {
    expect(DEFAULT_SETTINGS.allowedRouteKinds).toContain("threads");
    expect(normaliseAllowedRouteKinds("channels,threads,unknown"))
      .toBe("channels,threads");
    expect(normaliseAllowedRouteKinds("channels,messages,pl"))
      .toBe("channels,messages,pl");
  });
});

describe("profile-aware settings", () => {
  beforeEach(() => {
    localValues = new Map<string, unknown>();
    sessionValues = new Map<string, unknown>();
    vi.stubGlobal("window", {
      location: { origin: "chrome-extension://test-extension" },
      localStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined },
      matchMedia: () => ({ matches: false }),
    });
    vi.stubGlobal("navigator", {
      language: "fr-FR",
      languages: ["fr-FR"],
    });
    vi.stubGlobal("chrome", {
      i18n: { getUILanguage: () => "de-DE" },
      runtime: { id: "test-extension", sendMessage: vi.fn(async () => ({ success: true, seed: btoa("s".repeat(32)) })) },
      storage: {
        local: createStorageArea(localValues),
        session: createStorageArea(sessionValues),
        onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
      },
    });
  });

  it("autosaves only appearance keys of the loaded profile without initializing or selecting it", async () => {
    const origin = "https://appearance.example.test";
    localValues.set(SETTINGS_KEYS.serverUrl, origin);
    localValues.set(SETTINGS_KEYS.teamSlug, "legacy-team");
    const profile = (await loadDeckSettings(origin)).activeProfileId;
    const registry = localValues.get(PROFILES_STORAGE_KEY);
    await saveDeckAppearance(profile, { theme: "dark", postFoldLines: 9, columnColorEnabled: true });
    expect(chrome.storage.local.set).toHaveBeenLastCalledWith({
      [getProfileStorageKey(profile, SETTINGS_KEYS.theme)]: "dark",
      [getProfileStorageKey(profile, SETTINGS_KEYS.postFoldLines)]: "9",
      [getProfileStorageKey(profile, SETTINGS_KEYS.columnColorEnabled)]: "true",
      [getProfileStorageKey(profile, SETTINGS_KEYS.columnIdentityMode)]: "color",
    });
    expect(chrome.storage.session.set).not.toHaveBeenCalled();
    expect(chrome.storage.session.remove).not.toHaveBeenCalled();
    expect(localValues.get(PROFILES_STORAGE_KEY)).toEqual(registry);
    expect(localValues.has(getProfileStorageKey(profile, PROFILE_SETTINGS_INITIALIZED_KEY))).toBe(false);
    expect(await loadDeckSettings(origin)).toMatchObject({
      serverUrl: origin, teamSlug: "legacy-team", theme: "dark", postFoldLines: 9,
    });
  });

  it("keeps avatar choices independent by post style and connection profile", async () => {
    const origin = "https://avatars.example.test";
    const { activeProfileId } = await loadDeckSettings(origin);
    await saveDeckAppearance(activeProfileId, { postAvatarMattermost: "small", postAvatarStandard: "none" });
    await saveDeckAppearance(activeProfileId, { postAvatarCompact: "small" });
    expect(await loadDeckSettings(origin)).toMatchObject({
      postAvatarMattermost: "small", postAvatarStandard: "none", postAvatarCompact: "small",
    });
    expect(await loadDeckSettings("https://other-avatars.example.test")).toMatchObject({
      postAvatarMattermost: "normal", postAvatarStandard: "small", postAvatarCompact: "none",
    });
    localValues.set(getProfileStorageKey(activeProfileId, SETTINGS_KEYS.postAvatarCompact), "normal");
    expect(await loadDeckSettings(origin)).toMatchObject({
      postAvatarMattermost: "small", postAvatarStandard: "none", postAvatarCompact: "none",
    });
  });

  it("seeds only missing appearance values when the first full save follows another tab's autosave", async () => {
    const origin = "https://legacy-appearance.example.test";
    localValues.set(SETTINGS_KEYS.serverUrl, origin);
    localValues.set(SETTINGS_KEYS.theme, "light");
    localValues.set(SETTINGS_KEYS.fontScalePercent, "110");
    const draft = await loadDeckSettings(origin);
    const key = (base: string) => getProfileStorageKey(draft.activeProfileId, base);
    await saveDeckAppearance(draft.activeProfileId, {
      theme: "dark", paneGap: 15, postFoldLines: POST_FOLD_DISABLED, showImagePreviews: false, columnColorEnabled: true,
    });
    expect(localValues.has(key(PROFILE_SETTINGS_INITIALIZED_KEY))).toBe(false);

    await saveDeckSettings({ ...draft, teamSlug: "manual-save" }, origin, draft.activeProfileId);
    expect(localValues.get(key(PROFILE_SETTINGS_INITIALIZED_KEY))).toBe("true");
    expect(localValues.get(key(SETTINGS_KEYS.fontScalePercent))).toBe("110");
    expect(localValues.get(key(SETTINGS_KEYS.columnIdentityMode))).toBe("color");
    expect(await loadDeckSettings(origin)).toMatchObject({
      teamSlug: "manual-save", fontScalePercent: 110, theme: "dark", paneGap: 15, postFoldLines: POST_FOLD_DISABLED,
      showImagePreviews: false, columnColorEnabled: true,
    });
  });

  it("serializes the first full save with an autosave that arrives during the scoped migration", async () => {
    const origin = "https://legacy-appearance-race.example.test";
    localValues.set(SETTINGS_KEYS.serverUrl, origin);
    localValues.set(SETTINGS_KEYS.theme, "light");
    const draft = await loadDeckSettings(origin);
    const scoped = (key: string) => getProfileStorageKey(draft.activeProfileId, key);
    const marker = scoped(PROFILE_SETTINGS_INITIALIZED_KEY);
    const theme = scoped(SETTINGS_KEYS.theme);

    const deferred = () => {
      let resolve!: () => void;
      const promise = new Promise<void>(done => { resolve = done; });
      return { promise, resolve };
    };
    const entered = deferred();
    const release = deferred();
    const autosaveRequested = deferred();
    let lockQueue: Promise<unknown> = Promise.resolve();
    let requests = 0;
    const request = vi.fn((_key: string, operation: () => Promise<unknown>) => {
      const result = lockQueue.then(operation);
      lockQueue = result.catch(() => undefined);
      if (++requests === 2) autosaveRequested.resolve();
      return result;
    });
    vi.stubGlobal("navigator", { ...navigator, locks: { request } });
    const originalSet = chrome.storage.local.set as (items: Record<string, unknown>) => Promise<void>;
    chrome.storage.local.set = vi.fn(async items => {
      if (items[marker] === "true") {
        entered.resolve();
        await release.promise;
      }
      if (items[theme] === "dark") autosaveRequested.resolve();
      await originalSet(items);
    }) as typeof chrome.storage.local.set;

    const manual = saveDeckSettings({ ...draft, teamSlug: "manual-save" }, origin, draft.activeProfileId);
    await entered.promise;
    const autosave = saveDeckAppearance(draft.activeProfileId, { theme: "dark" });
    await autosaveRequested.promise;
    release.resolve();
    await Promise.all([manual, autosave]);

    expect(await loadDeckSettings(origin)).toMatchObject({ teamSlug: "manual-save", theme: "dark" });
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[0][0]).toBe(request.mock.calls[1][0]);
  });

  it("does not let a stale full settings draft overwrite newer saved appearance on the same initialized profile", async () => {
    const origin = "https://appearance.example.test";
    await saveDeckSettings({ ...DEFAULT_SETTINGS, serverUrl: origin, theme: "light" }, origin);
    const draft = await loadDeckSettings(origin);
    await saveDeckAppearance(draft.activeProfileId, { theme: "dark" });
    await saveDeckSettings({ ...draft, teamSlug: "manual-save" }, origin, draft.activeProfileId);
    expect(await loadDeckSettings(origin)).toMatchObject({ theme: "dark", teamSlug: "manual-save" });
  });

  it("loads the real fresh-install default and persists only the unified style", async () => {
    expect((await loadDeckSettings()).postDisplayStyle).toBe("standard");
    localValues.set(POST_DISPLAY_DEFAULT_STORAGE_KEY, "mattermost");
    expect((await loadDeckSettings()).postDisplayStyle).toBe("mattermost");
    localValues.set(SETTINGS_KEYS.compactMode, "true");
    expect((await loadDeckSettings()).postDisplayStyle).toBe("compact");
    const settings = await loadDeckSettings();
    await saveDeckSettings({ ...settings, postDisplayStyle: "standard", reversedPostOrder: true });
    expect(await loadDeckSettings()).toMatchObject({ postDisplayStyle: "standard", reversedPostOrder: true });
    expect([...localValues.entries()].filter(([key]) => key.startsWith(SETTINGS_KEYS.postDisplayStyle)).map(([, value]) => value)).toEqual(["standard"]);
    expect(localValues.get(SETTINGS_KEYS.compactMode)).toBe("true");
  });

  it("preserves existing modes and all preset IDs in profile storage, with Auto as fallback", async () => {
    const origin = "https://mattermost.example.test";
    expect((await loadDeckSettings(origin)).theme).toBe("mattermost");
    const modes = ["mattermost", "system", "light", "dark", ...DECK_THEME_PRESET_IDS] as const;
    for (const theme of modes) {
      await saveDeckSettings({ ...DEFAULT_SETTINGS, serverUrl: origin, theme }, origin);
      expect((await loadDeckSettings(origin)).theme).toBe(theme);
    }
    const { activeProfileId } = await loadDeckProfiles(origin);
    await chrome.storage.local.set({ [getProfileStorageKey(activeProfileId, SETTINGS_KEYS.theme)]: "constructor" });
    expect((await loadDeckSettings(origin)).theme).toBe("mattermost");
  });

  it("copies the folding limit between duplicated profiles but keeps other profiles at the default", async () => {
    const origin = "https://mattermost.example.test";
    const initial = await loadDeckSettings(origin);
    expect(initial.postFoldLines).toBe(6);
    await saveDeckSettings({ ...initial, serverUrl: origin, postFoldLines: 11 }, origin);
    const { activeProfileId } = await loadDeckProfiles(origin);
    const key = getProfileStorageKey(activeProfileId, SETTINGS_KEYS.postFoldLines);
    expect(localValues.get(key)).toBe("11");
    expect(localValues.has(SETTINGS_KEYS.postFoldLines)).toBe(false);
    const copy = await duplicateDeckProfile(activeProfileId);
    expect(copy).not.toBeNull();
    await switchDeckProfile(copy!.id);
    expect((await loadDeckSettings(origin)).postFoldLines).toBe(11);
    const other = await createDeckProfile("Other", origin);
    await switchDeckProfile(other.id);
    expect((await loadDeckSettings(origin)).postFoldLines).toBe(6);
    localValues.set(key, "invalid");
    await switchDeckProfile(activeProfileId);
    expect((await loadDeckSettings(origin)).postFoldLines).toBe(6);
  });

  it("defaults reaction visibility to on and retains the explicit choice per profile", async () => {
    const origin = "https://mattermost.example.test";
    const initial = await loadDeckSettings(origin);
    expect(initial.showPostReactions).toBe(true);
    await saveDeckSettings({ ...initial, serverUrl: origin, showPostReactions: false }, origin);
    const { activeProfileId: firstProfile } = await loadDeckProfiles(origin);
    expect((await loadDeckSettings(origin)).showPostReactions).toBe(false);
    const second = await createDeckProfile("Second", origin);
    await switchDeckProfile(second.id);
    expect((await loadDeckSettings(origin)).showPostReactions).toBe(true);
    await switchDeckProfile(firstProfile);
    expect((await loadDeckSettings(origin)).showPostReactions).toBe(false);
  });

  it("defaults the space between panes to 6px and keeps other choices with the profile", async () => {
    const origin = "https://mattermost.example.test";
    const initial = await loadDeckSettings(origin);
    expect(initial.paneGap).toBe(6);
    await saveDeckSettings({ ...initial, serverUrl: origin, paneGap: 7 }, origin);
    const { activeProfileId } = await loadDeckProfiles(origin);
    const key = getProfileStorageKey(activeProfileId, SETTINGS_KEYS.paneGap);
    expect(localValues.get(key)).toBe("7");
    expect(localValues.has(SETTINGS_KEYS.paneGap)).toBe(false);
    const copy = await duplicateDeckProfile(activeProfileId);
    expect(copy).not.toBeNull();
    await switchDeckProfile(copy!.id);
    expect((await loadDeckSettings(origin)).paneGap).toBe(7);
    const second = await createDeckProfile("Other", origin);
    await switchDeckProfile(second.id);
    expect((await loadDeckSettings(origin)).paneGap).toBe(6);
    await saveDeckSettings({ ...(await loadDeckSettings(origin)), serverUrl: origin, paneGap: 8 }, origin);
    expect((await loadDeckSettings(origin)).paneGap).toBe(8);
    await switchDeckProfile(activeProfileId);
    expect((await loadDeckSettings(origin)).paneGap).toBe(7);
    localValues.set(key, "invalid-gap");
    expect((await loadDeckSettings(origin)).paneGap).toBe(6);
  });

  it("defaults all three display preferences to Mattermost and keeps overrides scoped to the profile", async () => {
    const origin = "https://mattermost.example.test";
    const initial = await loadDeckSettings(origin);
    const follow = { teammateNamePreference: "mattermost", postClockPreference: "mattermost", postTimeZonePreference: "mattermost" };
    expect(initial).toMatchObject(follow);
    const override = { teammateNamePreference: "full_name", postClockPreference: "12h", postTimeZonePreference: "Asia/Tokyo" } as const;
    await saveDeckSettings({ ...initial, serverUrl: origin, ...override }, origin);
    const { activeProfileId: firstProfile } = await loadDeckProfiles(origin);
    expect(await loadDeckSettings(origin)).toMatchObject(override);
    const copy = await duplicateDeckProfile(firstProfile);
    expect(copy).not.toBeNull();
    await switchDeckProfile(copy!.id);
    expect(await loadDeckSettings(origin)).toMatchObject(override);
    const empty = await createDeckProfile("Unconfigured", origin);
    await switchDeckProfile(empty.id);
    expect(await loadDeckSettings(origin)).toMatchObject(follow);
    await switchDeckProfile(firstProfile);
    await chrome.storage.local.set({ [getProfileStorageKey(firstProfile, SETTINGS_KEYS.postTimeZonePreference)]: "Not/AZone" });
    expect(await loadDeckSettings(origin)).toMatchObject({ ...override, postTimeZonePreference: "mattermost" });
  });

  it("enables persistent mention caching by default while preserving an explicit opt-out", async () => {
    const origin = "https://mattermost.example.test";
    expect(DEFAULT_SETTINGS.persistMentionCache).toBe(true);
    expect((await loadDeckSettings(origin)).persistMentionCache).toBe(true);
    await saveDeckSettings({ ...DEFAULT_SETTINGS, serverUrl: origin, persistMentionCache: false }, origin);
    expect((await loadDeckSettings(origin)).persistMentionCache).toBe(false);
    const copy = await duplicateDeckProfile((await loadDeckProfiles(origin)).activeProfileId);
    expect(copy).not.toBeNull();
    expect((await loadDeckSettings(origin)).persistMentionCache).toBe(false);
  });

  it("persists every performance field locally across restart and profile copy/switch/delete", async () => {
    const origin = "https://mattermost.example.test";
    expect(await loadDeckSettings(origin)).toMatchObject(PERFORMANCE_DEFAULTS);
    const custom = Object.fromEntries(
      (Object.keys(PERFORMANCE_DEFAULTS) as (keyof PerformanceSettings)[])
        .map((key) => [key, PERFORMANCE_LIMITS[key].max]),
    ) as unknown as PerformanceSettings;
    await saveDeckSettings({ ...DEFAULT_SETTINGS, ...custom, serverUrl: origin }, origin);
    const original = (await loadDeckProfiles(origin)).activeProfileId;
    sessionValues.clear();
    vi.resetModules();
    const restartedSettings = await import("./settings");
    expect(await restartedSettings.loadDeckSettings(origin)).toMatchObject(custom);
    for (const key of Object.keys(custom) as (keyof PerformanceSettings)[]) {
      expect(localValues.get(getProfileStorageKey(original, SETTINGS_KEYS[key]))).toBe(String(custom[key]));
    }

    const copy = await duplicateDeckProfile(original);
    expect(copy).not.toBeNull();
    expect(await loadDeckSettings(origin)).toMatchObject(custom);
    await saveDeckSettings({ ...DEFAULT_SETTINGS, serverUrl: origin }, origin);
    await switchDeckProfile(original);
    expect(await loadDeckSettings(origin)).toMatchObject(custom);
    await switchDeckProfile(copy!.id);
    expect(await loadDeckSettings(origin)).toMatchObject(PERFORMANCE_DEFAULTS);
    await deleteDeckProfile(copy!.id);
    for (const key of Object.keys(custom) as (keyof PerformanceSettings)[]) {
      expect(localValues.has(getProfileStorageKey(copy!.id, SETTINGS_KEYS[key]))).toBe(false);
    }
  });

  it("copies the responsive preset and cache flag together and removes the copied settings on delete", async () => {
    const origin = "https://mattermost.example.test";
    const responsiveSettings = {
      ...DEFAULT_SETTINGS,
      ...RESPONSIVE_PERFORMANCE_PRESET,
      serverUrl: origin,
      persistMentionCache: true,
    };
    await saveDeckSettings(responsiveSettings, origin);
    const original = (await loadDeckProfiles(origin)).activeProfileId;
    const copy = await duplicateDeckProfile(original);
    expect(copy).not.toBeNull();
    expect(await loadDeckSettings(origin)).toMatchObject({
      ...RESPONSIVE_PERFORMANCE_PRESET,
      persistMentionCache: true,
    });
    const copiedCacheKey = getProfileStorageKey(copy!.id, SETTINGS_KEYS.persistMentionCache);
    expect(localValues.get(copiedCacheKey)).toBe("true");

    expect((await deleteDeckProfile(copy!.id)).deleted).toBe(true);
    expect(localValues.has(copiedCacheKey)).toBe(false);
    for (const field of Object.keys(RESPONSIVE_PERFORMANCE_PRESET) as (keyof PerformanceSettings)[]) {
      expect(localValues.has(getProfileStorageKey(copy!.id, SETTINGS_KEYS[field]))).toBe(false);
    }
    expect(await loadDeckSettings(origin)).toMatchObject({
      ...RESPONSIVE_PERFORMANCE_PRESET,
      persistMentionCache: true,
    });
    expect(localValues.get(getProfileStorageKey(original, SETTINGS_KEYS.persistMentionCache))).toBe("true");
  });

  it("clamps every performance field on save and falls back for malformed stored values", async () => {
    const origin = "https://mattermost.example.test";
    const keys = Object.keys(PERFORMANCE_DEFAULTS) as (keyof PerformanceSettings)[];
    for (const edge of ["min", "max"] as const) {
      const input = Object.fromEntries(keys.map((key) => [key, edge === "min" ? -100 : 100000]));
      await saveDeckSettings({ ...DEFAULT_SETTINGS, ...input, serverUrl: origin }, origin);
      const loaded = await loadDeckSettings(origin);
      for (const key of keys) expect(loaded[key]).toBe(PERFORMANCE_LIMITS[key][edge]);
    }
    const { activeProfileId } = await loadDeckProfiles(origin);
    for (const key of keys) localValues.set(getProfileStorageKey(activeProfileId, SETTINGS_KEYS[key]), "invalid");
    expect(await loadDeckSettings(origin)).toMatchObject(PERFORMANCE_DEFAULTS);
  });

  it("reloads subscriptions for a profile-scoped performance change", async () => {
    const origin = "https://mattermost.example.test";
    await saveDeckSettings({ ...DEFAULT_SETTINGS, serverUrl: origin }, origin);
    const { activeProfileId } = await loadDeckProfiles(origin);
    const listener = vi.fn();
    const unsubscribe = subscribeDeckSettings(listener);
    const handleChange = vi.mocked(chrome.storage.onChanged.addListener).mock.calls[0][0];
    const key = getProfileStorageKey(activeProfileId, SETTINGS_KEYS.apiMaxConcurrentRequests);
    localValues.set(key, "6");
    handleChange({ [key]: { oldValue: "3", newValue: "6" } }, "local");
    await vi.waitFor(() => expect(listener).toHaveBeenCalledWith(expect.objectContaining({ apiMaxConcurrentRequests: 6 })));
    unsubscribe();
    expect(chrome.storage.onChanged.removeListener).toHaveBeenCalledWith(handleChange);
  });

  it("defaults new font settings to 95 percent and preserves saved legacy and profile values", async () => {
    const origin = "https://mattermost.example.test";
    expect((await loadDeckSettings(origin)).fontScalePercent).toBe(95);

    localValues.set(SETTINGS_KEYS.fontScalePercent, "100");
    expect((await loadDeckSettings(origin)).fontScalePercent).toBe(100);

    for (const fontScalePercent of [90, 100, 120]) {
      await saveDeckSettings({ ...DEFAULT_SETTINGS, serverUrl: origin, fontScalePercent }, origin);
      expect((await loadDeckSettings(origin)).fontScalePercent).toBe(fontScalePercent);
    }
  });

  it("distinguishes the generated default profile from a user profile with the same name", async () => {
    const serverUrl = "https://mattermost.example.test";
    const generated = (await loadDeckProfiles(serverUrl)).profiles[0];
    const userCreated = await createDeckProfile("Default", serverUrl);

    expect(generated).toMatchObject({
      name: "Default",
      isBuiltInDefault: true,
    });
    expect(userCreated).toMatchObject({
      name: "Default",
      isBuiltInDefault: false,
    });

    const reloaded = await loadDeckProfiles(serverUrl);
    expect(reloaded.profiles.find((profile) => profile.id === generated.id)?.isBuiltInDefault).toBe(true);
    expect(reloaded.profiles.find((profile) => profile.id === userCreated.id)?.isBuiltInDefault).toBe(false);
  });

  it("does not translate a user-created Default profile after a legacy default was renamed", async () => {
    const origin = "https://mattermost.example.test";
    localValues.set(PROFILES_STORAGE_KEY, {
      version: 1,
      profiles: [
        {
          id: "renamed-built-in",
          name: "Work",
          origin,
          createdAt: 100,
          updatedAt: 300,
        },
        {
          id: "user-default",
          name: "Default",
          origin,
          createdAt: 200,
          updatedAt: 200,
        },
      ],
      activeProfileIdByOrigin: { [origin]: "renamed-built-in" },
      lastActiveProfileId: "renamed-built-in",
    });

    const registry = await loadDeckProfiles(origin);
    expect(registry.profiles).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "renamed-built-in", isBuiltInDefault: false }),
      expect.objectContaining({ id: "user-default", isBuiltInDefault: false }),
    ]));
  });

  it("publishes the active server URL and reloads the last active server profile from Options", async () => {
    const serverUrl = "https://mattermost.example.test/company/mattermost";
    await saveDeckSettings({ ...DEFAULT_SETTINGS, serverUrl, postDisplayStyle: "compact" }, serverUrl);

    const stored = await chrome.storage.local.get(null);
    expect(stored[SETTINGS_KEYS.serverUrl]).toBe(serverUrl);
    expect(Object.keys(stored)).toContainEqual(expect.stringMatching(/^mattermostDeck\.serverUrl\.v1\.profile\./));
    await expect(loadDeckSettings()).resolves.toMatchObject({ serverUrl, postDisplayStyle: "compact" });
  });

  it.each([
    ["persistent", "local", true],
    ["session-only", "session", false],
  ] as const)("keeps a cleared migrated %s PAT empty", async (_kind, area, persistPat) => {
    const origin = "https://mattermost.example.test";
    localValues.set(SETTINGS_KEYS.serverUrl, origin);
    (area === "local" ? localValues : sessionValues).set(SETTINGS_KEYS.wsPat, "legacy-secret-token");
    localValues.set(SETTINGS_KEYS.persistPat, persistPat ? "true" : "false");

    const migrated = await loadDeckSettings(origin);
    expect(migrated.wsPat).toBe("legacy-secret-token");
    await saveDeckSettings({ ...migrated, serverUrl: origin, wsPat: "" }, origin);

    await expect(loadDeckSettings(origin)).resolves.toMatchObject({ wsPat: "", persistPat });
    const { activeProfileId } = await loadDeckProfiles(origin);
    expect(localValues.get(getProfileStorageKey(activeProfileId, PROFILE_SETTINGS_INITIALIZED_KEY))).toBe("true");
  });

  it("keeps cleared team and keyword values empty after migrating legacy text settings", async () => {
    const origin = "https://mattermost.example.test";
    localValues.set(SETTINGS_KEYS.teamSlug, "old-team");
    localValues.set(SETTINGS_KEYS.highlightKeywords, "old keyword");

    const migrated = await loadDeckSettings(origin);
    expect(migrated).toMatchObject({
      teamSlug: "old-team", highlightKeywords: "old keyword", highlightOwnMentions: true, highlightBroadcastMentions: true,
    });
    await saveDeckSettings({ ...migrated, serverUrl: origin, teamSlug: "", highlightKeywords: "", highlightBroadcastMentions: false }, origin);

    await expect(loadDeckSettings(origin)).resolves.toMatchObject({
      teamSlug: "", highlightKeywords: "", highlightOwnMentions: true, highlightBroadcastMentions: false,
    });
    await expect(loadDeckSettings("https://other.example.test")).resolves.toMatchObject({
      highlightOwnMentions: true, highlightBroadcastMentions: true,
    });
  });

  it("does not fall back to a known legacy PAT on another server", async () => {
    localValues.set(SETTINGS_KEYS.serverUrl, "https://legacy.example.test");
    localValues.set(SETTINGS_KEYS.wsPat, "legacy-secret-token");
    localValues.set(SETTINGS_KEYS.persistPat, "true");

    await expect(loadDeckSettings("https://new.example.test")).resolves.toMatchObject({ wsPat: "" });
  });

  it.each([false, true])("does not carry a PAT to another host or port, and restores the original (persistent=%s)", async persistPat => {
    const first = "https://a.example.test/mm";
    const second = "https://b.example.test:8443/mm";
    const third = "https://a.example.test:8443/mm";
    await saveDeckSettings({ ...DEFAULT_SETTINGS, serverUrl: first, wsPatServerUrl: first, wsPat: "fixture-first", persistPat }, first);
    const a = await loadDeckSettings(first);
    expect(a).toMatchObject({ wsPat: "fixture-first", wsPatServerUrl: first, persistPat });
    for (const url of [second, third]) {
      await saveDeckSettings({ ...a, serverUrl: url }, url);
      await expect(loadDeckSettings(url)).resolves.toMatchObject({ serverUrl: url, wsPat: "" });
    }
    await saveDeckSettings(a, first);
    await expect(loadDeckSettings(first)).resolves.toMatchObject({ wsPat: "fixture-first", persistPat });
  });

  it("binds tokens to the canonical base path, even under the same origin", async () => {
    const first = "https://mm.example.test/tenant-a";
    const second = "https://mm.example.test/tenant-b";
    await saveDeckSettings({ ...DEFAULT_SETTINGS, serverUrl: first + "/", wsPatServerUrl: first, wsPat: "fixture-a" }, first);
    const a = await loadDeckSettings(first);
    expect(a.wsPat).toBe("fixture-a");
    const switched = changeDeckServerUrl(a, a, second);
    expect(switched).toMatchObject({ wsPat: "", wsPatServerUrl: "" });
    expect(changeDeckServerUrl(switched, a, first + "/")).toMatchObject({ wsPat: "fixture-a", wsPatServerUrl: first });
    // Even a caller with a stale draft cannot move an A credential to B.
    await saveDeckSettings({ ...a, serverUrl: second }, first);
    await expect(loadDeckSettings(second)).resolves.toMatchObject({ serverUrl: second, wsPat: "" });
  });

  it("keeps an old persistent credential scoped during publication of a new base path", async () => {
    const first = "https://mm.example.test/tenant-a";
    const second = "https://mm.example.test/tenant-b";
    await saveDeckSettings({ ...DEFAULT_SETTINGS, serverUrl: first }, first);
    const { activeProfileId } = await loadDeckProfiles(first);
    const scopedUrl = getProfileStorageKey(activeProfileId, SETTINGS_KEYS.serverUrl);
    const localPat = getProfileStorageKey(activeProfileId, SETTINGS_KEYS.wsPat);
    localValues.set(localPat, "fixture-old-format");
    localValues.set(getProfileStorageKey(activeProfileId, SETTINGS_KEYS.persistPat), "true");
    const before = await loadDeckSettings(first);
    expect(before.wsPat).toBe("fixture-old-format");

    const set = vi.mocked(chrome.storage.local.set);
    const originalSet = set.getMockImplementation() as (values: Record<string, unknown>) => Promise<void>;
    let observed = false;
    set.mockImplementation(async values => {
      await originalSet(values);
      if ((values as Record<string, unknown>)[scopedUrl] !== second) return;
      observed = true;
      await expect(loadDeckSettings(second)).resolves.toMatchObject({ serverUrl: second, wsPat: "" });
    });
    await saveDeckSettings(changeDeckServerUrl(before, before, second), second);
    expect(observed).toBe(true);
    expect(localValues.has(localPat)).toBe(false);
  });

  it("preserves the destination's session-only token when switching without new credentials", async () => {
    const aUrl = "https://a.example.test";
    const bUrl = "https://b.example.test";
    await saveDeckSettings({ ...DEFAULT_SETTINGS, serverUrl: aUrl, wsPatServerUrl: aUrl, wsPat: "fixture-a", persistPat: true }, aUrl);
    await saveDeckSettings({ ...DEFAULT_SETTINGS, serverUrl: bUrl, wsPatServerUrl: bUrl, wsPat: "fixture-b" }, bUrl);
    const a = await loadDeckSettings(aUrl);
    await saveDeckSettings(changeDeckServerUrl(a, a, bUrl), bUrl);
    await expect(loadDeckSettings(bUrl)).resolves.toMatchObject({ wsPat: "fixture-b", persistPat: false });
    const { activeProfileId } = await loadDeckProfiles(bUrl);
    expect(localValues.has(getProfileStorageKey(activeProfileId, SETTINGS_KEYS.wsPat))).toBe(false);
  });

  it("does not associate an unscoped legacy PAT with a URL merely mirrored later", async () => {
    const aUrl = "https://legacy.example.test/a";
    const bUrl = "https://next.example.test/b";
    localValues.set(SETTINGS_KEYS.serverUrl, aUrl);
    localValues.set(SETTINGS_KEYS.wsPat, "legacy-fixture");
    localValues.set(SETTINGS_KEYS.persistPat, "true");
    const a = await loadDeckSettings(aUrl);
    expect(a.wsPat).toBe("legacy-fixture");
    await saveDeckSettings({ ...a, serverUrl: bUrl }, bUrl);
    const fresh = await createDeckProfile("Independent", bUrl);
    await switchDeckProfile(fresh.id);
    await expect(loadDeckSettings(bUrl)).resolves.toMatchObject({ wsPat: "" });
    await expect(loadDeckSettings(aUrl)).resolves.toMatchObject({ wsPat: "legacy-fixture", wsPatServerUrl: aUrl });
  });

  it("does not require a storage write to load valid legacy credentials", async () => {
    const aUrl = "https://legacy.example.test/a";
    const bUrl = "https://next.example.test/b";
    await loadDeckProfiles(aUrl);
    localValues.set(SETTINGS_KEYS.serverUrl, aUrl);
    localValues.set(SETTINGS_KEYS.wsPat, "fixture-legacy-a");
    localValues.set(SETTINGS_KEYS.persistPat, "true");
    const set = vi.mocked(chrome.storage.local.set);
    const originalSet = set.getMockImplementation() as (values: Record<string, unknown>) => Promise<void>;
    set.mockImplementation(async values => {
      if ("mattermostDeck.legacyPatScope.v1" in values) throw new Error("could not bind legacy credential");
      await originalSet(values);
    });
    const a = await loadDeckSettings(aUrl);
    expect(a.wsPat).toBe("fixture-legacy-a");
    await expect(saveDeckSettings(changeDeckServerUrl(a, a, bUrl), bUrl)).rejects.toThrow("could not bind legacy credential");
    expect(localValues.get(SETTINGS_KEYS.serverUrl)).toBe(aUrl);
  });

  it("rejects unscoped credentials without a saved server", async () => {
    const url = "https://first.example.test";
    localValues.set(SETTINGS_KEYS.wsPat, "unbound-fixture");
    localValues.set(SETTINGS_KEYS.persistPat, "true");
    await expect(loadDeckSettings(url)).resolves.toMatchObject({ wsPat: "" });
    await saveDeckSettings({ ...DEFAULT_SETTINGS, serverUrl: url }, url);
    await expect(loadDeckSettings(url)).resolves.toMatchObject({ wsPat: "" });
  });

  it("does not write profile settings when session credential storage fails", async () => {
    const origin = "https://mattermost.example.test";
    const { activeProfileId } = await loadDeckProfiles(origin);
    vi.mocked(chrome.storage.session.remove).mockRejectedValueOnce(new Error("session unavailable"));

    await expect(saveDeckSettings({ ...DEFAULT_SETTINGS, serverUrl: origin }, origin)).rejects.toThrow("session unavailable");
    expect(localValues.has(getProfileStorageKey(activeProfileId, PROFILE_SETTINGS_INITIALIZED_KEY))).toBe(false);
  });

  it("makes the last explicitly saved connection profile authoritative after A/B/A", async () => {
    const urls = ["https://a.example.test", "https://b.example.test", "https://a.example.test"];

    for (const serverUrl of urls) {
      await saveDeckSettings({ ...DEFAULT_SETTINGS, serverUrl }, serverUrl);
    }

    const registry = localValues.get(PROFILES_STORAGE_KEY) as {
      profiles: Array<{ id: string; origin: string }>;
      lastActiveProfileId: string;
    };
    const lastActive = registry.profiles.find((profile) => profile.id === registry.lastActiveProfileId);
    expect(lastActive?.origin).toBe("https://a.example.test");
    expect(localValues.get(getProfileStorageKey(lastActive!.id, SETTINGS_KEYS.serverUrl))).toBe("https://a.example.test");
    expect(localValues.get(SETTINGS_KEYS.serverUrl)).toBe("https://a.example.test");
  });

  it("preserves the system language as a preference and does not persist the detected locale", async () => {
    const settings = await loadDeckSettings();
    expect(settings.language).toBe("system");
    await saveDeckSettings(settings);
    const keys = [...localValues.keys()].filter(key => key.startsWith(SETTINGS_KEYS.language));
    expect(keys.map(key => localValues.get(key))).toContain("system");
    await saveDeckSettings({ ...settings, language: "ja" });
    expect((await loadDeckSettings()).language).toBe("ja");
  });

  it("resolves storage profile only once per settings snapshot", async () => {
    const localGet = vi.mocked(chrome.storage.local.get);
    await loadDeckSettings();
    expect(localGet.mock.calls.filter(([key]) => key === PROFILES_STORAGE_KEY)).toHaveLength(1);
  });

  it("enables thread layout adjustment by default and persists an opt-out per profile", async () => {
    await expect(loadDeckSettings()).resolves.toMatchObject({
      autoAdjustThreadLayout: true,
    });

    const serverUrl = "https://mattermost.example.test/company/mattermost";
    await saveDeckSettings({
      ...DEFAULT_SETTINGS,
      serverUrl,
      autoAdjustThreadLayout: false,
    }, serverUrl);

    const stored = await chrome.storage.local.get(null);
    const scopedKey = Object.keys(stored).find((key) => (
      key.startsWith(`${SETTINGS_KEYS.autoAdjustThreadLayout}.profile.`)
    ));
    expect(scopedKey).toBeDefined();
    expect(stored[scopedKey!]).toBe("false");
    await expect(loadDeckSettings()).resolves.toMatchObject({
      autoAdjustThreadLayout: false,
    });
  });

  it("migrates the former default routes once for the active profile", async () => {
    const { activeProfileId } = await loadDeckProfiles();
    const allowedRouteKindsKey = getProfileStorageKey(
      activeProfileId,
      SETTINGS_KEYS.allowedRouteKinds,
    );
    const migrationMarkerKey = getProfileStorageKey(
      activeProfileId,
      SETTINGS_KEYS.allowedRouteKindsThreadsMigration,
    );
    localValues.set(allowedRouteKindsKey, "channels,messages,pl");

    await expect(loadDeckSettings()).resolves.toMatchObject({
      allowedRouteKinds: "channels,messages,pl,threads",
    });
    expect(localValues.get(allowedRouteKindsKey)).toBe("channels,messages,pl,threads");
    expect(localValues.get(migrationMarkerKey)).toBe("true");

    localValues.set(allowedRouteKindsKey, "channels,messages,pl");
    await expect(loadDeckSettings()).resolves.toMatchObject({
      allowedRouteKinds: "channels,messages,pl",
    });
  });

  it("marks an explicit three-route save as migrated and keeps Threads disabled", async () => {
    const serverUrl = "https://mattermost.example.test/company/mattermost";
    await saveDeckSettings({
      ...DEFAULT_SETTINGS,
      serverUrl,
      allowedRouteKinds: "channels,messages,pl",
    }, serverUrl);

    const { activeProfileId } = await loadDeckProfiles(serverUrl);
    const allowedRouteKindsKey = getProfileStorageKey(
      activeProfileId,
      SETTINGS_KEYS.allowedRouteKinds,
    );
    const migrationMarkerKey = getProfileStorageKey(
      activeProfileId,
      SETTINGS_KEYS.allowedRouteKindsThreadsMigration,
    );
    expect(localValues.get(allowedRouteKindsKey)).toBe("channels,messages,pl");
    expect(localValues.get(migrationMarkerKey)).toBe("true");
    await expect(loadDeckSettings(serverUrl)).resolves.toMatchObject({
      allowedRouteKinds: "channels,messages,pl",
    });
  });

  it("mirrors the selected profile URL when profiles use different subpaths on one origin", async () => {
    const firstServerUrl = "https://mattermost.example.test/company/one";
    const secondServerUrl = "https://mattermost.example.test/company/two";

    await saveDeckSettings({ ...DEFAULT_SETTINGS, serverUrl: firstServerUrl }, firstServerUrl);
    const firstProfile = (await loadDeckProfiles(firstServerUrl)).profiles[0];
    const secondProfile = await createDeckProfile("Second", firstServerUrl);
    await switchDeckProfile(secondProfile.id);
    await saveDeckSettings({ ...DEFAULT_SETTINGS, serverUrl: secondServerUrl }, firstServerUrl);

    await switchDeckProfile(firstProfile.id);
    expect(localValues.get(SETTINGS_KEYS.serverUrl)).toBe(firstServerUrl);

    await switchDeckProfile(secondProfile.id);
    expect(localValues.get(SETTINGS_KEYS.serverUrl)).toBe(secondServerUrl);
    await expect(loadDeckSettings(firstServerUrl)).resolves.toMatchObject({ serverUrl: secondServerUrl });
  });
});
