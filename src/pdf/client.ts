import { MAX_PDF_BYTES, PDF_PORT, type PdfCommand, type PdfResult } from "./protocol";

export class PdfAttachmentError extends Error {
  constructor(public readonly kind: "large" | "password" | "unavailable") {
    super(kind);
  }
}

export async function readPdfAttachment(source: string, size: number, signal: AbortSignal): Promise<Blob> {
  if (size > MAX_PDF_BYTES) throw new PdfAttachmentError("large");
  const url = new URL(source);
  if (url.origin !== location.origin || !/^https?:$/.test(url.protocol)) throw new PdfAttachmentError("unavailable");
  const response = await fetch(url, { credentials: "include", redirect: "error", cache: "no-store", signal });
  if (!response.ok || !response.body) throw new PdfAttachmentError("unavailable");
  if (Number(response.headers.get("content-length")) > MAX_PDF_BYTES) {
    await response.body.cancel();
    throw new PdfAttachmentError("large");
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let total = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_PDF_BYTES) {
        await reader.cancel();
        throw new PdfAttachmentError("large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const blob = new Blob(chunks, { type: "application/pdf" });
  if (await blob.slice(0, 5).text() !== "%PDF-") throw new PdfAttachmentError("unavailable");
  signal.throwIfAborted();
  return blob;
}

function encodePdf(blob: Blob, signal: AbortSignal): Promise<string> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const file = new FileReader();
    const abort = () => file.abort();
    file.onerror = () => reject(new PdfAttachmentError("unavailable"));
    file.onabort = () => reject(signal.reason);
    file.onload = () => resolve(String(file.result).split(",", 2)[1]);
    file.onloadend = () => signal.removeEventListener("abort", abort);
    signal.addEventListener("abort", abort, { once: true });
    file.readAsDataURL(blob);
  });
}

// Only a disconnected port yields null. PDF errors and timeouts must not
// trigger another parse, especially for encrypted or unusually large files.
function createPdfPort() {
  const port = chrome.runtime.connect({ name: PDF_PORT });
  let seq = 0;
  let closed = false;
  const waiting = new Map<number, { resolve: (result: PdfResult | null) => void; timer: number }>();
  const finish = () => {
    closed = true;
    for (const { resolve, timer } of waiting.values()) {
      window.clearTimeout(timer);
      resolve(null);
    }
    waiting.clear();
  };
  port.onDisconnect.addListener(() => { void chrome.runtime.lastError; finish(); });
  port.onMessage.addListener(({ seq, result }) => {
    const request = waiting.get(seq);
    if (!request) return;
    waiting.delete(seq);
    window.clearTimeout(request.timer);
    request.resolve(result);
  });
  return {
    send(command: PdfCommand): Promise<PdfResult | null> {
      if (closed) return Promise.resolve(null);
      const id = ++seq;
      return new Promise(resolve => {
        const timer = window.setTimeout(() => {
          waiting.delete(id);
          resolve({ ok: false, failure: "unavailable" });
        }, 20_000);
        waiting.set(id, { resolve, timer });
        try { port.postMessage({ seq: id, command }); } catch { finish(); }
      });
    },
    close() { if (!closed) port.disconnect(); finish(); },
  };
}

export function connectPdfRenderer(blob: Blob) {
  const lifetime = new AbortController();
  const unavailable = { ok: false, failure: "unavailable" } as const;
  let port: ReturnType<typeof createPdfPort> | undefined;
  async function open() {
    try {
      const data = await encodePdf(blob, lifetime.signal);
      lifetime.signal.throwIfAborted();
      const connection = port = createPdfPort();
      const result = await connection.send({ action: "open", data });
      return { connection, result: result ?? unavailable };
    } catch {
      return null;
    }
  }
  let session = open();
  return {
    opened: session.then(doc => doc?.result ?? unavailable),
    async render(page: number, width: number): Promise<PdfResult> {
      // An idle MV3 worker can stop while a PDF stays on screen. Share the
      // replacement session across overlapping page and zoom requests.
      const previous = session;
      const doc = await previous;
      if (!doc?.result.ok || lifetime.signal.aborted) return unavailable;
      const command = { action: "render", page, width } as const;
      const result = await doc.connection.send(command);
      if (result || lifetime.signal.aborted) return result ?? unavailable;
      if (session === previous) session = open();
      const retry = await session;
      if (!retry?.result.ok || lifetime.signal.aborted) return unavailable;
      return (await retry.connection.send(command)) ?? unavailable;
    },
    close() {
      lifetime.abort();
      port?.close();
    },
  };
}
