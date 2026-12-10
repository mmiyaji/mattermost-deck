import { describe, expect, it } from "vitest";
import { ApiRequestTimeoutError, MattermostApiError, MattermostTransportError } from "../mattermost/errors";
import { syncConnectionFailed } from "./ConnectionNotice";

describe("Deck connectivity notices", () => {
  it("reports unreachable transport, network timeouts, and transient server errors", () => {
    const failures = [new MattermostTransportError(new TypeError("network error")),
      new ApiRequestTimeoutError("network", 20_000),
      ...[408, 500, 503].map(status => new MattermostApiError("GET", "/api/v4/users/me", status))];
    for (const error of failures) expect(syncConnectionFailed(error), error.message).toBe(true);
  });

  it("does not call local queue pressure, authorization, or rate limiting a connection outage", () => {
    const failures = [new ApiRequestTimeoutError("queue", 30_000), new Error("cache read failed"),
      ...[401, 403, 404, 429].map(status => new MattermostApiError("GET", "/api/v4/users/me", status))];
    for (const error of failures) expect(syncConnectionFailed(error), error.message).toBe(false);
  });
});
