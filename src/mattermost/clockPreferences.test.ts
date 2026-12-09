import { describe, expect, it } from "vitest";
import { readMattermostHour12, readMattermostTimeZone } from "./clockPreferences";

const preference = { user_id: "viewer", category: "display_settings", name: "use_military_time" };

describe("Mattermost display clock preferences", () => {
  it("only opts in to 12 hours for the authenticated user's explicit setting", () => {
    expect(readMattermostHour12([{ ...preference, value: "false" }], "viewer")).toBe(true);
    for (const value of [[], null, {}, [null], [{ ...preference, value: "true" }], [{ ...preference, value: false }],
      [{ ...preference, value: "false", user_id: "other" }]]) {
      expect(readMattermostHour12(value, "viewer")).toBe(false);
    }
  });

  it("uses the selected automatic or manual timezone and ignores invalid zones", () => {
    const zones = { automaticTimezone: "Asia/Tokyo", manualTimezone: "Pacific/Honolulu" };
    expect(readMattermostTimeZone({ ...zones, useAutomaticTimezone: "true" })).toBe("Asia/Tokyo");
    expect(readMattermostTimeZone({ ...zones, useAutomaticTimezone: false })).toBe("Pacific/Honolulu");
    expect(readMattermostTimeZone({ ...zones, useAutomaticTimezone: "false", manualTimezone: "Not/AZone" })).toBeUndefined();
    expect(readMattermostTimeZone({ ...zones, useAutomaticTimezone: "true", automaticTimezone: "" })).toBeUndefined();
    expect(readMattermostTimeZone(undefined)).toBeUndefined();
  });
});
