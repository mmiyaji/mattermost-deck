import { replaceEmojiShortcodes } from "./emoji";
import { findPostMentionNames, type PostMentionNames } from "./postMentionNames";
import { tokenizePostText } from "./postText";
import { compilePostHighlights, type PostHighlightInput } from "./postHighlights";
import { parsePostMarkdown, type PostMarkdownRun } from "./postMarkdown";

export interface ReadablePostPart {
  start: number;
  value: string;
  href?: string;
  linkId?: number;
  list?: PostMarkdownRun["list"];
  listMeta?: PostMarkdownRun["listMeta"];
  blocks?: PostMarkdownRun["blocks"];
  tableMeta?: PostMarkdownRun["tableMeta"];
  highlighted?: boolean;
  normalMentionHighlight?: boolean;
  tags?: PostMarkdownRun["tags"];
  code?: PostMarkdownRun["code"];
  codeLanguage?: PostMarkdownRun["codeLanguage"];
}

function useDisplayLabels(text: string, parts: ReadablePostPart[], names?: PostMentionNames | null) {
  if (!names || !text.includes("@")) return { text, parts };
  const displayParts: ReadablePostPart[] = [];
  let displayText = "";
  let cursor = 0;
  let partIndex = 0;
  const append = (part: ReadablePostPart, value: string) => {
    if (!value) return;
    displayParts.push({ ...part, start: displayText.length, value });
    displayText += value;
  };
  const copyRawThrough = (end: number) => {
    while (cursor < end) {
      const part = parts[partIndex];
      const partEnd = part.start + part.value.length;
      append(part, part.value.slice(cursor - part.start, Math.min(end, partEnd) - part.start));
      cursor = Math.min(end, partEnd);
      if (cursor === partEnd) partIndex++;
    }
  };
  for (const match of findPostMentionNames(text, names)) {
    let containingIndex = partIndex;
    while (containingIndex < parts.length && parts[containingIndex].start + parts[containingIndex].value.length <= match.start) containingIndex++;
    const first = parts[containingIndex];
    if (!first || first.code || first.href) continue;
    let last = containingIndex;
    let highlighted = false;
    let normalMentionHighlight = false;
    while (last < parts.length && parts[last].start < match.end) {
      const part = parts[last];
      // Keep links and code verbatim and don't change mentions split by markup.
      if (part.code || part.href || part.tableMeta || part.listMeta || part.tags !== first.tags ||
          part.blocks?.at(-1)?.id !== first.blocks?.at(-1)?.id) break;
      highlighted ||= Boolean(part.highlighted);
      normalMentionHighlight ||= Boolean(part.normalMentionHighlight);
      last++;
    }
    if (last < parts.length && parts[last].start < match.end) continue;
    copyRawThrough(match.start);
    append({ ...first, highlighted, normalMentionHighlight }, match.label);
    cursor = match.end;
    partIndex = parts[last - 1].start + parts[last - 1].value.length === cursor ? last : last - 1;
  }
  if (cursor === 0) return { text, parts };
  copyRawThrough(text.length);
  return { text: displayText, parts: displayParts };
}

export function formatReadablePost(message: string, terms: PostHighlightInput, mentionNames?: PostMentionNames | null): { text: string; parts: ReadablePostPart[] } {
  const parts: ReadablePostPart[] = [];
  let text = "";
  let pending: string[] = [];
  const add = (value: string, options: Omit<ReadablePostPart, "start" | "value"> = {}) => {
    if (!value) return;
    parts.push({ start: text.length, value, ...options });
    text += value;
  };
  const flushText = (options: Omit<ReadablePostPart, "start" | "value">) => {
    const value = replaceEmojiShortcodes(pending.join(""));
    pending = [];
    add(value, options);
  };
  for (const run of parsePostMarkdown(message.replace(/\r\n?/g, "\n"))) {
    const layout = { ...(run.tags ? { tags: run.tags } : {}), ...(run.list ? { list: run.list } : {}),
      ...(run.blocks ? { blocks: run.blocks } : {}) };
    if (run.tableMeta) {
      add(run.text, { ...layout, tableMeta: run.tableMeta });
      continue;
    }
    if (run.listMeta) {
      add(run.text, { ...layout, listMeta: run.listMeta });
      continue;
    }
    if (run.link) {
      add(run.code ? run.text : replaceEmojiShortcodes(run.text), {
        ...layout, href: run.link.href, linkId: run.link.id, ...(run.code ? { code: run.code } : {}),
      });
      continue;
    }
    if (run.code) {
      // Code must remain verbatim: no autolink, emoji or mention substitution.
      add(run.text, { ...layout, code: run.code, codeLanguage: run.codeLanguage });
      continue;
    }
    for (const token of tokenizePostText(run.text)) {
      if (token.type === "url" && token.href) {
        flushText(layout);
        add(token.raw, { ...layout, href: token.href });
      } else {
        pending.push(token.raw);
      }
    }
    flushText(layout);
  }
  const { pattern, isNormalMention } = compilePostHighlights(terms);
  if (!pattern) return useDisplayLabels(text, parts, mentionNames);

  // Test boundaries on the displayed message: an inline formatting change
  // does not turn a username prefix into a standalone mention.
  const protectedParts = parts.filter(part => part.href || part.code || part.listMeta || part.tableMeta);
  const ranges: Array<{ start: number; end: number; normalMention: boolean }> = [];
  let protectedIndex = 0;
  for (const match of text.matchAll(pattern)) {
    const start = match.index;
    const end = start + match[0].length;
    while (protectedIndex < protectedParts.length &&
      protectedParts[protectedIndex].start + protectedParts[protectedIndex].value.length <= start) protectedIndex++;
    if (protectedIndex === protectedParts.length || protectedParts[protectedIndex].start >= end) ranges.push({ start, end, normalMention: isNormalMention(match[0]) });
  }
  if (!ranges.length) return useDisplayLabels(text, parts, mentionNames);

  let rangeIndex = 0;
  const highlightedParts = parts.flatMap(part => {
    const end = part.start + part.value.length;
    while (rangeIndex < ranges.length && ranges[rangeIndex].end <= part.start) rangeIndex++;
    if (rangeIndex === ranges.length || ranges[rangeIndex].start >= end) return [part];
    const slices: ReadablePostPart[] = [];
    const slice = (start: number, stop: number, highlighted = false, normalMentionHighlight = false) => {
      if (start < stop) slices.push({ ...part, start, value: part.value.slice(start - part.start, stop - part.start), ...(highlighted ? { highlighted } : {}), ...(normalMentionHighlight ? { normalMentionHighlight } : {}) });
    };
    let cursor = part.start;
    for (let i = rangeIndex; i < ranges.length && ranges[i].start < end; i++) {
      const start = Math.max(cursor, ranges[i].start);
      slice(cursor, start);
      cursor = Math.min(end, ranges[i].end);
      slice(start, cursor, true, ranges[i].normalMention);
    }
    slice(cursor, end);
    return slices;
  });
  return useDisplayLabels(text, highlightedParts, mentionNames);
}

export function getCollapsedTableEnd({ text, parts }: ReturnType<typeof formatReadablePost>): number | null {
  let table: number | undefined;
  for (const part of parts) {
    const block = part.blocks?.find(block => block.tag === "table");
    if (table === undefined && block) table = block.id;
    if (table !== undefined && (block?.id !== table || part.blocks?.some(block => block.tag === "tbody"))) {
      return text.slice(0, part.start).trimEnd().length;
    }
  }
  return table === undefined ? null : text.trimEnd().length;
}

export function shouldShowPostEllipsis(text: string, end: number): boolean {
  // If a whole authored line/paragraph fits, the control alone signifies that
  // more follows. A cut *within* that line needs the ellipsis.
  return !/^[^\S\n]*\n/.test(text.slice(end));
}
