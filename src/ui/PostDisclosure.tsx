import { createContext, useContext, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronIcon } from "./icons";
import { formatReadablePost } from "./postDisclosureText";
import type { PostMentionNames } from "./postMentionNames";
import type { PostHighlightInput } from "./postHighlights";
import { renderReadablePostParts } from "./postDisclosureRendering";
import type { PostDisclosureCollapse } from "./VirtualPostList";

export const PostFoldingDisabledContext = createContext(false);

const MAX_REMEMBERED_EXPANSIONS = 64;
const MAX_REMEMBERED_OVERFLOWS = 192;
const MAX_PREVIEW_UNITS = 640;
const MAX_PREVIEW_PARTS = 48;
const MAX_ACCESSIBLE_PREVIEW_UNITS = 180;
const PREVIEW_RESIZE_SETTLE_MS = 200;
const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

function boundary(text: string, limit: number): number {
  return limit < text.length ? segmenter.segment(text).containing(limit)?.index ?? limit : text.length;
}

// Build a bounded prefix from parsed Markdown rather than truncating its
// source. CSS decides what is visible; the budget only bounds offscreen DOM.
function previewLimit({ text, parts }: ReturnType<typeof formatReadablePost>, scale: number): number {
  return boundary(text, Math.min(MAX_PREVIEW_UNITS * scale, parts[MAX_PREVIEW_PARTS * scale]?.start ?? text.length));
}

type Preview = {
  body: HTMLElement;
  inner: HTMLElement;
  bodyHeight?: number;
  innerHeight?: number;
  overflows?: boolean;
  report: (overflows: boolean) => void;
};

function createPreviewEnvironment(doc: Document) {
  const view = doc.defaultView;
  const observed = new Map<Element, Preview>();
  const pending = new Set<Preview>();
  let gestures = 0;
  let frame: number | undefined;
  let settle: number | undefined;
  const stop = () => {
    if (frame !== undefined) view?.cancelAnimationFrame(frame);
    if (settle !== undefined) view?.clearTimeout(settle);
    frame = settle = undefined;
  };
  const schedule = () => {
    if (!view || gestures || frame !== undefined || settle !== undefined || pending.size === 0) return;
    frame = view.requestAnimationFrame(() => {
      frame = undefined;
      for (const preview of pending) {
        const { bodyHeight, innerHeight } = preview;
        if (bodyHeight === undefined || innerHeight === undefined) continue;
        const overflows = innerHeight - bodyHeight > 0.5;
        if (preview.overflows === overflows) continue;
        preview.overflows = overflows;
        preview.report(overflows);
      }
      pending.clear();
    });
  };
  const afterResize = () => {
    if (!view) return;
    stop();
    if (observed.size === 0 || gestures) return;
    settle = view.setTimeout(() => {
      settle = undefined;
      schedule();
    }, PREVIEW_RESIZE_SETTLE_MS);
  };
  const observer = new ResizeObserver(entries => {
    for (const { target, contentRect: { width, height } } of entries) {
      const preview = observed.get(target);
      if (!preview || width <= 0) continue;
      if (target === preview.body) preview.bodyHeight = height;
      else preview.innerHeight = height;
      pending.add(preview);
    }
    // The browser has already measured the two boxes. No probe DOM,
    // geometry reads or writes run inside ResizeObserver.
    schedule();
  });
  return {
    observe(body: HTMLElement, inner: HTMLElement, report: Preview["report"]) {
      const preview = { body, inner, report };
      if (observed.size === 0) view?.addEventListener("resize", afterResize);
      observed.set(body, preview);
      observed.set(inner, preview);
      observer.observe(body);
      observer.observe(inner);
      return () => {
        observer.unobserve(body);
        observer.unobserve(inner);
        observed.delete(body);
        observed.delete(inner);
        pending.delete(preview);
        if (observed.size === 0) {
          stop();
          view?.removeEventListener("resize", afterResize);
        }
      };
    },
    pauseForWidthGesture() {
      gestures++;
      stop();
      let released = false;
      return () => {
        if (released) return;
        released = true;
        if (--gestures === 0) afterResize();
      };
    },
  };
}

const previewEnvironments = new WeakMap<Document, ReturnType<typeof createPreviewEnvironment>>();
function previewEnvironment(doc: Document) {
  const previous = previewEnvironments.get(doc);
  if (previous) return previous;
  const next = createPreviewEnvironment(doc);
  previewEnvironments.set(doc, next);
  return next;
}

export function pausePostDisclosureForWidthGesture(doc: Document): () => void {
  return previewEnvironment(doc).pauseForWidthGesture();
}

export function createPostDisclosureMemory(scope: string) {
  // Only explicitly expanded rows need an entry. A collapse goes back to
  // the default, and old expansions cannot retain an entire feed in memory.
  const expanded = new Map<string, { message: string; editedAt: number }>();
  // A virtual remount can reuse the last button visibility immediately. It is
  // a size hint only; the real CSS boxes revalidate it after width/font changes.
  const overflows = new Map<string, { message: string; editedAt: number; value: boolean }>();
  return {
    scope,
    getOverflow(postId: string, message: string, editedAt: number) {
      const last = overflows.get(postId);
      return last?.message === message && last.editedAt === editedAt ? last.value : null;
    },
    setOverflow(postId: string, message: string, editedAt: number, value: boolean) {
      overflows.delete(postId);
      overflows.set(postId, { message, editedAt, value });
      if (overflows.size > MAX_REMEMBERED_OVERFLOWS) {
        const oldest = overflows.keys().next();
        if (!oldest.done) overflows.delete(oldest.value);
      }
    },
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

export function PostDisclosure({ postId, message, editedAt, terms, viewport, memory, mentionNames }: {
  postId: string;
  message: string;
  editedAt: number;
  terms: PostHighlightInput;
  mentionNames?: PostMentionNames | null;
  viewport: HTMLDivElement | null;
  memory: ReturnType<typeof createPostDisclosureMemory>;
}) {
  const { t } = useTranslation();
  const foldingDisabled = useContext(PostFoldingDisabledContext);
  const more = t("deck.postReadMore");
  const less = t("deck.postShowLess");
  const contentId = useId();
  const relevantMentionNames = message.includes("@") ? mentionNames : null;
  const formatted = useMemo(() => formatReadablePost(message, terms, relevantMentionNames), [message, terms, relevantMentionNames]);
  const [budgetScale, setBudgetScale] = useState(1);
  const end = useMemo(() => foldingDisabled ? formatted.text.length : previewLimit(formatted, budgetScale),
    [formatted, budgetScale, foldingDisabled]);
  const [expanded, setExpanded] = useState(() => memory.has(postId, message, editedAt));
  // A virtual row restored in its expanded state already had a toggle.
  const [overflow, setOverflow] = useState<boolean | null>(() => expanded ? true : memory.getOverflow(postId, message, editedAt));
  const disclosureRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const scrollAdjustment = useRef<{ bodyOffset: number } | { collapsedFrom: number; previousBottomGap: number } | null>(null);
  const full = expanded || foldingDisabled;
  const bounded = end < formatted.text.length;
  const hasMore = !foldingDisabled && (bounded || overflow === true);
  const clipped = !full && hasMore;
  // Use non-interactive markup until the initial fit check, so links, code
  // tools and scrollable tables outside the visible area never take Tab focus.
  const interactive = full || (!bounded && overflow === false);
  const readable = useMemo(() => renderReadablePostParts(formatted.parts,
    full ? formatted.text.length : end, false, 0, interactive, true, interactive),
  [formatted, end, full, interactive]);
  const summary = useMemo(() => clipped
    ? formatted.text.slice(0, boundary(formatted.text, MAX_ACCESSIBLE_PREVIEW_UNITS)).trimEnd()
    : "", [clipped, formatted]);

  useLayoutEffect(() => {
    const body = bodyRef.current;
    const content = contentRef.current;
    if (full || !body || !content) return;
    return previewEnvironment(body.ownerDocument).observe(body, content, overflows => {
      if (!overflows && bounded) {
        // A wide pane or longer setting can fit the entire first sample.
        // Render more parsed content instead of folding before the true cap.
        setBudgetScale(scale => scale * 2);
        return;
      }
      if (!overflows && toggleRef.current) {
        const root = body.getRootNode() as Document | ShadowRoot;
        if (root.activeElement === toggleRef.current) body.focus({ preventScroll: true });
      }
      memory.setOverflow(postId, message, editedAt, overflows);
      setOverflow(overflows);
    });
  }, [full, bounded, budgetScale, end, memory, postId, message, editedAt]);

  useLayoutEffect(() => {
    const adjustment = scrollAdjustment.current;
    scrollAdjustment.current = null;
    if (!viewport || !adjustment) return;
    const adjust = () => {
      const bounds = viewport.getBoundingClientRect();
      if ("bodyOffset" in adjustment) {
        const body = bodyRef.current;
        if (!body?.isConnected) return;
        // The focused control moves to the end of the long text. Keep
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
    if ("collapsedFrom" in adjustment && disclosureRef.current) {
      // Measure the committed height rather than using a cached preview:
      // the pane width or font may have changed while the post was open.
      const shrink = adjustment.collapsedFrom - disclosureRef.current.offsetHeight;
      const accepted = viewport.dispatchEvent(new CustomEvent<PostDisclosureCollapse>("deck:post-disclosure-collapse", {
        cancelable: true, detail: { shrink, previousBottomGap: adjustment.previousBottomGap, settled: adjust },
      }));
      if (!accepted) return;
    }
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
  }, [expanded, foldingDisabled, viewport]);

  return <div ref={disclosureRef} className="deck-post-disclosure" data-deck-preview-clipped={clipped || undefined}>
    <div ref={bodyRef} tabIndex={-1} className="deck-post-disclosure-body" data-deck-preview-expanded={full || undefined}>
      <div ref={contentRef} className="deck-post-disclosure-content" id={contentId} aria-hidden={clipped || undefined}>{readable}</div>
      {clipped && summary && <div className="deck-sr-only">{summary}</div>}
    </div>
    {!foldingDisabled && (hasMore || expanded) && <div className="deck-post-disclosure-controls">
      <button ref={toggleRef} type="button" className="deck-post-disclosure-toggle"
        aria-expanded={expanded} aria-controls={contentId} aria-label={expanded ? less : more}
        onClick={event => {
          event.stopPropagation();
          // Leave the reader at the start when expanding. The same button
          // stays focused when closing, unless a wider pane no longer needs it.
          if (!expanded || !hasMore) bodyRef.current?.focus({ preventScroll: true });
          if (viewport && bodyRef.current && disclosureRef.current) {
            viewport.dispatchEvent(new Event("deck:post-disclosure"));
            scrollAdjustment.current = expanded
              ? { collapsedFrom: disclosureRef.current.offsetHeight, previousBottomGap: viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop }
              : { bodyOffset: bodyRef.current.getBoundingClientRect().top - viewport.getBoundingClientRect().top };
          }
          memory.set(postId, message, editedAt, !expanded);
          setExpanded(!expanded);
        }}>
        <ChevronIcon expanded={expanded} />
        {expanded ? less : more}
      </button>
    </div>}
  </div>;
}
