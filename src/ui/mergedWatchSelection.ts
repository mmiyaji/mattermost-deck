export const MERGED_WATCH_MAX_CHANNELS = 5;
export const MERGED_WATCH_POSTS_PER_CHANNEL = 20;
export const MERGED_WATCH_MAX_POSTS = 80;

/** A bad import must not create unbounded requests or encode unrelated routes. */
export function normaliseMergedWatchChannels(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const result: string[] = [];
  for (const item of value) {
    if (typeof item !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(item) || result.includes(item)) continue;
    result.push(item);
    if (result.length === MERGED_WATCH_MAX_CHANNELS) break;
  }
  return result;
}
