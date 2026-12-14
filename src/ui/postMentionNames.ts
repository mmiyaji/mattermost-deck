import { createContext } from "react";
import type { MattermostUser } from "../mattermost/api";
import { formatTeammateName, type TeammateNameFormat } from "../mattermost/displayNamePreferences";

export type PostMentionNames = ReadonlyMap<string, {label?: string; otherUser: boolean}>;
export const PostMentionNamesContext = createContext<PostMentionNames | null>(null);
export const ResolvePostMentionsContext = createContext<((message: string) => void) | null>(null);
const broadcast = /^(all|here|channel)$/;

export function buildPostMentionNames(users: Readonly<Record<string, MattermostUser>>, format: TeammateNameFormat, current?: MattermostUser | null): PostMentionNames | null {
  const names = new Map<string, {label?: string; otherUser: boolean}>();
  for (const user of [...Object.values(users), ...(current ? [current] : [])]) {
    const username = user.username?.trim().toLowerCase();
    if (!username || !/^[a-z0-9][a-z0-9._-]*$/i.test(username) || broadcast.test(username)) continue;
    const name = format === "username" ? user.username : formatTeammateName(user, format);
    names.set(username, {label: name !== user.username ? "@" + name : undefined, otherUser: user.id !== current?.id});
  }
  return names.size ? names : null;
}

export function* findPostMentionTokens(text: string) {
  // Scan whole tokens to avoid email addresses and prefixes of longer names.
  for (const match of text.matchAll(/(?<![a-z0-9._@-])@([a-z0-9][a-z0-9._-]*)/gi)) {
    const username = match[1].toLowerCase();
    const withoutPunctuation = username.replace(/\.+$/, "");
    if (broadcast.test(withoutPunctuation)) continue;
    yield { start: match.index, username, withoutPunctuation };
  }
}

export function* findPostMentionNames(text: string, names: PostMentionNames) {
  for (const { start, username, withoutPunctuation } of findPostMentionTokens(text)) {
    const key = names.has(username) ? username : withoutPunctuation;
    const name = names.get(key);
    const end = start + 1 + key.length;
    if (name && (name.otherUser || name.label !== undefined)) yield { start, end, label: name.label ?? text.slice(start, end), otherUser: name.otherUser };
  }
}
