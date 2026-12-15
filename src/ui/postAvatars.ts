import type { PostDisplayStyle } from "./settings";

export type PostAvatarMode = "normal" | "small" | "none";

export interface PostAvatarSettings {
  postAvatarMattermost: PostAvatarMode;
  postAvatarStandard: PostAvatarMode;
  postAvatarCompact: PostAvatarMode;
}

export const POST_AVATAR_KEYS = {
  mattermost: "postAvatarMattermost",
  standard: "postAvatarStandard",
  compact: "postAvatarCompact",
} as const satisfies Record<PostDisplayStyle, keyof PostAvatarSettings>;

export const POST_AVATAR_CHOICES = {
  mattermost: ["normal", "small", "none"],
  standard: ["small", "none"],
  compact: ["none", "small"],
} as const satisfies Record<PostDisplayStyle, readonly PostAvatarMode[]>;

export const DEFAULT_POST_AVATARS: Readonly<PostAvatarSettings> = {
  postAvatarMattermost: "normal",
  postAvatarStandard: "small",
  postAvatarCompact: "none",
};

export function normalisePostAvatarMode(style: PostDisplayStyle, value: unknown): PostAvatarMode {
  return (POST_AVATAR_CHOICES[style] as readonly unknown[]).includes(value)
    ? value as PostAvatarMode
    : DEFAULT_POST_AVATARS[POST_AVATAR_KEYS[style]];
}
