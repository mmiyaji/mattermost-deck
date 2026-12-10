import { replaceEmojiShortcodes } from "./emoji";
import { tokenizePostText } from "./postText";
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
  const escaped = [...new Set(terms.map(replaceEmojiShortcodes).filter(Boolean))]
    .map(term => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const highlights = escaped.length ? new RegExp(escaped.join("|"), "gi") : null;
  const add = (value: string, options: Omit<ReadablePostPart, "start" | "value"> = {}) => {
    if (!value) return;
    parts.push({ start: text.length, value, ...options });
    text += value;
  };
  const flushText = (tags?: PostMarkdownRun["tags"]) => {
    const value = replaceEmojiShortcodes(pending.join(""));
    pending = [];
    const style = tags ? { tags } : {};
    if (!highlights) {
      add(value, style);
      return;
    }
    let cursor = 0;
    for (const match of value.matchAll(highlights)) {
      add(value.slice(cursor, match.index), style);
      add(match[0], { ...style, highlighted: true });
      cursor = match.index + match[0].length;
    }
    add(value.slice(cursor), style);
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
  return { text, parts };
}

export function shouldShowPostEllipsis(text: string, end: number): boolean {
  // If a whole authored line/paragraph fits, the control alone signifies that
  // more follows. A cut *within* that line needs the ellipsis.
  return !/^[^\S\n]*\n/.test(text.slice(end));
}