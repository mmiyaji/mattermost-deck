import { describe, expect, it } from "vitest";
import {
  AUTO_WIDTH_FEATURE_NOTICE, FEATURE_UPDATE_NOTICES, FEATURE_UPDATE_ORIGIN_KEY, POST_DISPLAY_DEFAULT_STORAGE_KEY, POST_STYLE_FEATURE_NOTICE, RELEASE_NOTICE_STORAGE_KEY,
  featureNoticeDismissalKey, featureNoticeDismissalWrites, featureUpdateOrigin, pickFeatureUpdateNotice,
} from "./featureUpdateNotices";

const update = (previousVersion: unknown, version: unknown, seen = false) => ({ previousVersion, version, seen });
const values = (previous: unknown, target: unknown, extra: Record<string, unknown> = {}) => ({
  [RELEASE_NOTICE_STORAGE_KEY]: update(previous, target, true), ...extra,
});
const choose = (current: string, storage: Record<string, unknown>) =>
  pickFeatureUpdateNotice(current, storage, FEATURE_UPDATE_NOTICES);

describe("feature update notices", () => {
  it.each([
    ["1.4.3", "1.5.0"],
    ["1.4.4", "1.5.0"],
    ["1.4.3", "1.5.2"],
    ["1.4.4", "1.5.2"],
    ["1.4.4.3", "1.6.1"],
  ])("offers the notice when updating from %s to %s, independent of release notes", (from, to) => {
    expect(choose(to, values(from, to))).toEqual(POST_STYLE_FEATURE_NOTICE);
  });

  it("captures a prior valid upgrade before release notes are overwritten, then keeps it", () => {
    const origin = featureUpdateOrigin("1.5.1", undefined, update("1.4.4", "1.5.0"), update("1.5.0", "1.5.1"));
    expect(origin).toBe("1.4.4");
    const later = featureUpdateOrigin("1.6.0", origin, update("1.5.1", "1.6.0"));
    expect(choose("1.6.0", values("1.5.1", "1.6.0", { [FEATURE_UPDATE_ORIGIN_KEY]: later }))).toEqual(POST_STYLE_FEATURE_NOTICE);
  });

  it("never runs for a fresh install or when the first update source already included the feature", () => {
    expect(choose("1.5.0", {})).toBeUndefined();
    expect(choose("1.5.1", values("1.5.0", "1.5.1"))).toBeUndefined();
    expect(choose("2.0.0", values(null, "2.0.0"))).toBeUndefined();
  });

  it("does not replay the 1.5.0 announcement for a legacy fresh install after a rollback", () => {
    const history = values("1.4.4", "1.5.1", {
      [FEATURE_UPDATE_ORIGIN_KEY]: "1.4.4",
      [POST_DISPLAY_DEFAULT_STORAGE_KEY]: "mattermost",
    });
    expect(choose("1.5.1", history)).toBeUndefined();
    const next = { id: "next", introducedIn: "1.5.1" };
    expect(pickFeatureUpdateNotice("1.5.1", history, [...FEATURE_UPDATE_NOTICES, next])).toBe(next);
  });

  it("keeps a known later fresh-install version across a downgrade and re-upgrade", () => {
    const next = { id: "next", introducedIn: "1.5.1" };
    const recovered = values("1.4.4", "1.5.1", { [FEATURE_UPDATE_ORIGIN_KEY]: "1.5.1" });
    expect(pickFeatureUpdateNotice("1.5.1", recovered, [...FEATURE_UPDATE_NOTICES, next])).toBeUndefined();
  });

  it("rejects malformed, future, same-version and rollback records", () => {
    for (const data of [values("invalid", "1.5.1"), values("1.4.4", "2.0.0"), values("1.5.1", "1.5.1"), values("2.0.0", "1.5.1")]) {
      expect(choose("1.5.1", data)).toBeUndefined();
    }
    expect(choose("1.4.4", { [FEATURE_UPDATE_ORIGIN_KEY]: "1.3.2" })).toBeUndefined();
  });

  it("respects both the legacy dismissal and stable per-feature dismissal at later versions", () => {
    expect(choose("1.6.0", values("1.4.4", "1.6.0", {
      [POST_STYLE_FEATURE_NOTICE.legacyDismissalKey]: "1.5.0",
    }))).toBeUndefined();
    expect(choose("1.6.0", values("1.4.4", "1.6.0", {
      [featureNoticeDismissalKey(POST_STYLE_FEATURE_NOTICE.id)]: true,
    }))).toBeUndefined();
    expect(choose("1.4.4", featureNoticeDismissalWrites(POST_STYLE_FEATURE_NOTICE))).toBeUndefined();
  });

  it("offers auto width from the next update without falling through the release gate", () => {
    const preRelease = values("1.6.0", "1.6.1");
    const upgrade = values("1.6.1", "1.6.2");
    expect(choose("1.6.1", preRelease)).toBeUndefined();
    expect(choose("1.6.2", upgrade)).toEqual(AUTO_WIDTH_FEATURE_NOTICE);
    expect(choose("1.6.2", { [FEATURE_UPDATE_ORIGIN_KEY]: "1.6.2" })).toBeUndefined();
    expect(choose("1.7.0", { [FEATURE_UPDATE_ORIGIN_KEY]: "1.6.2" })).toBeUndefined();
    expect(choose("1.7.0", { ...upgrade, ...featureNoticeDismissalWrites(AUTO_WIDTH_FEATURE_NOTICE) })).toBeUndefined();
  });

  it("can defer the auto-width notice without consuming it or preventing an older eligible notice", () => {
    const upgrade = values("1.4.4", "1.6.2");
    expect(pickFeatureUpdateNotice("1.6.2", upgrade, FEATURE_UPDATE_NOTICES,
      notice => notice.id !== AUTO_WIDTH_FEATURE_NOTICE.id)).toEqual(POST_STYLE_FEATURE_NOTICE);
    expect(choose("1.6.2", upgrade)).toEqual(AUTO_WIDTH_FEATURE_NOTICE);
  });

  it("shows only the newest relevant eligible notice, then the next when dismissed", () => {
    const newer = { id: "newer", introducedIn: "1.10.0" };
    const medium = { id: "medium", introducedIn: "1.9.0" };
    const future = { id: "future", introducedIn: "2.0.0" };
    const sameDate = { id: "same-date", introducedIn: "1.10.0" };
    const catalog = [medium, future, POST_STYLE_FEATURE_NOTICE, newer, sameDate] as const;
    const upgrade = values("1.4.3", "1.10.1");
    expect(pickFeatureUpdateNotice("1.10.1", upgrade, catalog)).toBe(newer);
    expect(pickFeatureUpdateNotice("1.10.1", upgrade, catalog, notice => notice.id !== "newer" && notice.id !== "same-date")).toBe(medium);
    expect(pickFeatureUpdateNotice("1.10.1", {
      ...upgrade, ...featureNoticeDismissalWrites(newer), ...featureNoticeDismissalWrites(sameDate),
    }, catalog)).toBe(medium);
    expect(pickFeatureUpdateNotice("1.10.1", values("1.9.0", "1.10.1"), catalog)).toBe(newer);
  });
});
