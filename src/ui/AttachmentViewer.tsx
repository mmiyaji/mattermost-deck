import React, { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import i18n from "./i18n";
import { ShadowRootContext } from "./ShadowRootContext";
import { loadStoredJson, saveStoredJson } from "./storage";
import { IconClose, IconDownload, IconExternalLink, IconFitScreen, IconMaximize, IconZoomIn, IconZoomOut } from "./fileIcons";

type PreviewScope = "deck" | "tab";
export type AttachmentPreviewAuthor = { name: string; avatarSrc?: string };
const PREVIEW_SCOPE_KEY = "mattermostDeck.attachmentPreviewScope.v1";
const controls = ":is(button, [href], [tabindex]):not([disabled], [aria-disabled='true'], [tabindex='-1'])";

export type PreviewPoint = { x: number; y: number };

export const attachmentPreviewKeys = {
  close: "Escape", zoomIn: ["+", "="], zoomOut: "-", fit: "0",
  previousPage: "PageUp", nextPage: "PageDown", firstPage: "Home", lastPage: "End",
} as const;

function withShortcut(label: string, shortcut?: string): string {
  return shortcut ? label + " (" + shortcut + ")" : label;
}

// The isolated Shadow DOM still needs a non-passive listener to keep a
// viewer wheel gesture from scrolling the Mattermost page behind it.
function usePreviewWheelZoom(stageRef: React.RefObject<HTMLDivElement | null>, ready: boolean,
  onStep: (steps: number, point: PreviewPoint) => void) {
  const handle = useRef(onStep);
  handle.current = onStep;
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !ready) return;
    let pending = 0;
    let lastTime = -Infinity;
    const wheel = (event: WheelEvent) => {
      if (!event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY) || event.shiftKey ||
          event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
      event.preventDefault();
      event.stopPropagation();
      const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stage.clientHeight : 1;
      const delta = event.deltaY * units;
      if (event.timeStamp - lastTime > 160 || Math.sign(delta) !== Math.sign(pending)) pending = 0;
      lastTime = event.timeStamp;
      pending += delta;
      const notches = Math.trunc(pending / 64);
      if (!notches) return;
      pending %= 64;
      handle.current(-Math.max(-3, Math.min(3, notches)), { x: event.clientX, y: event.clientY });
    };
    stage.addEventListener("wheel", wheel, { passive: false });
    return () => stage.removeEventListener("wheel", wheel);
  }, [stageRef, ready]);
}

export function downloadAttachment(src: string, name: string): void {
  const link = document.createElement("a");
  link.href = src;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export function AttachmentDownload({ src, name }: { src: string; name: string }) {
  const label = i18n.t("deck.downloadAttachment");
  return <button type="button" className="deck-attachment-download" aria-label={label + " " + name}
    data-deck-tooltip={label} onClick={event => { event.stopPropagation(); downloadAttachment(src, name); }}>
    <IconDownload />
  </button>;
}

export function useAttachmentViewer(onClose: () => void, opener?: HTMLElement | null) {
  const shadow = useContext(ShadowRootContext);
  const root = shadow?.querySelector<HTMLElement>(".deck-shell") ?? shadow;
  const [scope, setScope] = useState<PreviewScope | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  const scopeRef = useRef(scope);
  closeRef.current = onClose;
  scopeRef.current = scope;

  useEffect(() => {
    let current = true;
    void loadStoredJson<string>(PREVIEW_SCOPE_KEY, "deck").then(value => {
      if (current) setScope(value === "tab" ? "tab" : "deck");
    }, () => { if (current) setScope("deck"); });
    return () => { current = false; };
  }, []);

  const toggle = useCallback(() => {
    const next = scopeRef.current === "tab" ? "deck" : "tab";
    scopeRef.current = next;
    setScope(next);
    void saveStoredJson(PREVIEW_SCOPE_KEY, next).catch(() => undefined);
  }, []);

  const ready = scope !== null;
  useEffect(() => {
    if (!ready || !shadow) return;
    const doc = shadow.host.ownerDocument;
    const view = doc.defaultView;
    if (!view) return;
    const previous = opener ?? shadow.activeElement ?? doc.activeElement;
    const attachmentId = opener?.dataset.deckAttachmentId;
    const pane = opener?.closest("[data-pane-id]");
    const focus = view.requestAnimationFrame(() => {
      (dialogRef.current?.querySelector<HTMLElement>(controls) ?? dialogRef.current)?.focus({ preventScroll: true });
    });
    const handleKey = (event: KeyboardEvent) => {
      const dialog = dialogRef.current;
      const focused = shadow.activeElement ?? doc.activeElement;
      if (!dialog || (scopeRef.current !== "tab" && !dialog.contains(focused))) return;
      if (event.key === attachmentPreviewKeys.close) {
        event.preventDefault();
        event.stopPropagation();
        closeRef.current();
      } else if (event.key === "Tab" && scopeRef.current === "tab") {
        const items = [...dialog.querySelectorAll<HTMLElement>(controls)].filter(item => item.getClientRects().length > 0);
        // A control can become unavailable while it owns focus. Continue from
        // its position, rather than jumping to the unrelated toolbar.
        const ordered = event.shiftKey ? items.reverse() : items;
        const relation = event.shiftKey ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING;
        const next = focused && dialog.contains(focused)
          ? ordered.find(item => focused.compareDocumentPosition(item) & relation)
          : null;
        event.preventDefault();
        event.stopPropagation();
        (next ?? ordered[0] ?? dialog).focus({ preventScroll: true });
      }
    };
    view.addEventListener("keydown", handleKey, true);
    return () => {
      view.cancelAnimationFrame(focus);
      view.removeEventListener("keydown", handleKey, true);
      const fallback = attachmentId && pane?.isConnected
        ? pane.querySelector<HTMLElement>('[data-deck-attachment-id="' + CSS.escape(attachmentId) + '"]')
        : null;
      const target = previous instanceof HTMLElement && previous.isConnected ? previous : fallback;
      target?.focus({ preventScroll: true });
      // Closing a portal can still be followed by the host's focus recovery.
      // Retry once after that commit, but never steal an intentional focus move.
      view.requestAnimationFrame(() => {
        if (!target?.isConnected || shadow.querySelector(".deck-lightbox-backdrop")) return;
        const active = shadow.activeElement ?? doc.activeElement;
        if (active === target || (active && active !== doc.body && active !== shadow.host)) return;
        target.focus({ preventScroll: true });
      });
    };
  }, [ready, shadow, opener]);

  return { scope, toggle, root, dialogRef, shadow };
}

function AttachmentScopeButton({ scope, toggle }: { scope: PreviewScope; toggle: () => void }) {
  const label = i18n.t(scope === "tab" ? "deck.previewScopeDeck" : "deck.previewScopeTab");
  return <button type="button" className="deck-lightbox-btn" aria-label={label} data-deck-tooltip={label}
    data-deck-preview-toggle="" onClick={toggle}>
    {scope === "tab" ? <IconFitScreen /> : <IconMaximize />}
  </button>;
}

function AttachmentViewerToolbar({ author, scope, toggle, onOpenOriginal, onDownload, onClose }: {
  author: AttachmentPreviewAuthor; scope: PreviewScope; toggle: () => void; onOpenOriginal: () => void; onDownload: () => void; onClose: () => void;
}) {
  const openLabel = i18n.t("deck.openInNewTab");
  const downloadLabel = i18n.t("deck.downloadAttachment");
  const closeLabel = i18n.t("deck.close");
  return <div className="deck-lightbox-toolbar">
    <div className="deck-lightbox-author">
      {author.avatarSrc && <img className="deck-lightbox-author-avatar" key={author.avatarSrc} src={author.avatarSrc}
        alt="" decoding="async" referrerPolicy="no-referrer" onError={event => { event.currentTarget.hidden = true; }} />}
      <span className="deck-lightbox-author-name" dir="auto" data-deck-tooltip={author.name}>{author.name}</span>
    </div>
    <div className="deck-lightbox-toolbar-actions">
      <AttachmentScopeButton scope={scope} toggle={toggle} />
      <button type="button" className="deck-lightbox-btn" aria-label={openLabel}
        data-deck-tooltip={openLabel} onClick={onOpenOriginal}><IconExternalLink /></button>
      <button type="button" className="deck-lightbox-btn" aria-label={downloadLabel}
        data-deck-tooltip={downloadLabel} onClick={onDownload}><IconDownload /></button>
      <button type="button" className="deck-lightbox-btn deck-lightbox-btn--close" aria-label={closeLabel}
        data-deck-tooltip={withShortcut(closeLabel, "Esc")} onClick={onClose}><IconClose /></button>
    </div>
  </div>;
}

function AttachmentViewerFooter({ name, children }: { name: string; children?: React.ReactNode }) {
  return <div className="deck-lightbox-controls">
    <span className="deck-lightbox-filename" data-deck-tooltip={name}>{name}</span>
    {children}
  </div>;
}

export type AttachmentViewerProps = {
  src: string;
  name: string;
  author: AttachmentPreviewAuthor;
  opener: HTMLElement;
  onClose: () => void;
};

export function openOriginalAttachment(src: string) {
  void chrome.runtime.sendMessage({ type: "mattermost-deck:open-tab", url: src }).catch(() => undefined);
}

export function AttachmentViewerFrame({ viewer, pdf, name, author, onOpenOriginal, onDownload, onClose, onKeyDown, footer, children }: {
  viewer: ReturnType<typeof useAttachmentViewer>;
  pdf?: boolean;
  name: string;
  author: AttachmentPreviewAuthor;
  onOpenOriginal: () => void;
  onDownload: () => void;
  onClose: () => void;
  onKeyDown: React.KeyboardEventHandler<HTMLDivElement>;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  const lastFocused = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const old = lastFocused.current;
    const shadow = viewer.shadow;
    if (!old || old.isConnected || !shadow) return;
    const doc = shadow.host.ownerDocument;
    const active = shadow.activeElement ?? doc.activeElement;
    if (!active || active === doc.body || active === shadow.host) {
      viewer.dialogRef.current?.focus({ preventScroll: true });
    }
  });
  if (!viewer.root || !viewer.scope) return null;
  return createPortal(
    <div ref={viewer.dialogRef} className={"deck-lightbox-backdrop" + (pdf ? " deck-pdf-viewer" : "")}
      data-preview-scope={viewer.scope} role="dialog" aria-modal={viewer.scope === "tab" || undefined}
      aria-label={name} tabIndex={-1} onKeyDown={onKeyDown}
      onFocusCapture={event => { lastFocused.current = event.target; }}
      onClick={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}
      onPointerDown={event => {
        // A press on noninteractive viewer chrome must not leave keyboard
        // focus in Mattermost while a Deck-scoped preview is still open.
        if (!event.isPrimary || event.button !== 0 || !(event.target instanceof Element) ||
            !event.target.closest(".deck-lightbox-toolbar, .deck-lightbox-controls") ||
            event.target.closest("button, a")) return;
        event.preventDefault();
        viewer.dialogRef.current?.focus({ preventScroll: true });
      }}>
      <AttachmentViewerToolbar author={author} scope={viewer.scope} toggle={viewer.toggle}
        onOpenOriginal={onOpenOriginal} onDownload={onDownload} onClose={onClose} />
      {children}
      <AttachmentViewerFooter name={name}>{footer}</AttachmentViewerFooter>
    </div>, viewer.root);
}

// Keep keyboard focus if a move/zoom makes the pressed control unavailable.
export function AttachmentViewerControl({ label, shortcut, unavailable = false, onActivate, children, scale = false, pdfScale = false }: {
  label: string;
  shortcut?: string;
  unavailable?: boolean;
  onActivate: () => void;
  children: React.ReactNode;
  scale?: boolean;
  pdfScale?: boolean;
}) {
  return <button type="button" className={"deck-lightbox-ctrl" + (scale ? " deck-lightbox-ctrl--scale" : "")}
    data-deck-tooltip={withShortcut(scale ? i18n.t("deck.fitToScreen") : label, shortcut)} aria-label={label}
    aria-disabled={unavailable || undefined} tabIndex={unavailable ? -1 : undefined}
    data-deck-pdf-zoom={pdfScale ? "" : undefined} onClick={() => { if (!unavailable) onActivate(); }}>
    {children}
  </button>;
}

export function AttachmentZoomControls({ label, step, fit, canZoomOut, canZoomIn, fill, pdf }: {
  label: string;
  step: (amount: number) => void;
  fit: () => void;
  canZoomOut: boolean;
  canZoomIn: boolean;
  fill?: () => void;
  pdf?: boolean;
}) {
  return <div className={"deck-lightbox-zoom-group" + (pdf ? " deck-pdf-zoom" : "")}>
    <AttachmentViewerControl label={i18n.t("deck.zoomOut")} shortcut={attachmentPreviewKeys.zoomOut} unavailable={!canZoomOut} onActivate={() => step(-1)}>
      <IconZoomOut />
    </AttachmentViewerControl>
    <AttachmentViewerControl label={i18n.t("deck.fitToScreen") + " (" + label + ")"} shortcut={attachmentPreviewKeys.fit} onActivate={fit} scale pdfScale={pdf}>
      {label}
    </AttachmentViewerControl>
    <AttachmentViewerControl label={i18n.t("deck.zoomIn")} shortcut={attachmentPreviewKeys.zoomIn.join(" / ")} unavailable={!canZoomIn} onActivate={() => step(1)}>
      <IconZoomIn />
    </AttachmentViewerControl>
    {fill && <AttachmentViewerControl label={i18n.t("deck.fillScreen")} onActivate={fill}><IconMaximize /></AttachmentViewerControl>}
  </div>;
}

type Pan = (dx: number, dy: number) => void;
type Press = PreviewPoint & { pointerId: number; moved: boolean };

export function useAttachmentPreviewInput({ stageRef, dialogRef, ready, close, stepZoom, fit, pan, beginPan, tapMedia, extraKey }: {
  stageRef: React.RefObject<HTMLDivElement | null>;
  dialogRef: React.RefObject<HTMLDivElement | null>;
  ready: boolean;
  close: () => void;
  stepZoom: (steps: number, point?: PreviewPoint) => void;
  fit: () => void;
  pan: Pan;
  // PDF snapshots its free room at the start, avoiding layout reads on pointer moves.
  beginPan?: () => Pan;
  tapMedia?: (point: PreviewPoint) => void;
  extraKey?: (key: string) => boolean;
}) {
  const [grabbing, setGrabbing] = useState(false);
  const drag = useRef<(Press & { start: PreviewPoint; pan: Pan; element: HTMLImageElement }) | null>(null);
  const background = useRef<Press | null>(null);
  const tap = useRef(false);
  const focusDialog = () => dialogRef.current?.focus({ preventScroll: true });
  usePreviewWheelZoom(stageRef, ready, stepZoom);
  useEffect(() => {
    const cancel = () => {
      const active = drag.current;
      if (!active) return;
      drag.current = null;
      tap.current = false;
      setGrabbing(false);
      if (active.element.hasPointerCapture(active.pointerId)) active.element.releasePointerCapture(active.pointerId);
    };
    if (!ready) { cancel(); return; }
    if (!grabbing) return;
    const view = stageRef.current?.ownerDocument.defaultView;
    view?.addEventListener("blur", cancel);
    return () => view?.removeEventListener("blur", cancel);
  }, [ready, grabbing, stageRef]);

  const stage = {
    onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
      if (!event.isPrimary || event.button !== 0 || event.target !== event.currentTarget) return;
      tap.current = false;
      background.current = { x: event.clientX, y: event.clientY, pointerId: event.pointerId, moved: false };
    },
    onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
      const press = background.current;
      if (press?.pointerId === event.pointerId && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 6) {
        press.moved = true;
      }
    },
    onPointerCancel() { background.current = null; },
    onPointerLeave() { background.current = null; },
    onClick(event: React.MouseEvent<HTMLDivElement>) {
      const press = background.current;
      background.current = null;
      if (event.target !== event.currentTarget || !press) return;
      if (!press.moved && Math.hypot(event.clientX - press.x, event.clientY - press.y) <= 6) close();
      else focusDialog();
    },
  };

  const finishPan = (event: React.PointerEvent<HTMLImageElement>) => {
    const active = drag.current;
    if (active?.pointerId !== event.pointerId) return;
    drag.current = null;
    tap.current = event.type === "pointerup" && !active.moved &&
      Math.hypot(event.clientX - active.start.x, event.clientY - active.start.y) <= 4;
    setGrabbing(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const media = {
    onPointerDown(event: React.PointerEvent<HTMLImageElement>) {
      if (!ready || !event.isPrimary || event.button !== 0 || drag.current) return;
      event.preventDefault();
      const start = { x: event.clientX, y: event.clientY };
      background.current = null;
      tap.current = false;
      focusDialog();
      drag.current = { ...start, start, pointerId: event.pointerId, moved: false,
        pan: beginPan?.() ?? pan, element: event.currentTarget };
      event.currentTarget.setPointerCapture(event.pointerId);
      setGrabbing(true);
    },
    onPointerMove(event: React.PointerEvent<HTMLImageElement>) {
      const active = drag.current;
      if (active?.pointerId !== event.pointerId) return;
      if (event.pointerType === "mouse" && !(event.buttons & 1)) { finishPan(event); return; }
      const { clientX: x, clientY: y } = event;
      if (!active.moved && Math.hypot(x - active.start.x, y - active.start.y) <= 4) return;
      active.moved = true;
      active.pan(x - active.x, y - active.y);
      active.x = x;
      active.y = y;
    },
    onPointerUp: finishPan,
    onPointerCancel: finishPan,
    onLostPointerCapture: finishPan,
    onClick(event: React.MouseEvent<HTMLImageElement>) {
      if (tap.current) tapMedia?.({ x: event.clientX, y: event.clientY });
      tap.current = false;
    },
  };
  const onKeyDown: React.KeyboardEventHandler<HTMLDivElement> = event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented) return;
    const step = event.shiftKey ? 64 : 24;
    if (ready && attachmentPreviewKeys.zoomIn.some(key => key === event.key)) stepZoom(1);
    else if (ready && event.key === attachmentPreviewKeys.zoomOut) stepZoom(-1);
    else if (ready && event.key === attachmentPreviewKeys.fit) fit();
    else if (ready && event.key === "ArrowLeft") pan(step, 0);
    else if (ready && event.key === "ArrowRight") pan(-step, 0);
    else if (ready && event.key === "ArrowUp") pan(0, step);
    else if (ready && event.key === "ArrowDown") pan(0, -step);
    else if (!extraKey?.(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
  };
  return { grabbing, stage, media, onKeyDown };
}
