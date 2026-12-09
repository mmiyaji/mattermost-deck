import type { MattermostReaction } from "../mattermost/api";
import type { PostReactionWriteState } from "../mattermost/postReactionWrites";

type WriteSnapshot = PostReactionWriteState | number | undefined;

export type ReactionDetailSource = {
  postId: string;
  revision: number;
  snapshot: WriteSnapshot;
};
export type CheckedReactionDetails = ReactionDetailSource & { rows: MattermostReaction[] };

export function reactionDetailView({ postId, revision, checked, writeSnapshot, allowFetch,
  refreshingDetails, failedRead, localWriteFailed }: {
  postId: string;
  revision: number;
  checked: CheckedReactionDetails | null;
  writeSnapshot: WriteSnapshot;
  allowFetch: boolean;
  refreshingDetails: boolean;
  failedRead: ReactionDetailSource | null;
  localWriteFailed: boolean;
}) {
  const write = typeof writeSnapshot === "object" ? writeSnapshot : undefined;
  const writePending = write?.status === "pending";
  const isCurrent = (source: ReactionDetailSource | null) => source?.postId === postId &&
    source.revision === revision && source.snapshot === writeSnapshot;
  const checkedRows = isCurrent(checked) ? checked?.rows : undefined;
  const detailReadFailed = isCurrent(failedRead);
  const writeFailed = localWriteFailed || (write?.status === "failed" && !checkedRows);
  const writeRows = write && write.revision >= revision ? write.rows : undefined;
  const confirmedRows = checkedRows ?? (write?.status === "success" ? writeRows : undefined);
  const writableContext = allowFetch && writeSnapshot !== undefined;
  const canWrite = writableContext && Boolean(confirmedRows) && !refreshingDetails &&
    !detailReadFailed && !writePending && !writeFailed;
  const readStatus = detailReadFailed ? "failed" :
    writableContext && !confirmedRows && !refreshingDetails && !writePending && !writeFailed ? "stale" : undefined;
  return { writePending, writeFailed, visibleRows: checkedRows ?? writeRows, confirmedRows, canWrite, readStatus };
}
