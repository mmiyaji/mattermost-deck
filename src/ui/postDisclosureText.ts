import { replaceEmojiShortcodes } from "./emoji";
import { buildHighlightPattern, tokenizePostText } from "./postText";
import { parsePostMarkdown, type PostMarkdownRun } from "./postMarkdown";

export interface ReadablePostPart {
  start: number;
  value: string;
  href?: string;
  highlighted?: boolean;
  tags?: PostMarkdownRun["tags"];
  code?: PostMarkdownRun["code"];
}

export function formatReadablePost(message: string, terms: string[]): { text: string; parts: ReadablePostPart[] } {
  const parts: ReadablePostPart[] = [];
  let text = "";
  let pending: string[] = [];
  const add = (value: string, options: Omit<ReadablePostPart, "start" | "value"> = {}) => {
    if (!value) return;
    parts.push({ start: text.length, value, ...options });
    text += value;
  };
  const flushText = (tags?: PostMarkdownRun["tags"]) => {
    const value = replaceEmojiShortcodes(pending.join(""));
    pending = [];
    add(value, tags ? { tags } : {});
  };
  for (const run of parsePostMarkdown(message.replace(/\r\n?/g, "\n"))) {
    if (run.code) {
      // Code must remain verbatim: no autolink, emoji or mention substitution.
      add(run.text, { code: run.code, ...(run.tags ? { tags: run.tags } : {}) });
      continue;
    }
    for (const token of tokenizePostText(run.text)) {
      if (token.type === "url" && token.href) {
        flushText(run.tags);
        add(token.raw, { href: token.href, ...(run.tags ? { tags: run.tags } : {}) });
      } else {
        pending.push(token.raw);
      }
    }
    flushText(run.tags);
  }
  const pattern = buildHighlightPattern(terms.map(replaceEmojiShortcodes));
  if (!pattern) return { text, parts };

  // Test boundaries on the displayed message: an inline formatting change
  // does not turn a username prefix into a standalone mention.
  const protectedParts = parts.filter(part => part.href || part.code);
  const ranges: Array<{ start: number; end: number }> = [];
  let protectedIndex = 0;
  for (const match of text.matchAll(pattern)) {
    const start = match.index;
    const end = start + match[0].length;
    while (protectedIndex < protectedParts.length &&
      protectedParts[protectedIndex].start + protectedParts[protectedIndex].value.length <= start) protectedIndex++;
    if (protectedIndex === protectedParts.length || protectedParts[protectedIndex].start >= end) ranges.push({ start, end });
  }
  if (!ranges.length) return { text, parts };

  let rangeIndex = 0;
  const highlightedParts = parts.flatMap(part => {
    const end = part.start + part.value.length;
    while (rangeIndex < ranges.length && ranges[rangeIndex].end <= part.start) rangeIndex++;
    if (rangeIndex === ranges.length || ranges[rangeIndex].start >= end) return [part];
    const slices: ReadablePostPart[] = [];
    const slice = (start: number, stop: number, highlighted = false) => {
      if (start < stop) slices.push({ ...part, start, value: part.value.slice(start - part.start, stop - part.start), ...(highlighted ? { highlighted } : {}) });
    };
    let cursor = part.start;
    for (let i = rangeIndex; i < ranges.length && ranges[i].start < end; i++) {
      const start = Math.max(cursor, ranges[i].start);
      slice(cursor, start);
      cursor = Math.min(end, ranges[i].end);
      slice(start, cursor, true);
    }
    slice(cursor, end);
    return slices;
  });
  return { text, parts: highlightedParts };
}

export function shouldShowPostEllipsis(text: string, end: number): boolean {
  // If a whole authored line/paragraph fits, the control alone signifies that
  // more follows. A cut *within* that line needs the ellipsis.
  return !/^[^\S\n]*\n/.test(text.slice(end));
}
