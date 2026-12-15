import type { ReactNode } from "react";

/** Keep the live feed and its settings preview in the same inline text flow. */
export function CompactPostLine({ time, status, avatar, author, authorColor, body, clamp, replyTone }: {
  time: string;
  status?: ReactNode;
  avatar?: ReactNode;
  author: ReactNode;
  authorColor?: string;
  body: ReactNode;
  clamp: boolean;
  replyTone?: "emphasis" | "muted";
}) {
  const clock = <span className="deck-post-compact-time">{time}</span>;
  return <p className="deck-post-compact-line" data-deck-compact-preview={clamp || undefined}>
    {status ? <span className="deck-post-time-meta">{clock}{status}</span> : clock}{" "}
    <span className="deck-post-compact-author" style={authorColor ? { color: authorColor } : undefined}>{avatar}{author}:</span>{" "}
    <span className="deck-post-compact-body" data-deck-reply-body={replyTone}>{body}</span>
  </p>;
}
