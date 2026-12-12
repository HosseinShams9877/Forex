import { getTranslator } from "@/core/i18n/server";
import { CommentForm } from "./comment-form";
import { CommentItem } from "./comment-item";
import { ReplyForm } from "./reply-form";
import type { CommentVM } from "../types/domain";

/**
 * The discussion block under a post. Server-rendered from the prepared
 * `CommentVM` tree: permission flags (`canDelete`, `isOwn`) and the viewer's
 * right to comment are computed before render, so this file contains no
 * authorization logic — only presentation.
 */

export interface CommentSectionProps {
  postId: string;
  comments: CommentVM[];
  /** Computed server-side: signed in AND holding `comment.write`. */
  canComment: boolean;
  /** Signed out viewers see a nudge to sign in instead of a dead textarea. */
  signedOut: boolean;
}

export async function CommentSection({ postId, comments, canComment, signedOut }: CommentSectionProps) {
  const t = await getTranslator();
  const count = comments.length;
  const total = comments.reduce((sum, comment) => sum + 1 + comment.replies.length, 0);

  return (
    <section aria-labelledby="comments-heading" className="mt-12 flex flex-col gap-4">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="comments-heading" className="text-lg font-semibold text-foreground">{t("Comments")}<span className="ms-2 text-sm font-normal text-subtle">{total}</span>
        </h2>
        {count > 0 && total !== count && (
          <span className="text-xs text-subtle">{count}{" "}{t("threads")}</span>
        )}
      </div>

      {comments.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border-strong bg-surface px-4 py-6 text-sm text-muted">{t("No comments yet. Start the conversation.")}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {comments.map((comment) => (
            <li key={comment.id} className="flex flex-col gap-2">
              <CommentItem comment={comment} />
              {canComment && <ReplyForm postId={postId} parentId={comment.id} />}
            </li>
          ))}
        </ul>
      )}

      {signedOut ? (
        <p className="text-sm text-muted">
          <a href="/login" className="font-medium text-link underline-offset-4 hover:underline">{t("Sign in")}</a>{" "}{t("to join the discussion.")}</p>
      ) : (
        <CommentForm postId={postId} canComment={canComment} />
      )}
    </section>
  );
}
