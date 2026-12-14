import { isPdfCommand, MAX_PAGE_PIXELS, PDF_TARGET, type PdfResult } from "./protocol";

type PdfJs = typeof import("pdfjs-dist");
const MAX_SOURCE_IMAGE_PIXELS = 12_000_000;
type LoadingTask = ReturnType<PdfJs["getDocument"]>;
type PreviewDocument = {
  worker: InstanceType<PdfJs["PDFWorker"]>;
  task?: LoadingTask;
  omitted: Set<number>;
};
const asset = (path: string) => chrome.runtime.getURL("pdf/" + path);
let library: Promise<PdfJs> | undefined;
const documents = new Map<string, PreviewDocument>();
const opening = new Set<string>();
const unavailable = (): PdfResult => ({ ok: false, failure: "unavailable" });

function getLibrary(): Promise<PdfJs> {
  return library ??= (import(asset("pdf.min.mjs")) as Promise<PdfJs>).then(pdf => {
    pdf.GlobalWorkerOptions.workerSrc = asset("pdf.worker.min.mjs");
    return pdf;
  });
}

async function close(session: string): Promise<void> {
  opening.delete(session);
  const preview = documents.get(session);
  documents.delete(session);
  if (!preview) return;
  try {
    await preview.task?.destroy().catch(() => undefined);
  } finally {
    // PDF.js only destroys workers it created internally.
    preview.worker.destroy();
  }
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.target !== PDF_TARGET || sender.id !== chrome.runtime.id || sender.tab ||
      typeof message.session !== "string") return;
  const { session, command } = message;
  void (async (): Promise<PdfResult> => {
    if (command?.action === "close") {
      await close(session);
      return { ok: true, pages: 0 };
    }
    if (!isPdfCommand(command)) return unavailable();
    if (command.action === "open") {
      if (documents.has(session) || opening.has(session) || documents.size + opening.size >= 4) return unavailable();
      opening.add(session);
      try {
        const data = Uint8Array.from(atob(command.data), char => char.charCodeAt(0));
        if (String.fromCharCode(...data.subarray(0, 5)) !== "%PDF-") return unavailable();
        const pdf = await getLibrary();
        if (!opening.delete(session)) return unavailable();
        const worker = new pdf.PDFWorker();
        const preview: PreviewDocument = { worker, omitted: new Set() };
        documents.set(session, preview);
        await worker.promise;
        if (documents.get(session) !== preview) return unavailable();
        // Do not accept an unguarded main-thread fallback. Dedicated worker
        // messages are FIFO with the render completion for this document.
        if (!(worker.port instanceof Worker)) throw new Error("pdf_worker_unavailable");
        worker.port.addEventListener("message", ({ data }) => {
          const index = data?.deckPdfImageOmitted;
          if (Number.isSafeInteger(index) && index >= 0) preview.omitted.add(index + 1);
        });
        const task = pdf.getDocument({
          worker, wasmUrl: asset("decoders/"),
          data, enableXfa: false, useWasm: false, cMapUrl: asset("cmaps/"),
          cMapPacked: true, standardFontDataUrl: asset("standard_fonts/"),
          maxImageSize: MAX_SOURCE_IMAGE_PIXELS, useWorkerFetch: true,
          // Bound the worker's RGBA raster area without PDF.js probing it
          // with trial canvases. Match the input pixel limit, not the output
          // limit: a CropBox can use only a small part of a source image.
          canvasMaxAreaInBytes: 4 * MAX_SOURCE_IMAGE_PIXELS,
        });
        preview.task = task;
        const document = await task.promise;
        return { ok: true, pages: document.numPages };
      } catch (error) {
        await close(session);
        return { ok: false, failure: (error as { name?: string })?.name === "PasswordException" ? "password" : "unavailable" };
      } finally { opening.delete(session); }
    }
    const preview = documents.get(session);
    if (!preview?.task) return unavailable();
    const doc = await preview.task.promise;
    if (command.page > doc.numPages) return unavailable();
    const incomplete = { ok: false, failure: "incomplete", page: command.page } as const;
    if (preview.omitted.has(command.page)) return incomplete;
    const page = await doc.getPage(command.page);
    const base = page.getViewport({ scale: 1 });
    if (!(base.width > 0 && base.height > 0)) return unavailable();
    const scale = Math.min(command.width / base.width, 2160 / base.height, Math.sqrt(MAX_PAGE_PIXELS / (base.width * base.height)));
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    try {
      const pdf = await getLibrary();
      // An offscreen document does not deliver animation frames. Print intent
      // uses the background scheduler for this static, annotation-free raster.
      await page.render({ canvas, viewport, intent: "print", annotationMode: pdf.AnnotationMode.DISABLE }).promise;
      if (preview.omitted.has(command.page)) return incomplete;
      return { ok: true, image: canvas.toDataURL("image/png") };
    } finally {
      canvas.width = canvas.height = 0;
      page.cleanup();
    }
  })().then(respond, () => respond(unavailable()));
  return true;
});
