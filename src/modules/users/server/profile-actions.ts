"use server";

import { revalidatePath } from "next/cache";
import { AuthorizationError, getSession } from "@/core/auth";
import { verifyFormToken } from "@/core/auth/form-token";
import { fail, ok, zodErrorSummary, zodFieldErrors, type ActionResult } from "@/core/lib/result";
import { UserFacingError } from "@/core/lib/user-error";
import { avatarUploadSchema, passwordChangeSchema, profileNameSchema } from "../lib/profile-schema";
import {
  changeProfilePassword, removeProfileAvatar, saveProfileAvatar, saveProfileName, signOutOtherDevices,
} from "./profile";

type State = ActionResult<unknown> | undefined;

async function save(form: FormData, operation: () => Promise<void>) {
  const session = await getSession();
  if (!session || !await verifyFormToken(session.session.id, "profile", form.get("csrf"))) {
    return fail("Refresh the page and try again.");
  }
  try { await operation(); }
  catch (error) {
    if (error instanceof AuthorizationError || error instanceof UserFacingError) return fail(error.message);
    return fail("Your profile could not be updated. Please try again.");
  }
  revalidatePath("/dashboard", "layout");
  return ok(undefined);
}

export async function updateProfileAction(_: State, form: FormData) {
  const input = profileNameSchema.safeParse({ firstName: form.get("firstName"), lastName: form.get("lastName") });
  if (!input.success) return fail(zodErrorSummary(zodFieldErrors(input.error)));
  return save(form, () => saveProfileName(input.data.firstName, input.data.lastName));
}

export async function attachAvatarAction(form: FormData) {
  const input = avatarUploadSchema.safeParse({ uploadId: form.get("uploadId"), proof: form.get("proof") });
  if (!input.success) return fail("This upload is unavailable.");
  return save(form, () => saveProfileAvatar(input.data.uploadId, input.data.proof));
}

export async function removeAvatarAction(_: State, form: FormData) { return save(form, removeProfileAvatar); }
export async function signOutOtherDevicesAction(_: State, form: FormData) { return save(form, signOutOtherDevices); }

export async function changeProfilePasswordAction(_: State, form: FormData) {
  const input = passwordChangeSchema.safeParse({
    currentPassword: form.get("currentPassword"),
    newPassword: form.get("newPassword"),
    confirmPassword: form.get("confirmPassword"),
  });
  if (!input.success) return fail(zodErrorSummary(zodFieldErrors(input.error)));
  return save(form, () => changeProfilePassword(input.data.currentPassword, input.data.newPassword));
}
