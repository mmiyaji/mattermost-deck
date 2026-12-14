// Call from the extension background so every tab uses the extension's origin.
const DATABASE_NAME = "mattermostDeck.mentionReview";
const DATABASE_VERSION = 1;
const RECORDS = "records";
const METADATA = "metadata";
let opening: Promise<IDBDatabase> | undefined;

function openDatabase(): Promise<IDBDatabase> {
  if (opening) return opening;
  const pending = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    let failed = false;
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(RECORDS)) database.createObjectStore(RECORDS);
      if (!database.objectStoreNames.contains(METADATA)) database.createObjectStore(METADATA);
    };
    request.onerror = () => {
      failed = true;
      reject(request.error ?? new Error("Could not open review database"));
    };
    request.onblocked = () => {
      failed = true;
      reject(new Error("Review database upgrade is blocked by another connection"));
    };
    request.onsuccess = () => {
      const database = request.result;
      // An open request cannot be cancelled after a blocked event. Close a
      // delayed success instead of leaking a connection from a rejected open.
      if (failed) { database.close(); return; }
      const invalidate = () => { if (opening === pending) opening = undefined; };
      database.onversionchange = () => { invalidate(); database.close(); };
      database.onclose = invalidate;
      resolve(database);
    };
  });
  opening = pending;
  void pending.catch(() => { if (opening === pending) opening = undefined; });
  return pending;
}

async function transact<T>(
  stores: string[],
  mode: IDBTransactionMode,
  operation: (transaction: IDBTransaction, fail: (error: unknown) => void) => () => T,
): Promise<T> {
  const database = await openDatabase();
  return new Promise<T>((resolve, reject) => {
    const transaction = database.transaction(stores, mode, mode === "readwrite" ? { durability: "strict" } : undefined);
    let failure: unknown;
    let result: () => T;
    transaction.oncomplete = () => resolve(result());
    transaction.onerror = event => {
      failure ??= (event.target as IDBRequest | null)?.error ?? transaction.error;
    };
    transaction.onabort = () => reject(failure ?? transaction.error ?? new Error("Review database transaction aborted"));
    const fail = (error: unknown) => {
      failure = error;
      transaction.abort();
    };
    try { result = operation(transaction, fail); }
    catch (error) { fail(error); }
  });
}

// The next lexicographic string excludes every other prefix without relying on
// a sentinel character (a stored key may itself contain \uffff).
function prefixRange(prefix: string): IDBKeyRange {
  for (let index = prefix.length - 1; index >= 0; index--) {
    const code = prefix.charCodeAt(index);
    if (code < 0xffff) {
      return IDBKeyRange.bound(prefix, prefix.slice(0, index) + String.fromCharCode(code + 1), false, true);
    }
  }
  return IDBKeyRange.lowerBound(prefix);
}

export async function readReviewRecords(prefix: string): Promise<Record<string, unknown>> {
  return transact([RECORDS], "readonly", transaction => {
    const values: Record<string, unknown> = Object.create(null);
    const request = transaction.objectStore(RECORDS).openCursor(prefixRange(prefix));
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      values[cursor.key as string] = cursor.value;
      cursor.continue();
    };
    return () => values;
  });
}

const PENDING_DELETE_TTL_MS = 5 * 60_000;
const PENDING_DELETE_CAP = 512;

// Sidecar metadata, separate from migrated state and never returned to tabs.
// A delete can arrive before another tab's first capture makes the post known.
function pendingDeleteKey(prefix: string): IDBValidKey {
  return ["pending-delete", prefix];
}

function livePendingDeletes(value: unknown, now: number): Map<string, number> {
  if (!Array.isArray(value)) return new Map();
  return new Map(value.slice(-PENDING_DELETE_CAP).filter(entry =>
    Array.isArray(entry) && typeof entry[0] === "string" &&
    typeof entry[1] === "number" && Number.isFinite(entry[1]) && entry[1] > now));
}

function savePendingDeletes(store: IDBObjectStore, prefix: string, pending: Map<string, number>): void {
  while (pending.size > PENDING_DELETE_CAP) pending.delete(pending.keys().next().value!);
  if (pending.size) store.put([...pending], pendingDeleteKey(prefix));
  else store.delete(pendingDeleteKey(prefix));
}

function capturedPostId(prefix: string, key: string): string | null {
  const relative = key.slice(prefix.length);
  if (relative.startsWith("body:")) return relative.slice("body:".length) || null;
  if (relative.startsWith("post:")) {
    const delimiter = relative.lastIndexOf(":");
    if (delimiter > "post".length) return relative.slice(delimiter + 1) || null;
  }
  return null;
}

/** Record a proved server deletion without loading review bodies. Keep the
 * user's independent confirmation decision. A post not yet seen in Review
 * gets only a short-lived guard, not an unbounded permanent marker. */
export async function tombstoneReviewRecords(prefix: string, ids: string[]): Promise<Record<string, unknown>> {
  const wanted = new Set(ids);
  if (!wanted.size) return {};
  return transact([RECORDS, METADATA], "readwrite", transaction => {
    const records = transaction.objectStore(RECORDS);
    const metadata = transaction.objectStore(METADATA);
    const pendingRequest = metadata.get(pendingDeleteKey(prefix));
    const memberships = new Map<string, string[]>();
    const changes: Record<string, unknown> = {};
    const scan = records.openKeyCursor(prefixRange(prefix + "post:"));
    scan.onsuccess = () => {
      const cursor = scan.result;
      if (cursor) {
        const key = cursor.primaryKey as string;
        const postId = capturedPostId(prefix, key);
        if (postId && wanted.has(postId)) {
          const keys = memberships.get(postId);
          if (keys) keys.push(key);
          else memberships.set(postId, [key]);
        }
        cursor.continue();
        return;
      }
      const now = Date.now();
      const pending = livePendingDeletes(pendingRequest.result, now);
      let dirty = Array.isArray(pendingRequest.result) && pending.size !== pendingRequest.result.length;
      let remaining = wanted.size;
      for (const id of wanted) {
        const marker = prefix + "deleted:" + id;
        const bodyKey = prefix + "body:" + id;
        const membershipsForId = memberships.get(id) ?? [];
        const body = records.getKey(bodyKey);
        const previous = records.getKey(marker);
        previous.onsuccess = () => {
          const known = previous.result !== undefined || body.result !== undefined || membershipsForId.length > 0;
          if (known) {
            if (previous.result === undefined) {
              records.put(now, marker);
              changes[marker] = now;
            }
            if (pending.delete(id)) dirty = true;
            const keys = body.result === undefined ? membershipsForId : [bodyKey, ...membershipsForId];
            for (const key of keys) {
              records.delete(key);
              changes[key] = null;
            }
          } else {
            // Refresh a repeated proven deletion and retain the newest IDs.
            pending.delete(id);
            pending.set(id, now + PENDING_DELETE_TTL_MS);
            dirty = true;
          }
          if (--remaining === 0 && dirty) savePendingDeletes(metadata, prefix, pending);
        };
      }
    };
    return () => changes;
  });
}

interface ReviewWriteResult {
  changes: Record<string, unknown>;
  blockedKeys: string[];
}

export async function writeReviewRecords(prefix: string, sets: Record<string, unknown>, removes: string[]): Promise<ReviewWriteResult> {
  const changes: Record<string, unknown> = {};
  const blockedKeys: string[] = [];
  const removing = new Set(removes);
  const entries = Object.entries(sets).filter(([key]) => !removing.has(key));
  if (!entries.length && !removing.size) return { changes, blockedKeys };
  const captures = new Map<string, Array<[string, unknown]>>();
  const otherSets: Array<[string, unknown]> = [];
  for (const entry of entries) {
    const id = capturedPostId(prefix, entry[0]);
    if (!id) otherSets.push(entry);
    else {
      const captured = captures.get(id);
      if (captured) captured.push(entry);
      else captures.set(id, [entry]);
    }
  }
  const stores = captures.size ? [RECORDS, METADATA] : [RECORDS];
  return transact(stores, "readwrite", transaction => {
    const records = transaction.objectStore(RECORDS);
    const put = ([key, value]: [string, unknown]) => {
      records.put(value, key);
      changes[key] = value;
    };
    for (const entry of otherSets) put(entry);
    for (const key of removing) {
      const existing = records.getKey(key);
      existing.onsuccess = () => {
        if (existing.result === undefined) return;
        records.delete(key);
        changes[key] = null;
      };
    }
    if (captures.size) {
      const metadata = transaction.objectStore(METADATA);
      const pendingRequest = metadata.get(pendingDeleteKey(prefix));
      pendingRequest.onsuccess = () => {
        const now = Date.now();
        const pending = livePendingDeletes(pendingRequest.result, now);
        let dirty = Array.isArray(pendingRequest.result) && pending.size !== pendingRequest.result.length;
        let remaining = captures.size;
        for (const [id, attempted] of captures) {
          const marker = prefix + "deleted:" + id;
          const previous = records.getKey(marker);
          previous.onsuccess = () => {
            const wasPending = pending.delete(id);
            if (wasPending) dirty = true;
            if (previous.result !== undefined || wasPending) {
              // A capture behind an earlier proof makes this a known Review
              // post. Promote the guard so it cannot reappear after its TTL.
              if (previous.result === undefined) put([marker, now]);
              for (const [key] of attempted) blockedKeys.push(key);
            } else {
              for (const entry of attempted) put(entry);
            }
            if (--remaining === 0 && dirty) savePendingDeletes(metadata, prefix, pending);
          };
        }
      };
    }
    return () => ({ changes, blockedKeys });
  });
}

interface ReviewMigrationMetadata {
  version: 1;
  migrated: true;
  // Keys and fingerprints only; pending/confirmed bodies live in RECORDS.
  cleanup: Record<string, string>;
}

function migrationMetadata(value: unknown): ReviewMigrationMetadata | null {
  // Older releases wrote a boolean after completing their import. They have
  // no proven cleanup plan, so later legacy writes must be left untouched.
  if (value === true) return { version: 1, migrated: true, cleanup: {} };
  if (!value || typeof value !== "object") return null;
  const state = value as Partial<ReviewMigrationMetadata>;
  return state.version === 1 && state.migrated === true && state.cleanup &&
    typeof state.cleanup === "object" && !Array.isArray(state.cleanup)
    ? state as ReviewMigrationMetadata : null;
}

export async function fingerprintReviewValue(value: unknown): Promise<string> {
  const serialized = JSON.stringify(value) ?? "undefined";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(serialized));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function isReviewMigrated(prefix: string): Promise<boolean> {
  return transact([METADATA], "readonly", transaction => {
    const request = transaction.objectStore(METADATA).get(prefix);
    return () => migrationMetadata(request.result) !== null;
  });
}

export async function readReviewMigrationCleanup(prefix: string): Promise<Record<string, string>> {
  return transact([METADATA], "readonly", transaction => {
    const request = transaction.objectStore(METADATA).get(prefix);
    return () => Object.fromEntries(Object.entries(migrationMetadata(request.result)?.cleanup ?? {})
      .filter(([key, fingerprint]) => key.startsWith(prefix) && typeof fingerprint === "string"));
  });
}

export async function completeReviewMigrationCleanup(prefix: string): Promise<void> {
  return transact([METADATA], "readwrite", transaction => {
    const metadata = transaction.objectStore(METADATA);
    const request = metadata.get(prefix);
    request.onsuccess = () => {
      const state = migrationMetadata(request.result);
      if (state && Object.keys(state.cleanup).length) metadata.put({ ...state, cleanup: {} }, prefix);
    };
    return () => undefined;
  });
}

export async function importLegacyReviewRecords(prefix: string, legacy: Record<string, unknown>): Promise<void> {
  // Hash before opening a transaction: awaiting WebCrypto inside an IndexedDB
  // transaction would let it become inactive before the imports are enqueued.
  const entries = await Promise.all(Object.entries(legacy).filter(([key]) => key.startsWith(prefix))
    .map(async ([key, value]) => ({ key, value, fingerprint: await fingerprintReviewValue(value) })));
  return transact([RECORDS, METADATA], "readwrite", (transaction, fail) => {
    const records = transaction.objectStore(RECORDS);
    const metadata = transaction.objectStore(METADATA);
    const migrated = metadata.get(prefix);
    migrated.onsuccess = () => {
      // Repeated migration must not resurrect keys removed after migration.
      if (migrationMetadata(migrated.result)) return;
      const cleanup: Record<string, string> = Object.create(null);
      let remaining = entries.length;
      const finish = () => metadata.put({ version: 1, migrated: true, cleanup } satisfies ReviewMigrationMetadata, prefix);
      if (!remaining) { finish(); return; }
      for (const entry of entries) {
        const existing = records.getKey(entry.key);
        existing.onsuccess = () => {
          try {
            // Existing decisions remain authoritative. A skipped legacy key
            // was not imported, so it is deliberately absent from cleanup.
            if (existing.result === undefined) {
              records.add(entry.value, entry.key);
              cleanup[entry.key] = entry.fingerprint;
            }
            if (--remaining === 0) finish();
          } catch (error) { fail(error); }
        };
      }
    };
    return () => undefined;
  });
}
