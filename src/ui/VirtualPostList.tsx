import React from "react";
import { Virtuoso, type ListProps, type SizeFunction, type VirtuosoHandle } from "react-virtuoso";

// Keep these component identities stable: inline definitions remount the list.
const List = React.forwardRef<HTMLDivElement, ListProps>(function List(props, ref) {
  // Keep the numeric offset for unmounted rows; only auto alignment is held.
  const style = props.style?.marginTop === "auto" ? { ...props.style, marginTop: "var(--deck-post-list-auto-margin, auto)" } : props.style;
  return <div {...props} ref={ref} role="list" style={style} />;
});
const components = { List };
type ListContext = { leadingContent?: React.ReactNode };
const bottomAlignedComponents = { List, Header: ({ context }: { context?: ListContext }) => <>{context?.leadingContent}</> };

interface Props<T extends { key: string }> {
  entries: T[];
  viewport: HTMLDivElement;
  compact: boolean;
  id?: string;
  reversed: boolean;
  followLatestGeneration?: number;
  followLatestWhenAtEdge?: boolean;
  alignShortHistoryToBottom?: boolean;
  leadingContent?: React.ReactNode;
  renderEntry: (entry: T, index: number) => React.ReactNode;
  estimateInitialHeights?: (entries: T[]) => number[] | undefined;
}
type Anchor = Array<{ key: string; offset: number }> | "latest" | null;
export type PostDisclosureCollapse = { shrink: number; previousBottomGap: number; settled: () => void };

function sameEntryOrder<T extends { key: string }>(previous: T[], next: T[]): boolean {
  return previous === next || (previous.length === next.length &&
    previous.every((entry, index) => entry.key === next[index].key));
}

// Virtuoso publishes a changed size tree for each compact list. During a
// shared width change those writes make the next pane's frame force layout.
// Keep the DOM wrapping live, then publish the final sizes once per list.
const widthChanges = new Set<"rail" | "viewport">();
const pendingHeights = new Set<() => void>();
// Each callback reinstalls a list observer. Stagger their next-frame reads;
// a new gesture interrupts the drain without losing the remaining lists.
const COMPACT_LISTS_PER_FRAME = 3;
let heightFrame: number | undefined;
function flushCompactHeights() {
  heightFrame = undefined;
  let remaining = COMPACT_LISTS_PER_FRAME;
  for (const check of pendingHeights) {
    pendingHeights.delete(check);
    check();
    if (--remaining === 0) break;
  }
  if (pendingHeights.size) heightFrame = requestAnimationFrame(flushCompactHeights);
}

export function setCompactWidthChange(source: "rail" | "viewport", active: boolean) {
  if (active) {
    widthChanges.add(source);
    if (heightFrame !== undefined) cancelAnimationFrame(heightFrame);
    heightFrame = undefined;
  } else if (widthChanges.delete(source) && !widthChanges.size && pendingHeights.size) {
    heightFrame = requestAnimationFrame(flushCompactHeights);
  }
}

type SizeHintState = { initialHeights: number[] | null | undefined };

// Arbitrary confirmations can remove rows above the viewport. Preserve the
// visible post across that data change; Virtuoso owns all row measurement.

export class VirtualPostList<T extends { key: string }> extends React.Component<Props<T>, SizeHintState> {
  state: SizeHintState = { initialHeights: undefined };

  static getDerivedStateFromProps<E extends { key: string }>(props: Props<E>, state: SizeHintState): SizeHintState | null {
    if (state.initialHeights !== undefined || props.entries.length === 0) return null;
    return { initialHeights: props.estimateInitialHeights?.(props.entries) ?? null };
  }

  private handle = React.createRef<VirtuosoHandle>();
  private measuredRows = new WeakSet<HTMLElement>();
  private measureCompact: SizeFunction = (element, field) => {
    const actual = Math.round(element.getBoundingClientRect()[field === "offsetHeight" ? "height" : "width"]);
    if (widthChanges.size && field === "offsetHeight" && this.measuredRows.has(element)) {
      const known = Number(element.dataset.knownSize);
      const { viewport } = this.props;
      // Only defer a resized row already mounted at the newest edge. Readers,
      // fresh rows, and a viewport that outgrows its overscan stay live.
      if (known > 0 && known !== actual && viewport.scrollTop === 0 &&
          (element.parentElement?.lastElementChild?.getBoundingClientRect().bottom ?? 0) >= viewport.getBoundingClientRect().bottom) {
        pendingHeights.add(this.remeasureCompact);
        return known;
      }
    }
    this.measuredRows.add(element);
    return actual;
  };
  private compactItemSize = this.measureCompact;
  private remeasureCompact = () => {
    // A fresh size callback re-observes the rendered rows on the next
    // Virtuoso frame without discarding the measured tree or remounting.
    this.compactItemSize = (element, field) => this.measureCompact(element, field);
    this.forceUpdate();
  };
  private frame = 0;
  private pendingReaderAnchors: Exclude<Anchor, "latest"> = null;
  private resizeObserver?: ResizeObserver;
  private resizeFrame = 0;
  private keyboardEdgeFrame = 0;
  private content?: HTMLElement;
  private contentHeight = 0;
  private viewportHeight = 0;
  private viewportWidth = 0;
  private scrollHeight = 0;
  private restoreBottomOnResize = false;
  private explicitLatest = false;
  private disclosureResizeUntil = 0;
  private cancelDisclosureCollapse?: () => void;
  private cancel = () => {
    cancelAnimationFrame(this.frame);
    this.pendingReaderAnchors = null;
  };
  private cancelResize = () => {
    cancelAnimationFrame(this.resizeFrame);
    this.resizeFrame = 0;
  };
  private cancelKeyboardEdge = () => {
    cancelAnimationFrame(this.keyboardEdgeFrame);
    this.keyboardEdgeFrame = 0;
  };
  private onUserScroll = () => {
    this.cancelKeyboardEdge();
    this.disclosureResizeUntil = 0;
    this.restoreBottomOnResize = false;
    this.explicitLatest = false;
    this.cancelResize();
    this.cancel();
  };
  private onPotentialScroll = (event: Event) => {
    this.onUserScroll();
    const { viewport, reversed } = this.props;
    if (event instanceof KeyboardEvent && event.target === viewport && !event.defaultPrevented &&
        !event.isComposing && !event.altKey && !event.ctrlKey && !event.metaKey) {
      if (!event.shiftKey && (event.key === "Home" || event.key === "End")) {
        // The native animated jump uses a stale destination while virtual rows
        // are being measured. Only override Home/End on the viewport itself,
        // not inside a post, link, button, text field, or modified shortcut.
        event.preventDefault();
        const bottom = event.key === "End";
        const started = performance.now();
        let previousEdge: number | undefined;
        let stableFrames = 0;
        const jump = () => {
          const top = bottom ? viewport.scrollHeight - viewport.clientHeight : 0;
          const moved = Math.abs(viewport.scrollTop - top) > 0.5;
          if (moved) viewport.scrollTo({ top, behavior: "instant" });
          stableFrames = !moved && top === previousEdge ? stableFrames + 1 : 0;
          previousEdge = top;
          // Newly visible rows can change the edge after several paint and
          // measurement passes. Settle for a bounded window; input cancels it.
          const elapsed = performance.now() - started;
          this.keyboardEdgeFrame = elapsed < 400 && (elapsed < 120 || stableFrames < 3)
            ? requestAnimationFrame(jump) : 0;
          if (!this.keyboardEdgeFrame) this.rememberBottom();
        };
        jump();
        return;
      }
      // Page Up and Up arrow move toward history in a bottom-aligned feed.
      // Don't re-arm bottom-follow before their native scroll has started.
      if (reversed && (event.key === "PageUp" || event.key === "ArrowUp" ||
          (event.key === " " && event.shiftKey))) return;
    }
    // A click or Tab may just operate a control. Don't drop an actual bottom
    // anchor unless the viewer moves; a later scroll event handles real movement.
    this.restoreBottomOnResize = Boolean(this.tracksBottomOnResize() &&
      viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop < 2);
  };
  private onPostDisclosure = () => {
    this.cancelDisclosureCollapse?.();
    this.onUserScroll();
    // Intermediate heights while opening a post can briefly look like the
    // real bottom. Do not arm latest-follow for that intentional resize.
    this.disclosureResizeUntil = performance.now() + 250;
  };
  private onDisclosureCollapse = (event: Event) => {
    const { shrink, previousBottomGap, settled } = (event as CustomEvent<PostDisclosureCollapse>).detail;
    const content = this.content;
    const list = content?.closest<HTMLElement>(".deck-virtual-list");
    if (!this.props.alignShortHistoryToBottom || !content || !list || shrink < 1) return;
    const atBottom = previousBottomGap <= 2;
    if (!atBottom && content.style.marginTop !== "var(--deck-post-list-auto-margin, auto)") return;
    this.cancelDisclosureCollapse?.();
    const { viewport } = this.props;
    const margin = Math.max(0, shrink - previousBottomGap);
    const hold = !atBottom && (!margin || parseFloat(getComputedStyle(content).marginTop) > margin + 1);
    let measuredHeight = list.style.height;
    let frame = 0;
    const finish = (adjustScroll: boolean) => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      clearTimeout(timeout);
      for (const input of ["wheel", "pointerdown", "keydown"]) viewport.removeEventListener(input, cancel);
      if (hold) content.style.removeProperty("--deck-post-list-auto-margin");
      this.cancelDisclosureCollapse = undefined;
      if (!adjustScroll) return;
      if (atBottom) {
        // Let Chromium clamp during settling rather than repeatedly taking
        // the user away from the newest edge to follow the moved control.
        viewport.scrollTop = viewport.scrollHeight - viewport.clientHeight;
      } else {
        settled();
      }
    };
    const cancel = () => finish(false);
    const observer = new MutationObserver(() => {
      if (measuredHeight === list.style.height) return;
      measuredHeight = list.style.height;
      cancelAnimationFrame(frame);
      if (hold && margin) {
        // Preserve the native clamp when a small remaining gap is consumed.
        finish(true);
      } else {
        // A second estimate can be applied in the frame after the first
        // published height. Wait for a quiet frame without reading layout.
        frame = requestAnimationFrame(() => { frame = requestAnimationFrame(() => finish(true)); });
      }
    });
    const timeout = setTimeout(() => finish(true), 250);
    this.cancelDisclosureCollapse = cancel;
    for (const input of ["wheel", "pointerdown", "keydown"]) viewport.addEventListener(input, cancel, { passive: true });
    observer.observe(list, { attributes: true, attributeFilter: ["style"] });
    if (hold) content.style.setProperty("--deck-post-list-auto-margin", margin + "px");
    // The list owns the one final reveal. Scrolling before Virtuoso sees
    // the size change can look like a user scroll and cause a second jump.
    event.preventDefault();
  };
  private rememberBottom = () => {
    const v = this.props.viewport;
    // Ignore scroll events caused by layout changes until the resize observer has
    // had a chance to restore an already-followed edge.
    if (this.resizeFrame || this.viewportHeight !== v.clientHeight ||
        this.viewportWidth !== v.clientWidth || this.scrollHeight !== v.scrollHeight ||
        this.contentHeight !== (this.content?.offsetHeight ?? 0)) return;
    const gap = this.scrollHeight - this.viewportHeight - v.scrollTop;
    // Native scrollbar drags can report scrolling without a DOM pointerdown.
    if (gap >= 24) this.explicitLatest = false;
    this.restoreBottomOnResize = (this.explicitLatest || gap < 2) && performance.now() >= this.disclosureResizeUntil;
  };
  private tracksBottomOnResize(): boolean {
    return Boolean(this.props.alignShortHistoryToBottom || (this.props.reversed && this.props.followLatestWhenAtEdge));
  }
  private observeNativeViewport() {
    if (!this.tracksBottomOnResize()) return;
    const v = this.props.viewport;
    this.viewportHeight = v.clientHeight;
    this.viewportWidth = v.clientWidth;
    this.scrollHeight = v.scrollHeight;
    this.content = v.querySelector<HTMLElement>(".deck-virtual-list [role=list]") ?? undefined;
    this.contentHeight = this.content?.offsetHeight ?? 0;
    this.rememberBottom();
    // Virtuoso starts a reversed list at its last item. Keep that edge while
    // the first real row heights replace estimates, unless the reader scrolls.
    if (!this.props.alignShortHistoryToBottom) this.restoreBottomOnResize = true;
    v.addEventListener("scroll", this.rememberBottom, { passive: true });
    this.resizeObserver = new ResizeObserver(() => {
      if (v.clientHeight === this.viewportHeight && v.clientWidth === this.viewportWidth &&
          v.scrollHeight === this.scrollHeight && (this.content?.offsetHeight ?? 0) === this.contentHeight) return;
      this.viewportHeight = v.clientHeight;
      this.viewportWidth = v.clientWidth;
      this.scrollHeight = v.scrollHeight;
      this.contentHeight = this.content?.offsetHeight ?? 0;
      // This measurement is part of the keyboard jump's own settling. The
      // shorter resize fallback must not cancel an explicit Home/End jump.
      if (this.keyboardEdgeFrame || !this.restoreBottomOnResize || this.props.entries.length === 0) return;
      this.cancel();
      this.cancelResize();
      // Pane resizing and late attachments can both change the virtual list's
      // scroll extent. Follow the real DOM edge, without re-estimating an item
      // offset or pulling readers down when they were not already at the edge.
      let remaining = 2;
      const settle = () => {
        const bottom = v.scrollHeight - v.clientHeight;
        if (Math.abs(v.scrollTop - bottom) > 0.5) v.scrollTop = bottom;
        if (--remaining > 0) this.resizeFrame = requestAnimationFrame(settle);
        else {
          this.resizeFrame = 0;
          this.rememberBottom();
        }
      };
      this.resizeFrame = requestAnimationFrame(settle);
    });
    this.resizeObserver.observe(v);
    const list = v.querySelector(".deck-virtual-list");
    if (list) this.resizeObserver.observe(list);
    if (this.content) this.resizeObserver.observe(this.content);
  }
  componentDidMount() {
    this.props.viewport.addEventListener("wheel", this.onUserScroll, { passive: true });
    this.props.viewport.addEventListener("pointerdown", this.onPotentialScroll, { passive: true });
    this.props.viewport.addEventListener("keydown", this.onPotentialScroll);
    this.props.viewport.addEventListener("deck:post-disclosure", this.onPostDisclosure);
    if (this.props.alignShortHistoryToBottom) {
      this.props.viewport.addEventListener("deck:post-disclosure-collapse", this.onDisclosureCollapse);
    }
    this.observeNativeViewport();
  }
  componentWillUnmount() {
    pendingHeights.delete(this.remeasureCompact);
    if (!pendingHeights.size && heightFrame !== undefined) {
      cancelAnimationFrame(heightFrame);
      heightFrame = undefined;
    }
    this.cancelKeyboardEdge();
    this.cancel();
    this.props.viewport.removeEventListener("wheel", this.onUserScroll);
    for (const event of ["pointerdown", "keydown"]) this.props.viewport.removeEventListener(event, this.onPotentialScroll);
    this.props.viewport.removeEventListener("deck:post-disclosure", this.onPostDisclosure);
    this.props.viewport.removeEventListener("deck:post-disclosure-collapse", this.onDisclosureCollapse);
    this.cancelDisclosureCollapse?.();
    this.props.viewport.removeEventListener("scroll", this.rememberBottom);
    this.resizeObserver?.disconnect();
    this.cancelResize();
  }
  getSnapshotBeforeUpdate(previous: Props<T>): Anchor {
    // Progress/read-state updates can recreate the array without changing the
    // list's structure. Let Virtuoso retain its measured position; imperative
    // anchor corrections are only needed when rows are added/removed/reordered.
    if (sameEntryOrder(previous.entries, this.props.entries)) return null;
    // Consecutive live updates can arrive before the previous batch has
    // finished measuring. Use the original reading position, not an
    // intermediate offset produced by the previous commit.
    if (this.pendingReaderAnchors?.some(anchor => this.props.entries.some(entry => entry.key === anchor.key))) {
      return this.pendingReaderAnchors;
    }
    const { viewport, reversed } = previous;
    if ((!reversed && viewport.scrollTop < 24) || (reversed && viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight < 24)) {
      return this.props.followLatestWhenAtEdge ? "latest" : null;
    }
    const bounds = viewport.getBoundingClientRect();
    const rows = Array.from(viewport.querySelectorAll<HTMLElement>("[data-deck-entry-key]"));
    const visible = rows.filter(row => { const r = row.getBoundingClientRect(); return r.top >= bounds.top && r.bottom <= bounds.bottom; });
    const candidates = visible.length ? visible : rows.filter(row => { const r = row.getBoundingClientRect(); return r.bottom > bounds.top && r.top < bounds.bottom; });
    return candidates.map(row => ({ key: row.dataset.deckEntryKey!, offset: row.getBoundingClientRect().top - bounds.top }));
  }
  componentDidUpdate(previous: Props<T>, _state: unknown, anchors: Anchor) {
    // A progress-only render must not interrupt a real row-removal correction.
    if (!sameEntryOrder(previous.entries, this.props.entries)) this.cancel();
    const requestedLatest = previous.followLatestGeneration !== this.props.followLatestGeneration;
    if (requestedLatest) this.cancelKeyboardEdge();
    // While the explicit key jump settles, it uses the measured DOM edge even
    // if the data also changes. Automatic anchor work must not compete.
    if (this.keyboardEdgeFrame) return;
    if (anchors === "latest" || requestedLatest) {
      this.cancel();
      if (requestedLatest && this.props.alignShortHistoryToBottom) {
        // A click on Latest deliberately opts back into the bottom. A transient
        // scroll event during measurement must not undo it before a late image
        // finishes loading. A wheel, key, pointer, or disclosure still clears it.
        this.explicitLatest = true;
        this.restoreBottomOnResize = true;
        this.disclosureResizeUntil = 0;
      }
      let remaining = 3;
      const follow = () => {
        const { entries, reversed, viewport } = this.props;
        if (entries.length === 0) return;
        if (reversed) {
          // Virtuoso retries scrollToIndex as heights change, even after the
          // reader wheels away. Use a native, cancellable scroll only where
          // the Mattermost list observes subsequent changes to its extent.
          if (!this.props.alignShortHistoryToBottom) {
            this.handle.current?.scrollToIndex({ index: entries.length - 1, align: "end", behavior: "auto" });
          }
          viewport.scrollTop = viewport.scrollHeight - viewport.clientHeight;
        } else {
          viewport.scrollTop = 0;
        }
        if (--remaining > 0) this.frame = requestAnimationFrame(follow);
      };
      this.frame = requestAnimationFrame(follow);
      return;
    }
    const anchor = anchors?.find(a => this.props.entries.some(e => e.key === a.key));
    if (!anchor) return;
    this.pendingReaderAnchors = anchors;
    this.frame = requestAnimationFrame(() => {
      const index = this.props.entries.findIndex(e => e.key === anchor.key);
      if (index < 0) return;
      // If Virtuoso retained the row, correct its real position instead of
      // queuing a second, estimated scroll into an already rendered window.
      const { viewport } = this.props;
      if (!Array.from(viewport.querySelectorAll<HTMLElement>("[data-deck-entry-key]")).some(row => row.dataset.deckEntryKey === anchor.key)) {
        this.handle.current?.scrollToIndex({ index, align: "start", offset: -anchor.offset, behavior: "auto" });
      }
      // Variable-height rows settle after Virtuoso's ResizeObserver pass.
      let remaining = 8;
      const correct = () => {
        const { viewport } = this.props;
        const row = Array.from(viewport.querySelectorAll<HTMLElement>("[data-deck-entry-key]")).find(row => row.dataset.deckEntryKey === anchor.key);
        if (row) viewport.scrollTop += row.getBoundingClientRect().top - viewport.getBoundingClientRect().top - anchor.offset;
        if (--remaining > 0) this.frame = requestAnimationFrame(correct);
        else this.pendingReaderAnchors = null;
      };
      this.frame = requestAnimationFrame(correct);
    });
  }
  render() {
    const { entries, viewport, compact, id, reversed, renderEntry, alignShortHistoryToBottom, leadingContent } = this.props;
    const { initialHeights } = this.state;
    // Both estimate props seed the same size tree. Let per-row estimates take
    // precedence on the first nonempty render; never recompute on refresh.
    const useDefaultHeight = !initialHeights && !(initialHeights === undefined && this.props.estimateInitialHeights);
    return <Virtuoso<T, ListContext>
    ref={this.handle}
    id={id}
    className={`deck-virtual-list${compact ? " deck-virtual-list--compact" : ""}`}
    customScrollParent={viewport}
    data={entries}
    computeItemKey={(_index, entry) => entry.key}
    defaultItemHeight={useDefaultHeight ? (compact ? 36 : 128) : undefined}
    heightEstimates={initialHeights ?? undefined}
    {...(compact && !reversed ? { itemSize: this.compactItemSize } : {})}
    initialTopMostItemIndex={reversed ? { index: "LAST", align: "end" } : 0}
    increaseViewportBy={320}
    alignToBottom={alignShortHistoryToBottom}
    // Use animation-frame measurement even for bottom-aligned lists. A
    // shared width change or first layout can resize several panes together;
    // synchronous list writes inside ResizeObserver cause feedback warnings.
    skipAnimationFrameInResizeObserver={false}
    context={alignShortHistoryToBottom ? { leadingContent } : undefined}
    components={alignShortHistoryToBottom ? bottomAlignedComponents : components}
    itemContent={(index, entry) => renderEntry(entry, index)}
  />;
  }
}
