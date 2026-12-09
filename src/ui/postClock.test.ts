import { describe, expect, it } from "vitest";
import { createPostClock } from "./postClock";

describe("Deck post clock", () => {
  it("formats midnight as 00:00 or 12:00 AM without changing the calendar day", () => {
    const stamp = Date.parse("2026-12-09T15:00:00Z");
    const h24 = createPostClock("en-US", false, "Asia/Tokyo");
    const h12 = createPostClock("en-US", true, "Asia/Tokyo");
    expect(h24.time(stamp)).toBe("00:00");
    expect(h12.time(stamp)).toBe("12:00 AM");
    expect(h12.dayKey(stamp)).toBe(h24.dayKey(stamp));
    expect(h24.relative(stamp, h24.dayKey(stamp - 1))).toMatch(/12\/10.*00:00/);
  });

  it("uses timezone rules rather than a fixed offset across daylight saving", () => {
    const ny = createPostClock("en-US", false, "America/New_York");
    expect(ny.time(Date.parse("2026-03-08T06:59:00Z"))).toBe("01:59");
    expect(ny.time(Date.parse("2026-03-08T07:00:00Z"))).toBe("03:00");
  });
});
