import { NextResponse } from "next/server";
import { z } from "zod";

import { can, getSession, type Permission } from "@/core/auth";
import { generateToken } from "@/core/lib/crypto";
import { isSameOriginPost } from "@/core/lib/origin-check";
import { consumeRateLimit } from "@/core/lib/rate-limit";
import { databaseUploadLimit, getStorage, MAX_VIDEO_BYTES, maxUploadSize, sanitizeDisplayName, signAvatarUpload, SNIFF_BYTES, sniffMimeType, storeCoverImage, storePostVideo, tmpKey, validateUpload } from "@/modules/storage";

/**
 * Upload endpoint (docs/07). Accepts multipart/form-data with `purpose` and
 * `file`, validates the stream before any bytes are committed to storage, and
 * parks private uploads under `tmp/<uploadId>`. Public editorial images are
 * stored at a permanent key so editors can preview them before saving.
 *
 * The size cap is enforced *on the request stream*, not after parsing: a
 * counting transform aborts the body the moment it passes the cap, so the
 * upload dies mid-stream and no temp file ever exceeds it.
 */

const purposeSchema = z.enum(["course-file", "cover-image", "avatar", "post-video"]);

/** Per-purpose privilege floor (the permission catalogue lives in core/auth). */
const PRIVILEGE_FOR_PURPOSE: Record<
  z.infer<typeof purposeSchema>,
  Permission | null
> = {
  "course-file": "course.manage",
  "cover-image": "content.author",
  "post-video": "content.author",
  // An avatar is the user's own; the session itself is the only requirement.
  avatar: null,
};

/** Uploads are expensive — a tight per-user window, shared across purposes. */
const UPLOAD_RATE_LIMIT = { max: 30, windowMs: 10 * 60_000 };

export async function POST(request: Request): Promise<Response> {
  // 1. Cross-site uploads through a victim's browser are not our form.
  if (!(await isSameOriginPost())) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // 2. Size cap — short-circuit a lying or absent Content-Length, then count
  //    the real bytes as they arrive.
  const video = new URL(request.url).searchParams.get("purpose") === "post-video";
  if (video && !can(session.user, "content.author")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const cap = Math.min(maxUploadSize(), databaseUploadLimit() + 65536, process.env.VERCEL === "1" ? 4_350_000 : video ? MAX_VIDEO_BYTES + 65536 : maxUploadSize());
  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > cap) {
    return NextResponse.json({ error: "File is too large." }, { status: 413 });
  }

  let streamAborted = false;
  let received = 0;
  const counter = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      received += chunk.length;
      if (received > cap) {
        streamAborted = true;
        controller.error(new Error("upload exceeds size cap"));
        return;
      }
      controller.enqueue(chunk);
    },
  });

  const wrapped = new Request(request.url, {
    method: "POST",
    headers: request.headers,
    body: request.body?.pipeThrough(counter),
    // Required by the fetch spec for streaming request bodies; absent from the
    // DOM lib's RequestInit, so the property is declared alongside it.
    duplex: "half",
  } as RequestInit & { duplex?: "half" });

  let formData: FormData;
  try {
    formData = await wrapped.formData();
  } catch {
    if (streamAborted) {
      return NextResponse.json({ error: "File is too large." }, { status: 413 });
    }
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  // 3. Purpose + file shape.
  const purpose = purposeSchema.safeParse(formData.get("purpose"));
  if (!purpose.success) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  // 4. Authorization — checked before sniffing so a 403 never costs IO.
  const required = PRIVILEGE_FOR_PURPOSE[purpose.data];
  if (required && !can(session.user, required)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (file.size > databaseUploadLimit()) {
    return NextResponse.json({ error: "Files can be up to 4 MB with database storage." }, { status: 413 });
  }

  // 5. Rate limit — per user, after auth so anonymous floods can't fill it.
  const limit = consumeRateLimit(`upload:${session.user.id}`, UPLOAD_RATE_LIMIT);
  if (!limit.allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  // 6. Sniff the first bytes (File#slice reads the already-parsed part only).
  const head = new Uint8Array(await file.slice(0, SNIFF_BYTES).arrayBuffer());
  const sniffedMimeType = sniffMimeType(head);
  const rejection = validateUpload({
    purpose: purpose.data,
    filename: file.name,
    sniffedMimeType,
    sizeBytes: file.size,
  });
  if (rejection) {
    return NextResponse.json({ error: rejection.message }, { status: rejection.status });
  }
  // validateUpload already rejected an unknown sniff; this makes the narrowing
  // visible to the compiler (and is honest defense if the chain ever widens).
  if (sniffedMimeType === null) {
    return NextResponse.json({ error: "Unsupported file type." }, { status: 415 });
  }

  const displayName = sanitizeDisplayName(file.name);
  if (!displayName) {
    // validateUpload already rejected the dangerous shapes; a name that
    // sanitizes to nothing is simply unusable.
    return NextResponse.json({ error: "Invalid file name" }, { status: 400 });
  }

  // 7. Publish validated editorial media or stage a private upload.
  const uploadId = generateToken();
  if (purpose.data === "cover-image") {
    try {
      const { key, url } = await storeCoverImage(file, uploadId, sniffedMimeType);
      return NextResponse.json({
        uploadId, storageKey: key, url, mimeType: sniffedMimeType, sizeBytes: String(file.size), displayName,
      });
    } catch (error) {
      console.error("[uploads] Editorial image storage failed.", error);
      return NextResponse.json({ error: "Upload failed" }, { status: 500 });
    }
  }
  if (purpose.data === "post-video") {
    try {
      const { key, url } = await storePostVideo(file, uploadId, sniffedMimeType);
      return NextResponse.json({
        uploadId, storageKey: key, url, mimeType: sniffedMimeType, sizeBytes: String(file.size), displayName,
      });
    } catch (error) {
      console.error("[uploads] Editorial video storage failed.", error);
      return NextResponse.json({ error: "Upload failed" }, { status: 500 });
    }
  }
  const storageKey = tmpKey(uploadId);

  try {
    const storage = await getStorage();
    await storage.put(storageKey, file.stream(), {
      mimeType: sniffedMimeType,
      sizeBytes: BigInt(file.size),
      checksum: null,
    });
  } catch {
    return NextResponse.json({ error: "Upload failed" }, { status: 500 });
  }

  return NextResponse.json({
    uploadId,
    ...(purpose.data === "avatar" && { proof: await signAvatarUpload(session.user.id, uploadId) }),
    storageKey,
    mimeType: sniffedMimeType,
    // BigInt cannot live in a JSON response; the client treats this as an
    // opaque byte count (src/core/lib/serialize.ts is the other boundary).
    sizeBytes: String(received || file.size),
    displayName,
  });
}
