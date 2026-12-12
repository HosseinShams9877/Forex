"use client";

import { useTranslator } from "@/core/i18n/client";
import { useActionState, type ReactNode } from "react";
import { Button } from "./button";
import type { ActionResult } from "../lib/result";

type FormAction = (state: ActionResult<unknown> | undefined, form: FormData) => Promise<ActionResult<unknown>>;

export function ManagementForm({
  action, children, label, compact, danger, className,
}: {
  action: FormAction;
  children?: ReactNode;
  label: string;
  compact?: boolean;
  danger?: boolean;
  className?: string;
}) {
  const t = useTranslator();
  const [state, submit, pending] = useActionState(action, undefined);
  return (
    <form action={submit} className={className ?? "flex flex-col items-start gap-3"}>
      {children}
      <Button type="submit" pending={pending} size={compact ? "sm" : "md"} variant={danger ? "danger" : "primary"}>
        {pending ? t("Saving…") : label}
      </Button>
      {state && (state.ok
        ? <p role="status" className="text-sm text-success">{t("Saved.")}</p>
        : <p role="alert" className="max-w-sm text-sm text-danger">{t(state.error)}</p>
      )}
    </form>
  );
}
