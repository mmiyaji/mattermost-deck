import { afterEach, expect, it, vi } from "vitest";

const postId = "p".repeat(26);
const userId = "u".repeat(26);
const baseUrl = "https://example.test/company/mattermost";
const bulkPath = "/company/mattermost/api/v4/posts/ids/reactions";
const response = (payload: unknown) => ({ ok: true, status: 200, json: async () => payload }) as Response;

async function loadApi() {
  vi.resetModules();
  vi.stubGlobal("document", { cookie: "MMCSRF=example" });
  vi.stubGlobal("window", {
    location: { origin: "https://example.test", pathname: "/company/mattermost/team/channels/town-square" },
    dispatchEvent: vi.fn(),
    setTimeout: (...args: Parameters<typeof setTimeout>) => globalThis.setTimeout(...args),
  });
  vi.stubGlobal("fetch", vi.fn());
  const api = await import("./api");
  api.configureMattermostBaseUrl(baseUrl);
  api.configureMattermostAccount(userId);
  api.configureApiPerformanceSettings({ apiMaxConcurrentRequests: 1, apiMinStartGapMs: 0 });
  return api;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("uses the base-prefixed read-only bulk POST and keeps the individual reaction read interactive", async () => {
  const api = await loadApi();
  vi.useFakeTimers();
  const rows = [{ post_id: postId, user_id: userId, emoji_name: "heart" }];
  vi.mocked(fetch).mockResolvedValueOnce(response({ [postId]: rows })).mockResolvedValueOnce(response([]));
  const listener = vi.fn();
  const stop = api.subscribeFallbackPostReactions(postId, 1, userId, listener);
  await vi.advanceTimersByTimeAsync(100);
  expect(fetch).toHaveBeenCalledExactlyOnceWith(bulkPath, expect.objectContaining({
    credentials: "include",
    headers: expect.objectContaining({ "X-CSRF-Token": "example" }),
    method: "POST",
    body: JSON.stringify([postId]),
  }));
  expect(listener).toHaveBeenCalledTimes(1);
  expect(api.getFallbackPostReactions(postId, 1, userId)).toEqual(rows);
  const details = api.getPostReactions(postId);
  await vi.advanceTimersByTimeAsync(100);
  expect(await details).toEqual([]);
  const [url, request] = vi.mocked(fetch).mock.calls.at(-1)!;
  expect(url).toBe("/company/mattermost/api/v4/posts/" + postId + "/reactions");
  expect(request?.method ?? "GET").toBe("GET");
  stop();
});

it("does not send a postponed fallback after all subscriptions have detached", async () => {
  const api = await loadApi();
  vi.useFakeTimers();
  let release!: (res: Response) => void;
  vi.mocked(fetch).mockImplementationOnce(() => new Promise<Response>(resolve => { release = resolve; }));
  const ongoing = api.fetchPostFileInfos(postId);
  await vi.advanceTimersByTimeAsync(5);
  const stop = api.subscribeFallbackPostReactions(postId, 1, userId, vi.fn());
  await vi.advanceTimersByTimeAsync(100);
  expect(fetch).toHaveBeenCalledTimes(1);
  stop();
  release(response([]));
  await vi.advanceTimersByTimeAsync(100);
  await ongoing;
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(api.getFallbackPostReactions(postId, 1, userId)).toBeUndefined();
  expect(api.getApiPerformanceSnapshot().totalFailedRequests).toBe(0);
});
