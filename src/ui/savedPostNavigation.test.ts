import { beforeEach, describe, expect, it, vi } from "vitest";
import { getChannel, getTeamById } from "../mattermost/api";
import { MattermostApiError, MattermostTransportError } from "../mattermost/errors";
import { resolveSavedPostTeam } from "./savedPostNavigation";

vi.mock("../mattermost/api", () => ({ getChannel: vi.fn(), getTeamById: vi.fn() }));

const channel = { id: "channel-id", name: "channel", display_name: "Channel", type: "O", team_id: "owner-id" };
const owner = { id: "owner-id", name: "owner", display_name: "Owner" };
const current = { id: "current-id", name: "current", display_name: "Current" };
const lookupChannel = vi.mocked(getChannel);
const lookupTeam = vi.mocked(getTeamById);
const retryable = new MattermostApiError("GET", "/channels/channel-id", 503);
const signal = () => new AbortController().signal;

describe("resolveSavedPostTeam", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    lookupChannel.mockResolvedValue(channel);
    lookupTeam.mockResolvedValue(owner);
  });

  it("uses the verified channel's owner, not the currently open team", async () => {
    await expect(resolveSavedPostTeam(channel.id, [current, owner], current.name, signal())).resolves.toBe(owner.name);
    expect(lookupChannel).toHaveBeenCalledWith(channel.id, "interactive");
    expect(lookupTeam).not.toHaveBeenCalled();
  });

  it("reads the exact team's metadata if Deck has not discovered the team yet", async () => {
    await expect(resolveSavedPostTeam(channel.id, [current], current.name, signal())).resolves.toBe(owner.name);
    expect(lookupTeam).toHaveBeenCalledExactlyOnceWith(owner.id, "interactive");
  });

  it("retries a transient channel lookup once and navigates only with verified data", async () => {
    lookupChannel.mockRejectedValueOnce(new MattermostTransportError(new TypeError("Network changed")));
    await expect(resolveSavedPostTeam(channel.id, [owner], current.name, signal())).resolves.toBe(owner.name);
    expect(lookupChannel).toHaveBeenCalledTimes(2);
  });

  it("stops after two failures instead of using the current team's link", async () => {
    lookupChannel.mockRejectedValue(retryable);
    await expect(resolveSavedPostTeam(channel.id, [current], current.name, signal())).rejects.toBe(retryable);
    expect(lookupChannel).toHaveBeenCalledTimes(2);
    expect(lookupTeam).not.toHaveBeenCalled();
  });

  it.each([401, 403, 404])("does not retry or fall back on authorization or missing channel status %i", async status => {
    const failure = new MattermostApiError("GET", "/channels/channel-id", status);
    lookupChannel.mockRejectedValue(failure);
    await expect(resolveSavedPostTeam(channel.id, [current], current.name, signal())).rejects.toBe(failure);
    expect(lookupChannel).toHaveBeenCalledTimes(1);
  });

  it("retries the owner lookup on throttling and fails closed if the owner still cannot be read", async () => {
    const throttled = new MattermostApiError("GET", "/teams/owner-id", 429);
    const denied = new MattermostApiError("GET", "/teams/owner-id", 403);
    lookupTeam.mockRejectedValueOnce(throttled).mockRejectedValueOnce(denied);
    await expect(resolveSavedPostTeam(channel.id, [current], current.name, signal())).rejects.toBe(denied);
    expect(lookupTeam).toHaveBeenCalledTimes(2);
  });

  it.each(["D", "G"])("uses a team context only for a confirmed %s channel with no owner", async type => {
    lookupChannel.mockResolvedValue({ ...channel, type, team_id: "" });
    await expect(resolveSavedPostTeam(channel.id, [owner], current.name, signal())).resolves.toBe(current.name);
    await expect(resolveSavedPostTeam(channel.id, [owner], null, signal())).resolves.toBe(owner.name);
    expect(lookupTeam).not.toHaveBeenCalled();
  });

  it("rejects missing or mismatched ownership metadata for regular channels", async () => {
    lookupChannel.mockResolvedValueOnce({ ...channel, team_id: "" }).mockResolvedValueOnce({ ...channel, id: "unrelated" });
    lookupTeam.mockResolvedValue(current);
    for (let index = 0; index < 3; index++) {
      await expect(resolveSavedPostTeam(channel.id, [current], current.name, signal())).rejects.toThrow();
    }
    expect(lookupTeam).toHaveBeenCalledExactlyOnceWith(owner.id, "interactive");
  });

  it("does not continue or retry reads after the attempt is cancelled", async () => {
    const request = new AbortController();
    lookupChannel.mockImplementationOnce(async () => {
      request.abort();
      throw retryable;
    });
    await expect(resolveSavedPostTeam(channel.id, [current], current.name, request.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(lookupChannel).toHaveBeenCalledTimes(1);
    expect(lookupTeam).not.toHaveBeenCalled();
  });
});
