import { createElement, Fragment, type ReactNode } from "react";
import type { ReadablePostPart } from "./postDisclosureText";

type RenderTag = "a" | "code" | "em" | "mark" | "pre" | "strong";

function partsTagPath(part: ReadablePostPart, inline: boolean): RenderTag[] {
  if (part.code === "block" && !inline) return ["pre", "code"];
  return [...(part.tags ?? []), ...(part.code ? ["code"] as const
    : part.href ? ["a"] as const : part.highlighted ? ["mark"] as const : [])];
}

function tagClass(tag: RenderTag): string | undefined {
  return tag === "a" ? "deck-inline-link" : tag === "mark" ? "search-highlight"
    : tag === "code" ? "deck-markdown-code" : tag === "pre" ? "deck-markdown-pre" : undefined;
}

export function renderReadablePostParts(parts: readonly ReadablePostPart[], end: number, inline = false, start = 0): ReactNode[] {
  const nodes: ReactNode[] = [];
  for (const part of parts) {
    if (part.start >= end) break;
    const text = part.value.slice(Math.max(0, start - part.start), end - part.start);
    if (!text) continue;
    const child = partsTagPath(part, inline).reduceRight<ReactNode>((content, tag) => createElement(tag, {
      className: tagClass(tag),
      ...(tag === "a" ? {
        href: part.href, target: "_blank", rel: "noreferrer", "data-deck-tooltip": part.href,
        onClick: (event: React.MouseEvent<HTMLAnchorElement>) => event.stopPropagation(),
      } : {}),
    }, content), text);
    nodes.push(<Fragment key={part.start}>{child}</Fragment>);
  }
  return nodes;
}

export function createReadablePostProbeParts(doc: Document, parts: readonly ReadablePostPart[], end: number): Node[] {
  const children: Node[] = [];
  for (const part of parts) {
    if (part.start >= end) break;
    const text = doc.createTextNode(part.value.slice(0, end - part.start));
    children.push(partsTagPath(part, false).reduceRight<Node>((content, tag) => {
      // Same layout as a real link without an interactive node in the probe.
      const element = doc.createElement(tag === "a" ? "span" : tag);
      element.className = tagClass(tag) ?? "";
      element.appendChild(content);
      return element;
    }, text));
  }
  return children;
}
