import { describe, expect, it } from "vitest";
import type { MattermostPost } from "../mattermost/api";
import { indexReplySources, replySourcePreview, resolveReplySource } from "./replySource";

const parent: MattermostPost = { id: "root", message: "**確認**をお願いします。", channel_id: "channel", user_id: "author", create_at: 1 };
const reply: MattermostPost = { ...parent, id: "reply", root_id: "root", message: "了解です", create_at: 2 };

describe("reply source previews", () => {
  it("can use a loaded parent filtered out of the current pane view", () => {
    expect(resolveReplySource(reply, indexReplySources([reply, parent], [reply]))).toBe(parent);
    expect(resolveReplySource(reply, indexReplySources([reply], [reply]))).toBeUndefined();
  });
  it("uses related posts only when the current snapshot has no parent", () => {
    const context = new Map([[parent.id, parent]]);
    expect(resolveReplySource(reply, indexReplySources([reply], [reply], context))).toBe(parent);
    const latest = { ...parent, delete_at: 3 };
    expect(resolveReplySource(reply, indexReplySources([latest, reply], [reply], context))).toBeUndefined();
  });
  it("rejects foreign, system, nested, empty and mismatched parents", () => {
    for (const other of [
      { ...parent, channel_id: "unrelated" },
      { ...parent, type: "system_join_channel" },
      { ...parent, root_id: "foreign_root" },
      { ...parent, message: "\n " },
      { ...parent, id: "unrelated" },
    ]) expect(resolveReplySource(reply, new Map([[parent.id, other]]))).toBeUndefined();
    expect(resolveReplySource(parent, new Map([[parent.id, parent]]))).toBeUndefined();
  });
  it("flattens Markdown and whitespace without leaking a named link's URL", () => {
    const post = { ...parent, message: "**確認**\n [手順](https://example.com/internal) :thumbsup:" };
    expect(replySourcePreview(post, null)).toEqual({ brief: "確認 手順 👍", inline: "確認 手順 👍" });
    post.message = "編集済み";
    expect(replySourcePreview(post, null)).toEqual({ brief: "編集済み", inline: "編集済み" });
  });
  it("caps previews without splitting emoji grapheme clusters", () => {
    const emoji = "👩🏽‍💻";
    const preview = replySourcePreview({ ...parent, message: emoji.repeat(130) }, null);
    expect(preview.brief).toBe(emoji.repeat(100) + "…");
    expect(preview.inline).toBe(emoji.repeat(130));
    expect(replySourcePreview({ ...parent, message: "a".repeat(4096) }, null).inline).toBe("a".repeat(384) + "…");
  });
});
