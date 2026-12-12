"use server";

import { AuthorizationError } from "@/core/auth/permissions";
import { fail, zodErrorSummary, zodFieldErrors, type ActionResult } from "@/core/lib/result";
import { UserFacingError } from "@/core/lib/user-error";

import {
  addCourseFileSchema,
  createCourseSchema,
  deleteCourseFileSchema,
  deleteCourseSchema,
  toggleCourseActiveSchema,
  updateCourseSchema,
} from "../lib/schemas";

import {
  addCourseFile as addCourseFileService,
  createCourse as createCourseService,
  deleteCourseFile as deleteCourseFileService,
  deleteCourse as deleteCourseService,
  toggleCourseActive as toggleCourseActiveService,
  updateCourse as updateCourseService,
} from "./services";

/**
 * Server actions: the app-layer entry points into the course engine.
 *
 * Every action: (1) parses input with Zod, (2) delegates to the service
 * layer which enforces auth + permission **inside** it, (3) turns the
 * result into an ActionResult value. Authorization/UserFacing errors are
 * surfaced as `fail(...)`; everything else becomes a generic failure so
 * engine internals never reach a form.
 */

/**
 * `FormData.get()` returns `null` for an absent field while Zod's
 * `.optional()`/`.default()` react to `undefined` only — an omitted HTML
 * form field (a course need not have a cover image) would otherwise
 * fail with "expected string, received null". Required fields are
 * deliberately NOT wrapped: a missing `title` should fail.
 */
function optional(value: FormDataEntryValue | null): FormDataEntryValue | undefined {
  return value === null ? undefined : value;
}

/** “What's included” items arrive as repeated `includeItems` fields. */
function includeItemList(formData: FormData): string[] | undefined {
  const items = formData.getAll("includeItems").filter((value) => typeof value === "string");
  return items.length > 0 || formData.get("replaceIncludeItems") === "true" ? items : undefined;
}

// ---------------------------------------------------------------------------
// Courses
// ---------------------------------------------------------------------------

export async function createCourseAction(
  _prev: ActionResult<string> | undefined,
  formData: FormData,
): Promise<ActionResult<string>> {
  const parsed = createCourseSchema.safeParse({
    title: formData.get("title"),
    description: formData.get("description"),
    titleFa: optional(formData.get("titleFa")), descriptionFa: optional(formData.get("descriptionFa")),
    includeItemsFa: formData.getAll("includeItemsFa"),
    price: formData.get("price"),
    currency: optional(formData.get("currency")),
    coverImage: formData.get("coverImage") === "" ? undefined : optional(formData.get("coverImage")),
    sortOrder: optional(formData.get("sortOrder")),
    includeItems: includeItemList(formData),
    isActive: optional(formData.get("isActive")),
  });
  if (!parsed.success) {
    const fieldErrors = zodFieldErrors(parsed.error);
    return fail(zodErrorSummary(fieldErrors), fieldErrors);
  }

  try {
    const course = await createCourseService(parsed.data);
    return { ok: true, data: course.id };
  } catch (error) {
    return failOf(error);
  }
}

export async function updateCourseAction(
  _prev: ActionResult<string> | undefined,
  formData: FormData,
): Promise<ActionResult<string>> {
  const parsed = updateCourseSchema.safeParse({
    courseId: formData.get("courseId"),
    expectedUpdatedAt: formData.get("expectedUpdatedAt"),
    title: formData.get("title"),
    description: formData.get("description"),
    titleFa: optional(formData.get("titleFa")), descriptionFa: optional(formData.get("descriptionFa")),
    includeItemsFa: formData.getAll("includeItemsFa"),
    price: formData.get("price"),
    currency: optional(formData.get("currency")),
    coverImage: optional(formData.get("coverImage")),
    sortOrder: optional(formData.get("sortOrder")),
    isActive: optional(formData.get("isActive")),
    includeItems: includeItemList(formData),
  });
  if (!parsed.success) {
    const fieldErrors = zodFieldErrors(parsed.error);
    return fail(zodErrorSummary(fieldErrors), fieldErrors);
  }

  try {
    const course = await updateCourseService(parsed.data);
    return { ok: true, data: course.id };
  } catch (error) {
    return failOf(error);
  }
}

export async function toggleCourseActiveAction(
  _prev: ActionResult<void> | undefined,
  formData: FormData,
): Promise<ActionResult<void>> {
  const parsed = toggleCourseActiveSchema.safeParse({ courseId: formData.get("courseId") });
  if (!parsed.success) {
    const fieldErrors = zodFieldErrors(parsed.error);
    return fail(zodErrorSummary(fieldErrors), fieldErrors);
  }

  try {
    await toggleCourseActiveService(parsed.data.courseId);
    return { ok: true, data: undefined };
  } catch (error) {
    return failOf(error);
  }
}

export async function deleteCourseAction(
  _prev: ActionResult<void> | undefined,
  formData: FormData,
): Promise<ActionResult<void>> {
  const parsed = deleteCourseSchema.safeParse({ courseId: formData.get("courseId") });
  if (!parsed.success) {
    const fieldErrors = zodFieldErrors(parsed.error);
    return fail(zodErrorSummary(fieldErrors), fieldErrors);
  }

  try {
    await deleteCourseService(parsed.data.courseId);
    return { ok: true, data: undefined };
  } catch (error) {
    return failOf(error);
  }
}

// ---------------------------------------------------------------------------
// Course files
// ---------------------------------------------------------------------------

export async function addCourseFileAction(
  _prev: ActionResult<string> | undefined,
  formData: FormData,
): Promise<ActionResult<string>> {
  const parsed = addCourseFileSchema.safeParse({
    courseId: formData.get("courseId"),
    uploadId: formData.get("uploadId"),
    uploadProof: optional(formData.get("uploadProof")),
    title: formData.get("title"),
  });
  if (!parsed.success) {
    const fieldErrors = zodFieldErrors(parsed.error);
    return fail(zodErrorSummary(fieldErrors), fieldErrors);
  }

  try {
    const file = await addCourseFileService(parsed.data);
    return { ok: true, data: file.id };
  } catch (error) {
    return failOf(error);
  }
}

export async function deleteCourseFileAction(
  _prev: ActionResult<void> | undefined,
  formData: FormData,
): Promise<ActionResult<void>> {
  const parsed = deleteCourseFileSchema.safeParse({ courseFileId: formData.get("courseFileId") });
  if (!parsed.success) {
    const fieldErrors = zodFieldErrors(parsed.error);
    return fail(zodErrorSummary(fieldErrors), fieldErrors);
  }

  try {
    await deleteCourseFileService(parsed.data.courseFileId);
    return { ok: true, data: undefined };
  } catch (error) {
    return failOf(error);
  }
}

/**
 * Translate a service-layer error into a form failure. `AuthorizationError`
 * and `UserFacingError` carry messages meant for the user; anything else — a
 * Prisma engine failure, a storage drop — is replaced by a generic string so
 * engine internals and constraint names never reach the client.
 */
function failOf(error: unknown): ActionResult<never> {
  if (error instanceof AuthorizationError || error instanceof UserFacingError) {
    return fail(error.message || "Something went wrong. Please try again.");
  }
  return fail("Something went wrong. Please try again.");
}
