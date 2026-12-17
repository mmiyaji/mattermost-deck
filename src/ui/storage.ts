import { normalisePaneTitle } from "./paneTitleValue";
import { normaliseMergedWatchChannels } from "./mergedWatchSelection";
import { normaliseAutoColumnWidth, normalisePreferredColumnWidth } from "./columnWidth";
import { createDefaultLayout, isDeckRow, normaliseAutoWidthGeneration, type DeckColumn } from "./layout";
import { DECK_LAYOUT_WRITE_MESSAGE, deckLayoutModeKey, type DeckLayoutChange, type DeckLayoutMode, type DeckLayoutWriteResult } from "../layoutStorageWriter";

interface LayoutPayload {
  columns: DeckColumn[];
}

const ENCRYPTION_PREFIX_V1 = "enc:v1:";
const ENCRYPTION_PREFIX_V2 = "enc:v2:";
const STORAGE_SALT = "mattermost-deck.local-storage.v1";
let cachedEncryptionKeyV1: Promise<CryptoKey> | null = null;
let cachedEncryptionKeyV2: Promise<CryptoKey> | null = null;
type StorageAreaName = "local" | "session";

export function isDeckColumn(value: unknown): value is DeckColumn {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as Partial<DeckColumn>;
  return (
    typeof candidate.id === "string" &&
    (candidate.type === "mentions" ||
      candidate.type === "channelWatch" ||
      candidate.type === "mergedWatch" ||
      candidate.type === "dmWatch" ||
      candidate.type === "keywordWatch" ||
      candidate.type === "search" ||
      candidate.type === "favorites" ||
      candidate.type === "saved" ||
      candidate.type === "diagnostics") &&
    (candidate.teamId === undefined || typeof candidate.teamId === "string") &&
    (candidate.channelId === undefined || typeof candidate.channelId === "string") &&
    (candidate.query === undefined || typeof candidate.query === "string") &&
    (candidate.unreadOnly === undefined || typeof candidate.unreadOnly === "boolean") &&
    (candidate.mentionReview === undefined || typeof candidate.mentionReview === "boolean")
  );
}

export function normaliseColumns(value: unknown): DeckColumn[] {
  const columns = normaliseColumnsOrNull(value);
  return columns ?? createDefaultLayout();
}

export function normaliseColumnsOrNull(value: unknown): DeckColumn[] | null {
  const layoutValue =
    Array.isArray(value)
      ? value
      : value && typeof value === "object" && Array.isArray((value as Partial<LayoutPayload>).columns)
        ? (value as Partial<LayoutPayload>).columns
        : null;

  if (!layoutValue) {
    return null;
  }

  const validColumns = layoutValue.filter(isDeckColumn);
  const fullHeightIndex = validColumns.findIndex(column => column.fullHeight === true);
  const columns = validColumns.map((column, index) => ({
    id: column.id,
    type: column.type,
    teamId: column.teamId,
    channelId: column.type === "mergedWatch" ? undefined : column.channelId,
    ...(column.type === "mergedWatch" && column.teamId ? { channelIds: normaliseMergedWatchChannels(column.channelIds) } : {}),
    ...(typeof column.teamLabel === "string" ? { teamLabel: column.teamLabel } : {}),
    ...(typeof column.channelLabel === "string" ? { channelLabel: column.channelLabel } : {}),
    query: column.query,
    ...(normalisePaneTitle(column.customTitle) ? { customTitle: normalisePaneTitle(column.customTitle) } : {}),
    unreadOnly: column.unreadOnly,
    ...(column.type === "mentions" && column.mentionReview ? { mentionReview: true } : {}),
    ...(isDeckRow(column.row) ? { row: column.row } : {}),
    ...(index === fullHeightIndex ? { fullHeight: true as const } : {}),
    ...(typeof column.width === "number" && Number.isFinite(column.width)
      ? { width: normalisePreferredColumnWidth(column.width) } : {}),
    ...(typeof column.autoWidthLock === "number" && Number.isFinite(column.autoWidthLock) && column.autoWidthLock > 0
      ? {
        autoWidthLock: normaliseAutoColumnWidth(column.autoWidthLock),
        ...(normaliseAutoWidthGeneration(column.autoWidthLockGeneration) ? { autoWidthLockGeneration: column.autoWidthLockGeneration } : {}),
      } : {}),
  }));

  return columns.length > 0 ? columns : null;
}

function readLocalStorage(storageKey: string): DeckColumn[] {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) {
      return createDefaultLayout();
    }

    const payload = JSON.parse(raw) as Partial<LayoutPayload> | DeckColumn[];
    return normaliseColumns(payload);
  } catch {
    return createDefaultLayout();
  }
}

function writeLocalStorage(storageKey: string, columns: DeckColumn[]): void {
  window.localStorage.setItem(storageKey, JSON.stringify({ columns } satisfies LayoutPayload));
}

function encodeBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

function decodeBase64(input: string): Uint8Array<ArrayBuffer> {
  const binary = atob(input);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0)) as Uint8Array<ArrayBuffer>;
}

function getStorageArea(area: StorageAreaName): chrome.storage.StorageArea | null {
  const storageArea = typeof chrome === "undefined" ? null :
    (area === "session" ? chrome.storage?.session : chrome.storage?.local) ?? null;
  if (!storageArea && area === "local" && typeof chrome !== "undefined" &&
      (chrome.runtime?.id || typeof chrome.runtime?.sendMessage === "function")) {
    throw new Error("Extension storage is unavailable");
  }
  return storageArea;
}

async function getRawStoredString(storageKey: string, area: StorageAreaName = "local"): Promise<string | null> {
  const storageArea = getStorageArea(area);
  if (!storageArea) {
    if (area === "session") {
      return null;
    }
    const raw = window.localStorage.getItem(storageKey);
    return raw && raw.length > 0 ? raw : null;
  }

  try {
    const payload = await storageArea.get(storageKey);
    const value = payload[storageKey];
    return typeof value === "string" && value.length > 0 ? value : null;
  } catch (error) {
    if (area === "session") {
      return null;
    }
    throw error;
  }
}

async function setRawStoredStrings(values: Record<string, string>, area: StorageAreaName = "local"): Promise<void> {
  const normalizedEntries = Object.entries(values).map(([storageKey, value]) => [storageKey, value.trim()] as const);
  const storageArea = getStorageArea(area);
  if (!storageArea) {
    if (area === "session") {
      throw new Error("Session storage is unavailable");
    }
    for (const [storageKey, normalized] of normalizedEntries) {
      if (normalized) {
        window.localStorage.setItem(storageKey, normalized);
      } else {
        window.localStorage.removeItem(storageKey);
      }
    }
    return;
  }

  const payload: Record<string, string> = {};
  const removeKeys: string[] = [];
  for (const [storageKey, normalized] of normalizedEntries) {
    if (normalized) {
      payload[storageKey] = normalized;
    } else {
      removeKeys.push(storageKey);
    }
  }

  if (Object.keys(payload).length > 0) {
    await storageArea.set(payload);
  }
  if (removeKeys.length > 0) {
    await storageArea.remove(removeKeys);
  }
}

async function setRawStoredString(storageKey: string, value: string, area: StorageAreaName = "local"): Promise<void> {
  await setRawStoredStrings({ [storageKey]: value }, area);
}

async function pbkdf2Key(passwordBytes: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.importKey("raw", passwordBytes, "PBKDF2", false, ["deriveKey"]);
  return await crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: new TextEncoder().encode(STORAGE_SALT), iterations: 100_000, hash: "SHA-256" },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** v1: Legacy derivation based on the extension ID or page origin. Used only to decrypt old values. */
async function deriveEncryptionKeyV1(): Promise<CryptoKey> {
  cachedEncryptionKeyV1 ??= pbkdf2Key(
    new TextEncoder().encode(chrome.runtime?.id ?? window.location.origin) as Uint8Array<ArrayBuffer>,
  );
  return await cachedEncryptionKeyV1;
}

/** v2: Current derivation based on a random seed persisted in chrome.storage.local. */
async function deriveEncryptionKeyV2(): Promise<CryptoKey> {
  if (!cachedEncryptionKeyV2) {
    cachedEncryptionKeyV2 = (async () => {
      const response = await chrome.runtime.sendMessage({ type: "mattermost-deck:get-encryption-seed" }) as {
        success?: unknown;
        seed?: unknown;
        error?: unknown;
      } | undefined;
      if (response?.success !== true || typeof response.seed !== "string" || response.seed.length === 0) {
        const reason = typeof response?.error === "string" && response.error
          ? response.error
          : "The extension could not initialize the encryption seed";
        throw new Error(reason);
      }
      return await pbkdf2Key(decodeBase64(response.seed));
    })();
  }

  const keyPromise = cachedEncryptionKeyV2;
  try {
    return await keyPromise;
  } catch (error) {
    if (cachedEncryptionKeyV2 === keyPromise) {
      cachedEncryptionKeyV2 = null;
    }
    throw error;
  }
}

async function encryptString(value: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveEncryptionKeyV2();
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(value));
  return `${ENCRYPTION_PREFIX_V2}${encodeBase64(iv)}:${encodeBase64(new Uint8Array(encrypted))}`;
}

async function decryptPayload(prefix: string, key: CryptoKey): Promise<string | null> {
  const [ivRaw, cipherRaw] = prefix.split(":");
  if (!ivRaw || !cipherRaw) {
    return null;
  }

  try {
    const decrypted = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: new Uint8Array(decodeBase64(ivRaw)) },
      key,
      new Uint8Array(decodeBase64(cipherRaw)),
    );
    return new TextDecoder().decode(decrypted);
  } catch {
    return null;
  }
}

async function decryptString(value: string): Promise<string | null> {
  if (value.startsWith(ENCRYPTION_PREFIX_V2)) {
    return await decryptPayload(value.slice(ENCRYPTION_PREFIX_V2.length), await deriveEncryptionKeyV2());
  }

  if (value.startsWith(ENCRYPTION_PREFIX_V1)) {
    return await decryptPayload(value.slice(ENCRYPTION_PREFIX_V1.length), await deriveEncryptionKeyV1());
  }

  return value;
}

export async function loadDeckLayout(storageKey: string): Promise<DeckColumn[]> {
  if (!getStorageArea("local")) {
    return readLocalStorage(storageKey);
  }

  const payload = await chrome.storage.local.get(storageKey);
  return normaliseColumnsOrNull(payload[storageKey]) ?? createDefaultLayout();
}

/** Read a coherent pane list and mode after a guarded edit conflict. */
export async function loadDeckLayoutSnapshot(storageKey: string): Promise<{ columns: DeckColumn[]; mode: DeckLayoutMode }> {
  const modeKey = deckLayoutModeKey(storageKey);
  const area = getStorageArea("local");
  if (!area) return { columns: readLocalStorage(storageKey),
    mode: await loadStoredJson<string>(modeKey, "row") === "twoRows" ? "twoRows" : "row" };
  const snapshot = await area.get([storageKey, modeKey]);
  return { columns: normaliseColumnsOrNull(snapshot[storageKey]) ?? createDefaultLayout(),
    mode: snapshot[modeKey] === "twoRows" ? "twoRows" : "row" };
}

export async function saveDeckLayout(storageKey: string, columns: DeckColumn[]): Promise<void> {
  if (canSendDeckLayout()) {
    await requestDeckLayoutWrite({ layoutKey: storageKey, operation: "replace", columns });
    return;
  }
  if (!getStorageArea("local")) {
    writeLocalStorage(storageKey, columns);
    return;
  }

  await chrome.storage.local.set({ [storageKey]: columns });
}

function canSendDeckLayout() {
  return typeof chrome !== "undefined" && typeof chrome.runtime?.sendMessage === "function";
}

async function requestDeckLayoutWrite(change: DeckLayoutChange): Promise<DeckLayoutWriteResult> {
  const reply = await chrome.runtime.sendMessage({ type: DECK_LAYOUT_WRITE_MESSAGE, ...change });
  if (reply?.success !== true ||
      !["saved", "exists", "restored", "changed"].includes(reply.outcome)) throw new Error("Deck layout could not be saved");
  return reply.outcome;
}

export async function initialiseStoredDeckLayout(storageKey: string, columns: DeckColumn[]): Promise<void> {
  if (canSendDeckLayout()) {
    await requestDeckLayoutWrite({ layoutKey: storageKey, operation: "initialise", columns });
    return;
  }
  const storage = getStorageArea("local");
  if (storage ? (await storage.get(storageKey))[storageKey] === undefined : !window.localStorage.getItem(storageKey)) {
    await saveDeckLayout(storageKey, columns);
  }
}

export async function saveDeckLayoutMode(storageKey: string, mode: DeckLayoutMode): Promise<void> {
  if (canSendDeckLayout()) {
    await requestDeckLayoutWrite({ layoutKey: storageKey, operation: "mode", mode });
    return;
  }
  await saveStoredJson(deckLayoutModeKey(storageKey), mode);
}

/** Extension paths use the worker lane; only standalone previews use local storage directly. */
export async function restoreUnchangedDeckLayout(storageKey: string, modeKey: string, mode: DeckLayoutMode,
  expected: DeckColumn[], previous: DeckColumn[], isCurrent: () => boolean): Promise<"restored" | "changed" | "cancelled"> {
  if (!isCurrent()) return "cancelled";
  if (canSendDeckLayout()) {
    const outcome = await requestDeckLayoutWrite({ layoutKey: storageKey, operation: "undo", mode, expected, columns: previous });
    if (outcome !== "restored" && outcome !== "changed") throw new Error("Unexpected Undo result");
    return outcome;
  }
  const area = getStorageArea("local");
  const snapshot = area ? await area.get([storageKey, modeKey]) : {
    [storageKey]: window.localStorage.getItem(storageKey), [modeKey]: window.localStorage.getItem(modeKey),
  };
  if (!isCurrent()) return "cancelled";
  const decode = (raw: unknown) => {
    try { return typeof raw === "string" ? JSON.parse(raw) : raw; } catch { return undefined; }
  };
  const latest = normaliseColumnsOrNull(area ? snapshot[storageKey] : decode(snapshot[storageKey]));
  const latestMode = (area ? snapshot[modeKey] : decode(snapshot[modeKey])) === "twoRows" ? "twoRows" : "row";
  if (!latest || latestMode !== mode || JSON.stringify(latest) !== JSON.stringify(normaliseColumns(expected))) return "changed";
  await saveDeckLayout(storageKey, previous);
  return "restored";
}

export async function loadStoredNumber(storageKey: string): Promise<number | null> {
  if (!getStorageArea("local")) {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) {
      return null;
    }

    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  }

  const payload = await chrome.storage.local.get(storageKey);
  const value = payload[storageKey];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export async function saveStoredNumber(storageKey: string, value: number): Promise<void> {
  if (!getStorageArea("local")) {
    window.localStorage.setItem(storageKey, String(value));
    return;
  }

  await chrome.storage.local.set({ [storageKey]: value });
}

export async function hasStoredValue(storageKey: string, area: StorageAreaName = "local"): Promise<boolean> {
  const storageArea = getStorageArea(area);
  if (!storageArea) {
    if (area === "session") {
      return false;
    }
    return window.localStorage.getItem(storageKey) !== null;
  }

  try {
    const payload = await storageArea.get(storageKey);
    return Object.prototype.hasOwnProperty.call(payload, storageKey);
  } catch (error) {
    if (area === "session") {
      return false;
    }
    throw error;
  }
}
export async function loadStoredString(storageKey: string, area: StorageAreaName = "local"): Promise<string | null> {
  return await getRawStoredString(storageKey, area);
}

export async function saveStoredString(storageKey: string, value: string, area: StorageAreaName = "local"): Promise<void> {
  await setRawStoredString(storageKey, value, area);
}

export async function saveStoredStrings(values: Record<string, string>, area: StorageAreaName = "local"): Promise<void> {
  await setRawStoredStrings(values, area);
}

export async function loadStoredEncryptedString(storageKey: string, area: StorageAreaName = "local"): Promise<string | null> {
  const raw = await getRawStoredString(storageKey, area);
  if (!raw) {
    return null;
  }

  return await decryptString(raw);
}

export async function encodeStoredEncryptedString(value: string): Promise<string> {
  const normalized = value.trim();
  return normalized ? await encryptString(normalized) : "";
}

export async function saveStoredEncryptedString(
  storageKey: string,
  value: string,
  area: StorageAreaName = "local",
): Promise<void> {
  const normalized = value.trim();
  if (!normalized) {
    await setRawStoredString(storageKey, "", area);
    return;
  }

  await setRawStoredString(storageKey, await encodeStoredEncryptedString(normalized), area);
}

export async function loadStoredJson<T>(storageKey: string, fallback: T): Promise<T> {
  if (!getStorageArea("local")) {
    try {
      const raw = window.localStorage.getItem(storageKey);
      return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
      return fallback;
    }
  }

  const payload = await chrome.storage.local.get(storageKey);
  const value = payload[storageKey];
  return value !== undefined ? (value as T) : fallback;
}

export async function saveStoredJson<T>(storageKey: string, value: T): Promise<void> {
  if (!getStorageArea("local")) {
    window.localStorage.setItem(storageKey, JSON.stringify(value));
    return;
  }

  await chrome.storage.local.set({ [storageKey]: value });
}
