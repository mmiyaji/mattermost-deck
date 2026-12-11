import type { MattermostPost } from "../mattermost/api";
import { formatReadablePost } from "./postDisclosureText";
import type { PostMentionNames } from "./postMentionNames";

type ReplySnapshot = Pick<MattermostPost, "id" | "channel_id" | "root_id" | "delete_at" | "message" | "type">;
const NO_SOURCES: ReadonlyMap<string, MattermostPost> = new Map();
const NO_TERMS: string[] = [];
const PREVIEW_INPUT_LIMIT = 2_048;
const PREVIEW_GRAPHEMES = 100;
const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** Resolve from posts the current pane already knows. This cannot request other history. */
export function indexReplySources(
  posts: readonly MattermostPost[],
  visible: readonly MattermostPost[],
  related?: ReadonlyMap<string, MattermostPost>,
): ReadonlyMap<string, MattermostPost> {
  const wanted = new Set<string>();
  for (const post of visible) if (post.root_id) wanted.add(post.root_id);
  if (!wanted.size) return NO_SOURCES;
  const sources = new Map<string, MattermostPost>();
  for (const post of posts) {
    if (wanted.has(post.id)) sources.set(post.id, post);
  }
  if (related) for (const id of wanted) {
    // Current feed wins, even when the newer snapshot is a deletion.
    const post = related.get(id);
    if (post && !sources.has(id)) sources.set(id, post);
  }
  return sources;
}

export function resolveReplySource(post: ReplySnapshot, roots: ReadonlyMap<string, MattermostPost>): MattermostPost | undefined {
  const root = post.root_id ? roots.get(post.root_id) : undefined;
  if (!root || root.id === post.id || root.id !== post.root_id || root.channel_id !== post.channel_id ||
      root.root_id || root.delete_at || root.type?.startsWith("system_") || !root.message?.trim()) return undefined;
  return root;
}

const memo = new WeakMap<MattermostPost, { message: string; names: PostMentionNames | null; excerpt: string }>();

export function replySourceExcerpt(post: MattermostPost, names: PostMentionNames | null): string {
  const cached = memo.get(post);
  if (cached?.message === post.message && cached.names === names) return cached.excerpt;
  // Use Deck's Markdown and display-name rules, without rendering any links or attachments.
  const input = post.message.slice(0, PREVIEW_INPUT_LIMIT);
  const clean = formatReadablePost(input, NO_TERMS, names).text.replace(/\s+/gu, " ").trim();
  let end = clean.length;
  let count = 0;
  for (const part of graphemes.segment(clean)) {
    if (count++ === PREVIEW_GRAPHEMES) { end = part.index; break; }
  }
  const excerpt = !clean ? "" : (end < clean.length || input.length < post.message.length)
    ? clean.slice(0, end).trimEnd() + "…" : clean;
  memo.set(post, { message: post.message, names, excerpt });
  return excerpt;
}
