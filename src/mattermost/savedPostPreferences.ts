export const SAVED_POST_CATEGORY = "flagged_post";
export const MATTERMOST_SAVED_POST_ID = /^[a-z0-9]{26}$/i;

export interface SavedPreferenceChange { postId: string; saved: boolean }

export function parseSavedPostIds(value: unknown, userId: string): Set<string> {
  if (!Array.isArray(value)) throw new Error("invalid_saved_post_preferences");
  const saved = new Set<string>();
  for (const row of value) {
    if (!row || row.user_id !== userId || row.category !== SAVED_POST_CATEGORY ||
        typeof row.name !== "string" || !MATTERMOST_SAVED_POST_ID.test(row.name) ||
        (row.value !== "true" && row.value !== "false")) throw new Error("invalid_saved_post_preference");
    if (row.value === "true") saved.add(row.name);
  }
  return saved;
}

export function parseSavedPostPreferenceEvent(event: string | undefined, data: Record<string, unknown> | undefined,
  userId: string | null, broadcastUserId?: string): SavedPreferenceChange[] {
  if (!userId || (broadcastUserId && broadcastUserId !== userId) ||
    (event !== "preferences_changed" && event !== "preference_changed" && event !== "preferences_deleted")) return [];
  let value = data?.preferences ?? data?.preference;
  if (typeof value === "string") {
    try { value = JSON.parse(value) as unknown; } catch { return []; }
  }
  const changes: SavedPreferenceChange[] = [];
  const deleted = event === "preferences_deleted";
  for (const row of Array.isArray(value) ? value : [value]) {
    if (!row || row.user_id !== userId || row.category !== SAVED_POST_CATEGORY ||
        typeof row.name !== "string" || !MATTERMOST_SAVED_POST_ID.test(row.name) ||
        (!deleted && row.value !== "true" && row.value !== "false")) continue;
    changes.push({ postId: row.name, saved: !deleted && row.value === "true" });
  }
  return changes;
}
