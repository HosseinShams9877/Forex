import { z } from "zod";
import { optionalPersian } from "@/core/i18n/validation";

/**
 * Zod contracts for the course engine. Every server action and the
 * `/api/files/[...key]` egress route validate against these; nothing reaches
 * Prisma or storage unvalidated.
 */

// Prisma ids are cuid(); upload ids are generateToken() output (64 chars of
// [A-Za-z0-9]). Both shapes fall inside these permissive bounds.
const idSchema = z
  .string()
  .trim()
  .min(8)
  .max(64)
  .regex(/^[a-z0-9_-]+$/i, "Invalid id");

/** ISO 4217 — the currency a course is priced in. */
const currencySchema = z
  .string()
  .trim()
  .length(3, "Currency must be a 3-letter ISO code")
  .regex(/^[A-Z]{3}$/, "Currency must be a 3-letter ISO code (e.g. USD)");

/**
 * Admin-facing price as a *decimal string* ("49.90"), never a float: money is
 * integer minor units everywhere in the platform (src/core/lib/money.ts), and
 * the string→minor-units conversion happens once, in the service layer, via
 * `parseMoneyAmount` (which also handles zero-decimal currencies).
 */
const priceSchema = z
  .string()
  .trim()
  .min(1)
  .max(20)
  .regex(/^\d+(?:\.\d{1,2})?$/, "Enter a price like 49.90");

/**
 * Stored cover paths are app-relative storage URLs (`/api/files/…`, set by the
 * upload flow). The leading-slash rule structurally excludes `javascript:`
 * and absolute URLs, so an `<img src>` built from this value can never carry
 * a dangerous scheme.
 */
const coverPathSchema = z
  .string()
  .trim()
  .max(500)
  .regex(/^\/api\/files\/(?!.*\.\.)[a-z0-9][a-z0-9._/-]*$/i, "Must be a storage path like /api/files/…");

const includeItemsSchema = z
  .array(z.string().trim().min(1).max(120))
  .max(30, "At most 30 “what's included” items");

/** Markdown body cap — same budget as posts. */
const MAX_DESCRIPTION_CHARS = 50_000;

// ---------------------------------------------------------------------------
// Courses
// ---------------------------------------------------------------------------

const courseFieldsSchema = {
  titleFa: optionalPersian(120), descriptionFa: optionalPersian(MAX_DESCRIPTION_CHARS),
  includeItemsFa: z.array(z.string().trim().max(120)).max(30).optional(),
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(MAX_DESCRIPTION_CHARS),
  price: priceSchema,
  currency: currencySchema.default("USD"),
  coverImage: coverPathSchema.optional(),
  sortOrder: z.coerce.number().int().min(0).max(10_000).default(0),
  includeItems: includeItemsSchema.optional(),
};

export const createCourseSchema = z.object({
  ...courseFieldsSchema,
  isActive: z.union([z.boolean(), z.literal("true"), z.literal("false")]).transform((value) => value === true || value === "true").optional(),
});

export const updateCourseSchema = z
  .object({
    courseId: idSchema,
    // Optimistic-concurrency guard: the editor's copy of `updatedAt`. A stale
    // edit (someone else changed the course in the meantime) fails.
    expectedUpdatedAt: z.coerce.date(),
    ...courseFieldsSchema,
    coverImage: coverPathSchema.or(z.literal("").transform(() => null)).optional(),
    /**
     * HTML checkboxes submit their value or nothing at all, and FormData
     * coerces neither — a literal "false" string must not become `true`.
     */
    isActive: z
      .union([z.boolean(), z.literal("true"), z.literal("false")])
      .optional()
      .transform((value) => (typeof value === "boolean" ? value : value === "true")),
  })
  .required({ title: true, description: true, price: true });

export const toggleCourseActiveSchema = z.object({ courseId: idSchema });

export const deleteCourseSchema = z.object({ courseId: idSchema });

// ---------------------------------------------------------------------------
// Course files (promotion of a parked upload into a course attachment)
// ---------------------------------------------------------------------------

export const addCourseFileSchema = z.object({
  courseId: idSchema,
  // `uploadId` names the tmp/<uploadId> object the upload route parked.
  uploadId: idSchema,
  uploadProof: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  title: z.string().trim().min(1).max(160),
});

export const deleteCourseFileSchema = z.object({ courseFileId: idSchema });

// ---------------------------------------------------------------------------
// Downloads (`GET /api/files/[...key]`)
// ---------------------------------------------------------------------------

/**
 * A storage key as it appears in a URL path segment. Every key the platform
 * generates matches this (`courses/<id>/<id>.zip`, `covers/<id>.png`,
 * `avatars/<id>/<id>.png`); the egress route still validates, because the
 * segment comes from the request path.
 *
 * The negative lookahead bars `..` outright — without it the character class
 * would happily accept `courses/../../etc/passwd`, and only the deeper
 * `egressPolicy` check would catch it. The schema is the route's Zod gate, so
 * it carries that rule itself.
 */
export const storageKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(300)
  .regex(/^(?!.*\.\.)[a-z0-9][a-z0-9._/-]*$/i, "Invalid file key");

/** Public listing pages accept only a page cursor, like the content pillars. */
export const listCoursesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});

export type CreateCourseInput = z.infer<typeof createCourseSchema>;
export type UpdateCourseInput = z.infer<typeof updateCourseSchema>;
export type AddCourseFileInput = z.infer<typeof addCourseFileSchema>;
export type ListCoursesQuery = z.infer<typeof listCoursesQuerySchema>;
