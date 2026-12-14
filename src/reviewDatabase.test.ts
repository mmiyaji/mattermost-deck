import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { chromium, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { build } from "esbuild";

const prefix = "mattermostDeck.mentionReview.v1:https%3A%2F%2Fchat.example:user:";
const otherPrefix = "mattermostDeck.mentionReview.v1:https%3A%2F%2Fchat.example:other-user:";
type TestRuntime = typeof globalThis & { reviewDatabase: typeof import("./reviewDatabase"); failAdds: boolean };

describe("review database migration transactions", () => {
  let browser: Browser;
  let context: BrowserContext;
  let page: Page;
  let bundle: string;
  beforeAll(async () => {
    const result = await build({ entryPoints: ["src/reviewDatabase.ts"], bundle: true, write: false, format: "iife", globalName: "reviewDatabase", platform: "browser" });
    bundle = result.outputFiles[0]!.text;
    browser = await chromium.launch({ headless: true });
  }, 30_000);
  afterAll(async () => { await browser?.close(); });
  beforeEach(async () => {
    context = await browser.newContext();
    page = await context.newPage();
    await page.route("https://review.test/**", route => route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Review database test</title>" }));
    await page.goto("https://review.test/");
    await page.addScriptTag({ content: bundle });
  });
  afterEach(async () => { await context?.close(); });

  const read = () => page.evaluate(prefix => (globalThis as TestRuntime).reviewDatabase.readReviewRecords(prefix), prefix);
  const migrated = () => page.evaluate(prefix => (globalThis as TestRuntime).reviewDatabase.isReviewMigrated(prefix), prefix);
  const cleanup = () => page.evaluate(prefix => (globalThis as TestRuntime).reviewDatabase.readReviewMigrationCleanup(prefix), prefix);
  const write = (sets: Record<string, unknown>, removes: string[] = [], scope = prefix) => page.evaluate(({ scope, sets, removes }) => (globalThis as TestRuntime).reviewDatabase.writeReviewRecords(scope, sets, removes), { scope, sets, removes });
  const tombstone = (ids: string[]) => page.evaluate(({ prefix, ids }) => (globalThis as TestRuntime).reviewDatabase.tombstoneReviewRecords(prefix, ids), { prefix, ids });
  const importLegacy = (legacy: Record<string, unknown>) => page.evaluate(({ prefix, legacy }) => (globalThis as TestRuntime).reviewDatabase.importLegacyReviewRecords(prefix, legacy), { prefix, legacy });

  it("atomically records fingerprints for only imported keys and preserves existing decisions", async () => {
    const existing = `${prefix}confirmed:existing`, pending = `${prefix}body:pending`, old = `${prefix}confirmed:old`;
    await write({ [existing]: 99 });
    await importLegacy({ [existing]: 42, [pending]: { id: "pending", message: "retain pending review" }, [old]: 0, unrelated: "keep out" });
    expect(await migrated()).toBe(true);
    expect(await read()).toEqual({ [existing]: 99, [pending]: { id: "pending", message: "retain pending review" }, [old]: 0 });
    const plan = await cleanup();
    expect(Object.keys(plan).sort()).toEqual([pending, old].sort());
    expect(Object.values(plan).every(value => /^[a-f0-9]{64}$/.test(value))).toBe(true);
    const expected = await page.evaluate(() => (globalThis as TestRuntime).reviewDatabase.fingerprintReviewValue({ id: "pending", message: "retain pending review" }));
    expect(plan[pending]).toBe(expected);
    await page.evaluate(prefix => (globalThis as TestRuntime).reviewDatabase.completeReviewMigrationCleanup(prefix), prefix);
    expect(await cleanup()).toEqual({});
    expect(await migrated()).toBe(true);
  });

  it("rolls back imported records and cleanup metadata together if import fails", async () => {
    await write({ [`${prefix}confirmed:existing`]: 55 });
    await page.evaluate(() => {
      const original = IDBObjectStore.prototype.add;
      (globalThis as TestRuntime).failAdds = true;
      IDBObjectStore.prototype.add = function (...args) {
        if (this.name === "records" && (globalThis as TestRuntime).failAdds) throw new Error("import disk failure");
        return original.apply(this, args);
      };
    });
    const legacy = { [`${prefix}body:pending`]: { id: "pending" }, [`${prefix}confirmed:another`]: 7 };
    await expect(importLegacy(legacy)).rejects.toThrow("import disk failure");
    expect(await migrated()).toBe(false);
    expect(await cleanup()).toEqual({});
    expect(await read()).toEqual({ [`${prefix}confirmed:existing`]: 55 });
    await page.evaluate(() => { (globalThis as TestRuntime).failAdds = false; });
    await importLegacy(legacy);
    expect(await migrated()).toBe(true);
    expect(Object.keys(await cleanup())).toHaveLength(2);
  });

  it("treats legacy boolean markers as completed and does not re-import downgraded writes", async () => {
    expect(await migrated()).toBe(false);
    await write({ [`${prefix}confirmed:existing`]: 99 });
    await page.evaluate(prefix => new Promise<void>((resolve, reject) => {
      const open = indexedDB.open("mattermostDeck.mentionReview", 1);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const transaction = db.transaction("metadata", "readwrite");
        transaction.objectStore("metadata").put(true, prefix);
        transaction.oncomplete = () => { db.close(); resolve(); };
        transaction.onabort = () => { db.close(); reject(transaction.error); };
      };
    }), prefix);
    expect(await migrated()).toBe(true);
    expect(await cleanup()).toEqual({});
    await importLegacy({ [`${prefix}confirmed:existing`]: 42, [`${prefix}body:downgraded`]: { id: "downgraded" } });
    expect(await read()).toEqual({ [`${prefix}confirmed:existing`]: 99 });
  });

  it("does not resurrect removed records when migration is repeated after restart", async () => {
    const key = `${prefix}confirmed:removed`;
    await importLegacy({ [key]: 42 });
    await write({}, [key]);
    await page.addScriptTag({ content: bundle });
    await importLegacy({ [key]: 42 });
    expect(await read()).toEqual({});
    expect(await migrated()).toBe(true);
  });

  it("blocks another tab’s delayed first capture after a delete and preserves independent confirmations", async () => {
    const peer = await context.newPage();
    await peer.route("https://review.test/**", route => route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Peer review tab</title>" }));
    await peer.goto("https://review.test/");
    await peer.addScriptTag({ content: bundle });
    const firstBody = prefix + "body:late", firstMembership = prefix + "post:*:late";
    const knownBody = prefix + "body:known", knownMembership = prefix + "post:team:known";
    const confirmation = prefix + "confirmed:known";
    const captured = { [firstBody]: { id: "late" }, [firstMembership]: true, [knownBody]: { id: "known" }, [knownMembership]: true };
    await write({ [knownMembership]: true, [knownBody]: { id: "known" }, [confirmation]: 55 });
    await expect(tombstone(["late", "known", "never-stored"])).resolves.toEqual({
      [prefix + "deleted:known"]: expect.any(Number), [knownMembership]: null, [knownBody]: null,
    });
    expect(await read()).not.toHaveProperty([prefix + "deleted:late"]);

    // The page prepared its capture before learning about deletion; use a
    // different connection to submit it after the deleting transaction commits.
    const delayed = await peer.evaluate(({ prefix, captured }) =>
      (globalThis as TestRuntime).reviewDatabase.writeReviewRecords(prefix, captured, []), { prefix, captured });
    expect(delayed.blockedKeys.sort()).toEqual(Object.keys(captured).sort());
    expect(delayed.changes).toEqual({ [prefix + "deleted:late"]: expect.any(Number) });
    expect(await read()).toEqual({ [confirmation]: 55, [prefix + "deleted:late"]: expect.any(Number), [prefix + "deleted:known"]: expect.any(Number) });
    expect(await tombstone(["known", "late"])).toEqual({});
    expect(await write(captured, [prefix + "body:missing"])).toEqual({ changes: {}, blockedKeys: expect.arrayContaining(Object.keys(captured)) });
  });

  it("expires unknown deletion guards but keeps known tombstones and scopes isolated", async () => {
    await page.evaluate(() => { Date.now = () => 1_000_000; });
    await tombstone(["unknown", "becomes-known"]);
    const knownBody = prefix + "body:becomes-known";
    expect((await write({ [knownBody]: { id: "becomes-known" } })).blockedKeys).toEqual([knownBody]);
    await page.evaluate(() => { Date.now = () => 1_000_000 + 6 * 60_000; });
    const unknownBody = prefix + "body:unknown";
    const afterExpiry = await write({ [unknownBody]: { id: "unknown" }, [knownBody]: { id: "becomes-known" } });
    expect(afterExpiry).toEqual({ changes: { [unknownBody]: { id: "unknown" } }, blockedKeys: [knownBody] });

    const otherBody = otherPrefix + "body:becomes-known";
    expect(await write({ [otherBody]: { id: "becomes-known" } }, [], otherPrefix))
      .toEqual({ changes: { [otherBody]: { id: "becomes-known" } }, blockedKeys: [] });
  });

  it("keeps at most the latest 512 uncaptured deletion IDs", async () => {
    for (let offset = 0; offset < 600; offset += 100) {
      await tombstone(Array.from({ length: 100 }, (_, index) => `id-${offset + index}`));
    }
    const evicted = prefix + "body:id-87", oldest = prefix + "body:id-88", latest = prefix + "body:id-599";
    expect(await read()).toEqual({});
    expect(await write({ [evicted]: { id: "id-87" }, [oldest]: { id: "id-88" }, [latest]: { id: "id-599" } }))
      .toEqual({ changes: { [evicted]: { id: "id-87" }, [prefix + "deleted:id-88"]: expect.any(Number), [prefix + "deleted:id-599"]: expect.any(Number) },
        blockedKeys: expect.arrayContaining([oldest, latest]) });
  });

  it("keeps account scopes separate without pruning old confirmations or pending bodies", async () => {
    const values = {
      [`${prefix}confirmed:old`]: 0,
      [`${prefix}body:old-pending`]: { id: "old-pending", create_at: 0, message: "must remain until review" },
    };
    await write(values);
    await write({ [`${otherPrefix}confirmed:other`]: 1 }, [], otherPrefix);
    expect(await read()).toEqual({
      [`${prefix}confirmed:old`]: 0,
      [`${prefix}body:old-pending`]: { id: "old-pending", create_at: 0, message: "must remain until review" },
    });
    await importLegacy({});
    await page.evaluate(prefix => (globalThis as TestRuntime).reviewDatabase.completeReviewMigrationCleanup(prefix), prefix);
    expect(await read()).toEqual({
      [`${prefix}confirmed:old`]: 0,
      [`${prefix}body:old-pending`]: { id: "old-pending", create_at: 0, message: "must remain until review" },
    });
    expect(await page.evaluate(prefix => (globalThis as TestRuntime).reviewDatabase.readReviewRecords(prefix), otherPrefix)).toEqual({ [`${otherPrefix}confirmed:other`]: 1 });
  });
});
