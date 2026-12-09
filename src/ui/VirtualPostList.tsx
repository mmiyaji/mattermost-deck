import React from "react";
import { Virtuoso, type ListProps, type VirtuosoHandle } from "react-virtuoso";

// Keep these component identities stable: inline definitions remount the list.
const List = React.forwardRef<HTMLDivElement, ListProps>(function List(props, ref) {
  return <div {...props} ref={ref} role="list" />;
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
  onLatestEdgeChange?: (atLatestEdge: boolean) => void;
  renderEntry: (entry: T, index: number) => React.ReactNode;
}
type Anchor = Array<{ key: string; offset: number }> | "latest" | null;

function sameEntryOrder<T extends { key: string }>(previous: T[], next: T[]): boolean {
  return previous === next || (previous.length === next.length &&
    previous.every((entry, index) => entry.key === next[index].key));
}

// Arbitrary confirmations can remove rows above the viewport. Preserve the
// visible post across that data change; Virtuoso owns all row measurement.
export class VirtualPostList<T extends { key: string }> extends React.Component<Props<T>> {
  private handle = React.createRef<VirtuosoHandle>();
  private frame = 0;
  private pendingReaderAnchors: Exclude<Anchor, "latest"> = null;
  private resizeObserver?: ResizeObserver;
  private resizeFrame = 0;
  private content?: HTMLElement;
  private contentHeight = 0;
  private viewportHeight = 0;
  private viewportWidth = 0;
  private scrollHeight = 0;
  private restoreBottomOnResize = false;
  private disclosureResizeUntil = 0;
  private lastReportedLatestEdge: boolean | undefined;
  private cancel = () => {
    cancelAnimationFrame(this.frame);
    this.pendingReaderAnchors = null;
  };
  private cancelResize = () => {
    cancelAnimationFrame(this.resizeFrame);
    this.resizeFrame = 0;
  };
  private onUserScroll = () => {
    this.disclosureResizeUntil = 0;
    this.restoreBottomOnResize = false;
    this.cancelResize();
    this.cancel();
  };
  private onPostDisclosure = () => {
    this.onUserScroll();
    // Intermediate heights while opening a post can briefly look like the
    // real bottom. Do not arm latest-follow for that intentional resize.
    this.disclosureResizeUntil = performance.now() + 250;
  };
  private reportLatestEdge(gap?: number) {
    const { viewport: v, onLatestEdgeChange, entries } = this.props;
    if (!onLatestEdgeChange) return;
    const atEdge = entries.length > 0 && this.viewportHeight > 0 &&
      (gap ?? this.scrollHeight - this.viewportHeight - v.scrollTop) <= 1 &&
      // An empty Virtuoso shell also has a zero gap on its first layout.
      (this.lastReportedLatestEdge === true || !!v.querySelector(".deck-virtual-list [data-item-index]"));
    if (this.lastReportedLatestEdge === atEdge) return;
    this.lastReportedLatestEdge = atEdge;
    onLatestEdgeChange(atEdge);
  }
  private rememberBottom = () => {
    const v = this.props.viewport;
    // Ignore scroll events caused by layout changes until the resize observer has
    // had a chance to restore an already-followed edge.
    if (this.resizeFrame || this.viewportHeight !== v.clientHeight ||
        this.viewportWidth !== v.clientWidth || this.scrollHeight !== v.scrollHeight ||
        this.contentHeight !== (this.content?.offsetHeight ?? 0)) return;
    const gap = this.scrollHeight - this.viewportHeight - v.scrollTop;
    this.restoreBottomOnResize = gap < 2 && performance.now() >= this.disclosureResizeUntil;
    this.reportLatestEdge(gap);
  };
  private observeNativeViewport() {
    if (!this.props.alignShortHistoryToBottom) return;
    const v = this.props.viewport;
    this.viewportHeight = v.clientHeight;
    this.viewportWidth = v.clientWidth;
    this.scrollHeight = v.scrollHeight;
    this.content = v.querySelector<HTMLElement>(".deck-virtual-list [role=list]") ?? undefined;
    this.contentHeight = this.content?.offsetHeight ?? 0;
    this.rememberBottom();
    v.addEventListener("scroll", this.rememberBottom, { passive: true });
    this.resizeObserver = new ResizeObserver(() => {
      if (v.clientHeight === this.viewportHeight && v.clientWidth === this.viewportWidth &&
          v.scrollHeight === this.scrollHeight && (this.content?.offsetHeight ?? 0) === this.contentHeight) {
        this.reportLatestEdge();
        return;
      }
      this.viewportHeight = v.clientHeight;
      this.viewportWidth = v.clientWidth;
      this.scrollHeight = v.scrollHeight;
      this.contentHeight = this.content?.offsetHeight ?? 0;
      if (!this.restoreBottomOnResize || this.props.entries.length === 0) {
        this.reportLatestEdge();
        return;
      }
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
    for (const event of ["wheel", "pointerdown", "keydown"]) this.props.viewport.addEventListener(event, this.onUserScroll, { passive: true });
    this.props.viewport.addEventListener("deck:post-disclosure", this.onPostDisclosure);
    this.observeNativeViewport();
  }
  componentWillUnmount() {
    this.cancel();
    for (const event of ["wheel", "pointerdown", "keydown"]) this.props.viewport.removeEventListener(event, this.onUserScroll);
    this.props.viewport.removeEventListener("deck:post-disclosure", this.onPostDisclosure);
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
    if (anchors === "latest" || previous.followLatestGeneration !== this.props.followLatestGeneration) {
      this.cancel();
      let remaining = 3;
      const follow = () => {
        const { entries, reversed, viewport } = this.props;
        if (entries.length === 0) return;
        if (reversed) {
          this.handle.current?.scrollToIndex({ index: entries.length - 1, align: "end", behavior: "auto" });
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
    return <Virtuoso<T, ListContext>
    ref={this.handle}
    id={id}
    className={`deck-virtual-list${compact ? " deck-virtual-list--compact" : ""}`}
    customScrollParent={viewport}
    data={entries}
    computeItemKey={(_index, entry) => entry.key}
    defaultItemHeight={compact ? 36 : 128}
    initialTopMostItemIndex={reversed ? { index: "LAST", align: "end" } : 0}
    increaseViewportBy={320}
    alignToBottom={alignShortHistoryToBottom}
    skipAnimationFrameInResizeObserver={alignShortHistoryToBottom}
    context={alignShortHistoryToBottom ? { leadingContent } : undefined}
    components={alignShortHistoryToBottom ? bottomAlignedComponents : components}
    itemContent={(index, entry) => renderEntry(entry, index)}
  />;
  }
}
