import { afterEach, expect, it, vi } from "vitest";
import { connectPdfRenderer } from "./client";
import { PDF_PORT, type PdfCommand, type PdfResult } from "./protocol";

afterEach(() => vi.unstubAllGlobals());

function event<T>() {
  let listener: (value: T) => void;
  return {
    addListener(fn: typeof listener) { listener = fn; },
    fire(value: T) { listener(value); },
  };
}

function mockPort() {
  return {
    name: PDF_PORT,
    sender: { id: "deck", tab: { id: 1 }, frameId: 0, url: "https://host.example/team" },
    onMessage: event<unknown>(),
    onDisconnect: event<void>(),
    disconnect: vi.fn(),
    postMessage: vi.fn<(message: { seq: number; command: PdfCommand }) => void>(),
  };
}

function client(disconnectReplacement = false) {
  const ports: ReturnType<typeof mockPort>[] = [];
  const blob = new Blob(["%PDF-test"]);
  const reads = vi.fn();
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("fetch", vi.fn());
  vi.stubGlobal("FileReader", class {
    result = "";
    onload!: () => void;
    onloadend!: () => void;
    async readAsDataURL(file: Blob) {
      reads(file);
      this.result = "data:application/pdf;base64," + btoa(await file.text());
      this.onload();
      this.onloadend();
    }
  });
  vi.stubGlobal("chrome", { runtime: { connect() {
    const port = mockPort();
    const isReplacement = ports.length > 0;
    port.postMessage.mockImplementation(({ seq, command }) => {
      if (isReplacement && disconnectReplacement && command.action === "render") return port.onDisconnect.fire();
      const result: PdfResult = command.action === "open"
        ? { ok: true, pages: 3 } : { ok: true, image: command.page + ":" + command.width };
      port.onMessage.fire({ seq, result });
    });
    ports.push(port);
    return port;
  } } });
  return { renderer: connectPdfRenderer(blob), ports, reads, blob };
}

it("reopens once from the original Blob for concurrent page and zoom requests after idle disconnect", async () => {
  const { renderer, ports, reads, blob } = client();
  expect(await renderer.opened).toEqual({ ok: true, pages: 3 });
  expect(await renderer.render(1, 500)).toEqual({ ok: true, image: "1:500" });
  ports[0].onDisconnect.fire();
  expect(ports).toHaveLength(1);
  expect(await Promise.all([renderer.render(2, 500), renderer.render(2, 750)])).toEqual([
    { ok: true, image: "2:500" }, { ok: true, image: "2:750" },
  ]);
  expect(ports).toHaveLength(2);
  expect(ports[1].postMessage.mock.calls.map(([message]) => message.command.action)).toEqual(["open", "render", "render"]);
  expect(reads.mock.calls.map(([file]) => file === blob)).toEqual([true, true]);
  expect(fetch).not.toHaveBeenCalled();
  renderer.close();
  expect(ports[1].disconnect).toHaveBeenCalledOnce();
});

it("does not retry ordinary render failures or reconnect after close", async () => {
  const { renderer, ports } = client();
  await renderer.opened;
  const failure = { ok: false, failure: "unavailable" };
  ports[0].postMessage.mockImplementationOnce(({ seq }) => ports[0].onMessage.fire({ seq, result: failure }));
  expect(await renderer.render(1, 400)).toEqual(failure);
  expect(ports[0].postMessage).toHaveBeenCalledTimes(2);
  ports[0].postMessage.mockImplementationOnce(() => {
    ports[0].onDisconnect.fire();
    renderer.close();
  });
  expect(await renderer.render(2, 400)).toEqual(failure);
  expect(await renderer.render(3, 400)).toEqual(failure);
  expect(ports).toHaveLength(1);
});

it("bounds the retry if the replacement port also disconnects during rendering", async () => {
  const { renderer, ports, reads } = client(true);
  await renderer.opened;
  ports[0].postMessage.mockImplementationOnce(() => { throw new Error("port disconnected"); });
  expect(await renderer.render(1, 400)).toEqual({ ok: false, failure: "unavailable" });
  expect(ports).toHaveLength(2);
  expect(reads).toHaveBeenCalledTimes(2);
  renderer.close();
});

it("aborts a pending re-encode without opening a replacement port after unmount", async () => {
  const { renderer, ports } = client();
  await renderer.opened;
  ports[0].onDisconnect.fire();
  const abort = vi.fn();
  vi.stubGlobal("FileReader", class {
    onabort!: () => void;
    readAsDataURL() { renderer.close(); }
    abort() { abort(); this.onabort(); }
  });
  expect(await renderer.render(2, 800)).toEqual({ ok: false, failure: "unavailable" });
  expect(abort).toHaveBeenCalledOnce();
  expect(ports).toHaveLength(1);
});

it("replaces an orphaned offscreen renderer once before simultaneous opens and cleans up after the last close", async () => {
  const onConnect = event<ReturnType<typeof mockPort>>();
  const lifecycle: string[] = [];
  let exists = true;
  vi.stubGlobal("chrome", {
    runtime: {
      id: "deck", onConnect, getURL: (uri: string) => uri,
      ContextType: { OFFSCREEN_DOCUMENT: "OFFSCREEN_DOCUMENT" },
      getContexts: async () => exists ? [{}] : [],
      sendMessage: async ({ command }: { command: PdfCommand | { action: "close" } }) => {
        lifecycle.push(command.action);
        return { ok: true, pages: 3 };
      },
    },
    offscreen: {
      Reason: { WORKERS: "WORKERS" },
      createDocument: async () => { lifecycle.push("create"); exists = true; },
      closeDocument: async () => { lifecycle.push("destroy"); exists = false; },
    },
  });
  const { registerPdfPreviewPorts } = await import("./background");
  registerPdfPreviewPorts();
  const ports = [mockPort(), mockPort()];
  for (const port of ports) {
    onConnect.fire(port);
    port.onMessage.fire({ seq: 1, command: { action: "open", data: btoa("%PDF-test") } });
  }
  await vi.waitFor(() => expect(lifecycle).toEqual(["destroy", "create", "open", "open"]));
  ports[0].onDisconnect.fire();
  await vi.waitFor(() => expect(lifecycle.at(-1)).toBe("close"));
  expect(exists).toBe(true);
  ports[1].onDisconnect.fire();
  await vi.waitFor(() => expect(lifecycle.slice(-3)).toEqual(["close", "close", "destroy"]));
});
