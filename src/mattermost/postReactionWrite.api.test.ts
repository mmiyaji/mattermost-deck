import { afterEach, expect, it, vi } from "vitest";

const postId = "p".repeat(26);
const userId = "u".repeat(26);
const otherId = "x".repeat(26);
const base = "https://example.test/company/mattermost";
const post = { id: postId, channel_id: "c".repeat(26), user_id: otherId, create_at: 1000, message: "test" };
const fromOther = { post_id: postId, user_id: otherId, emoji_name: "+1" };
const fromMe = { ...fromOther, user_id: userId };
const ok = () => new Response(JSON.stringify({ status: "OK" }), { status: 200 });

async function loadApi() {
  vi.resetModules();
  vi.stubGlobal("document", { cookie: "MMCSRF=csrf%20value" });
  vi.stubGlobal("window", { location: { origin: "https://example.test" }, dispatchEvent: vi.fn() });
  vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => ok()));
  const api = await import("./api");
  api.configureMattermostBaseUrl(base);
  api.configureMattermostAccount(userId);
  api.configureApiPerformanceSettings({ apiMaxConcurrentRequests: 1, apiMinStartGapMs: 0 });
  return api;
}

afterEach(() => vi.unstubAllGlobals());

it("writes only the current user's existing emoji and sends the encoded delete on the configured base", async () => {
  const api = await loadApi();
  const notices = vi.fn();
  const unsub = api.subscribePostReactionWriteState(postId, userId, notices);
  await api.setExistingPostReaction(post, userId, "+1", true, [fromOther]);
  expect(fetch).toHaveBeenNthCalledWith(1, "/company/mattermost/api/v4/reactions", expect.objectContaining({
    method: "POST", body: JSON.stringify(fromMe), credentials: "include", redirect: "error",
    headers: expect.objectContaining({ "X-CSRF-Token": "csrf value" }),
  }));
  expect(api.getPostReactionWriteState(postId, userId)).toMatchObject({ status: "success", rows: [fromOther, fromMe] });
  await api.setExistingPostReaction(post, userId, "+1", false, [fromOther, fromMe, fromMe]);
  expect(fetch).toHaveBeenNthCalledWith(2, "/company/mattermost/api/v4/users/" + userId + "/posts/" + postId + "/reactions/%2B1",
    expect.objectContaining({ method: "DELETE", redirect: "error" }));
  expect(api.getPostReactionWriteState(postId, userId)).toMatchObject({ status: "success", rows: [fromOther] });
  expect(notices).toHaveBeenCalledTimes(4);
  unsub();
});

it("rejects another account, an unknown reaction, a no-op and another post without requests", async () => {
  const api = await loadApi();
  await expect(api.setExistingPostReaction(post, otherId, "+1", false, [fromOther])).rejects.toThrow("invalid_target");
  await expect(api.setExistingPostReaction(post, userId, "ship_it", true, [fromOther])).rejects.toThrow("existing_change");
  await expect(api.setExistingPostReaction(post, userId, "+1", true, [fromOther, fromMe])).rejects.toThrow("existing_change");
  await expect(api.setExistingPostReaction(post, userId, "a/other", true, [fromOther])).rejects.toThrow("invalid_target");
  await expect(api.setExistingPostReaction(post, userId, "+1", true, [{ ...fromOther, post_id: otherId }])).rejects.toThrow("existing_change");
  expect(fetch).not.toHaveBeenCalled();
});

it("prevents double writes, leaves counts unchanged on failure, and never retries a write", async () => {
  const api = await loadApi();
  let resolve!: (res: Response) => void;
  vi.mocked(fetch).mockImplementationOnce(() => new Promise<Response>(finish => { resolve = finish; }));
  const first = api.setExistingPostReaction(post, userId, "+1", true, [fromOther]);
  const completion = expect(first).rejects.toMatchObject({ status: 403 });
  await expect(api.setExistingPostReaction(post, userId, "+1", true, [fromOther])).rejects.toThrow("reaction_pending");
  expect(api.getPostReactionWriteState(postId, userId)).toMatchObject({ status: "pending", rows: [fromOther] });
  await vi.waitFor(() => expect(resolve).toBeTypeOf("function"));
  resolve(new Response(null, { status: 403 }));
  await completion;
  expect(api.getPostReactionWriteState(postId, userId)).toMatchObject({ status: "failed", rows: [fromOther] });
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("does not publish a late completion after switching account", async () => {
  const api = await loadApi();
  let resolve!: (res: Response) => void;
  vi.mocked(fetch).mockImplementationOnce(() => new Promise<Response>(finish => { resolve = finish; }));
  const first = api.setExistingPostReaction(post, userId, "+1", true, [fromOther]);
  const completion = expect(first).rejects.toThrow("mattermost_api_server_changed");
  await vi.waitFor(() => expect(resolve).toBeTypeOf("function"));
  api.configureMattermostAccount(otherId);
  resolve(ok());
  await completion;
  expect(api.getPostReactionWriteState(postId, userId)).toBeUndefined();
  expect(api.getPostReactionWriteState(postId, otherId)).toBeUndefined();
});

it("invalidates settled reaction rows and pending reads on same-account privacy invalidation", async () => {
  const api = await loadApi();
  const otherPost = "q".repeat(26);
  const original = api.getPostReactionWriteSnapshot(otherPost, userId);
  const notice = vi.fn();
  const stop = api.subscribePostReactionWriteState(otherPost, userId, notice);
  await api.setExistingPostReaction(post, userId, "+1", true, [fromOther]);
  let release!: (res: Response) => void;
  vi.mocked(fetch).mockImplementationOnce(() => new Promise<Response>(resolve => { release = resolve; }));
  const read = api.getPostReactions(otherPost);
  const outcome = expect(read).rejects.toThrow("mattermost_api_server_changed");
  await vi.waitFor(() => expect(release).toBeTypeOf("function"));
  api.invalidateBodyResponseCaches();
  expect(api.getPostReactionWriteState(postId, userId)).toBeUndefined();
  expect(api.getPostReactionWriteSnapshot(otherPost, userId)).not.toBe(original);
  expect(notice).toHaveBeenCalledTimes(1);
  release(new Response(JSON.stringify([fromOther])));
  await outcome;
  stop();
});

it("does not send a queued reaction write after same-account cache invalidation", async () => {
  const api = await loadApi();
  let release!: (res: Response) => void;
  vi.mocked(fetch).mockImplementationOnce(() => new Promise<Response>(resolve => { release = resolve; }));
  const activeRequest = api.fetchPostFileInfos(postId);
  await vi.waitFor(() => expect(release).toBeTypeOf("function"));
  const write = api.setExistingPostReaction(post, userId, "+1", true, [fromOther]);
  const outcome = expect(write).rejects.toThrow("mattermost_api_server_changed");
  api.invalidateBodyResponseCaches();
  release(new Response("[]"));
  await activeRequest;
  await outcome;
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(api.getPostReactionWriteState(postId, userId)).toBeUndefined();
});

it("does not restore rows when an already-sent write completes after privacy invalidation", async () => {
  const api = await loadApi();
  let release!: (res: Response) => void;
  vi.mocked(fetch).mockImplementationOnce(() => new Promise<Response>(resolve => { release = resolve; }));
  const write = api.setExistingPostReaction(post, userId, "+1", true, [fromOther]);
  const outcome = expect(write).rejects.toThrow("mattermost_api_server_changed");
  await vi.waitFor(() => expect(release).toBeTypeOf("function"));
  api.invalidateBodyResponseCaches();
  release(ok());
  await outcome;
  expect(api.getPostReactionWriteState(postId, userId)).toBeUndefined();
});
