export const RELEASE_NOTICE_STORAGE_KEY = "mattermostDeck.releaseNotice.v1";
export const FEATURE_UPDATE_ORIGIN_KEY = "mattermostDeck.featureUpdateOrigin.v1";
export const POST_DISPLAY_DEFAULT_STORAGE_KEY = "mattermostDeck.postDisplayDefault.v1";
const DISMISSAL_PREFIX = "mattermostDeck.featureUpdateDismissed.v1:";

export interface FeatureUpdateNotice {
  id: string;
  introducedIn: string;
  legacyDismissalKey?: string;
}

export const POST_STYLE_FEATURE_NOTICE = {
  id: "mattermost-post-style",
  introducedIn: "1.5.0",
  legacyDismissalKey: "mattermostDeck.postStyleNoticeSeen.v1",
} as const satisfies FeatureUpdateNotice;

export const AUTO_WIDTH_FEATURE_NOTICE = {
  id: "auto-pane-width",
  introducedIn: "1.6.2",
} as const satisfies FeatureUpdateNotice;

// New releases register their notices here. For the same version, the first
// entry wins; otherwise the most recently introduced eligible notice wins.
export const FEATURE_UPDATE_NOTICES = [POST_STYLE_FEATURE_NOTICE, AUTO_WIDTH_FEATURE_NOTICE] as const satisfies readonly FeatureUpdateNotice[];

function parseVersion(value: unknown): number[] | null {
  if (typeof value !== "string" || !/^\d+(?:\.\d+){0,3}$/.test(value)) return null;
  const parts = value.split(".").map(Number);
  return parts.every(n => Number.isInteger(n) && n >= 0 && n <= 65535) ? parts : null;
}

function compare(a: readonly number[], b: readonly number[]): number {
  for (let index = 0; index < 4; index++) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

function forwardUpdateOrigin(record: unknown, current: readonly number[]): string | undefined {
  if (!record || typeof record !== "object") return;
  const { version, previousVersion } = record as Record<string, unknown>;
  const from = parseVersion(previousVersion);
  const to = parseVersion(version);
  // Ignore unverified, same-version and downgrade records. Old release notes
  // may still be valid when the worker is handling a new update.
  if (from && to && compare(from, to) < 0 && compare(to, current) <= 0) return previousVersion as string;
}

/** Save the first known update source before the latest release-notes record is replaced. */
export function featureUpdateOrigin(
  currentVersion: string,
  storedOrigin: unknown,
  ...releaseRecords: unknown[]
): string | undefined {
  const current = parseVersion(currentVersion);
  if (!current) return;
  if (typeof storedOrigin === "string" && parseVersion(storedOrigin)) return storedOrigin;
  for (const record of releaseRecords) {
    const origin = forwardUpdateOrigin(record, current);
    if (origin !== undefined) return origin;
  }
}

/**
 * The original 1.5.0 store build did not save an install version, but only
 * fresh installs wrote this default marker. It proves a floor of 1.5.0
 * regardless of the selected display style or a subsequent downgrade.
 */
export function resolveFeatureUpdateOrigin(
  currentVersion: string,
  values: Record<string, unknown>,
  nextRelease?: unknown,
): string | undefined {
  const origin = featureUpdateOrigin(currentVersion, values[FEATURE_UPDATE_ORIGIN_KEY], values[RELEASE_NOTICE_STORAGE_KEY], nextRelease);
  const version = parseVersion(origin);
  const legacyFloor = POST_STYLE_FEATURE_NOTICE.introducedIn;
  if (parseVersion(currentVersion) && values[POST_DISPLAY_DEFAULT_STORAGE_KEY] === "mattermost" &&
      (!version || compare(version, parseVersion(legacyFloor)!) < 0)) return legacyFloor;
  return origin;
}

export const featureNoticeDismissalKey = (id: string) => DISMISSAL_PREFIX + id;

export function getFeatureNoticeStorageKeys(notices: readonly FeatureUpdateNotice[]): string[] {
  return [FEATURE_UPDATE_ORIGIN_KEY, RELEASE_NOTICE_STORAGE_KEY, POST_DISPLAY_DEFAULT_STORAGE_KEY, ...notices.flatMap(notice =>
    [featureNoticeDismissalKey(notice.id), ...(notice.legacyDismissalKey ? [notice.legacyDismissalKey] : [])])];
}

export function featureNoticeDismissalWrites(notice: FeatureUpdateNotice): Record<string, unknown> {
  return {
    [featureNoticeDismissalKey(notice.id)]: true,
    ...(notice.legacyDismissalKey ? { [notice.legacyDismissalKey]: notice.introducedIn } : {}),
  };
}

export function pickFeatureUpdateNotice<T extends FeatureUpdateNotice>(
  currentVersion: string,
  values: Record<string, unknown>,
  notices: readonly T[],
  isRelevant: (notice: T) => boolean = () => true,
): T | undefined {
  const current = parseVersion(currentVersion);
  const origin = parseVersion(resolveFeatureUpdateOrigin(currentVersion, values));
  if (!current || !origin) return;
  let selected: T | undefined;
  let selectedVersion: number[] | undefined;
  for (const notice of notices) {
    const introduced = parseVersion(notice.introducedIn);
    if (!introduced || compare(origin, introduced) >= 0 || compare(introduced, current) > 0 ||
        values[featureNoticeDismissalKey(notice.id)] === true ||
        (notice.legacyDismissalKey && values[notice.legacyDismissalKey] === notice.introducedIn) ||
        !isRelevant(notice)) continue;
    if (!selectedVersion || compare(introduced, selectedVersion) > 0) {
      selected = notice;
      selectedVersion = introduced;
    }
  }
  return selected;
}
