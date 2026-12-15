"use client";

import { useTranslator } from "@/core/i18n/client";
import { useActionState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/core/ui/button";
import { Textarea } from "@/core/ui/textarea";
import { useToast } from "@/core/ui/toast";
import { fieldError } from "@/core/lib/result";
import { createCommentAction } from "../server/actions";

/**
 * The comment composer. `useActionState` gives real form-post semantics — the
 * form posts natively without JS (progressive enhancement), and with JS the
 * textarea state, pending flag and error surface are handled for us.
 *
 * Replies are one level deep by design, so a reply uses the same component
 * with `parentId` set to the top-level comment.
 */

export interface CommentFormProps {
  postId: string;
  /** Set when composing a reply: the top-level comment being replied to. */
  parentId?: string;
  /** False when signed out (or excluded from commenting): nothing renders. */
  canComment: boolean;
  placeholder?: string;
}

export function CommentForm({ postId, parentId, canComment, placeholder }: CommentFormProps) {
  const t = useTranslator();
  const router = useRouter();
  const { toast } = useToast();
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState(createCommentAction, undefined);

  useEffect(() => {
    if (!state) return;
    if (!state.ok) {
      toast({ title: state.error, tone: "danger" });
      return;
    }
    formRef.current?.reset();
    router.refresh();
  }, [state, router, toast]);

  if (!canComment) return null;

  const bodyError = fieldError(state, "body");

  return (
    <form ref={formRef} action={formAction} className="flex flex-col gap-2">
      <input type="hidden" name="postId" value={postId} />
      {parentId && <input type="hidden" name="parentId" value={parentId} />}
      <Textarea
        name="body"
        rows={3}
        maxLength={2000}
        required
        aria-label={t("Comment")}
        aria-invalid={bodyError ? true : undefined}
        placeholder={placeholder ?? t("Add to the discussion…")}
      />
      {bodyError && (
        <p className="text-xs text-danger" role="alert">
          {bodyError}
        </p>
      )}
      <div className="flex justify-end">
        <Button type="submit" pending={pending} size="sm">
          {parentId ? t("Post reply") : t("Post comment")}
        </Button>
      </div>
    </form>
  );
}
