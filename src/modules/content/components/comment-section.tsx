import { getTranslator } from "@/core/i18n/server";
import { MessageSquare } from "lucide-react";
import { Badge } from "@/core/ui/badge";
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
    <section aria-labelledby="comments-heading" className="mt-12 space-y-5 border-t border-border pt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <MessageSquare className="size-5 text-primary" aria-hidden="true" />
          <h2 id="comments-heading" className="text-xl font-semibold text-foreground">{t("Comments")}</h2>
          <Badge>{total.toLocaleString(t.intl)}</Badge>
        </div>
        {count > 0 && total !== count && (
          <span className="text-xs text-subtle">{count.toLocaleString(t.intl)}{" "}{t("threads")}</span>
        )}
      </div>

      {signedOut ? (
        <p className="rounded-xl border border-border bg-surface-muted px-4 py-3 text-sm text-muted">
          <a href="/login" className="font-medium text-link underline-offset-4 hover:underline">{t("Sign in")}</a>{" "}{t("to join the discussion.")}
        </p>
      ) : canComment && (
        <div className="rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-5">
          <CommentForm postId={postId} canComment />
        </div>
      )}

      {comments.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border-strong bg-surface px-4 py-6 text-sm text-muted">{t("No comments yet. Start the conversation.")}</p>
      ) : (
        <ul className="space-y-3">
          {comments.map((comment) => (
            <li key={comment.id}>
              <CommentItem comment={comment} actions={canComment && <ReplyForm postId={postId} parentId={comment.id} />} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
