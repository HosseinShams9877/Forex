import { getSession } from "@/core/auth";
import { AuthorizationError, can } from "@/core/auth/permissions";
import { prisma } from "@/core/db/prisma";
import { parseMoneyAmount } from "@/core/lib/money";
import { uniqueSlug } from "@/core/lib/slugify";
import { UserFacingError } from "@/core/lib/user-error";
import { buildKey, getStorage, IntegrityError, maxUploadSize, NotFoundError, tmpKey, verifyCourseUpload } from "@/modules/storage";
import { writeAudit } from "@/modules/content";

import { COURSE_AUDIT_ACTIONS } from "./audit";
import type {
  AddCourseFileInput,
  CreateCourseInput,
  UpdateCourseInput,
} from "../lib/schemas";

/**
 * Mutating course operations. Layering rule (docs/04): permission checks
 * live HERE, not in actions or route handlers, so no second caller can
 * bypass them. Every function throws `AuthorizationError` (401/403
 * semantics) or `UserFacingError` (a safe, expected failure) — callers
 * translate the throw into an ActionResult or an HTTP status.
 */

/** Course management is the admin bar (docs/03 route map marks it [admin]). */
async function assertCanManageCourse() {
  const session = await getSession();
  if (!session) throw new AuthorizationError("Sign in to manage courses.", 401);
  if (!can({ role: session.user.role }, "course.manage")) {
    throw new AuthorizationError("Admin access required to manage courses.", 403);
  }
  return session;
}

/**
 * The admin form sends a decimal string; money is integer minor units
 * everywhere else. This is the single conversion point, so a float can never
 * reach the database.
 */
function priceInMinorUnits(price: string, currency: string): number {
  const cents = parseMoneyAmount(price, currency);
  if (cents === null || cents > 2_147_483_647) {
    throw new UserFacingError("Enter a valid price within the supported range.");
  }
  return cents;
}

async function claimCourseSlug(title: string): Promise<string> {
  return uniqueSlug(title, async (slug) => {
    const existing = await prisma.course.findUnique({ where: { slug }, select: { id: true } });
    return existing === null;
  });
}

function includeItemsCreate(labels: string[] | undefined, labelsFa?: string[]) {
  // Replace-in-place: the items are a denormalized card list, so an edit
  // swaps the whole set in one transaction rather than diffing labels.
  return labels === undefined
    ? undefined
    : {
        deleteMany: {},
        create: labels.map((label, sortOrder) => ({ label, sortOrder, labelFa: labelsFa?.[sortOrder] || null })),
      };
}

// ---------------------------------------------------------------------------
// Course CRUD
// ---------------------------------------------------------------------------

export async function createCourse(input: CreateCourseInput) {
  const session = await assertCanManageCourse();
  const course = await prisma.course.create({
    data: {
      title: input.title,
      slug: await claimCourseSlug(input.title),
      description: input.description,
      titleFa: input.titleFa, descriptionFa: input.descriptionFa,
      coverImage: input.coverImage,
      priceCents: priceInMinorUnits(input.price, input.currency),
      currency: input.currency,
      sortOrder: input.sortOrder,
      isActive: input.isActive,
      includeItems: { create: input.includeItems?.map((label, sortOrder) => ({ label, sortOrder, labelFa: input.includeItemsFa?.[sortOrder] || null })) },
    },
  });

  await writeAudit(
    COURSE_AUDIT_ACTIONS.courseCreate,
    "Course",
    course.id,
    { actorId: session.user.id },
    { title: course.title },
  );
  return course;
}

export async function updateCourse(input: UpdateCourseInput) {
  const session = await assertCanManageCourse();
  const course = await prisma.course.findUnique({ where: { id: input.courseId } });
  if (!course) throw new UserFacingError("Course not found.");
  if (course.updatedAt.getTime() !== input.expectedUpdatedAt.getTime()) {
    throw new UserFacingError(
      "This course was edited by someone else. Reload and apply your changes again.",
    );
  }

  const updated = await prisma.course.update({
    where: { id: input.courseId, updatedAt: input.expectedUpdatedAt },
    data: {
      title: input.title,
      description: input.description,
      titleFa: input.titleFa, descriptionFa: input.descriptionFa,
      coverImage: input.coverImage,
      priceCents: priceInMinorUnits(input.price, input.currency),
      currency: input.currency,
      sortOrder: input.sortOrder,
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      includeItems: includeItemsCreate(input.includeItems, input.includeItemsFa),
    },
  });

  await writeAudit(
    COURSE_AUDIT_ACTIONS.courseUpdate,
    "Course",
    updated.id,
    { actorId: session.user.id },
    { title: updated.title },
  );
  return updated;
}

/** Flip a course between public and hidden (the toggle is server-side state). */
export async function toggleCourseActive(courseId: string) {
  const session = await assertCanManageCourse();
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: { id: true, isActive: true, title: true },
  });
  if (!course) throw new UserFacingError("Course not found.");

  const updated = await prisma.course.update({
    where: { id: courseId },
    data: { isActive: !course.isActive },
    select: { id: true, title: true, isActive: true },
  });

  await writeAudit(
    COURSE_AUDIT_ACTIONS.courseToggle,
    "Course",
    updated.id,
    { actorId: session.user.id },
    { title: updated.title, isActive: updated.isActive },
  );
  return updated;
}

export async function deleteCourse(courseId: string) {
  const session = await assertCanManageCourse();
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: {
      id: true,
      title: true,
      _count: { select: { files: true, enrollments: true, orders: true } },
    },
  });
  if (!course) throw new UserFacingError("Course not found.");

  // Destructive guard rails — each refusal names the thing to fix first.
  if (course._count.files > 0) {
    throw new UserFacingError("Delete the course's files before deleting the course.");
  }
  if (course._count.enrollments > 0) {
    throw new UserFacingError(
      "This course has enrolled students and cannot be deleted. Unpublish it instead.",
    );
  }
  if (course._count.orders > 0) {
    throw new UserFacingError(
      "This course has order history and cannot be deleted. Unpublish it instead.",
    );
  }

  await prisma.course.delete({ where: { id: courseId } });

  await writeAudit(
    COURSE_AUDIT_ACTIONS.courseDelete,
    "Course",
    courseId,
    { actorId: session.user.id },
    { title: course.title },
  );
}

// ---------------------------------------------------------------------------
// Course files
// ---------------------------------------------------------------------------

/** The only extension a course file may carry (docs/07). */
const COURSE_FILE_EXT = "zip";

/**
 * Promote a parked upload into a course attachment.
 *
 * Ordering rule (docs/07): bytes land at their FINAL key first, then the DB
 * row is inserted. Failure between the two leaves an orphan object, which
 * the cleanup script reconciles and which harms nobody; a row without its
 * object would be a download link that 500s.
 */
export async function addCourseFile(input: AddCourseFileInput) {
  const session = await assertCanManageCourse();
  const course = await prisma.course.findUnique({
    where: { id: input.courseId },
    select: { id: true, title: true },
  });
  if (!course) throw new UserFacingError("Course not found.");

  const storage = await getStorage();
  const uploadKey = tmpKey(input.uploadId);
  if (input.uploadId.startsWith("direct_") &&
    (!input.uploadProof || !await verifyCourseUpload(session.user.id, input.uploadId, input.uploadProof))) {
    throw new UserFacingError("This upload is unavailable.");
  }

  // A staging ID refers to one attachment even if the client retries after a timeout.
  const fileId = input.uploadId;
  const attached = await prisma.courseFile.findUnique({ where: { id: fileId } });
  if (attached) {
    if (attached.courseId !== input.courseId) throw new UserFacingError("This upload is unavailable.");
    return attached;
  }
  const storageKey = buildKey("course-file", {
    courseId: input.courseId,
    fileId,
    ext: COURSE_FILE_EXT,
  });

  let meta;
  try {
    if (storage.promoteZip) {
      meta = await storage.promoteZip(uploadKey, storageKey, Math.min(maxUploadSize(), 2_147_483_648));
    } else {
      const staged = await storage.get(uploadKey);
      meta = staged.meta;
      if (meta.mimeType !== "application/zip") throw new IntegrityError("Invalid ZIP upload.");
      await storage.put(storageKey, staged.stream, meta);
    }
  } catch (error) {
    if (error instanceof NotFoundError) throw new UserFacingError("The upload expired or was already used. Upload the file again.");
    if (error instanceof IntegrityError) throw new UserFacingError("Only ZIP archives can be attached to a course.");
    throw error;
  }

  const file = await prisma.courseFile.create({
    data: {
      id: fileId,
      courseId: input.courseId,
      title: input.title,
      storageKey,
      sizeBytes: meta.sizeBytes,
      mimeType: meta.mimeType,
      checksum: meta.checksum,
    },
  }).catch(async (error: unknown) => {
    const winner = await prisma.courseFile.findUnique({ where: { id: fileId } }).catch(() => null);
    if (winner?.courseId === input.courseId) return winner;
    await storage.delete(storageKey).catch(() => console.error("[storage] Failed to remove an unattached course ZIP."));
    throw error;
  });

  // The parked copy is no longer needed; failure to delete it is a job for
  // the cleanup script, not a reason to fail the promotion.
  try {
    await storage.delete(uploadKey);
  } catch (error) {
    console.error(`[storage] failed to remove tmp upload ${uploadKey}`, error);
  }

  await writeAudit(
    COURSE_AUDIT_ACTIONS.courseFileAdd,
    "CourseFile",
    file.id,
    { actorId: session.user.id },
    { courseId: input.courseId, title: file.title, sizeBytes: file.sizeBytes.toString() },
  );
  return file;
}

/**
 * Remove a course attachment.
 *
 * Counter consistency: the file's DownloadEvents are deleted explicitly in
 * the SAME transaction that removes the row and decrements the counters
 * (docs/02, docs/07). The storage object is deleted AFTER the commit —
 * best-effort, never fatal — because a filesystem delete cannot roll back
 * with a Prisma transaction, and a leftover object is what the cleanup
 * script is for.
 */
export async function deleteCourseFile(courseFileId: string) {
  const session = await assertCanManageCourse();
  const file = await prisma.courseFile.findUnique({
    where: { id: courseFileId },
    select: { id: true, title: true, storageKey: true, downloadCount: true, courseId: true },
  });
  if (!file) throw new UserFacingError("File not found.");

  await prisma.$transaction([
    // FK is onDelete: Restrict — the trail survives its subject by design,
    // so the events are removed here, not by the database.
    prisma.downloadEvent.deleteMany({ where: { courseFileId: file.id } }),
    prisma.courseFile.delete({ where: { id: file.id } }),
    prisma.course.update({
      where: { id: file.courseId },
      data: { downloadCount: { decrement: file.downloadCount } },
    }),
  ]);

  try {
    const storage = await getStorage();
    await storage.delete(file.storageKey);
  } catch (error) {
    console.error(`[storage] failed to remove object ${file.storageKey}`, error);
  }

  await writeAudit(
    COURSE_AUDIT_ACTIONS.courseFileDelete,
    "CourseFile",
    file.id,
    { actorId: session.user.id },
    { courseId: file.courseId, title: file.title },
  );
}

// ---------------------------------------------------------------------------
// Downloads (the `/api/files/[...key]` egress route's business logic)
// ---------------------------------------------------------------------------

/** Everything the egress route needs to serve + count one download. */
export interface DownloadGrant {
  courseFileId: string;
  courseId: string;
  courseTitle: string;
  fileTitle: string;
  mimeType: string;
  storageKey: string;
  sizeBytes: bigint;
}

/**
 * Resolve a storage key to a downloadable course file for one viewer, or
 * `null` when no such (active) file exists. Enrollment — the access fact —
 * is checked HERE, not in the route, so the policy has exactly one
 * implementation.
 */
export async function prepareCourseDownload(
  storageKey: string,
  userId: string,
): Promise<DownloadGrant | null> {
  const file = await prisma.courseFile.findUnique({
    where: { storageKey },
    select: {
      id: true,
      title: true,
      mimeType: true,
      sizeBytes: true,
      storageKey: true,
      courseId: true,
      course: { select: { id: true, title: true, isActive: true } },
    },
  });
  if (file === null || !file.course.isActive) return null;

  const enrollment = await prisma.enrollment.findUnique({
    where: { userId_courseId: { userId, courseId: file.courseId } },
    select: { id: true },
  });
  if (enrollment === null) {
    throw new AuthorizationError("You have not purchased this course.", 403);
  }

  return {
    courseFileId: file.id,
    courseId: file.course.id,
    courseTitle: file.course.title,
    fileTitle: file.title,
    mimeType: file.mimeType,
    storageKey: file.storageKey,
    sizeBytes: file.sizeBytes,
  };
}

/**
 * Record one served download. Counters are denormalized in the same
 * transaction as the fact row (docs/02) — never by a read-side query.
 */
export async function recordCourseDownload(
  grant: DownloadGrant,
  actor: { userId: string; ip?: string; userAgent?: string },
): Promise<void> {
  await prisma.$transaction([
    prisma.downloadEvent.create({
      data: {
        userId: actor.userId,
        courseId: grant.courseId,
        courseFileId: grant.courseFileId,
        ip: actor.ip,
        userAgent: actor.userAgent,
      },
    }),
    prisma.courseFile.update({
      where: { id: grant.courseFileId },
      data: { downloadCount: { increment: 1 } },
    }),
    prisma.course.update({
      where: { id: grant.courseId },
      data: { downloadCount: { increment: 1 } },
    }),
  ]);

  // Audit after the commit: the download happened, and the trail should say
  // so even if a downstream hiccup follows.
  await writeAudit(
    COURSE_AUDIT_ACTIONS.courseDownload,
    "CourseFile",
    grant.courseFileId,
    { actorId: actor.userId, ip: actor.ip },
    { courseId: grant.courseId, title: grant.fileTitle },
  );
}
