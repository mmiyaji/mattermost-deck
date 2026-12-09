import type { MattermostPost, MattermostReaction } from "../mattermost/api";
import { getReactionEmoji } from "./emoji";

export interface ReactionGroup {
  name: string;
  unicode?: string;
  systemAsset?: string;
  customEmojiId?: string;
  count: number;
  mine: boolean;
  userIds: readonly string[];
}

const customEmojiNamePattern = /^[a-z0-9_+-]{1,64}$/i;
// Some built-in emoji names for mixed skin tones exceed the custom name limit.
const reactionNamePattern = /^[a-z0-9_+-]{1,128}$/i;
const emojiIdPattern = /^[a-z0-9]{26}$/i;

export function groupPostReactions(
  post: MattermostPost,
  fallback: MattermostReaction[] | undefined,
  currentUserId?: string | null,
): ReactionGroup[] {
  const reactions = post.metadata?.reactions ?? fallback;
  if (!Array.isArray(reactions)) return [];
  const customEmojis = new Map<string, string>();
  if (Array.isArray(post.metadata?.emojis)) {
    for (const emoji of post.metadata.emojis) {
      if (emoji && typeof emoji.name === "string" && typeof emoji.id === "string" &&
          customEmojiNamePattern.test(emoji.name) && emojiIdPattern.test(emoji.id)) {
        customEmojis.set(emoji.name, emoji.id);
      }
    }
  }
  const groups = new Map<string, { group: Omit<ReactionGroup, "userIds">; users: Set<string> }>();
  for (const reaction of reactions) {
    if (!reaction || typeof reaction.emoji_name !== "string" || !reactionNamePattern.test(reaction.emoji_name) ||
        typeof reaction.user_id !== "string" || !reaction.user_id ||
        (reaction.post_id != null && reaction.post_id !== post.id)) continue;
    const name = reaction.emoji_name;
    let entry = groups.get(name);
    if (!entry) {
      const customEmojiId = customEmojis.get(name);
      entry = {
        group: { name, ...(customEmojiId ? undefined : getReactionEmoji(name)), customEmojiId, count: 0, mine: false },
        users: new Set(),
      };
      groups.set(name, entry);
    }
    if (entry.users.has(reaction.user_id)) continue;
    entry.users.add(reaction.user_id);
    entry.group.count += 1;
    entry.group.mine ||= reaction.user_id === currentUserId;
  }
  // Keep Mattermost's order so counts changing do not move a user's target.
  return [...groups.values()].map(({ group, users }) => ({ ...group, userIds: [...users] }));
}
