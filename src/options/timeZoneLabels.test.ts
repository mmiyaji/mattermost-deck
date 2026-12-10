import { describe, expect, it } from "vitest";
import { formatTimeZoneOptionLabel } from "./timeZoneLabels";

describe("time zone option labels", () => {
  const winter = new Date("2026-01-10T12:00:00Z");
  const summer = new Date("2026-07-10T12:00:00Z");
  it("displays zero, east/west offsets and non-hour increments", () => {
    expect(formatTimeZoneOptionLabel("UTC", winter)).toBe("(UTC+00:00) UTC");
    expect(formatTimeZoneOptionLabel("Asia/Tokyo", winter)).toBe("(UTC+09:00) Asia/Tokyo");
    expect(formatTimeZoneOptionLabel("Asia/Kathmandu", winter)).toBe("(UTC+05:45) Asia/Kathmandu");
    expect(formatTimeZoneOptionLabel("America/Los_Angeles", winter)).toBe("(UTC-08:00) America/Los Angeles");
  });
  it("uses the offset at the instant, not a fixed standard offset", () => {
    expect(formatTimeZoneOptionLabel("America/Los_Angeles", summer)).toBe("(UTC-07:00) America/Los Angeles");
    expect(formatTimeZoneOptionLabel("Europe/London", summer)).toBe("(UTC+01:00) Europe/London");
  });
  it("keeps the existing name if the offset cannot be read", () => {
    expect(formatTimeZoneOptionLabel("Unknown/Old_Zone", winter)).toBe("Unknown/Old Zone");
  });
});
