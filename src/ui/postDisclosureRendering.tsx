import { createElement, Fragment, type ReactNode } from "react";
import type { ReadablePostPart } from "./postDisclosureText";

type Tag = "a" | "code" | "em" | "li" | "mark" | "ol" | "pre" | "strong" | "ul";
interface Branch {
  tag: Tag;
  key: string;
  href?: string;
  start?: number;
  children: Array<Branch | string>;
}
type Path = Array<Omit<Branch, "children">>;

function partPath(part: ReadablePostPart, inline: boolean): Path {
  const path: Path = [];
  if (!inline) {
    for (const level of part.list ?? []) {
      path.push({ tag: level.start === undefined ? "ul" : "ol", key: "list:" + level.id, start: level.start });
      path.push({ tag: "li", key: "item:" + level.item });
    }
  }
  if (part.href) path.push({ tag: "a", key: "link:" + (part.linkId ?? ("bare:" + part.start)), href: part.href });
  for (const [i, tag] of (part.tags ?? []).entries()) path.push({ tag, key: tag + ":" + i });
  if (part.code === "block" && !inline) path.push({ tag: "pre", key: "pre:" + part.start });
  if (part.code) path.push({ tag: "code", key: "code" });
  else if (part.highlighted && !part.href) path.push({ tag: "mark", key: "mark" });
  return path;
}

function treeFor(parts: readonly ReadablePostPart[], end: number, inline: boolean, start = 0): Branch["children"] {
  const tree: Branch["children"] = [];
  for (const part of parts) {
    if (part.start >= end) break;
    if (part.listMeta && !inline) continue;
    const text = part.value.slice(Math.max(0, start - part.start), end - part.start);
    if (!text) continue;
    let children = tree;
    for (const branch of partPath(part, inline)) {
      const previous = children.at(-1);
      if (typeof previous === "object" && previous.key === branch.key && previous.tag === branch.tag) {
        children = previous.children;
      } else {
        const node = { ...branch, children: [] };
        children.push(node);
        children = node.children;
      }
    }
    children.push(text);
  }
  return tree;
}

function tagClass(tag: Tag): string | undefined {
  return tag === "a" ? "deck-inline-link" : tag === "mark" ? "search-highlight"
    : tag === "code" ? "deck-markdown-code" : tag === "pre" ? "deck-markdown-pre"
    : tag === "ul" || tag === "ol" ? "deck-markdown-list" : undefined;
}

export function renderReadablePostParts(parts: readonly ReadablePostPart[], end: number, inline = false, start = 0): ReactNode[] {
  function render(node: Branch | string, index: number): ReactNode {
    if (typeof node === "string") return createElement(Fragment, { key: index }, node);
    return createElement(node.tag, {
      key: index,
      className: tagClass(node.tag),
      ...(node.tag === "ol" && node.start !== undefined ? { start: node.start } : {}),
      ...(node.tag === "a" ? {
        href: node.href, target: "_blank", rel: "noopener noreferrer", "data-deck-tooltip": node.href,
        onClick: (event: React.MouseEvent<HTMLAnchorElement>) => event.stopPropagation(),
      } : {}),
    }, ...node.children.map(render));
  }
  return treeFor(parts, end, inline, start).map(render);
}

export function createReadablePostProbeParts(doc: Document, parts: readonly ReadablePostPart[], end: number): Node[] {
  function render(node: Branch | string): Node {
    if (typeof node === "string") return doc.createTextNode(node);
    // Match the display layout without adding focusable links to the probe.
    const element = doc.createElement(node.tag === "a" ? "span" : node.tag);
    element.className = tagClass(node.tag) ?? "";
    if (node.tag === "ol" && node.start !== undefined) element.setAttribute("start", String(node.start));
    element.append(...node.children.map(render));
    return element;
  }
  return treeFor(parts, end, false).map(render);
}
