import { describe, expect, it } from "vitest";
import type { PostReactionWriteState } from "../mattermost/postReactionWrites";
import { reactionDetailView } from "./postReactionDetailView";

const rows = [{ post_id: "post", user_id: "me", emoji_name: "heart" }];
const base = {
  postId: "post", revision: 3, checked: { postId: "post", revision: 3, snapshot: 2, rows },
  writeSnapshot: 2, allowFetch: true, refreshingDetails: false, failedRead: null, localWriteFailed: false,
};

describe("reaction detail actions", () => {
  it("uses the same confirmed details across equivalent post objects", () => {
    expect(reactionDetailView(base)).toMatchObject({ canWrite: true, visibleRows: rows });
  });

  it("treats a newer post revision as stale, not a failed read, even after our successful write", () => {
    const write = { revision: 3, status: "success", rows } as const;
    expect(reactionDetailView({ ...base, writeSnapshot: write })).toMatchObject({ canWrite: true });
    expect(reactionDetailView({ ...base, writeSnapshot: write, revision: 4 }))
      .toMatchObject({ visibleRows: undefined, canWrite: false, readStatus: "stale" });
    expect(reactionDetailView({ ...base, failedRead: base.checked })).toMatchObject({ canWrite: false, readStatus: "failed" });
  });

  it("surfaces a failed write from another pane and enables actions only after a fresh read", () => {
    const failed = { revision: 3, status: "failed", rows } as const;
    expect(reactionDetailView({ ...base, writeSnapshot: failed })).toMatchObject({ writeFailed: true, canWrite: false });
    expect(reactionDetailView({ ...base, checked: { ...base.checked, snapshot: failed }, writeSnapshot: failed }))
      .toMatchObject({ writeFailed: false, canWrite: true, visibleRows: rows });
  });

  it("drops old rows on privacy reset and waits for current confirmed details", () => {
    expect(reactionDetailView({ ...base, writeSnapshot: 3 })).toMatchObject({ readStatus: "stale", visibleRows: undefined, canWrite: false });
    expect(reactionDetailView({ ...base, writeSnapshot: 3, checked: { ...base.checked, snapshot: 3 } }))
      .toMatchObject({ canWrite: true, visibleRows: rows });
    expect(reactionDetailView({ ...base, writeSnapshot: undefined })).toMatchObject({ canWrite: false });
  });

  it("does not surface a rejected read after its revision or privacy epoch has changed", () => {
    const failed = { ...base, checked: null, failedRead: base.checked };
    expect(reactionDetailView(failed)).toMatchObject({ canWrite: false, readStatus: "failed" });
    expect(reactionDetailView({ ...failed, revision: 4 })).toMatchObject({ canWrite: false, readStatus: "stale" });
    expect(reactionDetailView({ ...failed, writeSnapshot: 3 })).toMatchObject({ canWrite: false, readStatus: "stale" });
  });

  it("never enables an unverified or pending action", () => {
    const writeSnapshot: PostReactionWriteState = { revision: 3, status: "pending", rows };
    expect(reactionDetailView({ ...base, writeSnapshot })).toMatchObject({ writePending: true, canWrite: false });
    expect(reactionDetailView({ ...base, refreshingDetails: true })).toMatchObject({ canWrite: false, readStatus: undefined });
    expect(reactionDetailView({ ...base, allowFetch: false })).toMatchObject({ canWrite: false });
  });
});
