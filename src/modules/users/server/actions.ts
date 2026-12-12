"use server";

import { revalidatePath } from "next/cache";
import { AuthorizationError } from "@/core/auth";
import { fail, ok, zodErrorSummary, zodFieldErrors, type ActionResult } from "@/core/lib/result";
import { UserFacingError } from "@/core/lib/user-error";
import { activeChangeSchema, createAdministratorSchema, roleChangeSchema } from "../lib/schemas";
import { createAdministrator, modifyAccount } from "./accounts";

async function save(operation: () => Promise<void>, userId?: string) {
  try {
    await operation();
  } catch (error) {
    if (error instanceof AuthorizationError || error instanceof UserFacingError) return fail(error.message);
    return fail("The account could not be updated. Refresh and try again.");
  }
  revalidatePath("/admin");
  revalidatePath("/admin/admins");
  revalidatePath("/admin/users");
  if (userId) revalidatePath(`/admin/users/${userId}`);
  return ok(undefined);
}

export async function createAdministratorAction(_: ActionResult<unknown> | undefined, form: FormData) {
  const input = createAdministratorSchema.safeParse({
    firstName: form.get("firstName"), lastName: form.get("lastName"),
    email: form.get("email"), password: form.get("password"), role: form.get("role"),
  });
  if (!input.success) return fail(zodErrorSummary(zodFieldErrors(input.error)));
  return save(() => createAdministrator(input.data));
}

export async function changeRoleAction(_: ActionResult<unknown> | undefined, form: FormData) {
  const input = roleChangeSchema.safeParse({ userId: form.get("userId"), role: form.get("role") });
  if (!input.success) return fail("Select a valid user and role.");
  return save(() => modifyAccount(input.data.userId, { role: input.data.role }), input.data.userId);
}

export async function changeActiveAction(_: ActionResult<unknown> | undefined, form: FormData) {
  const input = activeChangeSchema.safeParse({ userId: form.get("userId"), active: form.get("active") });
  if (!input.success) return fail("Select a valid account status.");
  return save(() => modifyAccount(input.data.userId, { isActive: input.data.active }), input.data.userId);
}
