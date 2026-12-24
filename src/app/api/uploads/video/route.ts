import { z } from "zod";
import { can, getSession } from "@/core/auth";
import { generateToken, hmacHex, verifyHmacHex } from "@/core/lib/crypto";
import { isSameOriginPost } from "@/core/lib/origin-check";
import { consumeRateLimit } from "@/core/lib/rate-limit";
import { buildKey, databaseUploadLimit, getStorage, IntegrityError, MAX_VIDEO_BYTES, maxUploadSize, NotFoundError, tmpKey } from "@/modules/storage";

const video = z.object({ extension: z.enum(["mp4", "webm"]), size: z.number().int().positive().max(MAX_VIDEO_BYTES) });
const inputSchema = z.discriminatedUnion("step", [
  video.extend({ step: z.literal("prepare") }),
  video.extend({ step: z.literal("finish"), id: z.string().regex(/^[a-z0-9]{64}$/), proof: z.string().regex(/^[a-f0-9]{64}$/) }),
]);
const mimeTypes = { mp4: "video/mp4", webm: "video/webm" };

function error(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

export async function POST(request: Request) {
  if (!await isSameOriginPost()) return error("Forbidden", 403);
  const user = (await getSession())?.user;
  if (!user) return error("Unauthorized", 401);
  if (!can(user, "content.author")) return error("Forbidden", 403);
  const parsed = inputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return error("Choose a supported video up to 200 MB.", 400);
  const input = parsed.data;
  if (input.size > databaseUploadLimit()) return error("Files can be up to 4 MB with database storage.", 413);
  if (input.size > maxUploadSize()) return error("File is too large.", 413);

  try {
    const storage = await getStorage();
    if (!storage.createVideoUploadUrl || !storage.promoteVideo) {
      return input.step === "prepare" ? Response.json({ mode: "local" }) : error("Upload failed", 400);
    }
    const mime = mimeTypes[input.extension];
    const id = input.step === "prepare" ? generateToken() : input.id;
    const claim = `video-upload:${user.id}:${id}:${input.extension}:${input.size}`;
    const temporary = tmpKey(id);
    if (input.step === "prepare") {
      if (!consumeRateLimit(`upload:${user.id}`, { max: 30, windowMs: 600_000 }).allowed) return error("Too many requests", 429);
      const [url, proof] = await Promise.all([storage.createVideoUploadUrl(temporary, input.size, mime), hmacHex(claim)]);
      return Response.json({ mode: "direct", url, id, proof, mime });
    }
    if (!await verifyHmacHex(claim, input.proof)) return error("Forbidden", 403);
    const key = buildKey("post-video", { fileId: id, ext: input.extension });
    if (!await storage.exists(key)) {
      await storage.promoteVideo(temporary, key, input.size, mime);
      await storage.delete(temporary).catch((cause) => console.warn("[video] Temporary cleanup failed", cause));
    }
    return Response.json({ url: `/api/files/${key}` });
  } catch (cause) {
    if (cause instanceof IntegrityError) return error("Unsupported file type.", 415);
    if (cause instanceof NotFoundError) return error("Upload failed. Try again.", 404);
    console.error("[video] Storage request failed", cause);
    return error("Upload failed", 500);
  }
}
