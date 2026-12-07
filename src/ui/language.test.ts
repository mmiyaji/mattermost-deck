import { describe, expect, it } from "vitest";
import { normaliseDeckLanguage, normaliseDeckLanguagePreference, resolveDeckLanguage } from "./language";

describe("Deck language resolution", () => {
  it.each([
    ["ja-JP", "ja"],
    ["en_US", "en"],
    ["de-AT", "de"],
    ["fr-CA", "fr"],
    ["zh-Hans-CN", "zh-CN"],
    ["zh-SG", "zh-CN"],
    ["ru-RU", "ru"],
    ["uk-UA", "uk"],
    ["es-419", "es"],
    ["ko-KR", "ko"],
  ] as const)("normalises %s to %s", (input, expected) => {
    expect(normaliseDeckLanguage(input)).toBe(expected);
  });

  it("prefers a saved language over Chrome and navigator languages", () => {
    expect(resolveDeckLanguage("fr", "de-DE", ["ja-JP"])).toBe("fr");
  });

  it("uses the Chrome UI language before navigator for empty storage", () => {
    expect(resolveDeckLanguage(undefined, "de-DE", ["fr-FR"])).toBe("de");
  });

  it("uses navigator after an unsupported Chrome UI language and otherwise English", () => {
    expect(resolveDeckLanguage(undefined, "it-IT", ["ja-JP"])).toBe("ja");
    expect(resolveDeckLanguage(undefined, "it-IT", ["pt-PT"])).toBe("en");
  });
});

it("follows the primary browser UI language and falls back to English when it is unsupported", () => {
  expect(resolveDeckLanguage("system", "ja-JP", ["de-DE"])).toBe("ja");
  expect(resolveDeckLanguage("system", "it-IT", ["ja-JP"])).toBe("en");
  expect(resolveDeckLanguage("system", "", ["ko-KR", "ja-JP"])).toBe("ko");
  expect(resolveDeckLanguage("system", "", ["pt-PT", "ja-JP"])).toBe("en");
  expect(resolveDeckLanguage("ja", "it-IT", ["en-US"])).toBe("ja");
  expect(normaliseDeckLanguagePreference(undefined)).toBe("system");
});
