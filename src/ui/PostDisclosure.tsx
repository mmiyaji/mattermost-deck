import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { formatReadablePost, getCollapsedTableEnd, shouldShowPostEllipsis } from "./postDisclosureText";
import type { PostMentionNames } from "./postMentionNames";
import type { PostHighlightInput } from "./postHighlights";
import { createReadablePostProbeParts, renderReadablePostParts } from "./postDisclosureRendering";
import { createPostPreviewMemory } from "./postPreviewMemory";
import type { PostDisclosureCollapse } from "./VirtualPostList";

const PREVIEW_LINES = 3;
const MAX_INITIAL_PREVIEW_UNITS = 256;
const MAX_INITIAL_PREVIEW_PARTS = 24;
const MAX_REMEMBERED_EXPANSIONS = 64;
const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const TOGGLE_CLASS = "deck-post-disclosure-toggle";
const TAIL_CLASS = "deck-post-disclosure-tail";
const ELLIPSIS_CLASS = "deck-post-disclosure-ellipsis";
const JOINER_CLASS = "deck-post-disclosure-joiner";
type MeasurePhase = "read" | "write";
type PreviewTask = Generator<MeasurePhase, void>;
interface PreviewMeasurement {
  width: number | null;
  measure: () => PreviewTask;
}
interface PreviewEnvironment {
  fontRevision: number;
  isResizing: () => boolean;
  pauseForWidthGesture: () => () => void;
  invalidateTypography: () => void;
  observe: (body: HTMLElement, width: number | null, measure: () => PreviewTask, needsMeasurement: boolean) => () => void;
}

/** A probe needs several write/read rounds. Do each round across a batch,
 * so hundreds of posts do not each force a synchronous browser layout. */
function runPreviewBatch(tasks: PreviewTask[]): boolean {
  let probed = false;
  const queues: Record<MeasurePhase, PreviewTask[]> = { read: [], write: [] };
  const advance = (task: PreviewTask) => {
    const step = task.next();
    if (!step.done) queues[step.value].push(task);
  };
  tasks.forEach(advance);
  while (queues.read.length || queues.write.length) {
    const phase = queues.read.length ? "read" : "write";
    if (phase === "write") probed = true;
    const round = queues[phase];
    queues[phase] = [];
    round.forEach(advance);
  }
  return probed;
}
const previewEnvironments = new WeakMap<Document, PreviewEnvironment>();
const PREVIEW_RESIZE_SETTLE_MS = 200;
const PREVIEW_MEASURE_FRAME_BUDGET_MS = 6;
// A big batch of block-heavy posts can overrun the frame even when reads overlap.
const PREVIEW_MEASURE_BATCH_SIZE = 6;

function previewEnvironment(doc: Document): PreviewEnvironment {
  const existing = previewEnvironments.get(doc);
  if (existing) return existing;
  const { fonts, defaultView: view } = doc;
  const measurements = new Map<Element, PreviewMeasurement>();
  const pending = new Set<PreviewMeasurement>();
  let timer: number | undefined;
  let frame: number | undefined;
  let widthGestures = 0;
  let lastViewportResize = -Infinity;

  const cancelScheduledWork = () => {
    if (timer !== undefined) view?.clearTimeout(timer);
    if (frame !== undefined) view?.cancelAnimationFrame(frame);
    timer = frame = undefined;
  };
  const flush = () => {
    frame = undefined;
    if (!view) return;
    const start = view.performance.now();
    while (pending.size) {
      const batch: PreviewTask[] = [];
      for (const item of pending) {
        pending.delete(item);
        batch.push(item.measure());
        if (batch.length === PREVIEW_MEASURE_BATCH_SIZE) break;
      }
      // At most one batch of forced layouts per frame, even on a fast
      // clock. Cached cuts and naturally short rows keep the time budget.
      if (runPreviewBatch(batch) || view.performance.now() - start >= PREVIEW_MEASURE_FRAME_BUDGET_MS) break;
    }
    if (pending.size) frame = view.requestAnimationFrame(flush);
  };
  const isResizing = () => widthGestures > 0 || ((view?.performance.now() ?? 0) - lastViewportResize < PREVIEW_RESIZE_SETTLE_MS);
  const scheduleFrame = () => {
    if (!view || !pending.size || widthGestures > 0 || frame !== undefined || timer !== undefined) return;
    frame = view.requestAnimationFrame(flush);
  };
  const scheduleSettled = () => {
    if (!view || !pending.size || widthGestures > 0) return;
    cancelScheduledWork();
    // Keep the last cut during continuous resizing. Reading and rebuilding
    // every post's probe for every pointer move forces synchronous layouts.
    timer = view.setTimeout(() => {
      timer = undefined;
      scheduleFrame();
    }, PREVIEW_RESIZE_SETTLE_MS);
  };
  const schedulePending = () => {
    if (isResizing()) scheduleSettled();
    else scheduleFrame();
  };
  const observer = new ResizeObserver(entries => {
    let widthChanged = false;
    let acquiredWidth = false;
    for (const { target, contentRect: { width } } of entries) {
      const item = measurements.get(target);
      if (!item || (item.width !== null && Math.abs(item.width - width) < 0.05)) continue;
      const firstObservation = item.width === null;
      item.width = width;
      if (width > 0) {
        pending.add(item);
        widthChanged ||= !firstObservation;
        acquiredWidth ||= firstObservation;
      } else {
        pending.delete(item);
      }
    }
    // The cut itself can change height; never schedule another probe for that.
    if (!pending.size) cancelScheduledWork();
    else if (widthChanged) scheduleSettled();
    else if (acquiredWidth) schedulePending();
  });
  const state: PreviewEnvironment = {
    fontRevision: 0,
    invalidateTypography() {
      state.fontRevision++;
      remeasureAll();
    },
    isResizing,
    pauseForWidthGesture() {
      widthGestures++;
      cancelScheduledWork();
      let released = false;
      return () => {
        if (released) return;
        released = true;
        widthGestures--;
        scheduleSettled();
      };
    },
    observe(body, width, measure, needsMeasurement) {
      const item: PreviewMeasurement = { width, measure };
      measurements.set(body, item);
      observer.observe(body);
      if (needsMeasurement) {
        pending.add(item);
        schedulePending();
      }
      return () => {
        observer.unobserve(body);
        measurements.delete(body);
        pending.delete(item);
        if (!pending.size) cancelScheduledWork();
      };
    },
  };
  const remeasureAll = (settle = false) => {
    for (const item of measurements.values()) {
      if (item.width !== 0) pending.add(item);
    }
    if (settle) scheduleSettled();
    else schedulePending();
  };
  fonts?.addEventListener("loading", () => { state.fontRevision++; });
  // A new face can change the cut without changing the row's width.
  const fontsSettled = state.invalidateTypography;
  fonts?.addEventListener("loadingdone", fontsSettled);
  fonts?.addEventListener("loadingerror", fontsSettled);
  const zoomKey = () => [view?.devicePixelRatio, view?.visualViewport?.scale].join(":");
  let zoom = zoomKey();
  const onViewportChange = () => {
    const next = zoomKey();
    if (zoom === next) return;
    zoom = next;
    remeasureAll(true);
  };
  view?.addEventListener("resize", () => {
    lastViewportResize = view.performance.now();
    scheduleSettled();
    onViewportChange();
  });
  view?.visualViewport?.addEventListener("resize", onViewportChange);
  previewEnvironments.set(doc, state);
  return state;
}

export function invalidatePostDisclosureTypography(doc: Document): void {
  previewEnvironments.get(doc)?.invalidateTypography();
}

export function pausePostDisclosureForWidthGesture(doc: Document): () => void {
  return previewEnvironment(doc).pauseForWidthGesture();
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

function estimateInitialPreview({ text, parts }: ReturnType<typeof formatReadablePost>, ceiling: number): number | null {
  // Keep the initial DOM small for rich posts. The exact three-line cut still
  // comes from the styled probe; this is only the temporary visual preview.
  let limit = Math.min(ceiling, MAX_INITIAL_PREVIEW_UNITS);
  let start = 0;
  for (let line = 0; line < PREVIEW_LINES; line++) {
    const newline = text.indexOf("\n", start);
    if (newline < 0 || newline >= limit) break;
    start = newline + 1;
    if (line + 1 === PREVIEW_LINES) limit = start;
  }
  if (limit === ceiling) return (parts[MAX_INITIAL_PREVIEW_PARTS - 1]?.start ?? ceiling) < ceiling ? limit : null;
  return segmenter.segment(text).containing(limit)?.index ?? limit;
}

function* getPreviewEnd(
  probe: HTMLDivElement,
  { text, parts }: ReturnType<typeof formatReadablePost>,
  label: string,
  initialHint: number | null,
  ceiling: number,
  mustDisclose: boolean,
): Generator<MeasurePhase, number> {
  probe.textContent = "A\n".repeat(PREVIEW_LINES - 1) + "A";
  yield "read";
  const heightLimit = probe.getBoundingClientRect().height + 0.5;
  const doc = probe.ownerDocument;
  const tail = doc.createElement("span");
  tail.className = TAIL_CLASS;
  const joiner = doc.createElement("span");
  joiner.className = JOINER_CLASS;
  const ellipsis = doc.createElement("span");
  ellipsis.className = ELLIPSIS_CLASS;
  ellipsis.textContent = "\u2026";
  const toggle = doc.createElement("button");
  toggle.type = "button";
  toggle.tabIndex = -1;
  toggle.className = TOGGLE_CLASS;
  toggle.textContent = label;
  tail.append(toggle);
  const measure = function* (end: number, disclosed: boolean): Generator<MeasurePhase, boolean> {
    const children = createReadablePostProbeParts(probe.ownerDocument, parts, end);
    const cutMidLine = disclosed && end < ceiling && shouldShowPostEllipsis(text, end);
    yield "write";
    if (disclosed) {
      if (cutMidLine && !ellipsis.parentNode) tail.prepend(ellipsis);
      if (!cutMidLine && ellipsis.parentNode) ellipsis.remove();
      if (cutMidLine && end > 0) children.push(joiner);
      children.push(tail);
    }
    probe.replaceChildren(...children);
    yield "read";
    return probe.getBoundingClientRect().height <= heightLimit;
  };

  // Most posts need just one layout. For very long messages, keep only a
  // bounded prefix in the measurement DOM unless that prefix actually fits.
  try {
    if (!ceiling) return 0;
    // Try the short rendered prefix first. It is only a search hint: a
    // measured fit still doubles upward and the exact cut is still probed.
    let limit = Math.min(ceiling, 512, Math.max(32, initialHint ?? 512));
    const segments = segmenter.segment(text);
    while (limit < ceiling) {
      // Never measure half of a composed character (emoji, combining marks).
      const sample = segments.containing(limit)?.index ?? limit;
      if (!(yield* measure(sample, false))) { limit = sample; break; }
      limit = Math.min(ceiling, limit * 2);
    }
    if (limit === ceiling && (yield* measure(limit, mustDisclose))) return limit;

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
      if (yield* measure(ends[mid], true)) lo = mid;
      else hi = mid - 1;
    }
    let best = ends[lo];
    // A newline boundary removes the ellipsis, so that specific longer
    // prefix can fit even when the intervening, mid-line cuts do not.
    let newline = text.indexOf("\n");
    for (let line = 0; line < PREVIEW_LINES && newline >= 0 && newline <= limit; line += 1) {
      const end = text.slice(0, newline).trimEnd().length;
      if (end > best && (yield* measure(end, true))) best = end;
      newline = text.indexOf("\n", newline + 1);
    }
    return best;
  } finally {
    yield "write";
    probe.replaceChildren();
  }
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
  const more = t("deck.postReadMore");
  const less = t("deck.postShowLess");
  const contentId = useId();
  const relevantMentionNames = message.includes("@") ? mentionNames : null;
  const formatted = useMemo(() => formatReadablePost(message, terms, relevantMentionNames), [message, terms, relevantMentionNames]);
  const tableEnd = useMemo(() => getCollapsedTableEnd(formatted), [formatted]);
  const previewCeiling = tableEnd ?? formatted.text.length;
  const initialEnd = useMemo(() => estimateInitialPreview(formatted, previewCeiling), [formatted, previewCeiling]);
  const termsKey = useMemo(() => JSON.stringify(terms), [terms]);
  const mentionTextKey = relevantMentionNames ? formatted.text : null;
  const [expanded, setExpanded] = useState(() => memory.has(postId, message, editedAt));
  const [previewEnd, setPreviewEnd] = useState<number | null | undefined>(() => initialEnd === null ? null : undefined);
  const bodyRef = useRef<HTMLDivElement>(null);
  const probeRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const scrollAdjustment = useRef<{ bodyOffset: number } | { collapsedFrom: number; previousBottomGap: number } | null>(null);
  const hasMeasuredPreview = useRef(false);
  const textFitsNaturally = useRef(true);

  useLayoutEffect(() => {
    const body = bodyRef.current;
    const probe = probeRef.current;
    if (!body || !probe) return;
    const environment = previewEnvironment(body.ownerDocument);
    let signature = "";
    const readMeasurement = ({ width, height }: DOMRect) => {
      if (width === 0) return null;
      const { fontFamily, fontSize, fontWeight, lineHeight, letterSpacing, fontStyle, wordSpacing } = getComputedStyle(body);
      const { fonts, defaultView } = body.ownerDocument;
      const fontStatus = fonts?.status;
      const nextSignature = JSON.stringify([width, fontFamily, fontSize, fontWeight, lineHeight, letterSpacing, fontStyle,
        wordSpacing, defaultView?.devicePixelRatio, defaultView?.visualViewport?.scale, fonts?.size,
        environment.fontRevision, fontStatus, termsKey, mentionTextKey, more]);
      const key = { message, editedAt, signature: nextSignature };
      const canCache = fontStatus !== "loading";
      return { height, width, lineHeight, key, canCache };
    };
    const finish = (end: number | null) => {
      hasMeasuredPreview.current = true;
      textFitsNaturally.current = end === null;
      // React removes the provisional clamp and inert state in the same
      // commit that replaces the estimate with the measured preview.
      setPreviewEnd(end);
    };
    const finishWithoutProbe = ({ height, lineHeight, key, canCache }: NonNullable<ReturnType<typeof readMeasurement>>) => {
      if (signature === key.signature) return true;
      const cached = canCache ? memory.previews.get(postId, key) : undefined;
      if (cached !== undefined) {
        signature = key.signature;
        finish(cached);
        return true;
      }
      // Untruncated short posts already have their final DOM. Don't force
      // an extra layout, and never trust a height from the temporary clamp.
      if (!body.hasAttribute("data-deck-preview-provisional") && textFitsNaturally.current &&
        height <= parseFloat(lineHeight) * PREVIEW_LINES + 0.5) {
        signature = key.signature;
        if (canCache) memory.previews.set(postId, key, null);
        finish(null);
        return true;
      }
      return false;
    };
    const measure = function* (): PreviewTask {
      yield "read";
      const measurement = readMeasurement(body.getBoundingClientRect());
      if (!measurement || finishWithoutProbe(measurement)) return;
      const { width, key, canCache } = measurement;
      yield "write";
      probe.style.width = width + "px";
      const cut = yield* getPreviewEnd(probe, formatted, more, initialEnd, previewCeiling, tableEnd !== null);
      signature = key.signature;
      const end = cut === previewCeiling ? null : cut;
      if (canCache) memory.previews.set(postId, key, end);
      finish(end);
    };
    // No per-post write/read probe in the React layout commit. Rich rows go
    // straight to the shared frame; ordinary short posts keep their fast path.
    if (environment.isResizing() || initialEnd !== null) {
      if (!hasMeasuredPreview.current) setPreviewEnd(undefined);
      return environment.observe(body, null, measure, true);
    }
    const bounds = body.getBoundingClientRect();
    const measurement = readMeasurement(bounds);
    const needsMeasurement = measurement !== null && !finishWithoutProbe(measurement);
    if (needsMeasurement && !hasMeasuredPreview.current) setPreviewEnd(undefined);
    return environment.observe(body, bounds.width || null, measure, needsMeasurement);
  }, [editedAt, formatted, initialEnd, memory, message, more, postId, termsKey, mentionTextKey, previewCeiling, tableEnd]);

  useLayoutEffect(() => {
    const adjustment = scrollAdjustment.current;
    scrollAdjustment.current = null;
    if (!viewport || !adjustment) return;
    const adjust = () => {
      const bounds = viewport.getBoundingClientRect();
      if ("bodyOffset" in adjustment) {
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
    if ("collapsedFrom" in adjustment && bodyRef.current) {
      // Measure the committed height rather than using a cached preview:
      // the pane width or font may have changed while the post was open.
      const shrink = adjustment.collapsedFrom - bodyRef.current.offsetHeight;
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
  }, [expanded, viewport]);

  const hasMore = tableEnd !== null || (previewEnd ?? previewCeiling) < formatted.text.length;
  const provisional = !expanded && previewEnd === undefined;
  const end = expanded ? formatted.text.length : previewEnd ?? (provisional ? initialEnd : null) ?? previewCeiling;
  const showEllipsis = hasMore && !expanded && end < previewCeiling && shouldShowPostEllipsis(formatted.text, end);
  return <div className="deck-post-disclosure">
    <div ref={bodyRef} tabIndex={-1} className="deck-post-disclosure-body"
      data-deck-preview-expanded={expanded || undefined} data-deck-preview-provisional={provisional || undefined}>
      <div className="deck-post-disclosure-content" id={contentId} inert={provisional || undefined}>
        {renderReadablePostParts(formatted.parts, end, false, 0, !provisional && (expanded || !hasMore), expanded)}
      </div>
      {showEllipsis && end > 0 && <span aria-hidden="true" className={JOINER_CLASS} />}
      {(hasMore || expanded) && <span className={TAIL_CLASS}>
        {showEllipsis && <span className={ELLIPSIS_CLASS} aria-hidden="true">{"\u2026"}</span>}
        <button ref={toggleRef} type="button" className={TOGGLE_CLASS}
          aria-expanded={expanded} aria-controls={contentId} aria-label={expanded ? less : more}
          onClick={event => {
            event.stopPropagation();
            // If a wider pane now shows the whole post, the collapsed
            // control disappears. Keep focus inside the post in that case.
            if (!expanded || !hasMore) bodyRef.current?.focus({ preventScroll: true });
            // This resize is intentional reading, not a new post/attachment.
            if (viewport && bodyRef.current) {
              viewport.dispatchEvent(new Event("deck:post-disclosure"));
              scrollAdjustment.current = expanded
                ? { collapsedFrom: bodyRef.current.offsetHeight, previousBottomGap: viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop }
                : { bodyOffset: bodyRef.current.getBoundingClientRect().top - viewport.getBoundingClientRect().top };
            }
            memory.set(postId, message, editedAt, !expanded);
            setExpanded(!expanded);
          }}>
          {expanded ? less : more}
        </button>
      </span>}
    </div>
    <div aria-hidden="true" className="deck-post-disclosure-probe-boundary">
      <div ref={probeRef} className="deck-post-disclosure-body deck-post-disclosure-probe" />
    </div>
  </div>;
}
