import { createContext } from "react";
import type { MattermostUser } from "../mattermost/api";
import { formatTeammateName, type TeammateNameFormat } from "../mattermost/displayNamePreferences";

export type PostMentionNames = ReadonlyMap<string, string>;
export const PostMentionNamesContext = createContext<PostMentionNames | null>(null);

export function buildPostMentionNames(users: Readonly<Record<string, MattermostUser>>, format: TeammateNameFormat, current?: MattermostUser | null): PostMentionNames | null {
  if (format === "username") return null;
  const names = new Map<string, string>();
  for (const user of [...Object.values(users), ...(current ? [current] : [])]) {
    const username = user.username?.trim().toLowerCase();
    if (!username || !/^[a-z0-9][a-z0-9._-]*$/i.test(username) || /^(all|here|channel)$/.test(username)) continue;
    const name = formatTeammateName(user, format);
    if (name !== user.username) names.set(username, "@" + name);
  }
  return names.size ? names : null;
}

export function* findPostMentionNames(text: string, names: PostMentionNames) {
  // Scan full tokens before resolving. Never rewrite part of an address, a
  // longer unknown username, or consume the punctuation closing a sentence.
  for (const match of text.matchAll(/(?<![a-z0-9._@-])@([a-z0-9][a-z0-9._-]*)/gi)) {
    const username = match[1].toLowerCase();
    const key = names.has(username) ? username : username.replace(/\.+$/, "");
    const label = names.get(key);
    if (label) yield { start: match.index, end: match.index + 1 + key.length, label };
  }
}
