import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import i18n from "./i18n";
import {
  AttachmentViewerControl, AttachmentViewerFrame, AttachmentZoomControls, attachmentPreviewKeys, downloadAttachment,
  openOriginalAttachment, useAttachmentPreviewInput, useAttachmentViewer,
  type AttachmentViewerProps, type PreviewPoint,
} from "./AttachmentViewer";
import { connectPdfRenderer, readPdfAttachment, PdfAttachmentError } from "../pdf/client";
import { MAX_PAGE_WIDTH } from "../pdf/protocol";
import { ArrowIcon } from "./icons";

export { AttachmentDownload, type AttachmentPreviewAuthor } from "./AttachmentViewer";

const PDF_ZOOM_LEVELS = [0.5, 0.625, 0.8, 1, 1.25, 1.5, 2, 2.5, 3] as const;
const PDF_FIT_INDEX = 3;
const PDF_FIT_MAX_WIDTH = 900;
const ZOOM_STEP = 1.3;
const MAX_SCALE = 16;
const MIN_SCALE = 0.02;

export function ImageLightbox({ src, name, author, opener, onClose }: AttachmentViewerProps) {
  const viewer = useAttachmentViewer(onClose, opener);
  const stageRef = useRef<HTMLDivElement>(null);
  const fitScale = useRef(1);
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(null);
  const [view, setView] = useState<{ scale: number; pos: PreviewPoint } | null>(null);
  const current = useRef(view);
  const update = (next: NonNullable<typeof view>) => {
    current.current = next;
    setView(next);
  };
  const reset = (scale: number) => update({ scale, pos: { x: 0, y: 0 } });
  const ready = viewer.scope !== null;
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage || !naturalSize || !ready) return;
    const fit = () => {
      const next = Math.min(stage.clientWidth / naturalSize.width, stage.clientHeight / naturalSize.height, 1);
      if (!(next > 0)) return;
      fitScale.current = next;
      reset(next);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [ready, naturalSize]);

  const stepZoom = (steps: number, point?: PreviewPoint) => {
    const old = current.current;
    if (!old) return;
    const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, old.scale * ZOOM_STEP ** steps));
    if (old.scale === next) return;
    const rect = point ? stageRef.current?.getBoundingClientRect() : null;
    const x = point && rect ? point.x - (rect.left + rect.right) / 2 : 0;
    const y = point && rect ? point.y - (rect.top + rect.bottom) / 2 : 0;
    update({ scale: next, pos: {
      x: x - (x - old.pos.x) * next / old.scale,
      y: y - (y - old.pos.y) * next / old.scale,
    } });
  };
  const fit = () => { if (current.current) reset(fitScale.current); };
  const fill = () => {
    const stage = stageRef.current;
    if (!naturalSize || !stage) return;
    reset(Math.min(MAX_SCALE, Math.max(stage.clientWidth / naturalSize.width, stage.clientHeight / naturalSize.height)));
  };
  const input = useAttachmentPreviewInput({
    stageRef, dialogRef: viewer.dialogRef, ready: ready && view !== null, close: onClose, fit, stepZoom,
    pan: (dx, dy) => {
      const old = current.current;
      if (old) update({ scale: old.scale, pos: { x: old.pos.x + dx, y: old.pos.y + dy } });
    },
    tapMedia: point => stepZoom(1, point),
  });
  const scale = view?.scale ?? 0.001;
  const { x, y } = view?.pos ?? { x: 0, y: 0 };
  return (
    <AttachmentViewerFrame viewer={viewer} name={name} author={author} onClose={onClose} onKeyDown={input.onKeyDown}
      onOpenOriginal={() => openOriginalAttachment(src)} onDownload={() => downloadAttachment(src, name)}
      footer={<AttachmentZoomControls label={view ? Math.round(scale * 100) + "%" : "—"} step={stepZoom} fit={fit}
        canZoomOut={view !== null && scale > MIN_SCALE} canZoomIn={view !== null && scale < MAX_SCALE} fill={fill} />}>
      <div ref={stageRef} className={input.grabbing ? "deck-lightbox-stage deck-lightbox-stage--grabbing" : "deck-lightbox-stage"}
        {...input.stage}>
        <img className="deck-lightbox-img" src={src} alt={name} draggable={false} {...input.media}
          onLoad={event => {
            const img = event.currentTarget;
            setNaturalSize({ width: Math.max(img.naturalWidth, 1), height: Math.max(img.naturalHeight, 1) });
          }}
          style={{ opacity: view ? 1 : 0, transform: "translate(calc(-50% + " + x + "px), calc(-50% + " + y + "px)) scale(" + scale + ")" }} />
      </div>
    </AttachmentViewerFrame>
  );
}

export function PdfLightbox({ src, name, size, author, opener, onClose }: AttachmentViewerProps & { size: number }) {
  const viewer = useAttachmentViewer(onClose, opener);
  const stageRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLImageElement>(null);
  const zoomAnchor = useRef<{ x: number; y: number; target: PreviewPoint } | null>(null);
  const panOffset = useRef<PreviewPoint>({ x: 0, y: 0 });
  const fromPageEnd = useRef(false);
  const renderer = useRef<ReturnType<typeof connectPdfRenderer> | null>(null);
  const original = useRef<Blob | null>(null);
  const [fitWidth, setFitWidth] = useState(0);
  const [rasterWidth, setRasterWidth] = useState(0);
  const [zoomIndex, setZoomIndex] = useState(PDF_FIT_INDEX);
  const latestZoomIndex = useRef(zoomIndex);
  const zoom = PDF_ZOOM_LEVELS[zoomIndex];
  const zoomLabel = Math.round(zoom * 100) + "%";
  const [pages, setPages] = useState(0);
  const [page, setPage] = useState(1);
  const [image, setImage] = useState<{ page: number; url: string } | null>(null);
  const [incompletePage, setIncompletePage] = useState<number | null>(null);
  const incomplete = incompletePage === page;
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
          setFailure(result.failure === "incomplete" ? "unavailable" : result.failure);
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
    const observer = new ResizeObserver(([entry]) => {
      setFitWidth(Math.min(PDF_FIT_MAX_WIDTH, entry.contentRect.width));
    });
    observer.observe(stageRef.current);
    return () => observer.disconnect();
  }, [ready]);

  useEffect(() => {
    if (!fitWidth) return;
    const next = Math.max(32, Math.min(MAX_PAGE_WIDTH, Math.floor(fitWidth * zoom * Math.min(window.devicePixelRatio || 1, 2))));
    // Keep the existing page visible immediately while rendering the
    // final, pixel-capped resolution once a resize or zoom burst settles.
    const timer = window.setTimeout(() => setRasterWidth(next), 90);
    return () => window.clearTimeout(timer);
  }, [fitWidth, zoom]);

  useEffect(() => {
    if (!pages || !rasterWidth || failure || incomplete) return;
    const api = renderer.current;
    if (!api) return;
    let active = true;
    void api.send({ action: "render", page, width: rasterWidth }).then(result => {
      if (!active) return;
      if (result.ok && "image" in result) setImage({ page, url: result.image });
      else if (!result.ok && result.failure === "incomplete" && result.page === page) {
        // Never show an incomplete raster. Keep navigation and the original
        // attachment available; other pages may be perfectly readable.
        setImage(null);
        setIncompletePage(page);
      }
      else {
        api.close();
        setFailure("unavailable");
      }
    });
    return () => { active = false; };
  }, [pages, page, rasterWidth, failure, incomplete]);

  // Scroll long/zoomed pages natively, and let a short page move within
  // the empty space either side without nudging the page outside the viewer.
  const panRoom = () => {
    const stage = stageRef.current;
    const paper = pageRef.current;
    if (!stage || !paper) return { roomX: 0, roomY: 0 };
    const padding = 24; // Twelve pixels on each side of the stage.
    return {
      roomX: Math.max(0, (stage.clientWidth - padding - paper.offsetWidth) / 2),
      roomY: Math.max(0, (stage.clientHeight - padding - paper.offsetHeight) / 2),
    };
  };
  const panBy = (dx: number, dy: number, { roomX, roomY } = panRoom()) => {
    const stage = stageRef.current;
    const paper = pageRef.current;
    if (!stage || !paper) return;
    if (!roomX) stage.scrollLeft -= dx;
    if (!roomY) stage.scrollTop -= dy;
    const old = panOffset.current;
    const x = Math.max(-roomX, Math.min(roomX, old.x + dx));
    const y = Math.max(-roomY, Math.min(roomY, old.y + dy));
    if (x !== old.x || y !== old.y) {
      panOffset.current = { x, y };
      paper.style.transform = "translate(" + x + "px," + y + "px)";
    }
  };
  const stepZoom = (steps: number, point?: PreviewPoint) => {
    const next = Math.max(0, Math.min(PDF_ZOOM_LEVELS.length - 1, latestZoomIndex.current + steps));
    if (next === latestZoomIndex.current) return;
    const stage = stageRef.current?.getBoundingClientRect();
    const paper = pageRef.current?.getBoundingClientRect();
    if (stage && paper && paper.width && paper.height) {
      const target = point ?? { x: (stage.left + stage.right) / 2, y: (stage.top + stage.bottom) / 2 };
      zoomAnchor.current = {
        x: (target.x - paper.left) / paper.width,
        y: (target.y - paper.top) / paper.height,
        target,
      };
    }
    latestZoomIndex.current = next;
    setZoomIndex(next);
  };
  useLayoutEffect(() => {
    panOffset.current = { x: 0, y: 0 };
    pageRef.current?.style.removeProperty("transform");
  }, [zoom, page, fitWidth]);
  useLayoutEffect(() => {
    const anchor = zoomAnchor.current;
    zoomAnchor.current = null;
    const paper = pageRef.current?.getBoundingClientRect();
    if (!anchor || !paper) return;
    panBy(anchor.target.x - paper.left - anchor.x * paper.width,
      anchor.target.y - paper.top - anchor.y * paper.height);
  }, [zoom]);

  const resetFit = () => {
    zoomAnchor.current = null;
    latestZoomIndex.current = PDF_FIT_INDEX;
    setZoomIndex(PDF_FIT_INDEX);
    panOffset.current = { x: 0, y: 0 };
    pageRef.current?.style.removeProperty("transform");
    stageRef.current?.scrollTo(0, 0);
  };

  const goToPage = (target: number, end = false) => {
    if (target < 1 || target > pages || target === page) return;
    fromPageEnd.current = end;
    setPage(target);
    stageRef.current?.scrollTo(0, 0);
  };
  const movePageView = (direction: -1 | 1) => {
    const stage = stageRef.current;
    if (!stage) return;
    const remaining = direction < 0 ? stage.scrollTop : stage.scrollHeight - stage.clientHeight - stage.scrollTop;
    if (remaining > 2) stage.scrollTop += direction * Math.max(24, stage.clientHeight - 24);
    else goToPage(page + direction, direction < 0);
  };

  const openTab = () => {
    if (original.current) {
      const url = URL.createObjectURL(original.current);
      window.open(url, "_blank", "noopener,noreferrer");
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } else openOriginalAttachment(src);
  };
  const input = useAttachmentPreviewInput({
    stageRef, dialogRef: viewer.dialogRef, ready: ready && image?.page === page && !failure,
    close: onClose, stepZoom, fit: resetFit, pan: panBy,
    beginPan: () => {
      const room = panRoom();
      return (dx, dy) => panBy(dx, dy, room);
    },
    extraKey: key => {
      if (!pages || failure) return false;
      if (key === attachmentPreviewKeys.previousPage) movePageView(-1);
      else if (key === attachmentPreviewKeys.nextPage) movePageView(1);
      else if (key === attachmentPreviewKeys.firstPage) {
        if (page === 1) stageRef.current?.scrollTo(0, 0);
        else goToPage(1);
      } else if (key === attachmentPreviewKeys.lastPage) {
        if (page === pages && stageRef.current) stageRef.current.scrollTop = stageRef.current.scrollHeight;
        else goToPage(pages, true);
      } else return false;
      return true;
    },
  });
  return (
    <AttachmentViewerFrame viewer={viewer} pdf name={name} author={author} onKeyDown={input.onKeyDown}
      onOpenOriginal={openTab} onDownload={() => downloadAttachment(src, name)} onClose={onClose}
      footer={pages > 0 && !failure && <div className="deck-pdf-footer-actions">
        {!incomplete && <AttachmentZoomControls pdf label={zoomLabel} step={stepZoom} fit={resetFit}
          canZoomOut={zoomIndex > 0} canZoomIn={zoomIndex < PDF_ZOOM_LEVELS.length - 1} />}
        <div className="deck-lightbox-zoom-group deck-pdf-nav">
          <AttachmentViewerControl label={previousPageLabel} shortcut={attachmentPreviewKeys.previousPage} unavailable={page <= 1} onActivate={() => goToPage(page - 1)}>
            <ArrowIcon direction="left" />
          </AttachmentViewerControl>
          <span className="deck-pdf-page-number" data-deck-pdf-page-count="" aria-live="polite"
            data-deck-tooltip={pages > 1 ? i18n.t("deck.pdfPageEdgeShortcuts", {
              first: attachmentPreviewKeys.firstPage, last: attachmentPreviewKeys.lastPage,
            }) : undefined}>{page} / {pages}</span>
          <AttachmentViewerControl label={nextPageLabel} shortcut={attachmentPreviewKeys.nextPage} unavailable={page >= pages} onActivate={() => goToPage(page + 1)}>
            <ArrowIcon direction="right" />
          </AttachmentViewerControl>
        </div>
      </div>}>
      <div className={input.grabbing ? "deck-pdf-stage deck-pdf-stage--grabbing" : "deck-pdf-stage"}
        ref={stageRef} aria-busy={!failure && !incomplete && image?.page !== page} {...input.stage}>
        {failure || incomplete
          ? <p className="deck-pdf-status" role="status">{i18n.t("deck.pdfPreviewUnavailable")}</p>
          : image?.page === page
            ? <img className="deck-pdf-page" ref={pageRef} src={image.url} alt={name + " " + page + " / " + pages} draggable={false}
              style={{ width: "min(" + zoom * 100 + "%, " + PDF_FIT_MAX_WIDTH * zoom + "px)" }}
              {...input.media}
              onLoad={() => {
                if (!fromPageEnd.current || !stageRef.current) return;
                fromPageEnd.current = false;
                stageRef.current.scrollTop = stageRef.current.scrollHeight;
              }}
              onError={() => { renderer.current?.close(); setFailure("unavailable"); }} />
            : <p className="deck-pdf-status" role="status">{i18n.t("deck.pdfPreviewLoading")}</p>}
      </div>
    </AttachmentViewerFrame>
  );
}
