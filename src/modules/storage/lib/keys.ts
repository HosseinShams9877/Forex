import { EXTENSION_ALLOWLIST, UploadPurpose } from "./validation";

/**
 * Key construction and classification.
 *
 * Path traversal is structurally impossible here: every segment of a built key
 * is either a server-generated id matching `ID_PATTERN` or an extension taken
 * from the per-purpose allowlist. Sanitizing user input can never produce a
 * safe key because user input never participates in building one.
 */

export type StorageScope = "courses" | "covers" | "avatars" | "videos" | "tmp";

const SCOPE_OF_PURPOSE: Record<UploadPurpose, StorageScope> = {
  "course-file": "courses",
  "cover-image": "covers",
  avatar: "avatars",
  "post-video": "videos",
};

/** Server-generated ids (cuid, upload tokens, user ids) — the only id shape a key may carry. */
export const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export interface BuildKeyContext {
  /** Required for `course-file` keys: scopes the file under its course. */
  courseId?: string;
  /** Required for `avatar` keys: scopes the avatar under its user. */
  userId?: string;
  /** Server-generated unique id for this object. */
  fileId: string;
  /** Extension, validated against the purpose's allowlist. */
  ext: string;
}

/**
 * `buildKey("course-file", {courseId, fileId, ext})` → `courses/<courseId>/<fileId>.<ext>`
 * `buildKey("cover-image", {fileId, ext})`        → `covers/<fileId>.<ext>`
 * `buildKey("avatar", {userId, fileId, ext})`     → `avatars/<userId>/<fileId>.<ext>`
 */
export function buildKey(purpose: UploadPurpose, ctx: BuildKeyContext): string {
  const ext = validateExtension(purpose, ctx.ext);
  if (!ID_PATTERN.test(ctx.fileId)) throw new Error(`Invalid fileId for storage key: ${ctx.fileId}`);

  const scope = SCOPE_OF_PURPOSE[purpose];
  if (purpose === "course-file") {
    if (ctx.courseId === undefined || !ID_PATTERN.test(ctx.courseId)) {
      throw new Error("course-file keys require a valid courseId");
    }
    return `${scope}/${ctx.courseId}/${ctx.fileId}.${ext}`;
  }
  if (purpose === "avatar") {
    if (ctx.userId === undefined || !ID_PATTERN.test(ctx.userId)) {
      throw new Error("avatar keys require a valid userId");
    }
    return `${scope}/${ctx.userId}/${ctx.fileId}.${ext}`;
  }
  return `${scope}/${ctx.fileId}.${ext}`;
}

/** Where an accepted upload lands until the owning module action promotes it. */
export function tmpKey(uploadId: string): string {
  if (!ID_PATTERN.test(uploadId)) throw new Error(`Invalid uploadId: ${uploadId}`);
  return `tmp/${uploadId}`;
}

/** Egress policy class — see lib/policy.ts. */
export type KeyClass = "course-file" | "public-image" | "public-video" | "tmp";

/**
 * Classify a key for the egress route. Returns `null` for anything that is not
 * a recognized scope prefix, which includes every traversal attempt: the only
 * legal keys come from `buildKey` / `tmpKey`.
 */
export function classifyKey(key: string): KeyClass | null {
  if (key.startsWith("courses/")) return "course-file";
  if (key.startsWith("covers/") || key.startsWith("avatars/")) return "public-image";
  if (/^videos\/[A-Za-z0-9_-]{1,64}\.(?:mp4|webm)$/.test(key)) return "public-video";
  if (key.startsWith("tmp/")) return "tmp";
  return null;
}

/**
 * Splits `courses/<courseId>/<fileId>.<ext>` back into its parts. Returns null
 * unless every segment matches the shape buildKey() can produce.
 */
export function parseCourseKey(key: string): { courseId: string; fileId: string } | null {
  const rest = key.slice("courses/".length);
  const slash = rest.indexOf("/");
  if (slash < 0) return null;
  const courseId = rest.slice(0, slash);
  const fileSegment = rest.slice(slash + 1);
  const dot = fileSegment.lastIndexOf(".");
  if (dot < 0) return null;
  const fileId = fileSegment.slice(0, dot);
  const ext = fileSegment.slice(dot + 1);
  if (!ID_PATTERN.test(courseId) || !ID_PATTERN.test(fileId)) return null;
  if (!EXTENSION_ALLOWLIST["course-file"].includes(ext)) return null;
  return { courseId, fileId };
}

function validateExtension(purpose: UploadPurpose, ext: string): string {
  const normalized = ext.toLowerCase().replace(/^\./, "");
  if (!EXTENSION_ALLOWLIST[purpose].includes(normalized)) {
    throw new Error(`Extension "${ext}" is not allowed for purpose "${purpose}"`);
  }
  return normalized;
}
