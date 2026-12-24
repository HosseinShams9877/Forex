import { headers } from "next/headers";

import { getSession } from "@/core/auth";
import { AuthorizationError } from "@/core/auth/permissions";
import { attachmentDisposition, inlineDisposition } from "@/core/lib/content-disposition";
import { consumeRateLimit } from "@/core/lib/rate-limit";
import {
  egressPolicy,
  getStorage,
  getVideoStorage,
  NotFoundError,
  readLocalCoverImage,
} from "@/modules/storage";
import {
  prepareCourseDownload,
  recordCourseDownload,
  storageKeySchema,
} from "@/modules/courses";

/**
 * File egress — the ONLY way a stored object reaches a browser (docs/07).
 *
 * The route is a thin HTTP adapter: it validates the key, asks the storage
 * module what *kind* of key it is (`egressPolicy`), and hands the rest to
 * the course engine. Access policy (session + enrollment), rate limiting
 * and download counting all live in `modules/courses`, so this file holds no
 * business rules and no second copy of any check.
 *
 * Every response — image or archive — carries `X-Content-Type-Options:
 * nosniff`, because the Content-Type on disk is data we produced, never
 * something the browser should second-guess.
 */

/** Downloads are cheap for the server, valuable to a scraper: 20/min/user. */
const DOWNLOAD_RATE_LIMIT = { max: 20, windowMs: 60 * 1000 };

type Params = { key: string[] };

function notFound(): Response {
  // A generic body: the route must not leak whether the key failed
  // validation, the policy, or the enrollment check.
  return new Response("Not found", { status: 404 });
}

export async function GET(
  request: Request,
  context: { params: Promise<Params> },
): Promise<Response> {
  const { key } = await context.params;
  // The segments come from the URL, so the key is validated even though
  // every key the platform generates is well-formed.
  const parsed = storageKeySchema.safeParse(key.join("/"));
  if (!parsed.success) return notFound();
  const storageKey = parsed.data;

  const policy = egressPolicy(storageKey);
  if (policy.kind === "not-found") return notFound();

  if (policy.kind === "public-image") {
    return serveImage(storageKey);
  }
  if (policy.kind === "public-video") {
    return serveVideo(storageKey, request.headers.get("range"));
  }

  // --- Course file: the download policy is the course engine's job. ---
  const session = await getSession();
  if (!session) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let grant;
  try {
    grant = await prepareCourseDownload(storageKey, session.user.id);
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return Response.json({ error: error.message }, { status: 403 });
    }
    console.error("[files] prepareCourseDownload failed", error);
    return Response.json({ error: "Something went wrong." }, { status: 500 });
  }
  if (grant === null) return notFound();

  // Rate limit BEFORE the fact row: a rejected request is not a download.
  const limit = consumeRateLimit(`download:${session.user.id}`, DOWNLOAD_RATE_LIMIT);
  if (!limit.allowed) {
    return Response.json({ error: "Too many requests" }, { status: 429 });
  }

  const disposition = attachmentDisposition(`${grant.fileTitle}.zip`);
  let stored;
  let downloadUrl: string | undefined;
  try {
    const storage = await getStorage();
    if (storage.createDownloadUrl) {
      if (!await storage.metadata(storageKey)) return notFound();
      downloadUrl = await storage.createDownloadUrl(storageKey, disposition);
    } else {
      stored = await storage.get(storageKey);
    }
  } catch (error) {
    if (error instanceof NotFoundError) return notFound();
    console.error("[files] Storage unavailable.", error);
    return Response.json({ error: "Something went wrong." }, { status: 500 });
  }

  const headerList = await headers();
  try {
    await recordCourseDownload(grant, {
      userId: session.user.id,
      ip: headerList.get("x-forwarded-for")?.split(",")[0]?.trim(),
      userAgent: headerList.get("user-agent") ?? undefined,
    });
  } catch (error) {
    console.error("[files] recordCourseDownload failed", error);
    return Response.json({ error: "Something went wrong." }, { status: 500 });
  }

  if (downloadUrl) return new Response(null, { status: 302, headers: { Location: downloadUrl, "Cache-Control": "private, no-store" } });
  if (!stored) return notFound();
  return new Response(stored.stream, {
    status: 200,
    headers: {
      "Content-Type": stored.meta.mimeType,
      "Content-Disposition": disposition,
      "X-Content-Type-Options": "nosniff",
      // One download = one counted event: nothing about an archive is reusable.
      "Cache-Control": "private, no-store",
    },
  });
}

/** Covers and avatars are page media — inline, sniff-proofed, cacheable. */
async function serveImage(storageKey: string): Promise<Response> {
  let stored;
  try {
    stored = await readLocalCoverImage(storageKey) ?? await (await getStorage()).get(storageKey);
  } catch (error) {
    if (error instanceof NotFoundError) return notFound();
    console.error("[files] storage get failed", error);
    return Response.json({ error: "Something went wrong." }, { status: 500 });
  }

  const filename = storageKey.split("/").pop() ?? "file";
  return new Response(stored.stream, {
    status: 200,
    headers: {
      "Content-Type": stored.meta.mimeType,
      "Content-Disposition": inlineDisposition(filename),
      "X-Content-Type-Options": "nosniff",
      // Public media is content-addressed by its server-generated key, so
      // caching costs nothing and saves a storage round-trip per page view.
      "Cache-Control": "public, max-age=3600",
    },
  });
}


/**
 * Editorial videos — inline, seekable. Browsers fetch video in byte ranges, so
 * a single `bytes=start-end` range is honoured (multi-range requests get the
 * whole file, which the spec allows).
 */
async function serveVideo(storageKey: string, rangeHeader: string | null): Promise<Response> {
  let storage;
  let meta;
  try {
    storage = await getVideoStorage(storageKey);
    meta = await storage.metadata(storageKey);
  } catch (error) {
    console.error("[files] storage metadata failed", error);
    return Response.json({ error: "Something went wrong." }, { status: 500 });
  }
  if (!meta || !meta.mimeType.startsWith("video/")) return notFound();

  const size = Number(meta.sizeBytes);
  const baseHeaders = {
    "Content-Type": meta.mimeType,
    "Content-Disposition": inlineDisposition(storageKey.split("/").pop() ?? "video"),
    "X-Content-Type-Options": "nosniff",
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=3600",
  };

  const match = rangeHeader && storage.getRange ? /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim()) : null;
  try {
    if (storage.createVideoPlaybackUrl) {
      const url = await storage.createVideoPlaybackUrl(storageKey, meta.mimeType);
      return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "no-store" } });
    }
    if (match && size > 0 && (match[1] || match[2])) {
      let start: number;
      let end: number;
      if (match[1]) {
        start = Number(match[1]);
        end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
      } else {
        start = Math.max(size - Number(match[2]), 0);
        end = size - 1;
      }
      if (start > end || start >= size) {
        return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
      }
      const stream = await storage.getRange!(storageKey, start, end);
      return new Response(stream, {
        status: 206,
        headers: { ...baseHeaders, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) },
      });
    }
    const stored = await storage.get(storageKey);
    return new Response(stored.stream, { status: 200, headers: { ...baseHeaders, "Content-Length": String(size) } });
  } catch (error) {
    if (error instanceof NotFoundError) return notFound();
    console.error("[files] video read failed", error);
    return Response.json({ error: "Something went wrong." }, { status: 500 });
  }
}
