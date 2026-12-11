import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configureMattermostBaseUrl } from "../mattermost/api";
import { copyPostLink } from "./PostLinkMenu";

const origin = "https://example.test";
const basePath = "/company/mattermost";

beforeEach(() => {
  vi.stubGlobal("window", { location: { origin } });
  configureMattermostBaseUrl(origin + basePath);
});

afterEach(() => {
  configureMattermostBaseUrl(origin);
  vi.unstubAllGlobals();
});

describe("copyPostLink", () => {
  it("copies the exact reply URL on the post's team and preserves the server base path", async () => {
    const writeText = vi.fn(async (_text: string) => {});
    await expect(copyPostLink("reply-id", { writeText }, "the-team")).resolves.toEqual({ copied: true });
    expect(writeText).toHaveBeenCalledExactlyOnceWith(`${origin}${basePath}/the-team/pl/reply-id`);
  });

  it("uses the Mattermost redirect route when there is no verified team, including in DMs", async () => {
    const writeText = vi.fn(async (_text: string) => {});
    await expect(copyPostLink("dm-id", { writeText })).resolves.toEqual({ copied: true });
    expect(writeText).toHaveBeenCalledExactlyOnceWith(`${origin}${basePath}/_redirect/pl/dm-id`);
  });

  it("exposes a manual-copy URL when clipboard access is denied without claiming success", async () => {
    const writeText = vi.fn(async (_text: string) => { throw new DOMException("denied", "NotAllowedError"); });
    await expect(copyPostLink("reply-id", { writeText }, "the-team")).resolves.toEqual({
      copied: false,
      url: `${origin}${basePath}/the-team/pl/reply-id`,
    });
    expect(writeText).toHaveBeenCalledTimes(1);
  });

  it("supports manual copy on HTTP without a Clipboard API and encodes the post ID as a path segment", async () => {
    const lanOrigin = "http://lan.example.test:8065";
    vi.stubGlobal("window", { location: { origin: lanOrigin } });
    configureMattermostBaseUrl(lanOrigin + basePath);
    await expect(copyPostLink("reply/id?#", undefined)).resolves.toEqual({
      copied: false,
      url: `${lanOrigin}${basePath}/_redirect/pl/reply%2Fid%3F%23`,
    });
  });
});
