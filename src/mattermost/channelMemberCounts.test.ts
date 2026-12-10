import { afterEach, describe, expect, it, vi } from "vitest";
import { createChannelMemberCountBatcher } from "./channelMemberCounts";

afterEach(() => vi.useRealTimers());

describe("channel member count batching", () => {
  it("deduplicates concurrent panes, keeps true zero, and treats omissions as unknown", async () => {
    vi.useFakeTimers();
    const read = vi.fn(async () => ({ a: 2, c: 0, d: -1 }));
    const batcher = createChannelMemberCountBatcher(read);
    const a = batcher.get("a");
    const requests = [batcher.get("b"), a, batcher.get("c"), batcher.get("d")];
    expect(batcher.get("a")).toBe(a);
    await vi.runAllTimersAsync();
    expect(await Promise.all(requests)).toEqual([null, 2, 0, null]);
    expect(read).toHaveBeenCalledExactlyOnceWith(["a", "b", "c", "d"]);
    expect(await batcher.get("b")).toBeNull();
    expect(await batcher.get("a")).toBe(2);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("uses bounded serial batches without splitting denied requests, and can retry deliberately", async () => {
    vi.useFakeTimers();
    const read = vi.fn(async (_ids: string[]) => { throw Error("denied"); });
    const batcher = createChannelMemberCountBatcher(read);
    const promises = Array.from({ length: 105 }, (_, i) => batcher.get(String(i)));
    await vi.runAllTimersAsync();
    expect(await Promise.all(promises)).toEqual(Array(105).fill(null));
    expect(read.mock.calls.map(([ids]) => (ids as string[]).length)).toEqual([50, 50, 5]);
    batcher.invalidate("0");
    const retry = batcher.get("0");
    await vi.runAllTimersAsync();
    expect(await retry).toBeNull();
    expect(read).toHaveBeenLastCalledWith(["0"]);
  });

  it("publishes one shared update to duplicate panes and clears stale counts on denial", async () => {
    vi.useFakeTimers();
    const read = vi.fn().mockResolvedValueOnce({ a: 8 }).mockRejectedValueOnce(Error("denied"));
    const batcher = createChannelMemberCountBatcher(read);
    const left = vi.fn();
    const right = vi.fn();
    batcher.subscribe("a", left);
    batcher.subscribe("a", right);
    const first = batcher.get("a");
    await vi.runAllTimersAsync();
    expect(await first).toBe(8);
    expect(batcher.snapshot("a")).toBe(8);
    expect(left).toHaveBeenCalledTimes(1);
    expect(right).toHaveBeenCalledTimes(1);
    batcher.invalidate("a");
    const second = batcher.get("a");
    await vi.runAllTimersAsync();
    expect(await second).toBeNull();
    expect(batcher.snapshot("a")).toBeNull();
    expect(left).toHaveBeenCalledTimes(3);
    expect(right).toHaveBeenCalledTimes(3);
  });

  it("does not republish old account counts after clear", async () => {
    vi.useFakeTimers();
    let finish: (response: unknown) => void = () => {};
    const read = vi.fn()
      .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
      .mockResolvedValueOnce({ a: 5 });
    const batcher = createChannelMemberCountBatcher(read);
    const old = batcher.get("a");
    await vi.advanceTimersByTimeAsync(80);
    batcher.clear();
    expect(await old).toBeNull();
    const current = batcher.get("a");
    await vi.runAllTimersAsync();
    expect(await current).toBe(5);
    finish({ a: 90 });
    await vi.advanceTimersByTimeAsync(100);
    expect(await batcher.get("a")).toBe(5);
    expect(read).toHaveBeenCalledTimes(2);
  });
});
