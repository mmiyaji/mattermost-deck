import { expect, it } from "vitest";
import { shouldOfferPostStyleNotice } from "./postStyleNotice";

it("shows the header tip after a real upgrade and independently of the release notes", () => {
  const release = { version: "1.5.0", previousVersion: "1.4.4", seen: true };
  expect(shouldOfferPostStyleNotice(release, null)).toBe(true);
  expect(shouldOfferPostStyleNotice(release, "1.4.4")).toBe(true);
  expect(shouldOfferPostStyleNotice(release, "1.5.0")).toBe(false);
  expect(shouldOfferPostStyleNotice(release, null, "1.6.0")).toBe(false);
});

it("ignores installs, re-installs, downgrades, and malformed records", () => {
  for (const previousVersion of [null, "1.5.0", "1.5.1", "2.0.0", "invalid"]) {
    expect(shouldOfferPostStyleNotice({ version: "1.5.0", previousVersion }, null)).toBe(false);
  }
  expect(shouldOfferPostStyleNotice(null, null)).toBe(false);
});
