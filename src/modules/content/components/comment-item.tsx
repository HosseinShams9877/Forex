import { getTranslator } from "@/core/i18n/server";
import { formatDate } from "@/core/lib/datetime";
import { DeleteCommentButton } from "./delete-comment-button";
import type { CommentVM } from "../types/domain";

/**
 * One comment and its inline replies. A server component — the only client
 * islands are the delete buttons, so a page with 50 comments ships almost no
 * JS.
 *
 * `body` is stored raw and is escaped by React on render; it is never passed
 * through `dangerouslySetInnerHTML`.
 */

export interface CommentItemProps {
  comment: CommentVM;
}

export async function CommentItem({ comment }: CommentItemProps) {
  const t = await getTranslator();
  return (
    <div className="flex flex-col gap-2">
      <div className="rounded-lg border border-border bg-surface px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-subtle">
          <span className="font-medium text-foreground">{comment.authorName}</span>
          {comment.isOwn && (
            <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[11px]">{t("you")}</span>
          )}
          <time dateTime={comment.createdAt}>{formatDate(comment.createdAt, t.intl)}</time>
          {comment.canDelete && <DeleteCommentButton commentId={comment.id} />}
        </div>
        <p className="mt-2 whitespace-pre-line text-sm text-foreground">{comment.body}</p>
      </div>

      {comment.replies.length > 0 && (
        <ul className="ms-4 flex flex-col gap-2 border-l border-border ps-4 sm:ms-6">
          {comment.replies.map((reply) => (
            <li key={reply.id}><CommentItem comment={reply} /></li>
          ))}
        </ul>
      )}
    </div>
  );
}
