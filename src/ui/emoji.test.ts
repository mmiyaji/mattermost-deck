import { describe, expect, it } from "vitest";
import { getReactionEmoji, replaceEmojiShortcodes } from "./emoji";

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
    expect(getReactionEmoji(name)).toMatchObject({ flagAsset: asset });
  });

  it("leaves unknown names alone and needs no image for ordinary emoji", () => {
    expect(getReactionEmoji("flag-zz")).toBeUndefined();
    expect(getReactionEmoji("team_stamp")).toBeUndefined();
    expect(getReactionEmoji("heart")).toEqual({ unicode: "❤️" });
  });
});
