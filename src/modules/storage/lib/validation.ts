import type { UploadPurpose } from "./types";

export type { UploadPurpose };

/**
 * Upload validation chain (docs/07, steps 2–5). Everything here is a pure
 * function so the smoke suite can cover the policy without a server.
 *
 * The client-supplied Content-Type is never trusted: the sniffed type is the
 * authoritative one.
 */

export const EXTENSION_ALLOWLIST: Record<UploadPurpose, readonly string[]> = {
  "course-file": ["zip"],
  "cover-image": ["png", "jpg", "jpeg", "webp"],
  avatar: ["png", "jpg", "jpeg", "webp"],
  "post-video": ["mp4", "webm"],
};

/** Sniffed MIME types accepted per purpose (subset of SNIFF_TO_MIME values). */
export const ALLOWED_MIME_TYPES: Record<UploadPurpose, readonly string[]> = {
  "course-file": ["application/zip"],
  "cover-image": ["image/png", "image/jpeg", "image/webp"],
  avatar: ["image/png", "image/jpeg", "image/webp"],
  "post-video": ["video/mp4", "video/webm"],
};

/** Editorial video cap — videos stream through the egress route with Range support. */
export const MAX_VIDEO_BYTES = 200 * 1024 * 1024;

/**
 * Magic-byte signatures (first 16 bytes are read; each entry may carry a gap,
 * used by RIFF…WEBP whose type name sits at offset 8).
 */
const SIGNATURES: ReadonlyArray<{ bytes: ReadonlyArray<number | null>; mimeType: string }> = [
  { bytes: [0x50, 0x4b, 0x03, 0x04], mimeType: "application/zip" },
  { bytes: [0x50, 0x4b, 0x05, 0x06], mimeType: "application/zip" }, // empty archive
  { bytes: [0x50, 0x4b, 0x07, 0x08], mimeType: "application/zip" }, // spanned archive
  { bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], mimeType: "image/png" },
  { bytes: [0xff, 0xd8, 0xff], mimeType: "image/jpeg" },
  {
    // RIFF<4-byte size>WEBP — `null` matches any byte (the little-endian size).
    bytes: [0x52, 0x49, 0x46, 0x46, null, null, null, null, 0x57, 0x45, 0x42, 0x50],
    mimeType: "image/webp",
  },
  // ISO-BMFF: <4-byte box size>ftyp<brand>. Image brands are excluded below.
  { bytes: [null, null, null, null, 0x66, 0x74, 0x79, 0x70], mimeType: "video/mp4" },
  // EBML header (Matroska/WebM).
  { bytes: [0x1a, 0x45, 0xdf, 0xa3], mimeType: "video/webm" },
];

/** ftyp brands that are still images (HEIC/AVIF), never videos. */
const IMAGE_FTYP_BRANDS = ["avif", "avis", "heic", "heix", "hevc", "hevx", "mif1", "msf1"];

export const SNIFF_BYTES = 16;

/** Sniffs the MIME type from the first bytes; null = unknown type. */
export function sniffMimeType(bytes: Uint8Array): string | null {
  if (bytes.length === 0) return null;
  for (const sig of SIGNATURES) {
    if (sig.bytes.length > bytes.length) continue;
    if (!sig.bytes.every((b, i) => b === null || bytes[i] === b)) continue;
    if (sig.mimeType === "video/mp4") {
      const brand = String.fromCharCode(...bytes.slice(8, 12));
      if (bytes.length < 12 || IMAGE_FTYP_BRANDS.includes(brand)) return null;
    }
    return sig.mimeType;
  }
  return null;
}

/** Lowercased extension without the dot, or null when there is none. */
export function fileExtension(filename: string): string | null {
  const dot = filename.lastIndexOf(".");
  if (dot < 0 || dot === filename.length - 1) return null;
  const ext = filename.slice(dot + 1).toLowerCase();
  return /^[a-z0-9]+$/.test(ext) ? ext : null;
}

/**
 * Extensions that must never be stored, regardless of the sniffed type or the
 * purpose — a `.exe` named `.zip` (or a genuine `.exe` under any name) is
 * rejected before a single byte is written.
 */
const FORBIDDEN_EXTENSIONS = [
  "exe",
  "svg", // script-capable
  "js",
  "mjs",
  "html",
  "htm",
  "bat",
  "cmd",
  "com",
  "jar",
  "sh",
  "msi",
  "dll",
  "ps1",
];

export type UploadRejectionReason = "bad-purpose" | "missing-file" | "extension" | "sniff" | "size";

export interface UploadRejection {
  /** HTTP status the route should return. */
  status: 400 | 413 | 415;
  /** Generic, non-revealing message safe to send to clients. */
  message: string;
  reason: UploadRejectionReason;
}

export interface UploadCandidate {
  purpose: UploadPurpose;
  filename: string;
  /** Sniffed MIME type (null = unknown signature). */
  sniffedMimeType: string | null;
  /** -1 when the size is not yet known (streaming); the cap still applies once it is. */
  sizeBytes: number;
}

/**
 * Runs the full validation chain *except* the mid-stream size cap, which is
 * enforced on the request stream itself (a buffered check would defeat the
 * point: no temp file may ever exceed the cap).
 */
export function validateUpload(candidate: UploadCandidate): UploadRejection | null {
  const { purpose, filename, sniffedMimeType, sizeBytes } = candidate;

  const ext = fileExtension(filename);
  if (ext === null || !EXTENSION_ALLOWLIST[purpose].includes(ext)) {
    return { status: 415, message: "Unsupported file type.", reason: "extension" };
  }
  if (FORBIDDEN_EXTENSIONS.includes(ext)) {
    return { status: 415, message: "Unsupported file type.", reason: "extension" };
  }
  if (filenameHasForbiddenShape(filename)) {
    return { status: 415, message: "Unsupported file type.", reason: "extension" };
  }
  if (sizeBytes === 0 || sniffedMimeType === null || !ALLOWED_MIME_TYPES[purpose].includes(sniffedMimeType)) {
    return { status: 415, message: "Unsupported file type.", reason: "sniff" };
  }
  const cap = purpose === "course-file"
    ? maxUploadSize()
    : Math.min(purpose === "post-video" ? MAX_VIDEO_BYTES : 4 * 1024 * 1024, maxUploadSize());
  if (sizeBytes > 0 && sizeBytes > cap) {
    return { status: 413, message: "File is too large.", reason: "size" };
  }
  return null;
}

/**
 * The declared cap. Indirected through a function so tests can stub the env
 * read — the real value comes from UPLOAD_MAX_FILE_SIZE (default 2 GB).
 */
export function maxUploadSize(): number {
  return Number(process.env.UPLOAD_MAX_FILE_SIZE) > 0
    ? Number(process.env.UPLOAD_MAX_FILE_SIZE)
    : 2_147_483_648;
}

/**
 * Display names may carry at most one dot (the extension). "archive.zip.exe"
 * and "photo.png.svg" are therefore rejected outright (docs/07 step 5) — the
 * risk is a viewer trusting the visible name over the sniffed type.
 */
export function filenameHasForbiddenShape(filename: string): boolean {
  const base = basename(filename);
  const dots = base.split(".").length - 1;
  return dots > 1;
}

/** Path separators, drive letters and control characters never reach a display name. */
export function sanitizeDisplayName(filename: string, maxLength = 120): string | null {
  let base = basename(filename);
  base = base.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  if (base.length === 0) return null;
  if (filenameHasForbiddenShape(base)) return null;
  const ext = fileExtension(base);
  if (ext !== null && FORBIDDEN_EXTENSIONS.includes(ext)) return null;
  if (base.length > maxLength) {
    // Trim the leading part, never the extension — the name stays usable.
    const ext = fileExtension(base);
    if (ext === null) {
      base = base.slice(0, maxLength);
    } else {
      const head = base.slice(0, base.length - ext.length - 1);
      base = `${head.slice(-(maxLength - ext.length - 1))}.${ext}`;
    }
  }
  return base;}

function basename(filename: string): string {
  const slash = Math.max(filename.lastIndexOf("/"), filename.lastIndexOf("\\"));
  return slash < 0 ? filename : filename.slice(slash + 1);
}
