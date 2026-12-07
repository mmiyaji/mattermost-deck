import { describe, expect, it } from "vitest";
import { ApiRequestTimeoutError, isTransientMattermostFailure, MattermostApiError, MattermostTransportError } from "./errors";

describe("Mattermost transient failures", () => {
  it.each([408, 429, 500, 502, 503, 504])("allows retaining loaded data for temporary HTTP %i", status => {
    expect(isTransientMattermostFailure(new MattermostApiError("GET", "/posts", status))).toBe(true);
  });

  it.each([400, 401, 403, 404, 410])("does not treat HTTP %i as a temporary failure", status => {
    expect(isTransientMattermostFailure(new MattermostApiError("GET", "/posts", status))).toBe(false);
  });

  it("distinguishes network loss and timeouts from unexpected local errors", () => {
    expect(isTransientMattermostFailure(new MattermostTransportError(new TypeError("Failed to fetch")))).toBe(true);
    expect(isTransientMattermostFailure(new ApiRequestTimeoutError("network", 10_000))).toBe(true);
    expect(isTransientMattermostFailure(new TypeError("Unexpected state"))).toBe(false);
  });
});
