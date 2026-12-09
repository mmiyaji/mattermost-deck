import { describe, expect, it } from "vitest";
import type { MattermostPost } from "../mattermost/api";
import { groupPostReactions } from "./postReactionGroups";

const post: MattermostPost = { id: "post", channel_id: "channel", user_id: "author", message: "message", create_at: 1 };
const one = { post_id: post.id, user_id: "author", emoji_name: "+1" };
const own = { post_id: post.id, user_id: "me", emoji_name: "+1" };

describe("post reaction summary", () => {
  it("counts distinct users, keeps the API order, and identifies my reaction", () => {
    const reactions = [one, one, own, { ...one, emoji_name: "heart" }];
    expect(groupPostReactions({ ...post, metadata: { reactions } }, undefined, "me"))
      .toMatchObject([{ name: "+1", unicode: "👍", count: 2, mine: true, userIds: ["author", "me"] },
        { name: "heart", unicode: "❤️", count: 1, mine: false, userIds: ["author"] }]);
  });

  it("prefers workspace emoji images, validates image IDs, and rejects mismatched posts", () => {
    const id = "e".repeat(26);
    const reactions = [{ ...one, emoji_name: "ship_it" }, { ...one, emoji_name: "custom" }, { ...own, post_id: "other" }];
    expect(groupPostReactions({
      ...post, metadata: { reactions, emojis: [{ name: "ship_it", id }, { name: "custom", id: "../invalid" }] },
    }, undefined)).toEqual([
      { name: "ship_it", customEmojiId: id, count: 1, mine: false, userIds: ["author"] },
      { name: "custom", customEmojiId: undefined, count: 1, mine: false, userIds: ["author"] },
    ]);
  });

  it("uses the fallback only when the post metadata has no reaction list", () => {
    expect(groupPostReactions(post, [one])).toHaveLength(1);
    expect(groupPostReactions({ ...post, metadata: { reactions: [] } }, [one])).toEqual([]);
  });

  it("keeps built-in emoji with names longer than the custom name limit", () => {
    const emoji_name = "man_and_woman_holding_hands_light_skin_tone_medium_light_skin_tone";
    expect(groupPostReactions(post, [{ ...one, emoji_name }])).toMatchObject([{ name: emoji_name, unicode: "👩🏻‍🤝‍👨🏼", count: 1 }]);
  });
});
