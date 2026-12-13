import React, { useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import i18n from "./i18n";
import { ShadowRootContext } from "./ShadowRootContext";
import { loadStoredJson, saveStoredJson } from "./storage";
import { IconClose, IconDownload, IconExternalLink, IconFitScreen, IconMaximize } from "./fileIcons";
import { connectPdfRenderer, readPdfAttachment, PdfAttachmentError } from "../pdf/client";
import { MAX_PAGE_WIDTH } from "../pdf/protocol";
import { ArrowIcon } from "./icons";

type PreviewScope = "deck" | "tab";
const PREVIEW_SCOPE_KEY = "mattermostDeck.attachmentPreviewScope.v1";
const controls = "button:not([disabled]), [href], [tabindex]:not([tabindex='-1'])";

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
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeRef.current();
      } else if (event.key === "Tab" && scopeRef.current === "tab") {
        const items = [...dialog.querySelectorAll<HTMLElement>(controls)].filter(item => item.getClientRects().length > 0);
        const index = items.indexOf(focused as HTMLElement);
        const next = event.shiftKey ? (index <= 0 ? items.length - 1 : index - 1) : (index + 1) % items.length;
        event.preventDefault();
        event.stopPropagation();
        (items[next] ?? dialog).focus({ preventScroll: true });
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

  return { scope, toggle, root, dialogRef };
}

function AttachmentScopeButton({ scope, toggle }: { scope: PreviewScope; toggle: () => void }) {
  const label = i18n.t(scope === "tab" ? "deck.previewScopeDeck" : "deck.previewScopeTab");
  return <button type="button" className="deck-lightbox-btn" aria-label={label} data-deck-tooltip={label}
    data-deck-preview-toggle="" onClick={toggle}>
    {scope === "tab" ? <IconFitScreen /> : <IconMaximize />}
  </button>;
}

export function AttachmentViewerToolbar({ scope, toggle, onOpenOriginal, onDownload, onClose }: {
  scope: PreviewScope; toggle: () => void; onOpenOriginal: () => void; onDownload: () => void; onClose: () => void;
}) {
  const openLabel = i18n.t("deck.openInNewTab");
  const downloadLabel = i18n.t("deck.downloadAttachment");
  const closeLabel = i18n.t("deck.close");
  return <div className="deck-lightbox-toolbar">
    <AttachmentScopeButton scope={scope} toggle={toggle} />
    <button type="button" className="deck-lightbox-btn" aria-label={openLabel}
      data-deck-tooltip={openLabel} onClick={onOpenOriginal}><IconExternalLink /></button>
    <button type="button" className="deck-lightbox-btn" aria-label={downloadLabel}
      data-deck-tooltip={downloadLabel} onClick={onDownload}><IconDownload /></button>
    <button type="button" className="deck-lightbox-btn deck-lightbox-btn--close" aria-label={closeLabel}
      data-deck-tooltip={closeLabel} onClick={onClose}><IconClose /></button>
  </div>;
}

type AttachmentFooterProps = Pick<React.HTMLAttributes<HTMLDivElement>, "onClick" | "onPointerDown" | "onPointerCancel">
  & { name: string; children?: React.ReactNode };

export function AttachmentViewerFooter({ name, children, ...events }: AttachmentFooterProps) {
  return <div className="deck-lightbox-controls" {...events}>
    <span className="deck-lightbox-filename" data-deck-tooltip={name}>{name}</span>
    {children}
  </div>;
}

export function PdfLightbox({ src, name, size, opener, onClose }: { src: string; name: string; size: number; opener: HTMLElement; onClose: () => void }) {
  const viewer = useAttachmentViewer(onClose, opener);
  const stageRef = useRef<HTMLDivElement>(null);
  const backdropPress = useRef<{ target: HTMLDivElement; x: number; y: number } | null>(null);
  const renderer = useRef<ReturnType<typeof connectPdfRenderer> | null>(null);
  const original = useRef<Blob | null>(null);
  const [width, setWidth] = useState(0);
  const [pages, setPages] = useState(0);
  const [page, setPage] = useState(1);
  const [image, setImage] = useState<{ page: number; url: string } | null>(null);
  const [failure, setFailure] = useState<"large" | "password" | "unavailable" | null>(null);
  const previousPageLabel = i18n.t("deck.pdfPreviousPage");
  const nextPageLabel = i18n.t("deck.pdfNextPage");
  const ready = viewer.scope !== null;

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 20_000);
    let active = true;
    void (async () => {
      try {
        const { data, blob } = await readPdfAttachment(src, size, controller.signal);
        if (!active) return;
        original.current = blob;
        renderer.current = connectPdfRenderer();
        const result = await renderer.current.send({ action: "open", data });
        if (!active) return;
        if (!result.ok) {
          renderer.current.close();
          setFailure(result.failure);
        } else if ("pages" in result && result.pages > 0) setPages(result.pages);
        else setFailure("unavailable");
      } catch (error) {
        if (active) setFailure(error instanceof PdfAttachmentError ? error.kind : "unavailable");
      } finally {
        window.clearTimeout(timeout);
      }
    })();
    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
      renderer.current?.close();
      renderer.current = null;
      original.current = null;
    };
  }, [src, size]);

  useEffect(() => {
    if (!ready || !stageRef.current) return;
    let timer: number | undefined;
    const observer = new ResizeObserver(([entry]) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        setWidth(Math.max(32, Math.min(MAX_PAGE_WIDTH, Math.floor((entry.contentRect.width - 24) * Math.min(window.devicePixelRatio || 1, 2)))));
      }, 90);
    });
    observer.observe(stageRef.current);
    return () => { window.clearTimeout(timer); observer.disconnect(); };
  }, [ready]);

  useEffect(() => {
    if (!pages || !width || failure) return;
    const api = renderer.current;
    if (!api) return;
    let active = true;
    void api.send({ action: "render", page, width }).then(result => {
      if (!active) return;
      if (result.ok && "image" in result) setImage({ page, url: result.image });
      else {
        api.close();
        setFailure("unavailable");
      }
    });
    return () => { active = false; };
  }, [pages, page, width, failure]);

  const openTab = () => {
    if (original.current) {
      const url = URL.createObjectURL(original.current);
      window.open(url, "_blank", "noopener,noreferrer");
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } else {
      void chrome.runtime.sendMessage({ type: "mattermost-deck:open-tab", url: src }).catch(() => undefined);
    }
  };
  const onBackdropPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    backdropPress.current = event.isPrimary && event.button === 0 && event.target === event.currentTarget
      ? { target: event.currentTarget, x: event.clientX, y: event.clientY }
      : null;
  };
  const onBackdropClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const press = backdropPress.current;
    backdropPress.current = null;
    if (press?.target === event.currentTarget && event.target === event.currentTarget &&
        Math.hypot(press.x - event.clientX, press.y - event.clientY) <= 6) onClose();
  };
  const cancelBackdropPress = () => { backdropPress.current = null; };
  if (!viewer.root || !viewer.scope) return null;
  return createPortal(
    <div className="deck-lightbox-backdrop deck-pdf-viewer" data-preview-scope={viewer.scope}
      ref={viewer.dialogRef} role="dialog" tabIndex={-1} aria-modal={viewer.scope === "tab" || undefined} aria-label={name}
      onClick={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}>
      <AttachmentViewerToolbar scope={viewer.scope} toggle={viewer.toggle} onOpenOriginal={openTab}
        onDownload={() => downloadAttachment(src, name)} onClose={onClose} />
      <div className="deck-pdf-stage" ref={stageRef} aria-busy={!failure && image?.page !== page}
        onPointerDown={onBackdropPointerDown} onPointerCancel={cancelBackdropPress} onClick={onBackdropClick}>
        {failure
          ? <p className="deck-pdf-status" role="status">{i18n.t("deck.pdfPreviewUnavailable")}</p>
          : image?.page === page
            ? <img className="deck-pdf-page" src={image.url} alt={name + " " + page + " / " + pages} draggable={false}
              onError={() => { renderer.current?.close(); setFailure("unavailable"); }} />
            : <p className="deck-pdf-status" role="status">{i18n.t("deck.pdfPreviewLoading")}</p>}
      </div>
      <AttachmentViewerFooter name={name} onPointerDown={onBackdropPointerDown}
        onPointerCancel={cancelBackdropPress} onClick={onBackdropClick}>
        {pages > 0 && !failure && <div className="deck-lightbox-zoom-group deck-pdf-nav">
          <button type="button" className="deck-lightbox-ctrl" aria-label={previousPageLabel} data-deck-tooltip={previousPageLabel}
            disabled={page <= 1} onClick={() => { setPage(value => Math.max(1, value - 1)); stageRef.current?.scrollTo(0, 0); }}>
            <ArrowIcon direction="left" />
          </button>
          <span className="deck-pdf-page-number" data-deck-pdf-page-count="" aria-live="polite">{page} / {pages}</span>
          <button type="button" className="deck-lightbox-ctrl" aria-label={nextPageLabel} data-deck-tooltip={nextPageLabel}
            disabled={page >= pages} onClick={() => { setPage(value => Math.min(pages, value + 1)); stageRef.current?.scrollTo(0, 0); }}>
            <ArrowIcon direction="right" />
          </button>
        </div>}
      </AttachmentViewerFooter>
    </div>, viewer.root);
}
