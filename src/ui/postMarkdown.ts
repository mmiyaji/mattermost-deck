import MarkdownIt from "markdown-it";

export type PostMarkdownTag = "strong" | "em";
export interface PostListLevel {
  id: number;
  item: number;
  start?: number;
}

export interface PostMarkdownRun {
  text: string;
  tags?: readonly PostMarkdownTag[];
  code?: "inline" | "block";
  link?: { id: number; href: string };
  list?: readonly PostListLevel[];
  listMeta?: "marker" | "break";
}

const MAX_MARKDOWN_LENGTH = 32_768;
const markdownCandidate = /[\x60*\[\\]|(?:^|[^\p{L}\p{N}_])_|^ {0,3}~{3}|^ {0,3}(?:[-+]|\d{1,9}[.)])(?:[\t ]|$)/mu;
const blockCandidate = /^ {0,3}(?:\x60{3}|~{3}|(?:[-*+]|\d{1,9}[.)])(?:[\t ]|$))/m;
let parser: InstanceType<typeof MarkdownIt> | undefined;

function safeNamedLink(href: string): boolean {
  if (!/^https?:\/\//i.test(href)) return false;
  try {
    const url = new URL(href);
    return (url.protocol === "https:" || url.protocol === "http:") &&
      !!url.hostname && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function mayHavePostMarkdown(text: string): boolean {
  return text.length <= MAX_MARKDOWN_LENGTH && markdownCandidate.test(text);
}

/** Keep normal cards concise unless a post needs multiline Markdown structure. */
export function mayHavePostMarkdownBlock(text: string): boolean {
  return text.length <= MAX_MARKDOWN_LENGTH && blockCandidate.test(text);
}

export function parsePostMarkdown(text: string): PostMarkdownRun[] {
  if (!mayHavePostMarkdown(text)) return [{ text }];
  const md = parser ??= new MarkdownIt("zero", { html: false, maxNesting: 12 })
    .enable(["fence", "list", "link", "image", "emphasis", "balance_pairs", "fragments_join", "escape", "backticks"]);
  md.validateLink = safeNamedLink;
  type Token = ReturnType<typeof md.parse>[number];
  const runs: PostMarkdownRun[] = [];
  const lists: PostListLevel[] = [];
  let sequence = 0;
  function add(text: string, extras: Omit<PostMarkdownRun, "text" | "list"> = {}) {
    if (text) runs.push({ text, ...extras, ...(lists.length ? { list: lists.map(level => ({ ...level })) } : {}) });
  }
  function children(tokens: Token[]) {
    const tags: PostMarkdownTag[] = [];
    let link: PostMarkdownRun["link"];
    for (const child of tokens) {
      if (child.type === "strong_open" || child.type === "em_open") {
        tags.push(child.type === "strong_open" ? "strong" : "em");
      } else if (child.type === "strong_close" || child.type === "em_close") {
        tags.pop();
      } else if (child.type === "link_open") {
        const href = child.attrGet("href");
        if (typeof href === "string" && safeNamedLink(href)) link = { id: sequence++, href };
      } else if (child.type === "link_close") {
        link = undefined;
      } else {
        const options: Omit<PostMarkdownRun, "text" | "list"> = {
          ...(tags.length ? { tags: [...tags] } : {}),
          ...(link ? { link } : {}),
        };
        if (child.type === "image") {
          // Never load Markdown images: keep the old text/URL fallback.
          const src = child.attrGet("src") ?? "";
          const title = child.attrGet("title");
          add("![" + child.content + "](" + src + (title ? ' "' + title + '"' : "") + ")", options);
        } else if (child.type === "softbreak" || child.type === "hardbreak") {
          add("\n", options);
        } else if (child.content) {
          add(child.content, { ...options, ...(child.type === "code_inline" ? { code: "inline" } : {}) });
        }
      }
    }
  }
  function appendInline(source: string) {
    if (!mayHavePostMarkdown(source)) add(source);
    else children(md.parseInline(source, {})[0]?.children ?? []);
  }
  function breakAfter(previous: PostMarkdownRun | undefined, structural = false) {
    if (previous && previous.listMeta !== "marker" && !previous.text.endsWith("\n")) {
      add("\n", structural ? { listMeta: "break" } : {});
    }
  }
  if (!blockCandidate.test(text)) {
    appendInline(text);
    return runs;
  }
  // Token maps identify only supported source blocks. Keep the original
  // authored whitespace and literal markup outside those ranges.
  const lineStarts = [0];
  for (let at = text.indexOf("\n"); at >= 0; at = text.indexOf("\n", at + 1)) lineStarts.push(at + 1);
  const tokens = md.parse(text, {});
  let cursor = 0;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const isList = token.type === "bullet_list_open" || token.type === "ordered_list_open";
    if (token.level !== 0 || !token.map || (!isList && token.type !== "fence")) continue;
    appendInline(text.slice(cursor, lineStarts[token.map[0]] ?? text.length));
    if (!isList) {
      add(token.content.replace(/\n$/, ""), { code: "block" });
    } else {
      for (; i < tokens.length; i++) {
        const entry = tokens[i];
        if (entry.type === "bullet_list_open" || entry.type === "ordered_list_open") {
          const start = entry.type === "ordered_list_open" ? Number(entry.attrGet("start") ?? 1) : undefined;
          lists.push({ id: sequence++, item: -1, ...(start === undefined ? {} : { start }) });
        } else if (entry.type === "bullet_list_close" || entry.type === "ordered_list_close") {
          lists.pop();
          if (!lists.length) break;
        } else if (entry.type === "list_item_open") {
          breakAfter(runs.at(-1), true);
          const level = lists[lists.length - 1];
          level.item++;
          add(level.start === undefined ? "• " : String(level.start + level.item) + ". ", { listMeta: "marker" });
        } else if (entry.type === "inline") {
          breakAfter(runs.at(-1));
          children(entry.children ?? []);
        } else if (entry.type === "fence") {
          breakAfter(runs.at(-1));
          add(entry.content.replace(/\n$/, ""), { code: "block" });
        }
      }
    }
    cursor = lineStarts[token.map[1]] ?? text.length;
    if (cursor < text.length && text[cursor] !== "\n") breakAfter(runs.at(-1), isList);
  }
  appendInline(text.slice(cursor));
  return runs;
}
