import { isPdfCommand, PDF_PORT, PDF_TARGET, type PdfResult } from "./protocol";

const OFFSCREEN_PAGE = "pdf-renderer.html";
const MAX_SESSIONS = 4;
const sessions = new Set<string>();
let lifecycle: Promise<unknown> = Promise.resolve();
let ownsRenderer = false;

function withRenderer<T>(fn: () => Promise<T>): Promise<T> {
  const result = lifecycle.catch(() => undefined).then(fn);
  lifecycle = result.catch(() => undefined);
  return result;
}

async function isRendererOpen(): Promise<boolean> {
  const contexts = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
    documentUrls: [chrome.runtime.getURL(OFFSCREEN_PAGE)],
  });
  return contexts.length > 0;
}

async function startRenderer(): Promise<void> {
  await withRenderer(async () => {
    if (await isRendererOpen()) {
      if (ownsRenderer) return;
      // A previous worker's sessions cannot be reached after a restart.
      // Release their documents before accepting a new generation of ports.
      await chrome.offscreen.closeDocument();
    }
    ownsRenderer = false;
    await chrome.offscreen.createDocument({
      url: OFFSCREEN_PAGE,
      reasons: [chrome.offscreen.Reason.WORKERS],
      justification: "Render the PDF chosen by the user with the bundled PDF parser and a canvas.",
    });
    ownsRenderer = true;
  });
}

export function registerPdfPreviewPorts(): void {
  chrome.runtime.onConnect.addListener(port => {
    if (port.name !== PDF_PORT) return;
    const sender = port.sender;
    if (sender?.id !== chrome.runtime.id || sender.tab?.id === undefined || sender.frameId !== 0 ||
        !/^https?:\/\//.test(sender.url ?? "") || sessions.size >= MAX_SESSIONS) {
      port.disconnect();
      return;
    }
    const session = crypto.randomUUID();
    sessions.add(session);
    let open = false;
    let closed = false;
    let pending: Promise<void> = Promise.resolve();
    port.onMessage.addListener((value: unknown) => {
      if (!value || typeof value !== "object") return;
      const { seq, command } = value as Record<string, unknown>;
      if (typeof seq !== "number" || !Number.isSafeInteger(seq) || !isPdfCommand(command)) return;
      pending = pending.then(async () => {
        if (closed) return;
        let result: PdfResult = { ok: false, failure: "unavailable" };
        try {
          if (command.action === "open" && !open) {
            open = true;
            await startRenderer();
          }
          if (open && !closed) {
            result = await chrome.runtime.sendMessage({ target: PDF_TARGET, session, command }) ?? result;
          }
        } catch { /* The viewer can still open or download the file. */ }
        if (!closed) port.postMessage({ seq, result });
      }).catch(() => undefined);
    });
    port.onDisconnect.addListener(() => {
      closed = true;
      sessions.delete(session);
      void withRenderer(async () => {
        if (!(await isRendererOpen())) return;
        await chrome.runtime.sendMessage({ target: PDF_TARGET, session, command: { action: "close" } }).catch(() => undefined);
        if (!sessions.size) {
          await chrome.offscreen.closeDocument();
          ownsRenderer = false;
        }
      }).catch(() => undefined);
    });
  });
}
