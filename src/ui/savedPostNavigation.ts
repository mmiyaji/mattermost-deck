import { getChannel, getTeamById, type MattermostTeam } from "../mattermost/api";
import { isTransientMattermostFailure } from "../mattermost/errors";

async function readForNavigation<T>(read: () => Promise<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted();
  try {
    return await read();
  } catch (error) {
    signal.throwIfAborted();
    if (!isTransientMattermostFailure(error)) throw error;
    // The shared API scheduler already honors Retry-After.
    return await read();
  }
}

export async function resolveSavedPostTeam(
  channelId: string,
  teams: readonly MattermostTeam[],
  currentTeamName: string | null,
  signal: AbortSignal,
): Promise<string> {
  const channel = await readForNavigation(() => getChannel(channelId, "interactive"), signal);
  signal.throwIfAborted();
  if (!channel || channel.id !== channelId) throw new Error("Saved post channel unavailable");

  const teamId = channel.team_id;
  if (!teamId) {
    // DMs and group messages are the only cases where using another team's URL is valid.
    const isDirect = channel.type === "D" || channel.type === "G";
    const teamName = isDirect && (currentTeamName || teams.find(team => team.name)?.name);
    if (teamName) return teamName;
    throw new Error("Saved post team unavailable");
  }

  const knownName = teams.find(team => team.id === teamId)?.name;
  if (knownName) return knownName;

  const team = await readForNavigation(() => getTeamById(teamId, "interactive"), signal);
  signal.throwIfAborted();
  if (!team?.name || team.id !== teamId) throw new Error("Saved post team unavailable");
  return team.name;
}
