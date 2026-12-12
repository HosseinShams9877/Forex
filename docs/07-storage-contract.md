# 07 — File Upload & Storage Abstraction

## Interface

```ts
// modules/storage/lib/types.ts

interface FileMeta { mimeType: string; sizeBytes: bigint; checksum: string }

interface StoredFile { key: string; meta: FileMeta }

interface FileStorage {
  /** Write bytes to a key; overwrites only if `replace` is true. */
  put(key: string, stream: ReadableStream<Uint8Array> | Buffer, meta: FileMeta, opts?: { replace?: boolean }): Promise<void>;

  /** Stream a file back out; throws NotFoundError if missing. */
  get(key: string): Promise<{ stream: ReadableStream<Uint8Array>; meta: FileMeta }>;

  /** Direct browser URL or signed URL; only for public files (covers, avatars). */
  getPublicUrl?(key: string): string;

  metadata(key: string): Promise<FileMeta | null>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
}
```

Implementations: `LocalStorage` (dev, default) and `S3Storage` (prod, `@aws-sdk/client-s3`
lazily imported — dependency added only when `STORAGE_DRIVER=s3`). The app never references
either by name; it calls `getStorage()` from the module index.

## Key generation (path traversal is structurally impossible)

```ts
buildKey(purpose: "course-file" | "cover-image" | "avatar", ctx: { courseId?: string; fileId: string; ext: string })
// → `courses/<courseId>/<fileId>.zip`, `covers/<fileId>.png`, `avatars/<userId>/<fileId>.png`
```

- Every path segment is a server-generated id or a validated extension from an allowlist.
  **No user-controlled segment reaches the filesystem/S3 key — ever.**
- Original filenames are kept only as metadata (`CourseFile.title`) for display in the
  Content-Disposition header — sanitized, and used solely as the download's suggested name.

## Validation chain (applied before bytes are written)

1. **Size**: requests are streamed with a cap (`UPLOAD_MAX_FILE_SIZE`, default 2 GB).
   Covers and avatars also have a per-file cap of 4 MiB.
2. **Extension allowlist** from config:
   - `course-file` → `zip` only
   - `cover-image` / `avatar` → `png, jpg, jpeg, webp`
3. **Magic-byte sniff** (first 16 bytes, `file-type`-style local signatures; no shell-outs):
   - `zip` → `PK\x03\x04`; image types verified by their headers.
   The client-supplied `Content-Type` is ignored.
4. **Checksum**: sha256 computed during the stream, stored on `CourseFile.checksum`.
5. **Filename**: sanitized for display; `.exe`, `.svg` (script), and double extensions are
   rejected outright regardless of sniffed type.

Rejected uploads return `415 / 413 / 400`. Avatars and course ZIPs are staged under
`tmp/<uploadId>` and promoted by their module actions. Editorial images are stored
immediately with a public URL so authors can preview them or insert them into Markdown.
Locally, the bytes live in `public/uploads/covers/`. On S3 they live under `covers/`.
Include that local directory in backups alongside the database and private storage.

## Egress: how files reach the browser

| File class | LocalStorage (dev) | S3 (prod) |
| --- | --- | --- |
| course ZIP (paid) | `GET /api/files/[...key]` — checks session + enrollment, streams with `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff` | signed URL (5-min TTL) — the route redirects to it; same auth check first |
| cover / avatar | same route, public policy branch | same route, public policy branch |

- The route handler looks up the key's class (`courses/**` vs `avatars/**` vs `covers/**`) to
  pick the policy — a tiny, testable policy function in `modules/storage/lib/policy.ts`.
- Downloads are **logged** (`DownloadEvent`) and counts incremented in the same transaction,
  before the stream starts, so the analytics never miss an in-flight cancel.
- Range requests: supported for video-style streaming later; v1 serves whole files.
  Egress responses are streamed straight from the driver, so they arrive with
  `Transfer-Encoding: chunked` and no `Content-Length` — the framework's route-handler
  layer pipes every response, and a declared `Content-Length` is silently dropped. The
  client learns the byte count from the file's library card (from `CourseFile.sizeBytes`)
  instead.

## Course file deletion

`deleteCourseFile` → verify no active? (v1 allows any time): delete storage object, delete
row, decrement counts in one transaction. Storage failure after row deletion leaves an
orphan object (logged, not fatal) — the cleanup script reconciles.
