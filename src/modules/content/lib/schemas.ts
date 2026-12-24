import { z } from "zod";
import { optionalPersian } from "@/core/i18n/validation";

/**
 * Zod contracts for the content engine. Every server action and the
 * `/api/views` route handler validate against these; nothing reaches Prisma
 * unvalidated.
 */

// Prisma ids are cuid() — 24 lowercase alphanumeric characters is the typical
// shape; the bounds are deliberately permissive while still rejecting garbage.
const idSchema = z
  .string()
  .trim()
  .min(8)
  .max(60)
  .regex(/^[a-z0-9]+$/i, "Invalid id");

const slugSchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slugs are lowercase letters, digits and dashes");

/** Markdown body cap — generous enough for long-form articles, small enough
 *  to keep request payloads sane. */
const MAX_CONTENT_CHARS = 50_000;

/**
 * Stored paths must be app-relative storage keys (`/api/files/…`, set by the
 * upload flow in phase 4). The leading-slash rule structurally excludes
 * `javascript:` and absolute URLs, so an `<img src>`/`<a href>` built from this
 * value can never carry a dangerous scheme.
 */
const storagePathSchema = z
  .string()
  .trim()
  .max(500)
  .regex(/^\/api\/files\/(?!.*\.\.)[a-z0-9][a-z0-9._/-]*$/i, "Must be a storage path like /api/files/…");

/** Video URLs are the one absolute http(s) value a post can carry —
 *  `new URL()` accepts `javascript:` schemes, so the scheme is checked. */
const safeUrlSchema = z
  .string()
  .trim()
  .max(500)
  .regex(/^https?:\/\/.+$/, "Must be a http(s) URL");

// ---------------------------------------------------------------------------
// Query params (public list pages)
// ---------------------------------------------------------------------------

export const listPostsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  /** `undefined` = all sections; the string form is a section slug. */
  section: slugSchema.optional(),
});

export type ListPostsQuery = z.infer<typeof listPostsQuerySchema>;

// ---------------------------------------------------------------------------
// Sections
// ---------------------------------------------------------------------------

export const createSectionSchema = z.object({
  type: z.enum(["ANALYSIS", "BLOG", "TRADE", "NEWS"]),
  name: z.string().trim().min(1).max(60),
  description: z.string().trim().max(300).optional(),
  nameFa: optionalPersian(60), descriptionFa: optionalPersian(300),
  sortOrder: z.coerce.number().int().min(0).max(10_000).default(0),
});

export const updateSectionSchema = z.object({
  sectionId: idSchema,
  // Renames change the display name only — the slug is set once at creation
  // and stays stable so published URLs never break.
  name: z.string().trim().min(1).max(60).optional(),
  description: z.string().trim().max(300).optional(),
  nameFa: optionalPersian(60), descriptionFa: optionalPersian(300),
  sortOrder: z.coerce.number().int().min(0).max(10_000).optional(),
});

export const deleteSectionSchema = z.object({
  sectionId: idSchema,
});

// ---------------------------------------------------------------------------
// Posts
// ---------------------------------------------------------------------------

const postFieldsSchema = {
  titleFa: optionalPersian(120), excerptFa: optionalPersian(300), contentFa: optionalPersian(MAX_CONTENT_CHARS),
  type: z.enum(["ANALYSIS", "BLOG", "TRADE", "NEWS"]),
  sectionId: idSchema,
  title: z.string().trim().min(1).max(120),
  excerpt: z.string().trim().max(300).optional(),
  content: z.string().trim().min(1).max(MAX_CONTENT_CHARS),
  coverImage: storagePathSchema.optional(),
  videoUrl: safeUrlSchema.or(z.string().regex(/^\/api\/files\/videos\/[a-z0-9_-]{1,64}\.(?:mp4|webm)$/i)).optional(),
  status: z.enum(["DRAFT", "IN_REVIEW", "PUBLISHED"]).default("DRAFT"),
};

export const createPostSchema = z.object(postFieldsSchema);

export const updatePostSchema = z
  .object({
    postId: idSchema,
    // Optimistic-concurrency guard: the editor's copy of `updatedAt`. A stale
    // edit (someone else published/reworded the post in the meantime) fails.
    expectedUpdatedAt: z.coerce.date(),
    ...postFieldsSchema,
    coverImage: storagePathSchema.or(z.literal("").transform(() => null)).optional(),
    videoUrl: postFieldsSchema.videoUrl.unwrap().or(z.literal("").transform(() => null)).optional(),
  })
  .required({ type: true, sectionId: true, title: true, content: true });

export const postActionSchema = z.object({ postId: idSchema });

export const deletePostSchema = z.object({ postId: idSchema });

// ---------------------------------------------------------------------------
// Comments
// ---------------------------------------------------------------------------

export const createCommentSchema = z.object({
  postId: idSchema,
  parentId: idSchema.optional(),
  // Stored raw; escaped at render. Trimmed here so leading/trailing whitespace
  // never counts toward the cap.
  body: z.string().trim().min(1).max(2000),
});

export const deleteCommentSchema = z.object({ commentId: idSchema });

// ---------------------------------------------------------------------------
// Views (`POST /api/views`)
// ---------------------------------------------------------------------------

export const incrementViewSchema = z.object({ postId: idSchema });

export type CreatePostInput = z.infer<typeof createPostSchema>;
export type UpdatePostInput = z.infer<typeof updatePostSchema>;
export type CreateSectionInput = z.infer<typeof createSectionSchema>;
export type UpdateSectionInput = z.infer<typeof updateSectionSchema>;
export type CreateCommentInput = z.infer<typeof createCommentSchema>;
