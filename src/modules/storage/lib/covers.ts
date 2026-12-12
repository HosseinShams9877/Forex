import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "@/core/config/env";
import { getStorage } from "./factory";
import { buildKey } from "./keys";
import { sniffMimeType } from "./validation";

const localRoot = () => join(process.cwd(), "public", "uploads", "covers");
const storedFilename = /^covers\/([a-z0-9]{64}\.(?:png|jpg|webp))$/;
const extensionByMime: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

export async function storeCoverImage(file: File, fileId: string, mimeType: string) {
  const key = buildKey("cover-image", { fileId, ext: extensionByMime[mimeType] ?? "" });
  if (env.STORAGE_DRIVER === "s3") {
    await (await getStorage()).put(key, file.stream(), { mimeType, sizeBytes: BigInt(file.size), checksum: null });
  } else {
    const directory = localRoot();
    const target = join(directory, key.slice("covers/".length));
    const temporary = target + ".part";
    await mkdir(directory, { recursive: true });
    try {
      await writeFile(temporary, Buffer.from(await file.arrayBuffer()), { flag: "wx" });
      await rename(temporary, target);
    } catch (error) {
      await unlink(temporary).catch(() => undefined);
      throw error;
    }
  }
  return { key, url: `/api/files/${key}` };
}

/** The file API serves runtime uploads immediately, including after next start. */
export async function readLocalCoverImage(key: string) {
  const filename = storedFilename.exec(key)?.[1];
  if (env.STORAGE_DRIVER !== "local" || !filename) return null;

  const bytes = await readFile(join(localRoot(), filename)).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (!bytes) return null;
  const mimeType = sniffMimeType(bytes);
  if (!mimeType || !filename.endsWith(`.${extensionByMime[mimeType]}`)) return null;

  return {
    stream: new Blob([new Uint8Array(bytes)]).stream(),
    meta: { mimeType },
  };
}
