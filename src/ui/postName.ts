import { createContext } from "react";
import type { MattermostUser } from "../mattermost/api";
import { formatTeammateName, type TeammateNameFormat } from "../mattermost/displayNamePreferences";

export const PostNameContext = createContext<TeammateNameFormat>("username");

export function getUserLabel(user: MattermostUser | undefined, fallbackId: string, format: TeammateNameFormat, withAt = false): string {
  return user ? formatTeammateName(user, format, withAt) : fallbackId.slice(0, 8);
}
