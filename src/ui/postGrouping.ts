import type { MattermostPost } from "../mattermost/api";
import { isJoinLeaveNotice } from "./postSystemStyle";

export const POST_GROUPING_MAX_GAP_MS = 5 * 60 * 1000;

function getThreadKey(post: MattermostPost): string {
  return post.root_id?.trim() ? `thread:${post.root_id}` : `channel:${post.channel_id}`;
}

export function shouldGroupAdjacentPosts(
  previousPost: MattermostPost | null | undefined,
  currentPost: MattermostPost,
  maxGapMs = POST_GROUPING_MAX_GAP_MS,
): boolean {
  if (!previousPost || isJoinLeaveNotice(previousPost) || isJoinLeaveNotice(currentPost)) {
    return false;
  }

  if (previousPost.user_id !== currentPost.user_id || previousPost.channel_id !== currentPost.channel_id) {
    return false;
  }

  if (getThreadKey(previousPost) !== getThreadKey(currentPost)) {
    return false;
  }

  return Math.abs(previousPost.create_at - currentPost.create_at) <= maxGapMs;
}
