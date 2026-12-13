import { findPostMentionNames, type PostMentionNames } from "./postMentionNames";
import { mayHavePostMarkdown } from "./postMarkdown";
import { formatReadablePost, type ReadablePostPart } from "./postDisclosureText";
import { renderReadablePostParts } from "./postDisclosureRendering";
import { replaceEmojiShortcodes } from "./emoji";
import React from "react";
import { getMattermostUrl, type MattermostPost, type MattermostUser } from "../mattermost/api";
import type { createPostClock } from "./postClock";
import { extractHighlightKeywords, tokenizePostText, truncateDisplayToken, type PostTextToken } from "./postText";
import { compilePostHighlights, type PostHighlightInput, type PostHighlights } from "./postHighlights";

const COMPACT_AUTHOR_COLORS = [
  "#57c7ff",
  "#7ee787",
  "#f2cc60",
  "#ff9e64",
  "#f7768e",
  "#bb9af7",
  "#4fd6be",
  "#9ece6a",
  "#e0af68",
  "#7dcfff",
];

function hashString(value: string): number {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = ((hash << 5) - hash) + value.charCodeAt(index);
    hash |= 0;
  }
  return Math.abs(hash);
}

export type PostListEntry =
  | { type: "separator"; key: string; label: string }
  | { type: "unread-separator"; key: string }
  | { type: "arrival-separator"; key: string }
  | { type: "thread-replies-separator"; key: string }
  | { type: "post"; key: string; post: MattermostPost };

export function buildPostListEntries(posts: MattermostPost[], lastViewedAt: number | null | undefined,
  clock: ReturnType<typeof createPostClock>, today: string, todayLabel: string): PostListEntry[] {
  const entries: PostListEntry[] = [];
  let unreadInserted = false;
  let previousDay: string | undefined;
  posts.forEach((post, index) => {
    const previous = posts[index - 1];
    const day = clock.dayKey(post.create_at);
    if (previous && previousDay !== day) {
      entries.push({ type: "separator", key: `separator:${post.id}`, label: previousDay === today ? todayLabel : clock.date(previous.create_at) });
    }
    previousDay = day;
    // Newest-first: an unread marker is unnecessary if all posts are already read.
    if (!unreadInserted && lastViewedAt != null && lastViewedAt > 0 && post.create_at <= lastViewedAt) {
      unreadInserted = true;
      if (index > 0) {
        entries.push({ type: "unread-separator", key: "unread-separator" });
      }
    }
    entries.push({ type: "post", key: post.id, post });
  });
  return entries;
}

/** Entries are newest-first before rendering order is applied. */
export function insertArrivalSeparator(entries: PostListEntry[], afterPostId?: string): PostListEntry[] {
  if (!afterPostId) return entries;
  const index = entries.findIndex(entry => entry.type === "post" && entry.post.id === afterPostId);
  if (index < 0) return entries;
  for (let cursor = index + 1; cursor < entries.length && entries[cursor].type !== "post"; cursor++) {
    if (entries[cursor].type === "unread-separator") return entries;
  }
  return [...entries.slice(0, index + 1), { type: "arrival-separator", key: "arrival-separator" }, ...entries.slice(index + 1)];
}

export function binarySearchOffsets(offsets: number[], value: number): number {
  let low = 0;
  let high = offsets.length - 1;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (offsets[mid] <= value) {
      low = mid + 1;
    } else {
      high = mid;
    }
  }
  return Math.max(0, low - 1);
}

export function getCompactAuthorColor(userId: string, currentUserId?: string | null): string {
  if (currentUserId && userId === currentUserId) {
    return "var(--deck-accent-strong)";
  }
  return COMPACT_AUTHOR_COLORS[hashString(userId) % COMPACT_AUTHOR_COLORS.length] ?? COMPACT_AUTHOR_COLORS[0];
}

export function summarisePost(message: string): string {
  const normalized = message.replace(/\s+/g, " ").trim();
  if (!normalized) {
    return "(empty message)";
  }
  return normalized.length > 120 ? `${normalized.slice(0, 117)}...` : normalized;
}

export function extractSearchTerms(query: string): string[] {
  return query.match(/"([^"]+)"|(\S+)/g)?.map((part) => part.replace(/^"|"$/g, "").trim()).filter((part) => part.length > 0) ?? [];
}

export function expandSearchQueryForApi(query: string): string {
  return query.replace(/"[^"]+"|\S+/g, (token) => {
    if (token.startsWith("\"") && token.endsWith("\"")) return token;
    if (token.includes(":") || token.includes("*")) return token;
    return /^[\p{L}\p{N}_-]+$/u.test(token) ? `*${token}*` : token;
  });
}

export function buildSearchSnippet(message: string, query: string, limit = 160): string {
  const normalized = message.replace(/\s+/g, " ").trim();
  if (!normalized) {
    return "(empty message)";
  }
  const terms = extractSearchTerms(query);
  const lower = normalized.toLowerCase();
  const matchPositions = terms.map((term) => lower.indexOf(term.toLowerCase())).filter((index) => index >= 0).sort((left, right) => left - right);
  if (matchPositions.length === 0 || normalized.length <= limit) {
    return normalized.length > limit ? `${normalized.slice(0, limit - 3)}...` : normalized;
  }
  const pivot = matchPositions[0];
  const start = Math.max(0, pivot - Math.floor(limit * 0.35));
  const end = Math.min(normalized.length, start + limit);
  const adjustedStart = Math.max(0, end - limit);
  const snippet = normalized.slice(adjustedStart, end).trim();
  return `${adjustedStart > 0 ? "..." : ""}${snippet}${end < normalized.length ? "..." : ""}`;
}

export function uniqueTerms(terms: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const term of terms) {
    const key = term.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(term);
  }
  return result;
}

export const BROADCAST_MENTION_TERMS = ["@all", "@here", "@channel"] as const;

export function resolvePostHighlights(
  highlightKeywords: string,
  username?: string | null,
  { highlightOwnMentions = true, highlightBroadcastMentions = true } = {},
): PostHighlights {
  const name = username?.trim();
  const mentions = [
    ...(highlightOwnMentions && name ? [`@${name}`] : []),
    ...(highlightBroadcastMentions ? BROADCAST_MENTION_TERMS : []),
  ];
  const keywords = extractHighlightKeywords(highlightKeywords);
  const explicit = new Set(keywords.map(term => term.toLowerCase()));
  return {
    terms: uniqueTerms([...mentions, ...keywords]),
    normalMentions: mentions.map(term => term.toLowerCase()).filter(term => !explicit.has(term)),
  };
}

export function resolveHighlightTerms(...args: Parameters<typeof resolvePostHighlights>): string[] {
  return resolvePostHighlights(...args).terms;
}

function renderTextHighlights(text: string, { pattern, isNormalMention }: ReturnType<typeof compilePostHighlights>): React.ReactNode {
  if (!pattern) return text;
  const segments = text.split(pattern);
  if (segments.length === 1) return text;
  // String.split includes the single captured match between plain segments.
  return segments.map((segment, index) =>
    index % 2 === 1 ? (
      <mark key={`${segment}-${index}`} className={isNormalMention(segment) ? "search-highlight search-highlight--mention" : "search-highlight"}>{segment}</mark>
    ) : (
      <React.Fragment key={`${segment}-${index}`}>{segment}</React.Fragment>
    ),
  );
}

export function renderHighlightedTextFromTerms(text: string, terms: PostHighlightInput): React.ReactNode {
  return renderHighlightedTokens(tokenizePostText(text), terms);
}

function getSnippetRange(normalized: string, query?: string) {
  const limit = query === undefined ? 120 : 160;
  let start = 0;
  let end = normalized.length > limit ? limit - 3 : normalized.length;
  if (query !== undefined && normalized.length > limit) {
    const lower = normalized.toLowerCase();
    const positions = extractSearchTerms(query).map(term => lower.indexOf(term.toLowerCase())).filter(index => index >= 0);
    if (positions.length) {
      start = Math.max(0, Math.min(...positions) - Math.floor(limit * 0.35));
      end = Math.min(normalized.length, start + limit);
      start = Math.max(0, end - limit);
    }
  }
  return { start, end };
}

function renderMarkdownSnippet(message: string, terms: PostHighlightInput, query?: string, names?: PostMentionNames | null) {
  const parts: ReadablePostPart[] = [];
  let normalized = "";
  for (const part of formatReadablePost(message, terms, names).parts) {
    let value = part.value.replace(/\s+/g, " ");
    if (!normalized || normalized.endsWith(" ")) value = value.trimStart();
    if (!value) continue;
    parts.push({ ...part, value, start: normalized.length });
    normalized += value;
  }
  normalized = normalized.trimEnd();
  if (!normalized) return "(empty message)";
  const { start, end } = getSnippetRange(normalized, query);
  return <>{start > 0 ? "..." : null}{renderReadablePostParts(parts, end, true, start)}{end < normalized.length ? "..." : null}</>;
}

/** Keep the parsed inline content intact; the compact row clamps it at its actual width. */
export function renderCompactPostPreview(message: string, terms: PostHighlightInput, names?: PostMentionNames | null): React.ReactNode {
  const { text, parts } = formatReadablePost(message, terms, names);
  // As with collapsed disclosures, don't Tab into a link that CSS may have clipped.
  return renderReadablePostParts(parts, text.length, true, 0, false, true, false);
}

/** Determine links from the complete message before shortening their labels. */
export function renderPostSnippet(message: string, terms: PostHighlightInput, query?: string, names?: PostMentionNames | null): React.ReactNode {
  if (mayHavePostMarkdown(message) || (names && message.includes("@") && !findPostMentionNames(message, names).next().done)) {
    return renderMarkdownSnippet(message, terms, query, names);
  }
  const normalized = message.replace(/\s+/g, " ").trim();
  if (!normalized) return "(empty message)";
  const { start, end } = getSnippetRange(normalized, query);
  const visible: PostTextToken[] = [];
  if (start > 0) visible.push({ type: "text", raw: "...", display: "..." });
  let offset = 0;
  for (const token of tokenizePostText(normalized)) {
    const tokenStart = offset;
    offset += token.raw.length;
    if (offset <= start || tokenStart >= end) continue;
    const label = token.raw.slice(Math.max(0, start - tokenStart), Math.min(token.raw.length, end - tokenStart));
    visible.push(token.type === "url"
      ? { ...token, display: truncateDisplayToken(label) }
      : { ...token, raw: label, display: truncateDisplayToken(label) });
  }
  if (end < normalized.length) visible.push({ type: "text", raw: "...", display: "..." });
  return renderHighlightedTokens(visible, terms);
}

function renderHighlightedTokens(tokens: PostTextToken[], terms: PostHighlightInput): React.ReactNode {
  const nodes: React.ReactNode[] = [];
  const highlights = compilePostHighlights(terms);
  let index = 0;
  for (const token of tokens) {
    if (token.type === "url" && token.href) {
      nodes.push(
        <a
          key={`token-${index}`}
          className="deck-inline-link"
          href={token.href}
          target="_blank"
          rel="noreferrer"
          data-deck-tooltip={token.raw}
          onClick={(event) => event.stopPropagation()}
        >
          {token.display}
        </a>,
      );
    } else if (token.raw.trim().length === 0) {
      nodes.push(<React.Fragment key={`token-${index}`}>{token.raw}</React.Fragment>);
    } else if (token.display !== token.raw) {
      nodes.push(<span key={`token-${index}`} className="deck-inline-ellipsis" data-deck-tooltip={replaceEmojiShortcodes(token.raw)}>{replaceEmojiShortcodes(token.display)}</span>);
    } else {
      nodes.push(<React.Fragment key={`token-${index}`}>{renderTextHighlights(replaceEmojiShortcodes(token.raw), highlights)}</React.Fragment>);
    }
    index += 1;
  }
  return nodes;
}

export function getUserAvatarUrl(userId: string): string {
  return getMattermostUrl(`/api/v4/users/${encodeURIComponent(userId)}/image`);
}

export function mergePosts(primary: MattermostPost[], secondary: MattermostPost[], limit = 100): MattermostPost[] {
  const deduped = new Map<string, MattermostPost>();
  for (const post of [...primary, ...secondary]) {
    if (!deduped.has(post.id)) {
      deduped.set(post.id, post);
    }
  }
  return [...deduped.values()].sort((left, right) => right.create_at - left.create_at).slice(0, limit);
}
