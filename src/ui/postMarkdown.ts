import MarkdownIt from "markdown-it";

export type PostMarkdownTag = "strong" | "em";
export interface PostMarkdownRun {
  text: string;
  tags?: readonly PostMarkdownTag[];
  code?: "inline" | "block";
}

const MAX_MARKDOWN_LENGTH = 32_768;
const markdownCandidate = /[`*\\]|(?:^|[^\p{L}\p{N}_])_|^ {0,3}~{3}/mu;
const fenceCandidate = /^ {0,3}(?:`{3}|~{3})/m;
let parser: InstanceType<typeof MarkdownIt> | undefined;

// Only these rules feed the React renderer. Raw HTML, Markdown destinations,
// images and other external content are never rendered by this parser.
export function mayHavePostMarkdown(text: string): boolean {
  return text.length <= MAX_MARKDOWN_LENGTH && markdownCandidate.test(text);
}

export function parsePostMarkdown(text: string): PostMarkdownRun[] {
  if (!mayHavePostMarkdown(text)) return [{ text }];
  const md = parser ??= new MarkdownIt("zero", { html: false, maxNesting: 12 })
    .enable(["fence", "emphasis", "balance_pairs", "fragments_join", "escape", "backticks"]);
  const runs: PostMarkdownRun[] = [];
  function appendInline(source: string) {
    if (!source) return;
    if (!mayHavePostMarkdown(source)) {
      runs.push({ text: source });
      return;
    }
    const tags: PostMarkdownTag[] = [];
    for (const child of md.parseInline(source, {})[0]?.children ?? []) {
      if (child.type === "strong_open" || child.type === "em_open") {
        tags.push(child.type === "strong_open" ? "strong" : "em");
      } else if (child.type === "strong_close" || child.type === "em_close") {
        tags.pop();
      } else if (child.content) {
        runs.push({ text: child.content, ...(tags.length ? { tags: [...tags] } : {}),
          ...(child.type === "code_inline" ? { code: "inline" } : {}) });
      }
    }
  }
  if (!fenceCandidate.test(text)) {
    appendInline(text);
    return runs;
  }
  // Block token maps split the original source without collapsing authored
  // indentation or blank lines in the paragraphs around each fence.
  const lineStarts = [0];
  for (let at = text.indexOf("\n"); at >= 0; at = text.indexOf("\n", at + 1)) lineStarts.push(at + 1);
  let cursor = 0;
  for (const token of md.parse(text, {})) {
    if (token.type !== "fence" || !token.map) continue;
    const start = lineStarts[token.map[0]] ?? text.length;
    appendInline(text.slice(cursor, start));
    const code = token.content.replace(/\n$/, "");
    if (code) runs.push({ text: code, code: "block" });
    cursor = lineStarts[token.map[1]] ?? text.length;
    if (cursor < text.length && text[cursor] !== "\n") runs.push({ text: "\n" });
  }
  appendInline(text.slice(cursor));
  return runs;
}
