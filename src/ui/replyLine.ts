import { createContext } from "react";
import type { MattermostPost } from "../mattermost/api";

export const ReplyNotificationContext = createContext<string | undefined>(undefined);
const NO_PARTICIPATION: ReadonlyMap<string, ReadonlySet<string>> = new Map();

function isLivePost(post: MattermostPost): boolean {
  return !post.delete_at && !post.type?.startsWith("system_");
}

/** Mattermost uses already loaded replies here, not following status or a new thread fetch. */
export function indexReplyParticipation(
  posts: readonly MattermostPost[],
  currentUserId: string | null | undefined,
  comments: string | undefined,
  related?: ReadonlyMap<string, MattermostPost>,
): ReadonlyMap<string, ReadonlySet<string>> {
  if (!currentUserId || comments !== "any") return NO_PARTICIPATION;
  const byRoot = new Map<string, Set<string>>();
  const seen = related ? new Set<string>() : undefined;
  const add = (post: MattermostPost) => {
    seen?.add(post.id);
    if (post.user_id !== currentUserId || !post.root_id || post.id === post.root_id || !isLivePost(post)) return;
    const channels = byRoot.get(post.root_id);
    if (channels) channels.add(post.channel_id);
    else byRoot.set(post.root_id, new Set([post.channel_id]));
  };
  for (const post of posts) add(post);
  if (related) for (const post of related.values()) if (!seen?.has(post.id)) add(post);
  return byRoot;
}

/** Same categories and self-post exception as Mattermost comment mentions. */
export function isReplyLineEmphasized(
  post: MattermostPost,
  rootPost: MattermostPost | undefined,
  participation: ReadonlyMap<string, ReadonlySet<string>>,
  currentUserId: string | null | undefined,
  comments: string | undefined,
): boolean {
  if (!currentUserId || !post.root_id || post.id === post.root_id || !isLivePost(post) ||
      (post.user_id === currentUserId && !post.props?.from_webhook) ||
      (comments !== "root" && comments !== "any")) return false;
  if (rootPost?.id === post.root_id && rootPost.channel_id === post.channel_id &&
      rootPost.user_id === currentUserId && !rootPost.root_id && isLivePost(rootPost)) return true;
  return comments === "any" && (participation.get(post.root_id)?.has(post.channel_id) ?? false);
}
