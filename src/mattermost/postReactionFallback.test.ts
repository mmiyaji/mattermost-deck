import { afterEach, expect, it, vi } from "vitest";
import { createPostReactionFallbackBatcher } from "./postReactionFallback";

const id = (n: number) => "p" + String(n).padStart(25, "0");
const reaction = (postId: string) => ({ post_id: postId, user_id: "u".repeat(26), emoji_name: "heart" });
const payload = (ids: string[]) => Object.fromEntries(ids.map(postId => [postId, [reaction(postId)]]));
const noop = () => {};

afterEach(() => vi.useRealTimers());

it("coalesces 34 visible posts and duplicate panes into bounded reads, and reuses results on remount", async () => {
  vi.useFakeTimers();
  const sent: string[][] = [];
  const load = vi.fn(async (getIds: () => string[]) => {
    const ids = getIds();
    sent.push(ids);
    return payload(ids);
  });
  const store = createPostReactionFallbackBatcher(load);
  const ids = Array.from({ length: 34 }, (_, n) => id(n));
  const listeners = ids.map(postId => store.subscribe(postId, 1, noop));
  const otherPane = vi.fn();
  const closeOther = store.subscribe(ids[0], 1, otherPane);

  await vi.runAllTimersAsync();
  expect(sent.map(batch => batch.length)).toEqual([16, 16, 2]);
  expect(sent.flat()).toEqual(ids);
  expect(otherPane).toHaveBeenCalledTimes(1);
  expect(store.getSnapshot(ids[0], 1)).toEqual([reaction(ids[0])]);

  listeners.forEach(stop => stop());
  closeOther();
  ids.forEach(postId => store.subscribe(postId, 1, noop)());
  await vi.runAllTimersAsync();
  expect(load).toHaveBeenCalledTimes(3);

  store.subscribe(ids[0], 2, noop);
  expect(store.getSnapshot(ids[0], 2)).toBeUndefined();
  await vi.runAllTimersAsync();
  expect(sent.at(-1)).toEqual([ids[0]]);
});

it("does not queue malformed IDs or start a read when the pending views disappear", async () => {
  vi.useFakeTimers();
  const load = vi.fn(async () => ({}));
  const store = createPostReactionFallbackBatcher(load);
  store.subscribe("../untrusted", 1, noop);
  const stop = store.subscribe(id(1), 1, noop);
  stop();

  await vi.runAllTimersAsync();
  expect(load).not.toHaveBeenCalled();
});

it("only requests still-visible rows once the API scheduler grants a slot", async () => {
  vi.useFakeTimers();
  let send!: () => void;
  const sent: string[][] = [];
  const store = createPostReactionFallbackBatcher(getIds => new Promise(resolve => {
    send = () => {
      const ids = getIds();
      if (ids.length) sent.push(ids);
      resolve(payload(ids));
    };
  }));
  const stop = store.subscribe(id(1), 1, noop);
  store.subscribe(id(2), 1, noop);
  await vi.advanceTimersByTimeAsync(80);
  stop();
  send();
  await Promise.resolve();
  await Promise.resolve();
  expect(sent).toEqual([[id(2)]]);
  expect(store.getSnapshot(id(1), 1)).toBeUndefined();
  expect(store.getSnapshot(id(2), 1)).toEqual([reaction(id(2))]);
});

it("does not publish or cache an old response after disabling and enabling the same post", async () => {
  vi.useFakeTimers();
  const postId = id(1);
  let finish!: (rows: unknown) => void;
  const load = vi.fn()
    .mockImplementationOnce((getIds: () => string[]) => {
      expect(getIds()).toEqual([postId]);
      return new Promise(resolve => { finish = resolve; });
    })
    .mockImplementationOnce(async (getIds: () => string[]) => {
      expect(getIds()).toEqual([postId]);
      return { [postId]: [] };
    });
  const store = createPostReactionFallbackBatcher(load);
  const stale = vi.fn();
  const stop = store.subscribe(postId, 1, stale);
  await vi.advanceTimersByTimeAsync(80);
  stop();
  store.subscribe(postId, 1, noop);
  finish(payload([postId]));
  expect(store.getSnapshot(postId, 1)).toBeUndefined();
  await vi.runAllTimersAsync();

  expect(stale).not.toHaveBeenCalled();
  expect(load).toHaveBeenCalledTimes(2);
  expect(store.getSnapshot(postId, 1)).toEqual([]);
});

it("invalidates settled and pending data for a different server/account", async () => {
  vi.useFakeTimers();
  let finish!: (rows: unknown) => void;
  const load = vi.fn()
    .mockImplementationOnce(async (getIds: () => string[]) => payload(getIds()))
    .mockImplementationOnce((getIds: () => string[]) => {
      expect(getIds()).toEqual([id(2)]);
      return new Promise(resolve => { finish = resolve; });
    })
    .mockImplementationOnce(async (getIds: () => string[]) => ({ [getIds()[0]]: [] }));
  const store = createPostReactionFallbackBatcher(load);
  const old = vi.fn();
  const oldInFlight = vi.fn();
  store.subscribe(id(1), 1, old);
  await vi.runAllTimersAsync();
  store.subscribe(id(2), 1, oldInFlight);
  await vi.advanceTimersByTimeAsync(80);

  store.clear();
  expect(old).toHaveBeenCalledTimes(2);
  expect(oldInFlight).toHaveBeenCalledTimes(1);
  expect(store.getSnapshot(id(1), 1)).toBeUndefined();
  store.subscribe(id(2), 1, noop);
  finish(payload([id(2)]));
  await vi.runAllTimersAsync();
  expect(oldInFlight).toHaveBeenCalledTimes(1);
  expect(store.getSnapshot(id(2), 1)).toEqual([]);
});

it("keeps a confirmed empty list distinct from missing, wrong-post and failed data, with short backoff", async () => {
  vi.useFakeTimers();
  const load = vi.fn()
    .mockImplementationOnce(async (getIds: () => string[]) => {
      expect(getIds()).toEqual([id(1), id(2), id(3)]);
      return { [id(1)]: [], [id(3)]: [reaction(id(1))] };
    })
    .mockImplementationOnce(async (getIds: () => string[]) => {
      expect(getIds()).toEqual([id(2), id(3)]);
      throw new Error("Forbidden");
    })
    .mockImplementationOnce(async (getIds: () => string[]) => payload(getIds()));
  const store = createPostReactionFallbackBatcher(load);
  const mount = () => [1, 2, 3].map(n => store.subscribe(id(n), 1, noop));
  let stops = mount();
  await vi.runAllTimersAsync();
  expect(store.getSnapshot(id(1), 1)).toEqual([]);
  expect(store.getSnapshot(id(2), 1)).toBeUndefined();
  expect(store.getSnapshot(id(3), 1)).toBeUndefined();
  stops.forEach(stop => stop());

  stops = mount();
  await vi.runAllTimersAsync();
  expect(load).toHaveBeenCalledTimes(1);
  stops.forEach(stop => stop());

  await vi.advanceTimersByTimeAsync(10_001);
  stops = mount();
  await vi.runAllTimersAsync();
  expect(load).toHaveBeenCalledTimes(2);
  expect(store.getSnapshot(id(1), 1)).toEqual([]);
  expect(store.getSnapshot(id(2), 1)).toBeUndefined();
  stops.forEach(stop => stop());
  mount();
  await vi.runAllTimersAsync();
  expect(load).toHaveBeenCalledTimes(2);
});

it("refreshes still-mounted authorized rows after a same-account privacy clear", async () => {
  vi.useFakeTimers();
  let finish!: (payload: unknown) => void;
  const postId = id(1);
  const load = vi.fn()
    .mockImplementationOnce(async (getIds: () => string[]) => payload(getIds()))
    .mockImplementationOnce((getIds: () => string[]) => {
      expect(getIds()).toEqual([postId]);
      return new Promise(resolve => { finish = resolve; });
    })
    .mockImplementationOnce(async (getIds: () => string[]) => ({ [getIds()[0]]: [] }));
  const store = createPostReactionFallbackBatcher(load);
  const listener = vi.fn();
  const stop = store.subscribe(postId, 1, listener);
  await vi.runAllTimersAsync();
  expect(store.getSnapshot(postId, 1)).toEqual([reaction(postId)]);

  store.clear(true);
  expect(store.getSnapshot(postId, 1)).toBeUndefined();
  await vi.advanceTimersByTimeAsync(80);
  store.clear(true);
  finish(payload([postId]));
  await vi.runAllTimersAsync();
  expect(store.getSnapshot(postId, 1)).toEqual([]);
  expect(listener).toHaveBeenCalledTimes(4);

  stop();
  store.clear(true);
  await vi.runAllTimersAsync();
  expect(load).toHaveBeenCalledTimes(3);
  expect(listener).toHaveBeenCalledTimes(4);
});
