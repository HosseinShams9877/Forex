/**
 * Maintenance for orphaned uploads on disk or in PostgreSQL.
 *
 * `/api/uploads` parks every accepted file at `tmp/<uploadId>`, and
 * `addCourseFile` promotes (then deletes) the one it consumes. Anything left
 * behind — an abandoned form, a crash between upload and promote, a rejected
 * title — sits there forever. This script sweeps it.
 *
 * On disk their age is read from the filesystem mtime. The sweep
 * is run by hand (`npx tsx scripts/cleanup-orphan-uploads.ts --hours=2`,
 * default 6 hours). Nothing under `tmp/` is ever served by the egress route,
 * so an old object is wasted disk, not a security hole.
 *
 * Run: npx tsx scripts/cleanup-orphan-uploads.ts
 */
import { readdir, stat, unlink } from "node:fs/promises";
import { join, resolve } from "node:path";

import { env } from "../src/core/config/env";

const DEFAULT_OLDER_THAN_HOURS = 6;

async function main() {
  const hours = parseHours(process.argv.slice(2));
  const dryRun = process.argv.includes("--dry-run");
  const root = resolve(env.STORAGE_LOCAL_DIR, "tmp");
  const cutoff = Date.now() - hours * 60 * 60 * 1000;

  if (env.STORAGE_DRIVER === "database") {
    const { prisma } = await import("../src/core/db");
    try {
      const where = { key: { startsWith: "tmp/" }, createdAt: { lte: new Date(cutoff) } };
      const count = dryRun ? await prisma.mediaObject.count({ where }) : (await prisma.mediaObject.deleteMany({ where })).count;
      console.log(`Database tmp sweep: ${dryRun ? "would remove" : "removed"} ${count}.`);
    } finally {
      await prisma.$disconnect();
    }
    return;
  }

  let entries: string[];
  try {
    entries = await readdir(root);
  } catch {
    console.log(`no tmp/ directory at ${root} — nothing to clean.`);
    return;
  }

  let removed = 0;
  let kept = 0;
  for (const entry of entries) {
    const target = join(root, entry);
    const info = await stat(target).catch(() => null);
    if (info === null || !info.isFile()) continue;
    if (info.mtimeMs > cutoff) {
      kept += 1;
      continue;
    }
    if (dryRun) {
      removed += 1;
      continue;
    }
    await unlink(target);
    // The meta sidecar written by LocalStorage.put; deleting a missing file is
    // a no-op, and a bare object without one still cleans up.
    await unlink(`${target}.meta.json`).catch(() => {});
    removed += 1;
  }

  console.log(`tmp sweep (older than ${hours}h): ${dryRun ? "would remove" : "removed"} ${removed}, kept ${kept}.`);
}

function parseHours(args: string[]): number {
  const match = args.find((a) => a.startsWith("--hours="))?.split("=")[1];
  const parsed = match === undefined ? DEFAULT_OLDER_THAN_HOURS : Number(match);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    console.error(`Invalid --hours value: "${match}" — expected a positive number.`);
    process.exit(1);
  }
  return parsed;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
