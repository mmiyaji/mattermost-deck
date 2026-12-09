import { replaceEmojiShortcodes } from "./emoji";
import { tokenizePostText } from "./postText";

export interface ReadablePostPart {
  start: number;
  value: string;
  href?: string;
  highlighted?: boolean;
}

export function formatReadablePost(message: string, terms: string[]): { text: string; parts: ReadablePostPart[] } {
  const parts: ReadablePostPart[] = [];
  let text = "";
  let pending: string[] = [];
  const escaped = [...new Set(terms.map(replaceEmojiShortcodes).filter(Boolean))]
    .map(term => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const highlights = escaped.length ? new RegExp(escaped.join("|"), "gi") : null;
  const add = (value: string, options: Pick<ReadablePostPart, "href" | "highlighted"> = {}) => {
    if (!value) return;
    parts.push({ start: text.length, value, ...options });
    text += value;
  };
  const flushText = () => {
    const value = replaceEmojiShortcodes(pending.join(""));
    pending = [];
    if (!highlights) {
      add(value);
      return;
    }
    let cursor = 0;
    for (const match of value.matchAll(highlights)) {
      add(value.slice(cursor, match.index));
      add(match[0], { highlighted: true });
      cursor = match.index + match[0].length;
    }
    add(value.slice(cursor));
  };
  for (const token of tokenizePostText(message.replace(/\r\n?/g, "\n"))) {
    if (token.type === "url" && token.href) {
      flushText();
      add(token.raw, { href: token.href });
    } else {
      pending.push(token.raw);
    }
  }
  flushText();
  return { text, parts };
}

export function shouldShowPostEllipsis(text: string, end: number): boolean {
  // If a whole authored line/paragraph fits, the control alone signifies that
  // more follows. A cut *within* that line needs the ellipsis.
  return !/^[^\S\n]*\n/.test(text.slice(end));
}