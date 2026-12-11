import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MattermostPost } from "./api.js";

vi.stubGlobal("document", { cookie: "" });
vi.stubGlobal("window", {
  dispatchEvent: vi.fn(),
  setTimeout: (...args: Parameters<typeof setTimeout>) => globalThis.setTimeout(...args),
  clearTimeout: (...args: Parameters<typeof clearTimeout>) => globalThis.clearTimeout(...args),
});
const { getPostSurroundingWindow } = await import("./api.js");

function post(id: string, create_at: number, overrides: Partial<MattermostPost> = {}): MattermostPost {
  return { id, create_at, channel_id: "actual-channel", user_id: "author", message: id, ...overrides };
}

const reply = post("selected-reply", 50, { root_id: "parent" });
const channel = { id: "actual-channel", name: "actual-channel", display_name: "Actual Channel", type: "O" };
const payload = (posts: MattermostPost[]) => ({ order: posts.map(p => p.id), posts: Object.fromEntries(posts.map(p => [p.id, p])) });
const ok = (json: unknown) => new Response(JSON.stringify(json), { status: 200, headers: { "Content-Type": "application/json" } });
const requestUrl = (url: RequestInfo | URL) => new URL(String(url), "https://example.invalid");

describe("getPostSurroundingWindow", () => {
  beforeEach(() => { vi.stubGlobal("fetch", vi.fn()); });

  it("loads only bounded channel timeline neighbors around the exact reply", async () => {
    const older = [post("far older", 9), post("closest older", 40), post("next older", 30), post("closest older", 40),
      post("another reply", 49, { root_id: "parent" }), post("other channel", 48, { channel_id: "other" }),
      post("deleted", 47, { delete_at: 51 }), post("equal timestamp", 50), reply];
    const newer = [post("far newer", 99), post("next newer", 70), post("closest newer", 60), post("wrong side", 49)];
    vi.mocked(fetch).mockImplementation(async url => {
      const parsed = requestUrl(url);
      if (parsed.pathname === "/api/v4/posts/selected-reply") return ok(reply);
      if (parsed.pathname === "/api/v4/channels/actual-channel") return ok(channel);
      if (parsed.pathname !== "/api/v4/channels/actual-channel/posts") throw new Error(`Unexpected request: ${parsed.pathname}`);
      return ok(payload(parsed.searchParams.has("before") ? older : newer));
    });
    const found = await getPostSurroundingWindow(channel.id, reply.id, new AbortController().signal);
    expect(found).toMatchObject({ anchor: reply, channelLabel: "Actual Channel" });
    expect(found.older.map(p => p.id)).toEqual(["next older", "closest older"]);
    expect(found.newer.map(p => p.id)).toEqual(["closest newer", "next newer"]);
    const calls = vi.mocked(fetch).mock.calls;
    expect(calls).toHaveLength(4);
    expect(requestUrl(calls[0][0]).pathname).toBe("/api/v4/posts/selected-reply");
    for (const direction of ["before", "after"]) {
      const slice = calls.find(([url]) => requestUrl(url).searchParams.has(direction));
      expect(slice).toBeDefined();
      expect(Object.fromEntries(requestUrl(slice![0]).searchParams)).toEqual({
        [direction]: reply.id, per_page: "2", collapsedThreads: "true", skipFetchThreads: "true",
      });
    }
    for (const [, init] of calls) {
      expect(init?.method ?? "GET").toBe("GET");
      expect(init).toEqual(expect.objectContaining({
        cache: "no-store", credentials: "include", signal: expect.any(AbortSignal),
      }));
    }
  });

  it("stops after validating an unavailable or wrong-channel anchor", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(ok({ ...reply, channel_id: "other" }))
      .mockResolvedValueOnce(ok({ ...reply, delete_at: 51 }));
    for (let i = 0; i < 2; i++) {
      await expect(getPostSurroundingWindow(channel.id, reply.id, new AbortController().signal)).rejects.toMatchObject({ status: 404 });
    }
    expect(vi.mocked(fetch).mock.calls.map(([url]) => requestUrl(url).pathname)).toEqual([
      "/api/v4/posts/selected-reply", "/api/v4/posts/selected-reply",
    ]);
  });

  it("reads a fresh authorized body when opened a second time and never shows internal DM names", async () => {
    let anchorReads = 0;
    vi.mocked(fetch).mockImplementation(async url => {
      const parsed = requestUrl(url);
      if (parsed.pathname === "/api/v4/posts/selected-reply") return ok({ ...reply, message: `revision ${++anchorReads}` });
      if (parsed.pathname === "/api/v4/channels/actual-channel") return ok({ ...channel, type: "D", display_name: "first__second" });
      return ok(payload([]));
    });
    const read = () => getPostSurroundingWindow(channel.id, reply.id, new AbortController().signal);
    expect((await read()).anchor.message).toBe("revision 1");
    const second = await read();
    expect(second.anchor.message).toBe("revision 2");
    expect(second.channelLabel).toBeUndefined();
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(8);
  });

  it("propagates cancellation to the in-progress fetch and does not queue neighbor requests", async () => {
    const controller = new AbortController();
    vi.mocked(fetch).mockImplementation((_url, init) => new Promise((_resolve, reject) => {
      const signal = init!.signal!;
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    }));
    const pending = getPostSurroundingWindow(channel.id, reply.id, controller.signal);
    const rejected = expect(pending).rejects.toMatchObject({ name: "AbortError" });
    await vi.waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1));
    controller.abort();
    await rejected;
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(fetch).mock.calls[0][1]?.signal?.aborted).toBe(true);
    await expect(getPostSurroundingWindow(channel.id, reply.id, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
  });
});
