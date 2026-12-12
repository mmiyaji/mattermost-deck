import { getMattermostUrl } from "../mattermost/api";

export function getMattermostPostPermalink(postId: string, teamName?: string | null): string {
  // Let Mattermost find the right channel/team if we do not have a verified team.
  // Always use the exact post ID, including for a reply.
  const team = teamName ? encodeURIComponent(teamName) : "_redirect";
  return getMattermostUrl(`/${team}/pl/${encodeURIComponent(postId)}`);
}
