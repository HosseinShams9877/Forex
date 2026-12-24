/**
 * Storage module — public surface. Cross-module imports must go through this
 * barrel (src may not reach into lib/ subpaths — see eslint.config.mjs).
 */

export { createLocalStorage, databaseUploadLimit, getStorage } from "./lib/factory";
export { storeCoverImage, storePostVideo, readLocalCoverImage, getVideoStorage } from "./lib/covers";
export { LocalStorage } from "./lib/local";
export {
  buildKey,
  classifyKey,
  ID_PATTERN,
  parseCourseKey,
  tmpKey,
  type BuildKeyContext,
  type KeyClass,
  type StorageScope,
} from "./lib/keys";
export { egressPolicy, type EgressPolicy } from "./lib/policy";
export { signAvatarUpload, verifyAvatarUpload, signCourseUpload, verifyCourseUpload } from "./lib/upload-proof";
export {
  ALLOWED_MIME_TYPES,
  EXTENSION_ALLOWLIST,
  fileExtension,
  filenameHasForbiddenShape,
  maxUploadSize,
  MAX_VIDEO_BYTES,
  sanitizeDisplayName,
  sniffMimeType,
  SNIFF_BYTES,
  validateUpload,
  type UploadCandidate,
  type UploadRejection,
  type UploadRejectionReason,
} from "./lib/validation";
export {
  NotFoundError,
  StorageAlreadyExistsError,
  StorageError,
  IntegrityError,
} from "./lib/errors";
export type {
  FileMeta,
  FileStorage,
  PutMeta,
  PutOptions,
  StoredFile,
  UploadPurpose,
} from "./lib/types";
