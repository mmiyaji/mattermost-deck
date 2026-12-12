import type { MattermostPost } from "../mattermost/api";

export type PostPriority = "important" | "urgent";

/** Only native root-post metadata controls the badge. No text or props inference. */
export function getPostPriority(post: Pick<MattermostPost, "metadata" | "root_id" | "type" | "delete_at">): PostPriority | undefined {
  if (post.root_id || post.type?.startsWith("system_") || (post.delete_at ?? 0) > 0) return undefined;
  const priority = post.metadata?.priority?.priority;
  return priority === "important" || priority === "urgent" ? priority : undefined;
}
