import type { MattermostPreference, MattermostUserTimezone } from "./api";

export function isMattermostDisplayPreference(value: unknown, userId: string, name: "use_military_time" | "name_format", ownerFromEvent?: string): value is MattermostPreference {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return (row.user_id === userId || (row.user_id == null && ownerFromEvent === userId)) &&
    row.category === "display_settings" && row.name === name;
}

export function readMattermostHour12(preferences: unknown, userId: string): boolean {
  const pref = Array.isArray(preferences) ? preferences.find(row => isMattermostDisplayPreference(row, userId, "use_military_time")) : undefined;
  // Mattermost stores the inverse of hour12. Missing, invalid or unavailable => 24h.
  return pref?.value === "false";
}

export function readMattermostTimeZone(timezone: MattermostUserTimezone | undefined): string | undefined {
  const automatic = timezone?.useAutomaticTimezone;
  const candidate = automatic === true || automatic === "true" ? timezone?.automaticTimezone
    : automatic === false || automatic === "false" ? timezone?.manualTimezone : undefined;
  return normaliseTimeZone(candidate);
}

export function normaliseTimeZone(candidate: unknown): string | undefined {
  if (typeof candidate !== "string" || !candidate.trim() || /^[+-]/.test(candidate.trim())) return undefined;
  try {
    return new Intl.DateTimeFormat("en", { timeZone: candidate.trim() }).resolvedOptions().timeZone;
  } catch {
    // A server may contain an older timezone alias this browser does not know.
    return undefined;
  }
}
