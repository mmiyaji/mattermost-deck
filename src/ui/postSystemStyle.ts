import type { MattermostPost } from "../mattermost/api";

// Upstream also retained a legacy join/leave type. Keep scope to membership
// activity, not generic system posts, bots, or messages that resemble a notice.
const joinLeaveTypes = new Set([
  "system_join_leave", "system_join_channel", "system_guest_join_channel",
  "system_leave_channel", "system_join_team", "system_leave_team",
]);

export function isJoinLeaveNotice(post: Pick<MattermostPost, "type">): boolean {
  return post.type !== undefined && joinLeaveTypes.has(post.type);
}
