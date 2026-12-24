/**
 * Storage abstraction — see docs/07-storage-contract.md.
 *
 * The app never names a driver; it calls `getStorage()` from the module index.
 * Keys are always server-generated (lib/keys.ts); no user-controlled segment
 * ever reaches the filesystem or the object store.
 */

export type UploadPurpose = "course-file" | "cover-image" | "avatar" | "post-video";

/** Metadata attached to every stored object (kept in a sidecar / object tags). */
export interface FileMeta {
  mimeType: string;
  sizeBytes: bigint;
  checksum: string | null; // sha256 hex, computed by the driver during put()
}

/**
 * What `put()` accepts. `sizeBytes` may be omitted when the driver counts the
 * bytes itself; when it is provided, the driver verifies it against what it
 * actually wrote and rejects the object on mismatch.
 */
export type PutMeta = Omit<FileMeta, "sizeBytes"> & { sizeBytes?: bigint };

export interface PutOptions {
  /** Overwrite an existing object at this key. Default is to throw. */
  replace?: boolean;
}

export interface StoredFile {
  key: string;
  stream: ReadableStream<Uint8Array>;
  meta: FileMeta;
}

export interface FileStorage {
  /** Write bytes to a key; overwrites only if `replace` is true. */
  put(
    key: string,
    stream: ReadableStream<Uint8Array> | Buffer,
    meta: PutMeta,
    opts?: PutOptions,
  ): Promise<void>;

  /** Stream a file back out; throws NotFoundError if missing. */
  get(key: string): Promise<StoredFile>;

  /** Direct browser URL or signed URL; only meaningful for public files. */
  getPublicUrl?(key: string): string;
  /** Optional direct transfer operations for cloud object storage. */
  createZipUploadUrl?(key: string, size: number): Promise<string>;
  promoteZip?(sourceKey: string, destinationKey: string, maximumBytes: number): Promise<FileMeta>;
  createDownloadUrl?(key: string, disposition: string): Promise<string>;
  createVideoUploadUrl?(key: string, size: number, mime: string): Promise<string>;
  promoteVideo?(sourceKey: string, destinationKey: string, size: number, mime: string): Promise<FileMeta>;
  createVideoPlaybackUrl?(key: string, mime: string): Promise<string>;

  /** Stream an inclusive byte range — used for seekable video playback. */
  getRange?(key: string, start: number, end: number): Promise<ReadableStream<Uint8Array>>;

  metadata(key: string): Promise<FileMeta | null>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
}
