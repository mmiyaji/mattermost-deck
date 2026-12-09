import { describe, expect, it } from "vitest";
import { getReactionEmoji, replaceEmojiShortcodes } from "./emoji";
import mattermostEmojiCatalog from "./mattermostEmojiCatalog.json";

describe("replaceEmojiShortcodes", () => {
  it("converts known shortcodes and Mattermost aliases", () => {
    expect(replaceEmojiShortcodes("done :tada: :+1: :thumbsup: :white_check_mark:")).toBe("done 🎉 👍 👍 ✅");
  });
  it("keeps unknown and custom names, times and plain text unchanged", () => {
    expect(replaceEmojiShortcodes("at 10:30:45 :my_custom_emoji: :unknown:")).toBe("at 10:30:45 :my_custom_emoji: :unknown:");
    expect(replaceEmojiShortcodes("no codes here")).toBe("no codes here");
  });
});

describe("reaction emoji flags", () => {
  it.each([
    ["flag-af", "1f1e6-1f1eb"], ["afghanistan", "1f1e6-1f1eb"], ["flag-jp", "1f1ef-1f1f5"],
    ["jp", "1f1ef-1f1f5"], ["flag-eu", "1f1ea-1f1fa"], ["flag-un", "1f1fa-1f1f3"],
    ["flag-scotland", "1f3f4-e0067-e0062-e0073-e0063-e0074-e007f"],
    ["rainbow-flag", "1f3f3-fe0f-200d-1f308"],
  ])("uses Mattermost's flag asset for %s", (name, asset) => {
    expect(getReactionEmoji(name)).toMatchObject({ systemAsset: asset });
  });

  it("leaves unknown names alone and needs no image for ordinary emoji", () => {
    expect(getReactionEmoji("flag-zz")).toBeUndefined();
    expect(getReactionEmoji("team_stamp")).toBeUndefined();
    expect(getReactionEmoji("heart")).toEqual({ unicode: "❤️" });
  });
});

describe("Mattermost reaction names", () => {
  it("resolves expressions whose Mattermost aliases differ from the generic emoji library", () => {
    expect(getReactionEmoji("shushing_face")).toEqual({ unicode: "🤫" });
    expect(getReactionEmoji("face_with_finger_covering_closed_lips")).toEqual({ unicode: "🤫" });
    expect(getReactionEmoji("face_with_raised_eyebrow")).toEqual({ unicode: "🤨" });
    expect(getReactionEmoji("mattermost")).toEqual({ systemAsset: "mattermost" });
  });

  it("resolves every catalog shortcode to the corresponding sequence or host asset", () => {
    const expected = new Map<string, string>();
    for (const [code, aliases] of mattermostEmojiCatalog.entries) {
      for (const alias of aliases.split(" ")) expected.set(alias, code);
    }
    expect(expected.size).toBeGreaterThan(4_000);
    const mismatched: string[] = [];
    for (const [name, code] of expected) {
      const emoji = getReactionEmoji(name);
      const actual = emoji?.systemAsset ? "!" + emoji.systemAsset
        : Array.from(emoji?.unicode ?? "", character => character.codePointAt(0)!.toString(16).padStart(4, "0")).join("-");
      if (actual !== code) mismatched.push(name);
    }
    expect(mismatched).toEqual([]);
  });
});
