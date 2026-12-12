"use server";

import { getSession } from "@/core/auth";
import { AuthorizationError, can } from "@/core/auth/permissions";
import { consumeRateLimit } from "@/core/lib/rate-limit";
import { fail, zodErrorSummary, zodFieldErrors, type ActionResult } from "@/core/lib/result";
import { UserFacingError } from "@/core/lib/user-error";
import {
  createCommentSchema,
  createPostSchema,
  createSectionSchema,
  deleteCommentSchema,
  deletePostSchema,
  deleteSectionSchema,
  postActionSchema,
  updatePostSchema,
  updateSectionSchema,
} from "../lib/schemas";
import {
  createComment as createCommentService,
  createPost as createPostService,
  createSection as createSectionService,
  deleteComment as deleteCommentService,
  deletePost as deletePostService,
  deleteSection as deleteSectionService,
  setPostPublished as setPostPublishedService,
  updatePost as updatePostService,
  updateSection as updateSectionService,
} from "./services";

/**
 * Server actions: the app-layer entry points into the content engine.
 *
 * Every action: (1) parses input with Zod, (2) delegates to the service layer
 * which enforces auth + permission **inside** it, (3) turns the result into an
 * ActionResult value. Authorization errors are caught and surfaced as
 * `fail(...)`; everything else propagates (a Next error boundary or a 500).
 */

const COMMENT_RATE_LIMIT = { max: 10, windowMs: 60 * 1000 };

/**
 * `FormData.get()` returns `null` for an absent field while Zod's `.optional()`
 * and `.default()` react to `undefined` only — an omitted HTML form field (a
 * top-level comment has no `parentId`, an editor form may hide `coverImage`)
 * would otherwise fail validation with "expected string, received null".
 * Required fields are deliberately NOT wrapped: a missing `title` should fail.
 * Non-string entries (a `File`, if a field were ever submitted as a file
 * input) are left as-is for Zod to reject with a type error.
 */
function optional(value: FormDataEntryValue | null): FormDataEntryValue | undefined {
  return value === null ? undefined : value;
}

/** Comment form state — an ActionResult; success triggers a router refresh. */
export type CommentFormState = ActionResult<void>;

// ---------------------------------------------------------------------------
// Posts
// ---------------------------------------------------------------------------

export async function createPostAction(
  _prev: ActionResult<string> | undefined,
  formData: FormData,
): Promise<ActionResult<string>> {
  const parsed = createPostSchema.safeParse({
    type: formData.get("type"),
    sectionId: formData.get("sectionId"),
    title: formData.get("title"),
    titleFa: optional(formData.get("titleFa")), excerptFa: optional(formData.get("excerptFa")), contentFa: optional(formData.get("contentFa")),
    excerpt: optional(formData.get("excerpt")),
    content: formData.get("content"),
    coverImage: optional(formData.get("coverImage")) === "" ? undefined : optional(formData.get("coverImage")),
    videoUrl: optional(formData.get("videoUrl")) === "" ? undefined : optional(formData.get("videoUrl")),
    status: optional(formData.get("status")),
  });
  if (!parsed.success) {
    const fieldErrors = zodFieldErrors(parsed.error);
    return fail(zodErrorSummary(fieldErrors), fieldErrors);
  }

  try {
    const post = await createPostService(parsed.data);
    return { ok: true, data: post.id };
  } catch (error) {
    return failOf(error);
  }
}

export async function updatePostAction(
  _prev: ActionResult<string> | undefined,
  formData: FormData,
): Promise<ActionResult<string>> {
  const parsed = updatePostSchema.safeParse({
    postId: formData.get("postId"),
    expectedUpdatedAt: formData.get("expectedUpdatedAt"),
    type: formData.get("type"),
    sectionId: formData.get("sectionId"),
    title: formData.get("title"),
    titleFa: optional(formData.get("titleFa")), excerptFa: optional(formData.get("excerptFa")), contentFa: optional(formData.get("contentFa")),
    excerpt: optional(formData.get("excerpt")),
    content: formData.get("content"),
    coverImage: optional(formData.get("coverImage")),
    videoUrl: optional(formData.get("videoUrl")),
    status: optional(formData.get("status")),
  });
  if (!parsed.success) {
    const fieldErrors = zodFieldErrors(parsed.error);
    return fail(zodErrorSummary(fieldErrors), fieldErrors);
  }

  try {
    const post = await updatePostService(parsed.data);
    return { ok: true, data: post.id };
  } catch (error) {
    return failOf(error);
  }
}

export async function publishPostAction(
  _prev: ActionResult<void> | undefined,
  formData: FormData,
): Promise<ActionResult<void>> {
  return postToggle(formData, true);
}

export async function unpublishPostAction(
  _prev: ActionResult<void> | undefined,
  formData: FormData,
): Promise<ActionResult<void>> {
  return postToggle(formData, false);
}

async function postToggle(formData: FormData, publish: boolean): Promise<ActionResult<void>> {
  const parsed = postActionSchema.safeParse({ postId: formData.get("postId") });
  if (!parsed.success) {
    const fieldErrors = zodFieldErrors(parsed.error);
    return fail(zodErrorSummary(fieldErrors), fieldErrors);
  }
  try {
    await setPostPublishedService(parsed.data.postId, publish);
    return { ok: true, data: undefined };
  } catch (error) {
    return failOf(error);
  }
}

export async function deletePostAction(
  _prev: ActionResult<void> | undefined,
  formData: FormData,
): Promise<ActionResult<void>> {
  const parsed = deletePostSchema.safeParse({ postId: formData.get("postId") });
  if (!parsed.success) {
    const fieldErrors = zodFieldErrors(parsed.error);
    return fail(zodErrorSummary(fieldErrors), fieldErrors);
  }
  try {
    await deletePostService(parsed.data.postId);
    return { ok: true, data: undefined };
  } catch (error) {
    return failOf(error);
  }
}

// ---------------------------------------------------------------------------
// Sections
// ---------------------------------------------------------------------------

export async function createSectionAction(
  _prev: ActionResult<string> | undefined,
  formData: FormData,
): Promise<ActionResult<string>> {
  const parsed = createSectionSchema.safeParse({
    type: formData.get("type"),
    name: formData.get("name"),
    description: optional(formData.get("description")),
    nameFa: optional(formData.get("nameFa")), descriptionFa: optional(formData.get("descriptionFa")),
    sortOrder: optional(formData.get("sortOrder")),
  });
  if (!parsed.success) {
    const fieldErrors = zodFieldErrors(parsed.error);
    return fail(zodErrorSummary(fieldErrors), fieldErrors);
  }
  try {
    const section = await createSectionService(parsed.data);
    return { ok: true, data: section.id };
  } catch (error) {
    return failOf(error);
  }
}

export async function updateSectionAction(
  _prev: ActionResult<void> | undefined,
  formData: FormData,
): Promise<ActionResult<void>> {
  const parsed = updateSectionSchema.safeParse({
    sectionId: formData.get("sectionId"),
    name: optional(formData.get("name")),
    description: optional(formData.get("description")),
    nameFa: optional(formData.get("nameFa")), descriptionFa: optional(formData.get("descriptionFa")),
    sortOrder: optional(formData.get("sortOrder")),
  });
  if (!parsed.success) {
    const fieldErrors = zodFieldErrors(parsed.error);
    return fail(zodErrorSummary(fieldErrors), fieldErrors);
  }
  try {
    await updateSectionService(parsed.data);
    return { ok: true, data: undefined };
  } catch (error) {
    return failOf(error);
  }
}

export async function deleteSectionAction(
  _prev: ActionResult<void> | undefined,
  formData: FormData,
): Promise<ActionResult<void>> {
  const parsed = deleteSectionSchema.safeParse({ sectionId: formData.get("sectionId") });
  if (!parsed.success) {
    return fail(`Invalid section id: ${parsed.error.issues[0]?.message ?? "unknown"}`);
  }
  try {
    await deleteSectionService(parsed.data.sectionId);
    return { ok: true, data: undefined };
  } catch (error) {
    return failOf(error);
  }
}

// ---------------------------------------------------------------------------
// Comments
// ---------------------------------------------------------------------------

/**
 * Rate limiting keyed on the user (not the IP): 10 comments/minute per author,
 * applied before the write so a flood never reaches Prisma.
 */
function commentRateLimited(userId: string): boolean {
  return !consumeRateLimit(`comment:${userId}`, COMMENT_RATE_LIMIT).allowed;
}

export async function createCommentAction(
  _prev: CommentFormState | undefined,
  formData: FormData,
): Promise<CommentFormState> {
  const parsed = createCommentSchema.safeParse({
    postId: formData.get("postId"),
    parentId: optional(formData.get("parentId")),
    body: formData.get("body"),
  });
  if (!parsed.success) {
    const fieldErrors = zodFieldErrors(parsed.error);
    return fail(zodErrorSummary(fieldErrors), fieldErrors);
  }

  const session = await getSession();
  if (!session) return fail("Sign in to join the discussion.");
  if (!can({ role: session.user.role }, "comment.write")) {
    return fail("Your account is not allowed to comment.");
  }
  if (commentRateLimited(session.user.id)) {
    return fail("You are commenting too quickly — wait a moment and try again.");
  }

  try {
    await createCommentService(parsed.data);
    return { ok: true, data: undefined };
  } catch (error) {
    return failOf(error);
  }
}

export async function deleteCommentAction(
  _prev: ActionResult<void> | undefined,
  formData: FormData,
): Promise<ActionResult<void>> {
  return deleteCommentFromForm(formData, false);
}

export async function moderateCommentAction(formData: FormData): Promise<ActionResult<void>> {
  return deleteCommentFromForm(formData, true);
}

async function deleteCommentFromForm(formData: FormData, moderationOnly: boolean): Promise<ActionResult<void>> {
  const parsed = deleteCommentSchema.safeParse({ commentId: formData.get("commentId") });
  if (!parsed.success) {
    const fieldErrors = zodFieldErrors(parsed.error);
    return fail(zodErrorSummary(fieldErrors), fieldErrors);
  }

  try {
    await deleteCommentService(parsed.data.commentId, moderationOnly);
    return { ok: true, data: undefined };
  } catch (error) {
    return failOf(error);
  }
}

// ---------------------------------------------------------------------------
// Shared
// ---------------------------------------------------------------------------

/**
 * Translate a service-layer error into a form failure. `AuthorizationError`
 * and `UserFacingError` carry messages meant for the user; anything else — a
 * Prisma engine failure, a connection drop — is replaced by a generic string
 * so engine internals and constraint names never reach the client.
 */
function failOf(error: unknown): ActionResult<never> {
  if (error instanceof AuthorizationError || error instanceof UserFacingError) {
    return fail(error.message || "Something went wrong. Please try again.");
  }
  return fail("Something went wrong. Please try again.");
}
