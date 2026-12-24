import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { Readable } from "node:stream";
import { Transform } from "node:stream";

import { parseJsonWithBigInt, stringifyJson } from "@/core/lib/serialize";

import {
  IntegrityError,
  NotFoundError,
  StorageAlreadyExistsError,
  StorageError,
} from "./errors";
import { classifyKey } from "./keys";
import type { FileMeta, FileStorage, PutMeta, StoredFile } from "./types";

const META_SUFFIX = ".meta.json";
const PART_SUFFIX = ".part";

/**
 * Local filesystem driver (dev default). Objects live under
 * `STORAGE_LOCAL_DIR`; each object carries a `<key>.meta.json` sidecar holding
 * the sniffed MIME type, exact byte count and sha256 checksum.
 *
 * Writes go through a `.part` file that is renamed into place, and the sha256
 * is computed by a counting Transform *while the bytes flow* — so an object
 * only ever becomes visible at its final key with its checksum already known.
 */
export class LocalStorage implements FileStorage {
  private readonly root: string;
  private readonly metadataRoot: string;

  constructor(root: string, metadataRoot = root) {
    // Relative paths resolve against the process cwd (project root for both
    // `next dev`/`next start` and the tsx scripts).
    this.root = resolve(root);
    this.metadataRoot = resolve(metadataRoot);
  }

  async put(
    key: string,
    stream: ReadableStream<Uint8Array> | Buffer,
    meta: PutMeta,
    opts?: { replace?: boolean },
  ): Promise<void> {
    assertSafeKey(key);
    const target = join(this.root, key);
    const metadataPath = this.metaPath(key);
    const part = `${target}${PART_SUFFIX}`;

    if (!opts?.replace && (await pathExists(target))) {
      throw new StorageAlreadyExistsError(`Key already exists: ${key}`);
    }
    await mkdir(dirname(target), { recursive: true });
    if (this.metadataRoot !== this.root) await mkdir(dirname(metadataPath), { recursive: true });

    const hasher = createHash("sha256");
    let byteCount = 0n;
    const counter = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        byteCount += BigInt(chunk.length);
        hasher.update(chunk);
        callback(null, chunk);
      },
    });

    try {
      // `fromWeb` is typed against Node's own ReadableStream type, but the web
      // stream we hold is what the runtime hands us — structurally identical,
      // so the cast is sound (the DOM lib's ReadableStream lacks the async
      // iterator the node type declares, forcing the hop through unknown).
      const source = isBuffer(stream)
        ? Readable.from(stream)
        : Readable.fromWeb(stream as unknown as Parameters<typeof Readable.fromWeb>[0]);
      await finishedPipe(source, counter, createWriteStream(part));
    } catch (err) {
      await silentUnlink(part);
      throw err instanceof StorageError ? err : toStorageError(err);
    }

    if (meta.sizeBytes !== undefined && meta.sizeBytes !== byteCount) {
      await silentUnlink(part);
      throw new IntegrityError(
        `Declared size ${meta.sizeBytes} did not match written ${byteCount} for key ${key}`,
      );
    }
    const checksum = hasher.digest("hex");
    if (meta.checksum !== null && meta.checksum !== undefined && meta.checksum !== checksum) {
      await silentUnlink(part);
      throw new IntegrityError(`Checksum mismatch for key ${key}`);
    }

    await rename(part, target);
    const stored: FileMeta = { mimeType: meta.mimeType, sizeBytes: byteCount, checksum };
    await writeFile(
      metadataPath,
      stringifyJson(stored),
      "utf8",
    ).catch(async (err) => {
      // Object without a sidecar is still readable (falls back to stat), but a
      // failed write should not leave a half-visible object.
      await silentUnlink(target);
      throw toStorageError(err);
    });
  }

  async get(key: string): Promise<StoredFile> {
    assertSafeKey(key);
    const target = join(this.root, key);
    if (!(await pathExists(target))) throw new NotFoundError(`No object at key: ${key}`);
    const meta = (await this.readMeta(key)) ?? {
      // Orphaned object with no sidecar: serve it with a neutral type. The
      // nosniff header on the egress route keeps this from becoming a
      // content-confusion vector.
      mimeType: "application/octet-stream",
      sizeBytes: await sizeOf(target),
      checksum: null,
    };
    const stream = Readable.toWeb(createReadStream(target)) as ReadableStream<Uint8Array>;
    return { key, stream, meta };
  }

  async getRange(key: string, start: number, end: number): Promise<ReadableStream<Uint8Array>> {
    assertSafeKey(key);
    const target = join(this.root, key);
    if (!(await pathExists(target))) throw new NotFoundError(`No object at key: ${key}`);
    return Readable.toWeb(createReadStream(target, { start, end })) as ReadableStream<Uint8Array>;
  }

  async metadata(key: string): Promise<FileMeta | null> {
    assertSafeKey(key);
    const target = join(this.root, key);
    if (!(await pathExists(target))) return null;
    return (await this.readMeta(key)) ?? null;
  }

  async delete(key: string): Promise<void> {
    assertSafeKey(key);
    const target = join(this.root, key);
    await silentUnlink(target);
    await silentUnlink(this.metaPath(key));
  }

  async exists(key: string): Promise<boolean> {
    assertSafeKey(key);
    return pathExists(join(this.root, key));
  }

  getPublicUrl(key: string): string {
    // Local objects are only reachable through the egress route; the policy
    // branch there decides auth. Kept for interface parity with S3Storage.
    if (classifyKey(key) !== "public-image") {
      throw new StorageError(`getPublicUrl is only for public objects, not: ${key}`);
    }
    return `/api/files/${key}`;
  }

  private metaPath(key: string) {
    return join(this.metadataRoot, key) + META_SUFFIX;
  }

  private async readMeta(key: string): Promise<FileMeta | null> {
    try {
      const raw = await readFile(this.metaPath(key), "utf8");
      return parseJsonWithBigInt<FileMeta>(raw, ["sizeBytes"]);
    } catch {
      return null;
    }
  }
}

/** Keys are only ever produced by buildKey/tmpKey; this is defense in depth. */
function assertSafeKey(key: string): void {
  if (key.length === 0 || key.length > 512) throw new StorageError(`Invalid key: ${key}`);
  if (key.startsWith("/") || key.includes("\\")) throw new StorageError(`Invalid key: ${key}`);
  for (const segment of key.split("/")) {
    if (segment === "" || segment === "." || segment === "..") {
      throw new StorageError(`Invalid key: ${key}`);
    }
  }
}

async function pathExists(target: string): Promise<boolean> {
  try {
    return (await stat(target)).isFile();
  } catch {
    return false;
  }
}

async function sizeOf(target: string): Promise<bigint> {
  return BigInt((await stat(target)).size);
}

async function silentUnlink(target: string): Promise<void> {
  try {
    await unlink(target);
  } catch {
    // Deletes are idempotent; a missing object is the desired end state.
  }
}

function isBuffer(stream: ReadableStream<Uint8Array> | Buffer): stream is Buffer {
  return Buffer.isBuffer(stream);
}

function finishedPipe(source: Readable, counter: Transform, sink: NodeJS.WritableStream) {
  return new Promise<void>((resolvePipe, rejectPipe) => {
    source.on("error", rejectPipe);
    counter.on("error", rejectPipe);
    sink.on("error", rejectPipe);
    sink.on("finish", resolvePipe);
    source.pipe(counter).pipe(sink);
  });
}

function toStorageError(err: unknown): StorageError {
  return err instanceof Error ? new StorageError(err.message) : new StorageError(String(err));
}
