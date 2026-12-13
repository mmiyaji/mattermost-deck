import { createElement, Fragment, type ReactNode } from "react";
import type { PostMarkdownBlock } from "./postMarkdown";
import type { ReadablePostPart } from "./postDisclosureText";
import { PostCodeBlock } from "./PostCodeBlock";

type Tag = "a" | "code" | "em" | "mark" | "pre" | "s" | "strong" | PostMarkdownBlock["tag"];
interface Branch {
  tag: Tag;
  key: string;
  href?: string;
  codeLanguage?: string;
  start?: number;
  align?: PostMarkdownBlock["align"];
  task?: PostMarkdownBlock["task"];
  children: Array<Branch | string>;
}
type Path = Array<Omit<Branch, "children">>;

function partPath(part: ReadablePostPart, inline: boolean, showTables: boolean): Path {
  const path: Path = [];
  if (!inline) {
    for (const { id, tag, ...options } of part.blocks ?? []) {
      if (!showTables && tag === "table") break;
      path.push({ tag, key: "block:" + id, ...options });
    }
  }
  if (part.href) path.push({ tag: "a", key: "link:" + (part.linkId ?? ("bare:" + part.start)), href: part.href });
  for (const [i, tag] of (part.tags ?? []).entries()) path.push({ tag, key: tag + ":" + i });
  if (part.code === "block" && !inline) path.push({ tag: "pre", key: "pre:" + part.start, codeLanguage: part.codeLanguage });
  if (part.code) path.push({ tag: "code", key: "code" });
  else if (part.highlighted && !part.href) path.push({ tag: "mark", key: part.normalMentionHighlight ? "mention-mark" : "mark" });
  return path;
}

function treeFor(parts: readonly ReadablePostPart[], end: number, inline: boolean, start = 0, showTables = true): Branch["children"] {
  const tree: Branch["children"] = [];
  for (const part of parts) {
    if (part.start >= end) break;
    if (!inline && (part.listMeta || showTables && part.tableMeta === "separator")) continue;
    const text = part.value.slice(Math.max(0, start - part.start), end - part.start);
    if (!text) continue;
    let children = tree;
    for (const branch of partPath(part, inline, showTables)) {
      const previous = children.at(-1);
      if (typeof previous === "object" && previous.key === branch.key && previous.tag === branch.tag) {
        children = previous.children;
      } else {
        const node = { ...branch, children: [] };
        children.push(node);
        children = node.children;
      }
    }
    if (part.tableMeta !== "empty" || inline) children.push(text);
  }
  return tree;
}

function tagClass(node: Branch): string | undefined {
  const { tag } = node;
  return tag === "a" ? "deck-inline-link" : tag === "mark" ? (node.key === "mention-mark" ? "search-highlight search-highlight--mention" : "search-highlight")
    : tag === "code" ? "deck-markdown-code" : tag === "pre" ? "deck-markdown-pre"
    : tag === "ul" || tag === "ol" ? "deck-markdown-list"
    : tag === "li" && node.task ? "deck-markdown-task"
    : tag === "blockquote" ? "deck-markdown-quote"
    : tag === "p" ? "deck-markdown-paragraph"
    : /^h[1-6]$/.test(tag) ? "deck-markdown-heading"
    : tag === "table" ? "deck-markdown-table" : undefined;
}

function tableLabel(node: Branch): string {
  const leaves = (child: Branch | string): string => typeof child === "string" ? child : child.children.map(leaves).join("");
  const header = node.children.find(child => typeof child !== "string" && child.tag === "thead");
  const row = typeof header === "object" && header.children.find(child => typeof child !== "string" && child.tag === "tr");
  return typeof row === "object" ? row.children.map(leaves).filter(Boolean).join(" / ").slice(0, 160) : "";
}

export function renderReadablePostParts(parts: readonly ReadablePostPart[], end: number, inline = false, start = 0, copyCodeBlocks = false, showTables = true): ReactNode[] {
  function render(node: Branch | string, index: number): ReactNode {
    if (typeof node === "string") return createElement(Fragment, { key: index }, node);
    if (node.tag === "pre" && copyCodeBlocks) {
      const code = node.children[0];
      if (typeof code === "object" && code.tag === "code" && code.children.every(child => typeof child === "string")) {
        return createElement(PostCodeBlock, { key: index, text: code.children.join(""), language: node.codeLanguage });
      }
    }
    const children = node.children.map(render);
    if (node.task) children.unshift(createElement("input", {
      key: "task", type: "checkbox", checked: node.task.checked, disabled: true,
      "aria-label": node.task.label || (node.task.checked ? "\u2611" : "\u2610"),
    }));
    const element = createElement(node.tag, {
      key: index,
      className: tagClass(node),
      ...(node.tag === "ol" && node.start !== undefined ? { start: node.start } : {}),
      ...(node.align ? { style: { textAlign: node.align } } : {}),
      ...(node.tag === "th" ? { scope: "col" } : {}),
      ...(node.tag === "a" ? {
        href: node.href, target: "_blank", rel: "noopener noreferrer", "data-deck-tooltip": node.href,
        onClick: (event: React.MouseEvent<HTMLAnchorElement>) => event.stopPropagation(),
      } : {}),
    }, ...children);
    if (node.tag !== "table") return element;
    const label = tableLabel(node);
    return createElement("div", {
      key: index, className: "deck-markdown-table-scroll", tabIndex: 0,
      ...(label ? { role: "region", "aria-label": label } : {}),
      onClick: (event: React.MouseEvent<HTMLDivElement>) => event.stopPropagation(),
      onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => event.stopPropagation(),
      onKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => {
        if (event.key !== "Escape") event.stopPropagation();
      },
    }, element);
  }
  return treeFor(parts, end, inline, start, showTables).map(render);
}

export function createReadablePostProbeParts(doc: Document, parts: readonly ReadablePostPart[], end: number): Node[] {
  function render(node: Branch | string): Node {
    if (typeof node === "string") return doc.createTextNode(node);
    // Match the displayed layout without links, table scrollers, or interactive controls.
    const element = doc.createElement(node.tag === "a" ? "span" : node.tag);
    element.className = tagClass(node) ?? "";
    if (node.tag === "ol" && node.start !== undefined) element.setAttribute("start", String(node.start));
    if (node.task) {
      const task = doc.createElement("input");
      task.type = "checkbox";
      task.checked = node.task.checked;
      task.disabled = true;
      element.append(task);
    }
    element.append(...node.children.map(render));
    return element;
  }
  return treeFor(parts, end, false, 0, false).map(render);
}
