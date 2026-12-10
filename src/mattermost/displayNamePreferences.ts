import type { MattermostClientConfig, MattermostUser } from "./api";
import { isMattermostDisplayPreference } from "./clockPreferences";

export type TeammateNameFormat = "username" | "nickname_full_name" | "full_name";
export type TeammateNamePreference = "mattermost" | TeammateNameFormat;

function parseNameFormat(value: unknown): TeammateNameFormat | undefined {
  return value === "username" || value === "nickname_full_name" || value === "full_name" ? value : undefined;
}

export function normaliseTeammateNamePreference(value: unknown): TeammateNamePreference {
  return parseNameFormat(value) ?? "mattermost";
}

export function readMattermostNameSettings(config: MattermostClientConfig | null, preferences: unknown, userId: string) {
  const locked = config?.LockTeammateNameDisplay === "true";
  const preference = Array.isArray(preferences)
    ? preferences.find(row => isMattermostDisplayPreference(row, userId, "name_format"))?.value
    : undefined;
  const format = (!locked ? parseNameFormat(preference) : undefined) ?? parseNameFormat(config?.TeammateNameDisplay) ?? "username";
  return { format, locked };
}

export function resolveTeammateNameFormat(preference: TeammateNamePreference, native?: ReturnType<typeof readMattermostNameSettings>): TeammateNameFormat {
  return preference === "mattermost" || native?.locked ? native?.format ?? "username" : preference;
}

export function formatTeammateName(user: MattermostUser, format: TeammateNameFormat, withAt = false): string {
  const text = (value: unknown) => typeof value === "string" ? value.trim() : "";
  const nickname = format === "nickname_full_name" ? text(user.nickname) : "";
  const fullName = format !== "username" ? [text(user.first_name), text(user.last_name)].filter(Boolean).join(" ") : "";
  return nickname || fullName || (withAt ? "@" : "") + user.username;
}
