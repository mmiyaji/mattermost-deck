import type { MattermostPost } from "../mattermost/api";

function indexPostsById(
  posts: readonly MattermostPost[],
): Map<string, MattermostPost> {
  const postsById = new Map<string, MattermostPost>();
  for (const post of posts) {
    postsById.set(post.id, post);
  }
  return postsById;
}

function hasPresentationChanged(
  displayed: MattermostPost,
  refreshed: MattermostPost,
): boolean {
  const displayedFileIds = displayed.file_ids ?? [];
  const refreshedFileIds = refreshed.file_ids ?? [];
  return (
    displayed.user_id !== refreshed.user_id ||
    displayed.channel_id !== refreshed.channel_id ||
    displayed.create_at !== refreshed.create_at ||
    displayed.update_at !== refreshed.update_at ||
    displayed.edit_at !== refreshed.edit_at ||
    displayed.delete_at !== refreshed.delete_at ||
    (displayed.is_pinned === true) !== (refreshed.is_pinned === true) ||
    displayed.message !== refreshed.message ||
    displayed.root_id !== refreshed.root_id ||
    displayed.type !== refreshed.type ||
    displayedFileIds.length !== refreshedFileIds.length ||
    displayedFileIds.some(
      (fileId, index) => fileId !== refreshedFileIds[index],
    )
  );
}

/** Keep the reader's historical position; only follow at the latest edge. */
export function isAtLatestMentionEdge(
  scrollTop: number,
  scrollHeight: number,
  clientHeight: number,
  reversed: boolean,
): boolean {
  if (clientHeight <= 0 || ![scrollTop, scrollHeight, clientHeight].every(Number.isFinite)) return false;
  const edgeDistance = reversed
    ? Math.max(0, scrollHeight - clientHeight - scrollTop)
    : Math.max(0, scrollTop);
  return edgeDistance < 24;
}

export interface MentionPresentationChangeSummary {
  count: number;
  hasAdditionsOrUpdates: boolean;
  additionCount: number;
}

export interface MentionDisplaySnapshotConditions {
  refreshActive: boolean;
  hasSnapshot: boolean;
  visiblePostCount: number;
  hasVerifiedLiveResult: boolean;
  hasVisibleCachedBaseline: boolean;
}

/**
 * Holds an existing, verified presentation steady while a background refresh
 * runs. Realtime posts that arrive during an uncached initial load are not a
 * stable baseline and must not hide the completed initial result behind an
 * update prompt.
 */
export function shouldCaptureMentionDisplaySnapshot({
  refreshActive,
  hasSnapshot,
  visiblePostCount,
  hasVerifiedLiveResult,
  hasVisibleCachedBaseline,
}: MentionDisplaySnapshotConditions): boolean {
  return refreshActive
    && !hasSnapshot
    && visiblePostCount > 0
    && (hasVerifiedLiveResult || hasVisibleCachedBaseline);
}

/**
 * Summarises the rows that would change when a refreshed mentions result
 * replaces the currently displayed result. Each post ID contributes at most
 * one change, whether it was added, removed, or updated. List ordering alone
 * is ignored.
 *
 * `props` is intentionally excluded because compact mention cache snapshots
 * omit it. File IDs are retained in the comparison because hydrating an
 * attachment changes row height and must wait for explicit presentation.
 */
export function summariseMentionPresentationChanges(
  displayedPosts: readonly MattermostPost[],
  refreshedPosts: readonly MattermostPost[],
): MentionPresentationChangeSummary {
  const displayedById = indexPostsById(displayedPosts);
  const refreshedById = indexPostsById(refreshedPosts);
  const postIds = new Set([
    ...displayedById.keys(),
    ...refreshedById.keys(),
  ]);
  let changeCount = 0;
  let additionCount = 0;
  let hasAdditionsOrUpdates = false;

  for (const postId of postIds) {
    const displayed = displayedById.get(postId);
    const refreshed = refreshedById.get(postId);
    if (
      !displayed ||
      !refreshed ||
      hasPresentationChanged(displayed, refreshed)
    ) {
      changeCount += 1;
      if (!displayed && refreshed) additionCount += 1;
      if (refreshed) {
        hasAdditionsOrUpdates = true;
      }
    }
  }

  return {
    count: changeCount,
    additionCount,
    hasAdditionsOrUpdates,
  };
}

export function countMentionPresentationChanges(
  displayedPosts: readonly MattermostPost[],
  refreshedPosts: readonly MattermostPost[],
): number {
  return summariseMentionPresentationChanges(
    displayedPosts,
    refreshedPosts,
  ).count;
}


/** Apply verified edits/removals in place, without inserting newly found rows. */
export function reconcileMentionPresentation(
  displayedPosts: readonly MattermostPost[],
  verifiedPosts: readonly MattermostPost[],
  removedPostIds: ReadonlySet<string>,
): MattermostPost[] {
  const verified = indexPostsById(verifiedPosts);
  return displayedPosts.flatMap(post => {
    if (removedPostIds.has(post.id)) return [];
    const next = verified.get(post.id);
    if (!next) return [post];
    // A polling response must not overwrite a newer WebSocket edit.
    const version = (value: MattermostPost) => Math.max(value.update_at ?? 0, value.edit_at ?? 0, value.create_at);
    if (version(next) < version(post)) return [post];
    return [hasPresentationChanged(post, next) ? next : post];
  });
}
