"use client";

import { useTranslator } from "@/core/i18n/client";
import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";

import { deleteCommentAction } from "../server/actions";
import { useToast } from "@/core/ui/toast";

/**
 * The delete control on a comment. A real submit button (form-post semantics
 * under `useActionState`), not a link, so it is never crawlable or
 * prefetchable, and it needs no fetch plumbing.
 *
 * The form posts `formAction` directly rather than a wrapper closure: React
 * only serializes the server-action reference into the hidden `$ACTION_*`
 * fields when the form's action IS the (wrapped) server action, and those
 * fields are what makes the button work without JavaScript. The post-submit
 * `router.refresh()` lives in the effect below, so nothing is lost.
 *
 * Permissions were computed server-side into `canDelete` before render; that
 * flag is the only reason this button exists, so there is no client-side
 * authorization logic here — deletion is re-checked on the server regardless.
 */

export interface DeleteCommentButtonProps {
  commentId: string;
}

export function DeleteCommentButton({ commentId }: DeleteCommentButtonProps) {
  const t = useTranslator();
  const router = useRouter();
  const { toast } = useToast();
  const [state, formAction, pending] = useActionState(deleteCommentAction, undefined);

  useEffect(() => {
    if (!state) return;
    if (!state.ok) {
      toast({ title: state.error, tone: "danger" });
      return;
    }
    router.refresh();
  }, [state, router, toast]);

  return (
    <form action={formAction} className="inline">
      <input type="hidden" name="commentId" value={commentId} />
      <button
        type="submit"
        disabled={pending}
        aria-label={t("Delete comment")}
        className="inline-flex items-center gap-1 text-xs text-subtle transition-colors hover:text-danger disabled:opacity-50"
      >
        <Trash2 className="size-3.5" aria-hidden="true" />{t("Delete")}</button>
    </form>
  );
}
