"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { AuthorizationError, getSession } from "@/core/auth";
import { verifyFormToken } from "@/core/auth/form-token";
import { fail, ok, type ActionResult } from "@/core/lib/result";
import { UserFacingError } from "@/core/lib/user-error";
import { checkoutSchema, grantSchema, orderIdSchema, refundSchema } from "../lib/schemas";
import { grantEnrollment, refundOrder, retryFailedOrder, startCheckout } from "./services";

function paymentError(error: unknown) {
  if (error instanceof UserFacingError || error instanceof AuthorizationError) return fail(error.message);
  console.error("[payments] Order action failed", error);
  return fail("The order could not be updated. Please try again.");
}

export async function checkoutAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const input = checkoutSchema.safeParse({ courseId: form.get("courseId") });
  if (!input.success) return fail("Invalid course.");
  let destination: string;
  try {
    const session = await getSession();
    if (!session || !await verifyFormToken(session.session.id, `checkout:${input.data.courseId}`, form.get("csrf"))) {
      return fail("Refresh the course page and try again.");
    }
    destination = await startCheckout(session.user, input.data.courseId);
  } catch (error) {
    return paymentError(error);
  }
  redirect(destination);
}

export async function retryOrderAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const id = orderIdSchema.safeParse(form.get("orderId"));
  if (!id.success) return fail("Invalid order.");
  let destination: string;
  try {
    destination = await retryFailedOrder((await getSession())?.user ?? null, id.data);
  } catch (error) {
    return paymentError(error);
  }
  redirect(destination);
}

export async function refundOrderAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const input = refundSchema.safeParse({ orderId: form.get("orderId"), reason: form.get("reason") });
  if (!input.success) return fail("Enter a valid order and a reason of up to 500 characters.");
  try {
    await refundOrder((await getSession())?.user ?? null, input.data.orderId, input.data.reason);
  } catch (error) {
    return paymentError(error);
  }
  revalidatePath("/admin/orders");
  return ok(undefined);
}

export async function grantEnrollmentAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const input = grantSchema.safeParse({ email: form.get("email"), courseSlug: form.get("courseSlug") });
  if (!input.success) return fail("Enter a valid email and course slug.");
  try {
    await grantEnrollment((await getSession())?.user ?? null, input.data.email, input.data.courseSlug);
  } catch (error) {
    return paymentError(error);
  }
  return ok(undefined);
}
