import { describe, expect, it } from "vitest";
import { createPostPreviewMemory } from "./postPreviewMemory";

const sample = { message: "👩🏽‍💻 Long first line\nsecond line", editedAt: 0, signature: "320px|12px|続きを読む|ja" };

describe("post preview memory", () => {
  it("reuses only the same post, source, revision, and measurement context in a pane", () => {
    const memory = createPostPreviewMemory();
    memory.set("first", sample, 20);
    expect(memory.get("first", sample)).toBe(20);
    expect(memory.get("second", sample)).toBeUndefined();
    expect(memory.get("first", { ...sample, message: sample.message + "!" })).toBeUndefined();
    expect(memory.get("first", { ...sample, editedAt: 1 })).toBeUndefined();
    expect(memory.get("first", { ...sample, signature: "200px|12px|Read more|en" })).toBeUndefined();
    expect(createPostPreviewMemory().get("first", sample)).toBeUndefined();
    memory.set("first", sample, null);
    expect(memory.get("first", sample)).toBeNull();
  });

  it("evicts least-recently used posts and limits retained message text", () => {
    const memory = createPostPreviewMemory();
    for (let n = 0; n < 192; n++) memory.set(String(n), sample, n);
    expect(memory.get("0", sample)).toBe(0);
    memory.set("new", sample, 1);
    expect(memory.get("1", sample)).toBeUndefined();
    expect(memory.get("0", sample)).toBe(0);
    const long = { ...sample, message: "a".repeat(70_000) };
    memory.set("long1", long, 20);
    memory.set("long2", long, 20);
    expect(memory.get("long1", long)).toBeUndefined();
    expect(memory.get("long2", long)).toBe(20);
    const huge = { ...sample, message: "a".repeat(130_000) };
    memory.set("uncacheable", huge, 20);
    expect(memory.get("uncacheable", huge)).toBeUndefined();
  });
});
