import { createContext } from "react";
import type { MattermostPost } from "../mattermost/api";

export type ConfirmedPostThread = { rootId: string; isReply: boolean; replyCount?: number };
export type PostThreadAction = { open: (button: HTMLButtonElement | null) => void; label: string };

export const PostThreadActionContext = createContext<PostThreadAction | null>(null);

export function getConfirmedPostThread(post: Pick<MattermostPost, "id" | "root_id" | "reply_count" | "type" | "delete_at">): ConfirmedPostThread | null {
  const isId = (value: string) => /^[a-z0-9_-]{1,128}$/i.test(value);
  if (!isId(post.id) || post.delete_at || post.type?.startsWith("system_")) return null;
  const root = post.root_id?.trim();
  const count = post.reply_count;
  const replyCount = typeof count === "number" && Number.isSafeInteger(count) && count > 0 ? count : undefined;
  if (root && !isId(root)) return null;
  if (root && root !== post.id) return { rootId: root, isReply: true, replyCount };
  return replyCount === undefined ? null : { rootId: post.id, isReply: false, replyCount };
}

export function PostThreadIcon() {
  return <svg className="deck-type-icon" width="15" height="15" viewBox="0 0 16 16" aria-hidden="true"
    fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6.25 4 3 7.25l3.25 3.25M3.25 7.25H8c2.85 0 4.5 1.8 5 4.25" />
  </svg>;
}
