import MarkdownIt from "markdown-it";

export type PostMarkdownTag = "strong" | "em" | "s";
export type PostMarkdownBlockTag =
  "blockquote" | "p" | "h1" | "h2" | "h3" | "h4" | "h5" | "h6" |
  "ol" | "ul" | "li" | "table" | "thead" | "tbody" | "tr" | "th" | "td";

export interface PostMarkdownBlock {
  id: number;
  tag: PostMarkdownBlockTag;
  start?: number;
  align?: "left" | "right" | "center";
  task?: { checked: boolean; label: string };
}

export interface PostListLevel {
  id: number;
  item: number;
  start?: number;
}

export interface PostMarkdownRun {
  text: string;
  tags?: readonly PostMarkdownTag[];
  code?: "inline" | "block";
  codeLanguage?: string;
  link?: { id: number; href: string };
  list?: readonly PostListLevel[];
  listMeta?: "marker" | "break";
  blocks?: readonly PostMarkdownBlock[];
  tableMeta?: "separator" | "empty";
}

function fenceOptions(info: string): Pick<PostMarkdownRun, "code" | "codeLanguage"> {
  const language = info.trim().split(/\s+/, 1)[0]?.slice(0, 32).toLowerCase();
  return { code: "block", codeLanguage: language || undefined };
}

const MAX_MARKDOWN_LENGTH = 32_768;
const markdownCandidate = /[\x60*\[\\]|~~|(?:^|[^\p{L}\p{N}_])_|^ {0,3}(?:#{1,6}(?:[\t ]|$)|>|[=-]+[\t ]*$|~{3}|(?:[-+]|\d{1,9}[.)])(?:[\t ]|$)|(?:\|[\t ]*)?:?-+:?[\t ]*\|)/mu;
const blockCandidate = /^ {0,3}(?:\x60{3}|~{3}|#{1,6}(?:[\t ]|$)|>|[=-]+[\t ]*$|(?:[-*+]|\d{1,9}[.)])(?:[\t ]|$)|(?:\|[\t ]*)?:?-+:?[\t ]*\|)/m;
const topBlocks = new Set(["fence", "blockquote_open", "heading_open", "table_open", "bullet_list_open", "ordered_list_open"]);
const nestedBlocks = new Set(["blockquote_open", "heading_open", "table_open", "thead_open", "tbody_open", "tr_open", "th_open", "td_open", "bullet_list_open", "ordered_list_open", "list_item_open", "paragraph_open"]);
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
    .enable(["fence", "list", "heading", "lheading", "blockquote", "table", "link", "image", "emphasis", "strikethrough", "balance_pairs", "fragments_join", "escape", "backticks"]);
  md.validateLink = safeNamedLink;
  type Token = ReturnType<typeof md.parse>[number];
  const runs: PostMarkdownRun[] = [];
  const lists: PostListLevel[] = [];
  const blocks: PostMarkdownBlock[] = [];
  let sequence = 0;
  function add(text: string, extras: Omit<PostMarkdownRun, "text" | "list" | "blocks"> = {}) {
    if (text) runs.push({ text, ...extras,
      ...(lists.length ? { list: lists.map(level => ({ ...level })) } : {}),
      ...(blocks.length ? { blocks: [...blocks] } : {}) });
  }
  function children(tokens: Token[], firstTextSkip = 0) {
    const tags: PostMarkdownTag[] = [];
    let link: PostMarkdownRun["link"];
    for (const [i, child] of tokens.entries()) {
      if (child.type === "strong_open" || child.type === "em_open" || child.type === "s_open") {
        tags.push(child.tag as PostMarkdownTag);
      } else if (child.type === "strong_close" || child.type === "em_close" || child.type === "s_close") {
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
          // Never load Markdown images: preserve a text representation.
          const src = child.attrGet("src") ?? "";
          const title = child.attrGet("title");
          add("![" + child.content + "](" + src + (title ? ' "' + title + '"' : "") + ")", options);
        } else if (child.type === "softbreak" || child.type === "hardbreak") {
          add("\n", options);
        } else if (child.content) {
          add(i === 0 ? child.content.slice(firstTextSkip) : child.content,
            { ...options, ...(child.type === "code_inline" ? { code: "inline" } : {}) });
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
  // Tokens identify the supported source blocks. Preserve the original text
  // and whitespace outside those ranges instead of enabling HTML or a general renderer.
  const lineStarts = [0];
  for (let at = text.indexOf("\n"); at >= 0; at = text.indexOf("\n", at + 1)) lineStarts.push(at + 1);
  const tokens = md.parse(text, {});
  // A malformed ultra-wide table can imply many padded cells from very little
  // source. Keep the complete literal message usable rather than mounting them.
  if (tokens.length > 12_000) return [{ text }];
  let cursor = 0;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.level !== 0 || !token.map || !topBlocks.has(token.type)) continue;
    appendInline(text.slice(cursor, lineStarts[token.map[0]] ?? text.length));
    if (token.type === "fence") {
      add(token.content.replace(/\n$/, ""), fenceOptions(token.info));
    } else {
      // Every element is from the fixed token allowlist. Including paragraph
      // only inside a quote preserves the existing compact list spacing.
      const tasks = new Set<number>();
      let firstTableCell = true;
      for (; i < tokens.length; i++) {
        const entry = tokens[i];
        if (entry.nesting === -1) {
          if (entry.tag === "ol" || entry.tag === "ul") lists.pop();
          if (blocks.at(-1)?.tag === entry.tag) blocks.pop();
          if (entry.level === 0) break;
        } else if (nestedBlocks.has(entry.type)) {
          if (entry.hidden || entry.tag === "p" && !blocks.some(block => block.tag === "blockquote")) continue;
          const tag = entry.tag as PostMarkdownBlockTag;
          const start = tag === "ol" ? Number(entry.attrGet("start") ?? 1) : undefined;
          const style = entry.attrGet("style");
          const alignment = typeof style === "string" ? /^text-align:(left|right|center)$/.exec(style)?.[1] as PostMarkdownBlock["align"] : undefined;
          const block: PostMarkdownBlock = { id: sequence++, tag, ...(start === undefined ? {} : { start }), ...(alignment ? { align: alignment } : {}) };
          if (tag === "ul" || tag === "ol") lists.push({ id: block.id, item: -1, ...(start === undefined ? {} : { start }) });
          if (tag === "li") {
            breakAfter(runs.at(-1), true);
            const level = lists[lists.length - 1];
            if (level) level.item++;
          } else if (tag === "tr") {
            if (!firstTableCell) add("\n", { tableMeta: "separator" });
            firstTableCell = true;
          } else if (tag === "th" || tag === "td") {
            if (!firstTableCell) add(" | ", { tableMeta: "separator" });
            firstTableCell = false;
          } else if (tag === "table") {
            breakAfter(runs.at(-1), true);
            firstTableCell = true;
          } else if (/^h[1-6]$/.test(tag) || tag === "p" || tag === "blockquote") {
            breakAfter(runs.at(-1), true);
          }
          blocks.push(block);
        } else if (entry.type === "inline") {
          let skip = 0;
          const listItem = blocks.at(-1)?.tag === "p" ? blocks.at(-2) : blocks.at(-1);
          const cell = blocks.at(-1)?.tag === "th" || blocks.at(-1)?.tag === "td";
          const level = lists.at(-1);
          if (listItem?.tag === "li" && level && !tasks.has(listItem.id)) {
            tasks.add(listItem.id);
            const first = entry.children?.[0];
            const marker = /^\[([ xX])\](?:[\t ]+|$)/.exec(entry.content);
            if (marker && first?.type === "text" && first.content.startsWith(marker[0])) {
              skip = marker[0].length;
              listItem.task = { checked: marker[1] !== " ", label: entry.content.slice(skip, skip + 160) };
            }
            add(listItem.task ? (listItem.task.checked ? "\u2611 " : "\u2610 ") :
              (level.start === undefined ? "\u2022 " : String(level.start + level.item) + ". "), { listMeta: "marker" });
          } else if (!cell && blocks.at(-1)?.tag !== "p" && !/^h[1-6]$/.test(blocks.at(-1)?.tag ?? "")) {
            breakAfter(runs.at(-1));
          }
          const before = runs.length;
          children(entry.children ?? [], skip);
          if (runs.length === before && (cell || listItem?.task)) add(" ", { tableMeta: "empty" });
        } else if (entry.type === "fence") {
          breakAfter(runs.at(-1), true);
          add(entry.content.replace(/\n$/, ""), fenceOptions(entry.info));
        }
      }
    }
    cursor = lineStarts[token.map[1]] ?? text.length;
    if (cursor < text.length && text[cursor] !== "\n") breakAfter(runs.at(-1), token.type !== "fence");
  }
  appendInline(text.slice(cursor));
  return runs;
}
