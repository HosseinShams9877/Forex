import { z } from "zod";
import { can, getSession } from "@/core/auth";
import { generateToken } from "@/core/lib/crypto";
import { isSameOriginPost } from "@/core/lib/origin-check";
import { consumeRateLimit } from "@/core/lib/rate-limit";
import { databaseUploadLimit, getStorage, maxUploadSize, signCourseUpload, tmpKey, validateUpload } from "@/modules/storage";

const prepare = z.object({ filename: z.string().min(1).max(255), size: z.number().int().positive().max(2_147_483_648) });
const respond = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  if (!await isSameOriginPost()) return respond({ error: "Forbidden" }, 403);
  const session = await getSession();
  if (!session) return respond({ error: "Unauthorized" }, 401);
  if (!can(session.user, "course.manage")) return respond({ error: "Administrator access required." }, 403);
  const input = prepare.safeParse(await request.json().catch(() => null));
  if (!input.success) return respond({ error: "Choose a ZIP file." }, 400);
  const { filename, size } = input.data;
  if (size > databaseUploadLimit()) return respond({ error: "Files can be up to 4 MB with database storage." }, 413);
  const rejection = validateUpload({ purpose: "course-file", filename, sniffedMimeType: "application/zip", sizeBytes: size });
  if (rejection || size > maxUploadSize()) return respond({ error: rejection?.message ?? "File is too large." }, rejection?.status ?? 413);

  try {
    const storage = await getStorage();
    if (!storage.createZipUploadUrl) return respond({ mode: "proxy" });
    if (!consumeRateLimit(`upload:${session.user.id}`, { max: 10, windowMs: 600_000 }).allowed) {
      return respond({ error: "Too many requests" }, 429);
    }
    const uploadId = `direct_${generateToken().slice(0, 56)}`;
    const [url, proof] = await Promise.all([
      storage.createZipUploadUrl(tmpKey(uploadId), size), signCourseUpload(session.user.id, uploadId),
    ]);
    return respond({ mode: "direct", uploadId, url, proof });
  } catch {
    return respond({ error: "Upload failed. Try again." }, 500);
  }
}
