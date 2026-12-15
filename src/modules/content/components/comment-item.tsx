import { getTranslator } from "@/core/i18n/server";
import { formatDate } from "@/core/lib/datetime";
import { Avatar } from "@/core/ui/avatar";
import type { ReactNode } from "react";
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
  actions?: ReactNode;
}

export async function CommentItem({ comment, actions }: CommentItemProps) {
  const t = await getTranslator();
  const initials = comment.authorName.trim().split(/\s+/).slice(0, 2).map((part) => Array.from(part)[0]).join("");
  return (
    <article className="rounded-2xl border border-border bg-surface p-3 sm:p-4">
      <div className="flex gap-3">
        <Avatar fallback={initials} alt="" size="sm" className="bg-primary/10 text-primary" />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <bdi className="text-sm font-semibold [overflow-wrap:anywhere]">{comment.authorName}</bdi>
              {comment.isOwn && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">{t("you")}</span>}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-subtle">
              <time dateTime={comment.createdAt}>{formatDate(comment.createdAt, t.intl)}</time>
              {comment.canDelete && <DeleteCommentButton commentId={comment.id} />}
            </div>
          </div>
          <p dir="auto" className="whitespace-pre-wrap text-sm leading-relaxed text-foreground [overflow-wrap:anywhere]">{comment.body}</p>
          {actions}
        </div>
      </div>
      {comment.replies.length > 0 && (
        <ul className="ms-2 mt-4 space-y-2 border-s-2 border-border ps-2 sm:ms-4 sm:ps-4">
          {comment.replies.map((reply) => (
            <li key={reply.id}><CommentItem comment={reply} /></li>
          ))}
        </ul>
      )}
    </article>
  );
}
