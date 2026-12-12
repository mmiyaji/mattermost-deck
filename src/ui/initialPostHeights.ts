import type { PostListEntry } from "./postHelpers";
import { shouldGroupAdjacentPosts } from "./postGrouping";

const normalHeight = 128;

// Seed the virtual size tree from cheap signals at the initial load only.
// Unknown, rich, and unusually wide rows keep the existing estimate.
export function initialWatchHistoryHeights(entries: PostListEntry[]): number[] | undefined {
  if (entries.length < 24) return undefined;
  let plainCount = 0;
  const estimates = entries.map((entry, index) => {
    if (entry.type !== "post") return normalHeight;
    const post = entry.post;
    const message = post.message;
    if (post.type || post.root_id || post.file_ids?.length || post.has_reactions || post.edit_at ||
        post.metadata?.priority?.priority || post.metadata?.reactions?.length ||
        post.props?.attachments || typeof message !== "string" || !message.length || message.length > 82 ||
        /[:@#*_~>|\x60\[\]<>]/.test(message)) return normalHeight;

    const lines = message.split(/\r?\n/);
    if (lines.length > 2 || lines.some(line => line.length > 42 ||
        (/[^\x20-\x7e]/.test(line) && line.length > 23))) return normalHeight;

    plainCount++;
    const previous = entries[index - 1];
    const grouped = previous?.type === "post" && shouldGroupAdjacentPosts(previous.post, post);
    // The grouped presentation does not include its own author row.
    return (grouped ? 28 : 54) + (lines.length - 1) * 18;
  });
  // Do not change the rich/mixed cold-start cost for lists without a clear
  // majority of short rows. Virtuoso will measure actual heights as usual.
  return plainCount >= entries.length * 0.7 ? estimates : undefined;
}
