import { createLowlight } from "lowlight";
import bash from "highlight.js/lib/languages/bash";
import cpp from "highlight.js/lib/languages/cpp";
import csharp from "highlight.js/lib/languages/csharp";
import css from "highlight.js/lib/languages/css";
import diff from "highlight.js/lib/languages/diff";
import go from "highlight.js/lib/languages/go";
import java from "highlight.js/lib/languages/java";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import powershell from "highlight.js/lib/languages/powershell";
import python from "highlight.js/lib/languages/python";
import rust from "highlight.js/lib/languages/rust";
import shell from "highlight.js/lib/languages/shell";
import sql from "highlight.js/lib/languages/sql";
import typescript from "highlight.js/lib/languages/typescript";
import xml from "highlight.js/lib/languages/xml";
import yaml from "highlight.js/lib/languages/yaml";

const grammars = { bash, cpp, csharp, css, diff, go, java, javascript, json, powershell, python, rust, shell, sql, typescript, xml, yaml };
type Language = keyof typeof grammars;
const aliases = new Map<string, Language>([
  ["sh", "bash"], ["zsh", "bash"], ["console", "shell"], ["shellsession", "shell"],
  ["c", "cpp"], ["c++", "cpp"], ["hpp", "cpp"], ["cs", "csharp"], ["c#", "csharp"],
  ["js", "javascript"], ["jsx", "javascript"], ["mjs", "javascript"],
  ["ts", "typescript"], ["tsx", "typescript"], ["py", "python"], ["ps1", "powershell"], ["pwsh", "powershell"],
  ["rs", "rust"], ["html", "xml"], ["svg", "xml"], ["yml", "yaml"], ["patch", "diff"],
  ["pgsql", "sql"], ["postgresql", "sql"], ["mysql", "sql"], ["tsql", "sql"],
]);

const MAX_EXPLICIT = 6000;
const MAX_AUTO = 2000;
const MAX_SEGMENTS = 420;
let highlighter: ReturnType<typeof createLowlight> | undefined;

type Tone = "keyword" | "string" | "literal" | "comment" | "name" | "meta" | "deletion";
export type CodeSegment = { text: string; tone?: Tone };
type HighlightNode = ReturnType<ReturnType<typeof createLowlight>["highlight"]>["children"][number];

function toneFor(value: unknown): Tone | undefined {
  if (!Array.isArray(value)) return;
  for (const scope of value) {
    switch (scope) {
      case "hljs-keyword": case "hljs-selector-tag": case "hljs-tag": return "keyword";
      case "hljs-string": case "hljs-regexp": case "hljs-addition": return "string";
      case "hljs-number": case "hljs-literal": case "hljs-symbol": case "hljs-literal_": return "literal";
      case "hljs-comment": case "hljs-quote": return "comment";
      case "hljs-title": case "hljs-type": case "hljs-attr": case "hljs-attribute": case "hljs-name":
      case "hljs-built_in": case "hljs-property": case "hljs-selector-class": case "hljs-selector-id": return "name";
      case "hljs-meta": case "hljs-section": case "hljs-doctag": return "meta";
      case "hljs-deletion": return "deletion";
    }
  }
}

export function withinCodeHighlightBudget(text: string, hint?: string): boolean {
  return text.length > 0 && text.length <= (hint ? MAX_EXPLICIT : MAX_AUTO);
}

/** Do not feed prose, unknown fences, or large logs into a collection of speculative grammars. */
export function codeLanguage(text: string, hint?: string): Language | null {
  if (!withinCodeHighlightBudget(text, hint) || !text.trim()) return null;
  if (hint) {
    const name = aliases.get(hint) ?? hint;
    return Object.hasOwn(grammars, name) ? name as Language : null;
  }
  const sample = text.trim();
  if (/^(?:diff --git |--- [^\n]+\n\+\+\+ )/m.test(sample)) return "diff";
  if (/^#![^\n]*\bpython(?:[23](?:\.\d+)?)?\b/.test(sample)) return "python";
  if (/^#![^\n]*\bnode\b/.test(sample)) return "javascript";
  if (/^#![^\n]*\b(?:ba|z|da)?sh\b/.test(sample)) return "bash";
  if (/^#![^\n]*\bpwsh\b/.test(sample)) return "powershell";
  if (sample[0] === "{" || sample[0] === "[") {
    try {
      const value: unknown = JSON.parse(sample);
      if (value && typeof value === "object" && Object.keys(value).length) return "json";
    } catch { /* ordinary code, not necessarily JSON */ }
  }
  if (/^\s*(?:async\s+)?def\s+\w+\s*\([^\n]*\)\s*:\s*(?:#.*)?$/m.test(sample) ||
      /^(?:from\s+[\w.]+\s+import\s+\w+|import\s+[\w.]+)[^\n]*\n[\s\S]*\b(?:print|len|range)\(/.test(sample)) return "python";
  if (/^\s*(?:export\s+)?interface\s+[A-Z_$][\w$]*[^\n]*\{/m.test(sample) ||
      /^\s*(?:const|let)\s+[A-Za-z_$][\w$]*\s*:\s*[\w\[\]<>|]+\s*=/m.test(sample)) return "typescript";
  if (/^\s*(?:(?:export|declare)\s+)?(?:const|let|var)\s+[A-Za-z_$][\w$]*\s*=|^\s*(?:async\s+)?function\s+[\w$]+\(/m.test(sample)) return "javascript";
  if (/^\s*(?:Get|Set|New|Remove|Write|Invoke|Select|ForEach|Where)-[A-Za-z]+\b|^\s*\$env:\w+\s*=/mi.test(sample)) return "powershell";
  if (/^(?:SELECT\b[\s\S]+\bFROM\s+[\w"[{]|INSERT\s+INTO\s+\w+|CREATE\s+TABLE\s+\w+|UPDATE\s+\w+\s+SET\b|DELETE\s+FROM\s+\w+)/i.test(sample)) return "sql";
  if (/^(?:<!DOCTYPE html|<\?xml\b|<([a-z][\w:-]*)(?:\s[^<>]*?)?>[\s\S]*<\/\1>)/i.test(sample)) return "xml";
  if (/^[\w-]+:\s*(?:[^:\n]*\n)[\s\S]*^(?: {2,}[\w-]+:\s| {2,}-\s)/m.test(sample)) return "yaml";
  if (/^(?:\$\s+)?(?:git|npm|pnpm|yarn|docker|kubectl|curl|chmod|sudo|grep|ssh|systemctl)\s+[-\w./]/.test(sample)) {
    return sample.startsWith("$ ") ? "shell" : "bash";
  }
  return null;
}

export function highlightPostCode(text: string, hint?: string): readonly CodeSegment[] | null {
  const language = codeLanguage(text, hint);
  if (!language) return null;
  try {
    highlighter ??= createLowlight(grammars);
    const segments: CodeSegment[] = [];
    function visit(node: HighlightNode, inherited?: Tone) {
      if (segments.length > MAX_SEGMENTS) return;
      if (node.type === "text") {
        const previous = segments.at(-1);
        if (!node.value) return;
        if (previous && previous.tone === inherited) previous.text += node.value;
        else segments.push({ text: node.value, tone: inherited });
      } else if (node.type === "element") {
        const tone = toneFor(node.properties.className) ?? inherited;
        for (const child of node.children) visit(child, tone);
      }
    }
    for (const node of highlighter.highlight(language, text).children) visit(node);
    // Color-only markup can never alter the user-supplied code or create HTML.
    return segments.length <= MAX_SEGMENTS && segments.some(segment => segment.tone) &&
      segments.map(segment => segment.text).join("") === text ? segments : null;
  } catch {
    return null;
  }
}
