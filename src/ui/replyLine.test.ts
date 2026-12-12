import { describe, expect, it } from "vitest";
import type { MattermostPost } from "../mattermost/api";
import { indexReplyParticipation, isReplyLineEmphasized } from "./replyLine";

const viewer = "viewer";
const root: MattermostPost = { id: "root", user_id: viewer, channel_id: "one", create_at: 10, message: "" };
const reply: MattermostPost = { ...root, id: "reply", user_id: "other", root_id: root.id, create_at: 20, message: "@viewer hello" };
const own: MattermostPost = { ...reply, id: "mine", user_id: viewer, create_at: 30 };
const otherRoot: MattermostPost = { ...root, user_id: "other" };
const unrelated: MattermostPost = { ...own, channel_id: "two" };

describe("reply line emphasis", () => {
  it("follows the Mattermost notification setting, not a raw mention", () => {
    const index = indexReplyParticipation([root, reply], viewer, "root");
    expect(isReplyLineEmphasized(reply, root, index, viewer, "root")).toBe(true);
    expect(isReplyLineEmphasized(reply, otherRoot, index, viewer, "root")).toBe(false);
    expect(isReplyLineEmphasized(reply, root, index, viewer, "any")).toBe(true);
    for (const mode of ["never", undefined]) expect(isReplyLineEmphasized(reply, root, index, viewer, mode)).toBe(false);
  });
  it("counts another person’s replies in known threads I replied to, only in any mode", () => {
    const index = indexReplyParticipation([otherRoot, reply, own], viewer, "any");
    expect(isReplyLineEmphasized(reply, otherRoot, index, viewer, "any")).toBe(true);
    expect(isReplyLineEmphasized(reply, otherRoot, index, viewer, "root")).toBe(false);
    expect(isReplyLineEmphasized(own, root, index, viewer, "any")).toBe(false);
    expect(isReplyLineEmphasized({ ...own, props: { from_webhook: true } }, root, index, viewer, "any")).toBe(true);
  });
  it("fails muted for missing, invalid, stale, or mismatched channel context", () => {
    const tombstone = { ...own, delete_at: 31 };
    const index = indexReplyParticipation([tombstone, unrelated], viewer, "any", new Map([[own.id, own]]));
    expect(isReplyLineEmphasized(reply, undefined, index, viewer, "any")).toBe(false);
    expect(isReplyLineEmphasized(reply, { ...root, channel_id: "two" }, index, viewer, "root")).toBe(false);
    expect(isReplyLineEmphasized(reply, { ...root, delete_at: 31 }, index, viewer, "root")).toBe(false);
    expect(isReplyLineEmphasized(root, undefined, index, viewer, "any")).toBe(false);
  });
});
