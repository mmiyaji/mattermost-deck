import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { formatReadablePost, shouldShowPostEllipsis, type ReadablePostPart } from "./postDisclosureText";
import { createPostPreviewMemory } from "./postPreviewMemory";

const PREVIEW_LINES = 3;
const MAX_REMEMBERED_EXPANSIONS = 64;
const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const TOGGLE_CLASS = "deck-post-disclosure-toggle";
interface PreviewEnvironment {
  fontRevision: number;
  listeners: Set<() => void>;
}
const previewEnvironments = new WeakMap<Document, PreviewEnvironment>();

function previewEnvironment(doc: Document): PreviewEnvironment {
  const existing = previewEnvironments.get(doc);
  if (existing) return existing;
  const state: PreviewEnvironment = { fontRevision: 0, listeners: new Set() };
  const { fonts, defaultView: view } = doc;
  let frame: number | undefined;
  const notify = () => {
    if (!view || frame !== undefined || !state.listeners.size) return;
    frame = view.requestAnimationFrame(() => {
      frame = undefined;
      for (const listener of state.listeners) listener();
    });
  };
  fonts?.addEventListener("loading", () => { state.fontRevision++; });
  const fontsSettled = () => {
    state.fontRevision++;
    // A new face can change the cut without changing the row's height.
    notify();
  };
  fonts?.addEventListener("loadingdone", fontsSettled);
  fonts?.addEventListener("loadingerror", fontsSettled);
  const zoomKey = () => `${view?.devicePixelRatio}:${view?.visualViewport?.scale}`;
  let zoom = zoomKey();
  const onViewportChange = () => {
    const next = zoomKey();
    if (zoom === next) return;
    zoom = next;
    notify();
  };
  view?.addEventListener("resize", onViewportChange);
  view?.visualViewport?.addEventListener("resize", onViewportChange);
  previewEnvironments.set(doc, state);
  return state;
}

export function createPostDisclosureMemory(scope: string) {
  // Only explicitly expanded rows need an entry. A collapse goes back to
  // the default, and old expansions cannot retain an entire feed in memory.
  const expanded = new Map<string, { message: string; editedAt: number }>();
  return {
    scope,
    previews: createPostPreviewMemory(),
    has(postId: string, message: string, editedAt: number) {
      const previous = expanded.get(postId);
      return previous?.message === message && previous.editedAt === editedAt;
    },
    set(postId: string, message: string, editedAt: number, isExpanded: boolean) {
      expanded.delete(postId);
      if (!isExpanded) return;
      expanded.set(postId, { message, editedAt });
      if (expanded.size > MAX_REMEMBERED_EXPANSIONS) {
        const oldest = expanded.keys().next();
        if (!oldest.done) expanded.delete(oldest.value);
      }
    },
  };
}

function getPreviewEnd(
  probe: HTMLParagraphElement,
  { text, parts }: ReturnType<typeof formatReadablePost>,
  label: string,
): number {
  probe.textContent = "A\n".repeat(PREVIEW_LINES - 1) + "A";
  const heightLimit = probe.getBoundingClientRect().height + 0.5;
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.tabIndex = -1;
  toggle.className = TOGGLE_CLASS;
  const measure = (end: number, disclosed: boolean) => {
    const children: Array<Node> = [];
    for (const part of parts) {
      if (part.start >= end) break;
      const value = part.value.slice(0, end - part.start);
      if (part.href || part.highlighted) {
        const span = document.createElement(part.highlighted ? "mark" : "span");
        span.className = part.href ? "deck-inline-link" : "search-highlight";
        span.textContent = value;
        children.push(span);
      } else {
        children.push(document.createTextNode(value));
      }
    }
    if (disclosed) {
      toggle.textContent = (shouldShowPostEllipsis(text, end) ? "… " : "") + label;
      children.push(toggle);
    }
    probe.replaceChildren(...children);
    return probe.getBoundingClientRect().height <= heightLimit;
  };

  // Most posts need just one layout. For very long messages, keep only a
  // bounded prefix in the measurement DOM unless that prefix actually fits.
  try {
    if (!text) return 0;
    let limit = Math.min(text.length, 512);
    const segments = segmenter.segment(text);
    while (limit < text.length) {
      // Never measure half of a composed character (emoji, combining marks).
      const sample = segments.containing(limit)?.index ?? limit;
      if (!measure(sample, false)) { limit = sample; break; }
      limit = Math.min(text.length, limit * 2);
    }
    if (limit === text.length && measure(limit, false)) return limit;

    const ends = [0];
    for (const { index } of segments) {
      if (index > limit) break;
      // Don't leave trailing spaces or the first half of a line break before
      // the control; expanding still restores all of the authored whitespace.
      const trimmed = text.slice(0, index).trimEnd().length;
      if (trimmed > ends[ends.length - 1]) ends.push(trimmed);
    }
    let lo = 0;
    let hi = ends.length - 1;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (measure(ends[mid], true)) lo = mid;
      else hi = mid - 1;
    }
    let best = ends[lo];
    // A newline boundary removes the ellipsis, so that specific longer
    // prefix can fit even when the intervening, mid-line cuts do not.
    let newline = text.indexOf("\n");
    for (let line = 0; line < PREVIEW_LINES && newline >= 0 && newline <= limit; line += 1) {
      const end = text.slice(0, newline).trimEnd().length;
      if (end > best && measure(end, true)) best = end;
      newline = text.indexOf("\n", newline + 1);
    }
    return best;
  } finally {
    probe.replaceChildren();
  }
}

function renderParts(parts: ReadablePostPart[], end: number) {
  const nodes: React.ReactNode[] = [];
  for (const { start, value, href, highlighted } of parts) {
    if (start >= end) break;
    const visible = value.slice(0, end - start);
    nodes.push(href
      ? <a key={start} className="deck-inline-link" href={href} data-deck-tooltip={href}
          target="_blank" rel="noreferrer" onClick={event => event.stopPropagation()}>{visible}</a>
      : highlighted ? <mark key={start} className="search-highlight">{visible}</mark> : visible);
  }
  return nodes;
}

export function PostDisclosure({ postId, message, editedAt, terms, viewport, memory }: {
  postId: string;
  message: string;
  editedAt: number;
  terms: string[];
  viewport: HTMLDivElement | null;
  memory: ReturnType<typeof createPostDisclosureMemory>;
}) {
  const { t } = useTranslation();
  const more = t("deck.postReadMore");
  const less = t("deck.postShowLess");
  const contentId = useId();
  const formatted = useMemo(() => formatReadablePost(message, terms), [message, terms]);
  const termsKey = useMemo(() => JSON.stringify(terms), [terms]);
  const [expanded, setExpanded] = useState(() => memory.has(postId, message, editedAt));
  const [previewEnd, setPreviewEnd] = useState<number | null>(null);
  const bodyRef = useRef<HTMLParagraphElement>(null);
  const probeRef = useRef<HTMLParagraphElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const scrollAdjustment = useRef<{ bodyOffset: number } | "show-toggle" | null>(null);
  const textFitsNaturally = useRef(true);

  useLayoutEffect(() => {
    const body = bodyRef.current;
    const probe = probeRef.current;
    if (!body || !probe) return;
    const environment = previewEnvironment(body.ownerDocument);
    let signature = "";
    const measure = () => {
      const { width, height } = body.getBoundingClientRect();
      if (width === 0) return;
      const { fontFamily, fontSize, fontWeight, lineHeight, letterSpacing, fontStyle, wordSpacing } = getComputedStyle(body);
      const { fonts, defaultView } = body.ownerDocument;
      const fontStatus = fonts?.status;
      const nextSignature = JSON.stringify([width, fontFamily, fontSize, fontWeight, lineHeight, letterSpacing, fontStyle,
        wordSpacing, defaultView?.devicePixelRatio, defaultView?.visualViewport?.scale, fonts?.size,
        environment.fontRevision, fontStatus, termsKey, more]);
      if (signature === nextSignature) return;
      signature = nextSignature;
      const key = { message, editedAt, signature: nextSignature };
      const canCache = fontStatus !== "loading";
      const cached = canCache ? memory.previews.get(postId, key) : undefined;
      if (cached !== undefined) {
        textFitsNaturally.current = cached === null;
        setPreviewEnd(cached);
        return;
      }
      // Untruncated short posts already have their final DOM. Don't force
      // extra layouts or state updates for the common case while scrolling.
      if (textFitsNaturally.current && height <= parseFloat(lineHeight) * PREVIEW_LINES + 0.5) {
        if (canCache) memory.previews.set(postId, key, null);
        return;
      }
      probe.style.width = width + "px";
      const cut = getPreviewEnd(probe, formatted, more);
      textFitsNaturally.current = cut === formatted.text.length;
      const end = textFitsNaturally.current ? null : cut;
      if (canCache) memory.previews.set(postId, key, end);
      setPreviewEnd(end);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(body);
    environment.listeners.add(measure);
    return () => {
      environment.listeners.delete(measure);
      observer.disconnect();
    };
  }, [editedAt, formatted, memory, message, more, postId, termsKey]);

  useLayoutEffect(() => {
    const adjustment = scrollAdjustment.current;
    scrollAdjustment.current = null;
    if (!viewport || !adjustment) return;
    const adjust = () => {
      const bounds = viewport.getBoundingClientRect();
      if (adjustment !== "show-toggle") {
        const body = bodyRef.current;
        if (!body?.isConnected) return;
        // The focused inline control moves to the end of the long text. Keep
        // the start of the post in view instead of following that control.
        const delta = body.getBoundingClientRect().top - bounds.top - adjustment.bodyOffset;
        if (Math.abs(delta) > 1) viewport.scrollTop += delta;
        return;
      }
      const button = toggleRef.current;
      if (!button?.isConnected) return;
      const rect = button.getBoundingClientRect();
      if (rect.top < bounds.top) viewport.scrollTop += rect.top - bounds.top - 4;
      else if (rect.bottom > bounds.bottom) viewport.scrollTop += rect.bottom - bounds.bottom + 4;
    };
    adjust();
    // The native focus scroll and Virtuoso's height measurement can arrive
    // after the commit. Do not fight a subsequent user scroll.
    let frame = 0;
    let checks = 10;
    const settle = () => {
      adjust();
      if (--checks > 0) frame = requestAnimationFrame(settle);
    };
    frame = requestAnimationFrame(settle);
    const cancel = () => cancelAnimationFrame(frame);
    for (const event of ["wheel", "pointerdown", "keydown"]) viewport.addEventListener(event, cancel, { passive: true });
    return () => {
      cancel();
      for (const event of ["wheel", "pointerdown", "keydown"]) viewport.removeEventListener(event, cancel);
    };
  }, [expanded, viewport]);

  const hasMore = (previewEnd ?? formatted.text.length) < formatted.text.length;
  const end = expanded ? formatted.text.length : previewEnd ?? formatted.text.length;
  const showEllipsis = !expanded && shouldShowPostEllipsis(formatted.text, end);
  return <div className="deck-post-disclosure">
    <p ref={bodyRef} tabIndex={-1} className="deck-post-disclosure-body">
      <span id={contentId}>{renderParts(formatted.parts, end)}</span>
      {hasMore && <button ref={toggleRef} type="button" className={TOGGLE_CLASS}
        aria-expanded={expanded} aria-controls={contentId} aria-label={expanded ? less : more}
        onClick={event => {
          event.stopPropagation();
          if (!expanded) bodyRef.current?.focus({ preventScroll: true });
          // This resize is intentional reading, not a new post/attachment.
          if (viewport && bodyRef.current) {
            viewport.dispatchEvent(new Event("deck:post-disclosure"));
            scrollAdjustment.current = expanded ? "show-toggle" : {
              bodyOffset: bodyRef.current.getBoundingClientRect().top - viewport.getBoundingClientRect().top,
            };
          }
          memory.set(postId, message, editedAt, !expanded);
          setExpanded(!expanded);
        }}>
        {showEllipsis && <span aria-hidden="true">… </span>}{expanded ? less : more}
      </button>}
    </p>
    <p aria-hidden="true" ref={probeRef} className="deck-post-disclosure-body deck-post-disclosure-probe" />
  </div>;
}
