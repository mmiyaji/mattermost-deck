import { MAX_PDF_BYTES, PDF_PORT, type PdfCommand, type PdfResult } from "./protocol";

export class PdfAttachmentError extends Error {
  constructor(public readonly kind: "large" | "password" | "unavailable") {
    super(kind);
  }
}

export async function readPdfAttachment(source: string, size: number, signal: AbortSignal): Promise<{ data: string; blob: Blob }> {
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
  return new Promise((resolve, reject) => {
    const file = new FileReader();
    const abort = () => file.abort();
    file.onerror = () => reject(new PdfAttachmentError("unavailable"));
    file.onabort = () => reject(signal.reason);
    file.onload = () => resolve({ data: String(file.result).split(",", 2)[1], blob });
    file.onloadend = () => signal.removeEventListener("abort", abort);
    signal.addEventListener("abort", abort, { once: true });
    file.readAsDataURL(blob);
  });
}

export function connectPdfRenderer() {
  const port = chrome.runtime.connect({ name: PDF_PORT });
  let seq = 0;
  let closed = false;
  const waiting = new Map<number, { resolve: (result: PdfResult) => void; timer: number }>();
  const finish = () => {
    closed = true;
    for (const { resolve, timer } of waiting.values()) {
      window.clearTimeout(timer);
      resolve({ ok: false, failure: "unavailable" });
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
    send(command: PdfCommand): Promise<PdfResult> {
      if (closed) return Promise.resolve({ ok: false, failure: "unavailable" });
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
