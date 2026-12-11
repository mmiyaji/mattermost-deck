import { describe, expect, it } from "vitest";
import { getConfirmedPostThread } from "./PostThreadAction";

describe("quiet thread affordance", () => {
  it("requires a real parent or a positive server count", () => {
    expect(getConfirmedPostThread({ id: "parent" })).toBeNull();
    expect(getConfirmedPostThread({ id: "parent", reply_count: 0 })).toBeNull();
    expect(getConfirmedPostThread({ id: "parent", reply_count: -1 })).toBeNull();
    expect(getConfirmedPostThread({ id: "parent", reply_count: Infinity })).toBeNull();
    expect(getConfirmedPostThread({ id: "parent", reply_count: 3 })).toEqual({ rootId: "parent", isReply: false, replyCount: 3 });
    expect(getConfirmedPostThread({ id: "reply", root_id: "parent" })).toEqual({ rootId: "parent", isReply: true });
  });
  it("keeps the action off system and deleted rows", () => {
    expect(getConfirmedPostThread({ id: "parent", reply_count: 3, delete_at: 4 })).toBeNull();
    expect(getConfirmedPostThread({ id: "parent", reply_count: 3, type: "system_join_channel" })).toBeNull();
    expect(getConfirmedPostThread({ id: "parent", root_id: "parent" })).toBeNull();
    expect(getConfirmedPostThread({ id: "parent", root_id: " /fake " })).toBeNull();
  });
});
