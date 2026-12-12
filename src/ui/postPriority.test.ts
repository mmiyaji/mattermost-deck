import { describe, expect, it } from "vitest";
import type { MattermostPost } from "../mattermost/api";
import { getPostPriority } from "./postPriority";

describe("native post priority", () => {
  it.each(["important", "urgent"] as const)("uses server-supplied %s", priority => {
    expect(getPostPriority({ metadata: { priority: { priority, requested_ack: true } } })).toBe(priority);
  });
  it.each([undefined, null, "", "standard", "future", "URGENT"])("does not render the value %s", priority => {
    expect(getPostPriority({ metadata: { priority: { priority } } })).toBeUndefined();
  });
  it("accepts missing and legacy metadata without inferring priority", () => {
    expect(getPostPriority({})).toBeUndefined();
    expect(getPostPriority({ metadata: { priority: null } })).toBeUndefined();
    const normal: MattermostPost = { id: "p", user_id: "u", channel_id: "c", create_at: 1,
      message: "URGENT", props: { priority: "urgent" } };
    expect(getPostPriority(normal)).toBeUndefined();
  });
  it("does not turn replies, deleted posts, or system notices into priority posts", () => {
    const metadata = { priority: { priority: "urgent" } };
    for (const post of [{ root_id: "root" }, { delete_at: 1 }, { type: "system_join_channel" }]) {
      expect(getPostPriority({ ...post, metadata })).toBeUndefined();
    }
  });
});
