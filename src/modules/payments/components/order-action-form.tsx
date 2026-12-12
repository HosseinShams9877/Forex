"use client";

import { useTranslator } from "@/core/i18n/client";
import { useActionState } from "react";

import { Button, Input } from "@/core/ui";
import { checkoutAction, grantEnrollmentAction, refundOrderAction, retryOrderAction } from "../server/actions";

const actions = { checkout: checkoutAction, retry: retryOrderAction, refund: refundOrderAction };
const labels = { checkout: "Buy this course", retry: "Continue payment", refund: "Mark refunded" };

export function OrderActionForm({ kind, id, csrf }: { kind: keyof typeof actions; id: string; csrf?: string }) {
  const t = useTranslator();
  const [state, action, pending] = useActionState(actions[kind], null);
  return (
    <form action={action} className="flex flex-col items-start gap-2">
      <input type="hidden" name={kind === "checkout" ? "courseId" : "orderId"} value={id} />
      {csrf && <input type="hidden" name="csrf" value={csrf} />}
      {kind === "refund" && (
        <>
          <label className="text-xs text-subtle">{t("Refund reason (optional)")}<Input name="reason" maxLength={500} />
          </label>
          <p className="text-xs text-subtle">{t("Record a refund already issued. Course access is retained.")}</p>
        </>
      )}
      <Button type="submit" disabled={pending} size={kind === "checkout" ? "lg" : "sm"}>
        {pending ? t("Working…") : t(labels[kind])}
      </Button>
      {state && !state.ok && <p role="alert" className="text-sm text-danger">{t(state.error)}</p>}
      {state?.ok && <p role="status" className="text-sm text-success">{t("Order updated.")}</p>}
    </form>
  );
}

export function GrantEnrollmentForm() {
  const t = useTranslator();
  const [state, action, pending] = useActionState(grantEnrollmentAction, null);
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <label>{t("Student email")}<Input name="email" type="email" maxLength={254} required /></label>
      <label>{t("Course slug")}<Input name="courseSlug" maxLength={150} required /></label>
      <Button pending={pending} type="submit">{t("Grant access")}</Button>
      {state && !state.ok && <p role="alert" className="w-full text-sm text-danger">{t(state.error)}</p>}
      {state?.ok && <p role="status" className="w-full text-sm text-success">{t("Course access is active.")}</p>}
    </form>
  );
}
