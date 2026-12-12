"use client";

import { useTranslator } from "@/core/i18n/client";
import { useState } from "react";

import { CommentForm } from "./comment-form";

/**
 * "Reply" on a top-level comment. A toggle rather than an always-rendered
 * composer, so a page with many comments only mounts the comment form where
 * it is actually being used.
 */

export interface ReplyFormProps {
  postId: string;
  parentId: string;
}

export function ReplyForm({ postId, parentId }: ReplyFormProps) {
  const t = useTranslator();
  const [open, setOpen] = useState(false);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="self-start text-xs font-medium text-muted transition-colors hover:text-foreground"
      >{t("Reply")}</button>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <CommentForm postId={postId} parentId={parentId} canComment placeholder={t("Write a reply…")} />
      <button
        type="button"
        onClick={() => setOpen(false)}
        className="self-start text-xs text-subtle transition-colors hover:text-foreground"
      >{t("Cancel")}</button>
    </div>
  );
}
