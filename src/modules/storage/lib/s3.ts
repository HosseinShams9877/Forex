import { Readable } from "node:stream";
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import { env } from "@/core/config/env";

import { IntegrityError, NotFoundError, StorageAlreadyExistsError, StorageError } from "./errors";
import { classifyKey } from "./keys";
import type { FileMeta, FileStorage, PutMeta, StoredFile } from "./types";
import { sniffMimeType } from "./validation";

async function* webStreamChunks(stream: ReadableStream<Uint8Array>) {
  const reader = stream.getReader();
  try {
    for (;;) {
      const result = await reader.read();
      if (result.done) return;
      yield result.value;
    }
  } finally {
    reader.releaseLock();
  }
}

const checksumHex = (value: string | undefined) => value ? Buffer.from(value, "base64").toString("hex") : null;

/** S3-compatible driver, loaded when the storage factory selects S3. */
export class S3Storage implements FileStorage {
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly publicBaseUrl: string | undefined;

  constructor(opts?: {
    endpoint?: string;
    region?: string;
    bucket?: string;
    accessKeyId?: string;
    secretAccessKey?: string;
    publicBaseUrl?: string;
  }) {
    const endpoint = opts?.endpoint ?? env.S3_ENDPOINT;
    const region = opts?.region ?? env.S3_REGION;
    this.bucket = opts?.bucket ?? env.S3_BUCKET ?? "";
    const accessKeyId = opts?.accessKeyId ?? env.S3_ACCESS_KEY_ID;
    const secretAccessKey = opts?.secretAccessKey ?? env.S3_SECRET_ACCESS_KEY;

    if (!endpoint || !region || !this.bucket || !accessKeyId || !secretAccessKey) {
      // docs/07: a misconfigured deployment must fail loudly, never silently
      // fall back to the local disk.
      throw new StorageError(
        "STORAGE_DRIVER=s3 requires S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY",
      );
    }

    this.client = new S3Client({
      region,
      endpoint,
      credentials: { accessKeyId, secretAccessKey },
      forcePathStyle: true,
      requestChecksumCalculation: "WHEN_REQUIRED",
    });
    this.publicBaseUrl = opts?.publicBaseUrl ?? env.S3_PUBLIC_BASE_URL;
  }

  async put(
    key: string,
    stream: ReadableStream<Uint8Array> | Buffer,
    meta: PutMeta,
    opts?: { replace?: boolean },
  ): Promise<void> {
    try { await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: Buffer.isBuffer(stream) ? stream : Readable.from(webStreamChunks(stream)),
        IfNoneMatch: opts?.replace ? undefined : "*",
        ContentType: meta.mimeType,
        ContentLength:
          meta.sizeBytes !== undefined ? Number(meta.sizeBytes) : undefined,
        // The SDK streams with a chunked signature when the length is unknown;
        // when the caller knows it, ContentLength keeps the upload single-shot.
        ChecksumSHA256: meta.checksum ? Buffer.from(meta.checksum, "hex").toString("base64") : undefined,
      }),
    ); } catch (error) {
      if (error instanceof S3ServiceException && error.$metadata.httpStatusCode === 412) {
        throw new StorageAlreadyExistsError(`Key already exists: ${key}`);
      }
      throw error;
    }
  }

  async get(key: string): Promise<StoredFile> {
    const output = await this.client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
    ).catch((error: unknown) => {
      if (error instanceof S3ServiceException && error.$metadata.httpStatusCode === 404) {
        throw new NotFoundError(`No object at key: ${key}`);
      }
      throw error;
    });
    if (!output.Body) throw new NotFoundError(`No object at key: ${key}`);
    return {
      key,
      stream: output.Body.transformToWebStream(),
      meta: {
        mimeType: output.ContentType ?? "application/octet-stream",
        sizeBytes: output.ContentLength !== undefined ? BigInt(output.ContentLength) : 0n,
        checksum: checksumHex(output.ChecksumSHA256),
      },
    };
  }

  async getRange(key: string, start: number, end: number): Promise<ReadableStream<Uint8Array>> {
    const output = await this.client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: key, Range: `bytes=${start}-${end}` }),
    ).catch((error: unknown) => {
      if (error instanceof S3ServiceException && error.$metadata.httpStatusCode === 404) {
        throw new NotFoundError(`No object at key: ${key}`);
      }
      throw error;
    });
    if (!output.Body) throw new NotFoundError(`No object at key: ${key}`);
    return output.Body.transformToWebStream();
  }

  async metadata(key: string): Promise<FileMeta | null> {
    try {
      const head = await this.client.send(
        new HeadObjectCommand({ Bucket: this.bucket, Key: key }),
      );
      return {
        mimeType: head.ContentType ?? "application/octet-stream",
        sizeBytes: head.ContentLength !== undefined ? BigInt(head.ContentLength) : 0n,
        checksum: checksumHex(head.ChecksumSHA256),
      };
    } catch (error) {
      if (error instanceof S3ServiceException && error.$metadata.httpStatusCode === 404) return null;
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  createZipUploadUrl(key: string, size: number) {
    return this.createUploadUrl(key, size, "application/zip");
  }

  createVideoUploadUrl(key: string, size: number, mime: string) {
    return this.createUploadUrl(key, size, mime);
  }

  private createUploadUrl(key: string, size: number, mime: string) {
    return getSignedUrl(this.client, new PutObjectCommand({
      Bucket: this.bucket, Key: key, ContentType: mime,
      ContentLength: size, IfNoneMatch: "*",
    }), { expiresIn: 900, signableHeaders: new Set(["content-length", "if-none-match"]) });
  }

  promoteZip(sourceKey: string, destinationKey: string, maximumBytes: number) {
    return this.promoteMedia(sourceKey, destinationKey, "application/zip", maximumBytes);
  }

  promoteVideo(sourceKey: string, destinationKey: string, size: number, mime: string) {
    return this.promoteMedia(sourceKey, destinationKey, mime, size, size);
  }

  private async promoteMedia(sourceKey: string, destinationKey: string, mime: string, maximumBytes: number, exactBytes?: number): Promise<FileMeta> {
    const source = { Bucket: this.bucket, Key: sourceKey };
    const head = await this.client.send(new HeadObjectCommand(source)).catch((error: unknown) => {
      if (error instanceof S3ServiceException && error.$metadata.httpStatusCode === 404) {
        throw new NotFoundError("The staged upload is unavailable.");
      }
      throw error;
    });
    if (!head.ETag || !head.ContentLength || head.ContentLength > maximumBytes || (exactBytes !== undefined && head.ContentLength !== exactBytes)) {
      throw new IntegrityError("Invalid staged file size.");
    }
    const prefix = await this.client.send(new GetObjectCommand({ ...source, Range: "bytes=0-15", IfMatch: head.ETag }));
    // Refuse an endpoint that ignores Range before consuming any large body.
    if (!prefix.Body || !prefix.ContentRange || !prefix.ContentLength || prefix.ContentLength > 16) {
      if (prefix.Body instanceof Readable) prefix.Body.destroy();
      throw new IntegrityError("The storage endpoint did not return the file signature range.");
    }
    if (sniffMimeType(await prefix.Body.transformToByteArray()) !== mime) {
      throw new IntegrityError(mime === "application/zip" ? "The uploaded object is not a ZIP archive." : "The uploaded object is not a supported video.");
    }
    await this.client.send(new CopyObjectCommand({
      Bucket: this.bucket, Key: destinationKey,
      CopySource: encodeURIComponent(this.bucket) + "/" + sourceKey.split("/").map(encodeURIComponent).join("/"),
      CopySourceIfMatch: head.ETag, MetadataDirective: "REPLACE", ContentType: mime,
    }));
    return { mimeType: mime, sizeBytes: BigInt(head.ContentLength), checksum: checksumHex(head.ChecksumSHA256) };
  }

  createDownloadUrl(key: string, disposition: string) {
    return getSignedUrl(this.client, new GetObjectCommand({
      Bucket: this.bucket, Key: key, ResponseContentDisposition: disposition,
      ResponseContentType: "application/zip", ResponseCacheControl: "private, no-store",
    }), { expiresIn: 120 });
  }

  createVideoPlaybackUrl(key: string, mime: string) {
    return getSignedUrl(this.client, new GetObjectCommand({
      Bucket: this.bucket, Key: key, ResponseContentType: mime, ResponseContentDisposition: "inline",
    }), { expiresIn: 3600 });
  }

  async exists(key: string): Promise<boolean> {
    return (await this.metadata(key)) !== null;
  }

  getPublicUrl(key: string): string {
    if (classifyKey(key) !== "public-image") {
      throw new StorageError(`getPublicUrl is only for public objects, not: ${key}`);
    }
    if (!this.publicBaseUrl) {
      throw new StorageError(
        "S3 public URLs require S3_PUBLIC_BASE_URL (or serve through /api/files instead)",
      );
    }
    const base = this.publicBaseUrl.endsWith("/") ? this.publicBaseUrl.slice(0, -1) : this.publicBaseUrl;
    return `${base}/${key}`;
  }
}
