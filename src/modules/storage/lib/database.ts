import { createHash } from "node:crypto";
import { prisma } from "@/core/db";
import { Prisma } from "@/core/db/generated/client";
import { IntegrityError, NotFoundError, StorageAlreadyExistsError } from "./errors";
import type { FileMeta, FileStorage, PutMeta, PutOptions, StoredFile } from "./types";

const selectMeta = { mimeType: true, sizeBytes: true, checksum: true };

export const MAX_DATABASE_FILE_BYTES = 4 * 1024 * 1024;

async function readBytes(input: ReadableStream<Uint8Array> | Buffer) {
  if (Buffer.isBuffer(input)) {
    if (input.length > MAX_DATABASE_FILE_BYTES) throw new IntegrityError("File is too large.");
    return Buffer.from(input);
  }
  const reader = input.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_DATABASE_FILE_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new IntegrityError("File is too large.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, size);
}

export class DatabaseStorage implements FileStorage {
  async put(key: string, input: ReadableStream<Uint8Array> | Buffer, meta: PutMeta, options?: PutOptions) {
    const bytes = await readBytes(input);
    const sizeBytes = BigInt(bytes.byteLength);
    const checksum = createHash("sha256").update(bytes).digest("hex");
    if ((meta.sizeBytes !== undefined && sizeBytes !== meta.sizeBytes) || (meta.checksum && checksum !== meta.checksum)) {
      throw new IntegrityError("File size or checksum mismatch.");
    }
    const object = { key, bytes, mimeType: meta.mimeType, sizeBytes, checksum };
    try {
      if (options?.replace) {
        await prisma.mediaObject.upsert({ where: { key }, create: object, update: { ...object, createdAt: new Date() } });
      } else {
        await prisma.mediaObject.create({ data: object, select: { key: true } });
      }
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new StorageAlreadyExistsError("The file already exists.");
      }
      throw error;
    }
  }

  async get(key: string): Promise<StoredFile> {
    const row = await prisma.mediaObject.findUnique({ where: { key }, select: { ...selectMeta, bytes: true } });
    if (!row) throw new NotFoundError("File not found.");
    const { bytes, ...meta } = row;
    return { key, meta, stream: new Blob([new Uint8Array(bytes)]).stream() };
  }

  async getRange(key: string, start: number, end: number) {
    const row = await prisma.mediaObject.findUnique({ where: { key }, select: { bytes: true } });
    if (!row) throw new NotFoundError("File not found.");
    return new Blob([new Uint8Array(row.bytes.subarray(start, end + 1))]).stream();
  }

  metadata(key: string): Promise<FileMeta | null> {
    return prisma.mediaObject.findUnique({ where: { key }, select: selectMeta });
  }

  async exists(key: string) {
    return (await prisma.mediaObject.count({ where: { key } })) > 0;
  }

  async delete(key: string) {
    await prisma.mediaObject.deleteMany({ where: { key } });
  }
}
