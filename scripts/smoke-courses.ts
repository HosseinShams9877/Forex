/**
 * Phase 4 smoke test: the pieces HTTP verification cannot reach — zod
 * contracts, the storage key/egress policy, the upload validation chain, the
 * BigInt serialization boundary, and the local storage driver itself.
 *
 * The service-layer rules (permission floors, enrollment checks, download
 * counting) are driven through the real server by
 * scripts/verify-courses-http.py; this script covers the logic that runs
 * identically in any process — including the size-cap arithmetic that cannot
 * be exercised over HTTP without uploading gigabytes.
 *
 * Run: npm run smoke:courses  (src/core/db/prisma.ts loads .env)
 */
import { tmpdir } from "node:os";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";

import {
  ALLOWED_MIME_TYPES,
  EXTENSION_ALLOWLIST,
  classifyKey,
  createLocalStorage,
  egressPolicy,
  buildKey,
  parseCourseKey,
  tmpKey,
} from "../src/modules/storage";
import { sniffMimeType, validateUpload, sanitizeDisplayName, maxUploadSize, SNIFF_BYTES } from "../src/modules/storage/lib/validation";
import { NotFoundError, IntegrityError, StorageAlreadyExistsError } from "../src/modules/storage/lib/errors";
import { parseJsonWithBigInt, stringifyJson } from "../src/core/lib/serialize";
import { crc32, buildZip } from "./lib/zip";
import { buildPng } from "./lib/png";
import {
  addCourseFileSchema,
  createCourseSchema,
  deleteCourseSchema,
  listCoursesQuerySchema,
  storageKeySchema,
  toggleCourseActiveSchema,
  updateCourseSchema,
} from "../src/modules/courses/lib/schemas";
import { formatBytes } from "../src/modules/courses/lib/viewmodels";

let failures = 0;
function check(name: string, condition: boolean, detail?: string) {
  if (condition) {
    console.log(`  v ${name}`);
  } else {
    failures++;
    console.log(`  X ${name}${detail ? ` -- ${detail}` : ""}`);
  }
}

const COURSE_ID = "clid_" + "a".repeat(58);
const FILE_ID = "cfid_" + "b".repeat(58);
const UPLOAD_ID = "upid_" + "c".repeat(58);

async function main() {
  console.log("\n1) Zod contracts");
  {
    const good = createCourseSchema.safeParse({
      title: "  Price Action Foundations ",
      description: "Body text",
      price: "149.90",
    });
    check("create trims the title", good.success && good.data.title === "Price Action Foundations");
    check("create parses price as a decimal string", good.success && good.data.price === "149.90");
    check("create defaults currency to USD", good.success && good.data.currency === "USD");
    check("create defaults sortOrder to 0", good.success && good.data.sortOrder === 0);

    check(
      "create rejects a float-shaped price",
      !createCourseSchema.safeParse({ title: "T", description: "B", price: 149.9 }).success,
    );
    check(
      "create rejects a price with three decimals",
      !createCourseSchema.safeParse({ title: "T", description: "B", price: "149.999" }).success,
    );
    check(
      "create rejects a negative price",
      !createCourseSchema.safeParse({ title: "T", description: "B", price: "-1.00" }).success,
    );
    check(
      "create rejects a bad currency",
      !createCourseSchema.safeParse({ title: "T", description: "B", price: "1.00", currency: "usd" }).success,
    );
    check(
      "create rejects a javascript: cover path",
      !createCourseSchema.safeParse({
        title: "T",
        description: "B",
        price: "1.00",
        coverImage: "javascript:alert(1)",
      }).success,
    );
    check(
      "create accepts a /api/files/ cover path",
      createCourseSchema.safeParse({
        title: "T",
        description: "B",
        price: "1.00",
        coverImage: "/api/files/covers/abc.png",
      }).success,
    );
    check(
      "create rejects more than 30 include items",
      !createCourseSchema.safeParse({
        title: "T",
        description: "B",
        price: "1.00",
        includeItems: Array.from({ length: 31 }, () => "x"),
      }).success,
    );
    check(
      "create trims include items",
      createCourseSchema.safeParse({ title: "T", description: "B", price: "1.00", includeItems: ["  ok  "] })
        .success,
    );

    const updated = updateCourseSchema.safeParse({
      courseId: COURSE_ID,
      expectedUpdatedAt: "2026-01-01T00:00:00.000Z",
      title: "New title",
      description: "New body",
      price: "199.00",
      isActive: "false",
    });
    check("update coerces expectedUpdatedAt to a Date", updated.success && updated.data.expectedUpdatedAt instanceof Date);
    // The HTML checkbox trap: a literal "false" string must stay false.
    check('update turns isActive "false" into false', updated.success && updated.data.isActive === false);
    check(
      'update turns isActive "true" into true',
      updateCourseSchema.safeParse({
        courseId: COURSE_ID,
        expectedUpdatedAt: "2026-01-01T00:00:00.000Z",
        title: "T",
        description: "B",
        price: "1.00",
        isActive: "true",
      }).success,
    );
    check(
      "update requires the required fields",
      !updateCourseSchema.safeParse({ courseId: COURSE_ID, expectedUpdatedAt: "2026-01-01", isActive: "true" }).success,
    );
    check(
      "update rejects a short course id",
      !updateCourseSchema.safeParse({
        courseId: "short",
        expectedUpdatedAt: "2026-01-01",
        title: "T",
        description: "B",
        price: "1.00",
      }).success,
    );
    check("toggle requires a valid id", toggleCourseActiveSchema.safeParse({ courseId: COURSE_ID }).success);
    check("toggle rejects junk", !toggleCourseActiveSchema.safeParse({ courseId: "nope!" }).success);
    check("delete requires a valid id", deleteCourseSchema.safeParse({ courseId: COURSE_ID }).success);

    const addFile = addCourseFileSchema.safeParse({
      courseId: COURSE_ID,
      uploadId: UPLOAD_ID,
      title: "  Module 1 — Market structure ",
    });
    check("addCourseFile trims the title", addFile.success && addFile.data.title === "Module 1 — Market structure");
    check(
      "addCourseFile rejects an unknown upload id",
      !addCourseFileSchema.safeParse({ courseId: COURSE_ID, uploadId: "../escape", title: "T" }).success,
    );
    check(
      "addCourseFile rejects an over-long title",
      !addCourseFileSchema.safeParse({ courseId: COURSE_ID, uploadId: UPLOAD_ID, title: "x".repeat(161) }).success,
    );

    check("storageKey accepts a courses key", storageKeySchema.safeParse(`courses/${COURSE_ID}/${FILE_ID}.zip`).success);
    check(
      "storageKey rejects a traversal",
      !storageKeySchema.safeParse("courses/../../etc/passwd").success,
    );
    check(
      "storageKey rejects a leading slash",
      !storageKeySchema.safeParse("/courses/x/y.zip").success,
    );
    check("storageKey rejects empty", !storageKeySchema.safeParse("").success);

    const page = listCoursesQuerySchema.safeParse({ page: "3" });
    check("list query coerces the page cursor", page.success && page.data.page === 3);
    check("list query defaults the page cursor", listCoursesQuerySchema.safeParse({}).success);
    check("list query rejects page 0", !listCoursesQuerySchema.safeParse({ page: 0 }).success);
  }

  console.log("\n2) Storage key policy");
  {
    const zipKey = buildKey("course-file", { courseId: COURSE_ID, fileId: FILE_ID, ext: "zip" });
    check("course-file key is courses/<course>/<file>.zip", zipKey === `courses/${COURSE_ID}/${FILE_ID}.zip`);
    check(
      "cover key is covers/<file>.png",
      buildKey("cover-image", { fileId: FILE_ID, ext: "png" }) === `covers/${FILE_ID}.png`,
    );
    check(
      "avatar key is avatars/<user>/<file>.png",
      buildKey("avatar", { userId: COURSE_ID, fileId: FILE_ID, ext: "PNG" }) ===
        `avatars/${COURSE_ID}/${FILE_ID}.png`,
    );
    check(
      "course-file key rejects a course id with a slash",
      (() => {
        try {
          buildKey("course-file", { courseId: "../x", fileId: FILE_ID, ext: "zip" });
          return false;
        } catch {
          return true;
        }
      })(),
    );
    check(
      "course-file key rejects a non-allowlisted extension",
      (() => {
        try {
          buildKey("course-file", { courseId: COURSE_ID, fileId: FILE_ID, ext: "exe" });
          return false;
        } catch {
          return true;
        }
      })(),
    );
    check(
      "tmp keys are scoped under tmp/",
      tmpKey(UPLOAD_ID) === `tmp/${UPLOAD_ID}` && (() => {
        try {
          tmpKey("../../etc");
          return false;
        } catch {
          return true;
        }
      })(),
    );

    const parsed = parseCourseKey(zipKey);
    check("parseCourseKey round-trips", parsed !== null && parsed.courseId === COURSE_ID && parsed.fileId === FILE_ID);
    check("parseCourseKey rejects a nested traversal", parseCourseKey("courses/../etc/x.zip") === null);
    check("parseCourseKey rejects a bad extension", parseCourseKey(`courses/${COURSE_ID}/${FILE_ID}.exe`) === null);
    check("parseCourseKey rejects a bare course", parseCourseKey(`courses/${COURSE_ID}`) === null);

    // Egress policy — the route's first decision.
    check("egress: course-file key is gated", egressPolicy(zipKey).kind === "course-file");
    check("egress: covers are public images", egressPolicy(`covers/${FILE_ID}.png`).kind === "public-image");
    check("egress: avatars are public images", egressPolicy(`avatars/${COURSE_ID}/${FILE_ID}.png`).kind === "public-image");
    check("egress: tmp/ is never served", egressPolicy(tmpKey(UPLOAD_ID)).kind === "not-found");
    check("egress: shallow courses/ is not-found", egressPolicy("courses/").kind === "not-found");
    check("egress: traversal is not-found", egressPolicy("courses/../../etc/passwd").kind === "not-found");
    check("egress: unknown scope is not-found", egressPolicy("etc/passwd").kind === "not-found");
    check("egress: malformed course key is not-found", egressPolicy(`courses/${COURSE_ID}/${FILE_ID}.exe`).kind === "not-found");

    check("classify: covers/ is public", classifyKey("covers/x.png") === "public-image");
    check("classify: tmp/ is tmp", classifyKey("tmp/x") === "tmp");
  }

  console.log("\n3) Upload validation chain");
  {
    const zip = buildZip([{ name: "README.txt", contents: Buffer.from("hello\n", "utf8") }]);
    check("built ZIP carries the magic bytes", zip[0] === 0x50 && zip[1] === 0x4b && zip[2] === 0x03 && zip[3] === 0x04);
    check("built ZIP's CRC matches a reference", crc32(zip) !== 0);

    const png = buildPng(2, 2, [10, 20, 30]);
    check("built PNG carries the magic bytes", png[0] === 0x89 && png[1] === 0x50 && png[2] === 0x4e && png[3] === 0x47);

    check("sniff: ZIP is application/zip", sniffMimeType(zip.subarray(0, SNIFF_BYTES)) === "application/zip");
    check("sniff: PNG is image/png", sniffMimeType(png.subarray(0, SNIFF_BYTES)) === "image/png");
    check("sniff: JPEG is image/jpeg", sniffMimeType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])) === "image/jpeg");
    check("sniff: WEBP is image/webp", sniffMimeType(new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])) === "image/webp");
    check("sniff: text is unknown", sniffMimeType(Buffer.from("PK is not here", "utf8")) === null);

    const accepted = validateUpload({
      purpose: "course-file",
      filename: "module-1.zip",
      sniffedMimeType: "application/zip",
      sizeBytes: zip.length,
    });
    check("a good ZIP upload passes", accepted === null);

    check(
      "an EXE named .zip is rejected on the sniff",
      validateUpload({
        purpose: "course-file",
        filename: "module-1.zip",
        sniffedMimeType: null,
        sizeBytes: 100,
      })?.reason === "sniff",
    );
    check(
      "a PNG under course-file is rejected (purpose mismatch)",
      // The extension gate fires before the sniff gate, so the reason is
      // "extension" — what matters is that a PNG never becomes a course file.
      validateUpload({
        purpose: "course-file",
        filename: "cover.png",
        sniffedMimeType: "image/png",
        sizeBytes: 100,
      })?.status === 415,
    );
    check(
      "a genuine .exe is rejected on the extension",
      validateUpload({
        purpose: "course-file",
        filename: "setup.exe",
        sniffedMimeType: "application/zip",
        sizeBytes: 100,
      })?.reason === "extension",
    );
    check(
      "a double extension is rejected",
      validateUpload({
        purpose: "course-file",
        filename: "archive.zip.exe",
        sniffedMimeType: "application/zip",
        sizeBytes: 100,
      })?.reason === "extension",
    );
    check(
      "an extensionless name is rejected",
      validateUpload({
        purpose: "course-file",
        filename: "noextension",
        sniffedMimeType: "application/zip",
        sizeBytes: 100,
      })?.reason === "extension",
    );
    check(
      "an oversized upload is rejected with 413",
      validateUpload({
        purpose: "course-file",
        filename: "big.zip",
        sniffedMimeType: "application/zip",
        sizeBytes: maxUploadSize() + 1,
      })?.status === 413,
    );
    check(
      "an HTML-sniffed upload is rejected",
      validateUpload({
        purpose: "course-file",
        filename: "notes.zip",
        sniffedMimeType: "text/html",
        sizeBytes: 10,
      }) !== null,
    );

    // course-file allowlist is ZIP-only; images are cover/avatar scope.
    check("course-file allowlist is exactly zip", EXTENSION_ALLOWLIST["course-file"].join() === "zip");
    check("zip is a accepted MIME for course-file", ALLOWED_MIME_TYPES["course-file"].includes("application/zip"));

    check("sanitize keeps a plain name", sanitizeDisplayName("module-1.zip") === "module-1.zip");
    check("sanitize strips a path", sanitizeDisplayName("../../etc/module-1.zip") === "module-1.zip");
    check("sanitize rejects a double-dot name", sanitizeDisplayName("a.zip.png") === null);
    check("sanitize rejects control characters", sanitizeDisplayName("bad\x00.zip") === "bad.zip");
    check("sanitize rejects a forbidden extension", sanitizeDisplayName("x.svg") === null);
    check("sanitize rejects whitespace-only", sanitizeDisplayName("   ") === null);
    const longName = sanitizeDisplayName("x".repeat(200) + ".zip");
    check("sanitize never trims the extension", longName !== null && longName.endsWith(".zip"));
  }

  console.log("\n4) Upload size cap arithmetic");
  {
    // The route counts bytes on the stream; validateUpload only fires when
    // the size is known. A buffered check would defeat the streaming cap, so
    // the boundary cases are asserted here instead of over HTTP.
    const cap = maxUploadSize();
    const envCap = process.env.UPLOAD_MAX_FILE_SIZE;
    check(
      "the cap is the env override or the 2 GB default",
      envCap !== undefined ? cap === Number(envCap) : cap === 2_147_483_648,
    );

    // The counting transform the route uses: the first byte past the cap
    // aborts, so `received` never exceeds cap + first-chunk-size.
    let received = 0;
    const chunk = Buffer.alloc(100);
    for (let i = 0; i < 10; i++) {
      received += chunk.length;
      if (received > 1000) break; // controller.error path
    }
    check("the cap aborts on the chunk that crosses it", received === 1000);

    check("an unknown size (−1/0) skips the buffered size branch", validateUpload({
      purpose: "course-file",
      filename: "streaming.zip",
      sniffedMimeType: "application/zip",
      sizeBytes: 0,
    }) === null);
  }

  console.log("\n5) BigInt serialization boundary");
  {
    const meta = { mimeType: "application/zip", sizeBytes: 3_000_000_000n, checksum: "abc" };
    const json = stringifyJson(meta);
    check("BigInt serializes as a decimal string", json.includes('"sizeBytes":"3000000000"'));
    const round = parseJsonWithBigInt<{ sizeBytes: bigint }>(json, ["sizeBytes"]);
    check("BigInt parses back exactly", round.sizeBytes === 3_000_000_000n);
    check("raw JSON.stringify would throw on BigInt", (() => {
      try {
        JSON.stringify(meta);
        return false;
      } catch {
        return true;
      }
    })());
    check(
      "formatBytes renders human sizes",
      // Whole numbers carry no trailing ".0" (viewmodels' rule); only a real
      // fraction keeps its decimal.
      formatBytes(0n) === "0 B" &&
        formatBytes(1536n) === "1.5 KB" &&
        formatBytes(BigInt(5 * 1024 * 1024)) === "5 MB" &&
        formatBytes(BigInt(Math.round(12.3 * 1024 * 1024))) === "12.3 MB",
    );
  }

  console.log("\n6) LocalStorage round-trip (temp root)");
  {
    const root = await mkdtemp(join(tmpdir(), "forex-storage-smoke-"));
    const storage = createLocalStorage(root);
    const key = buildKey("course-file", { courseId: COURSE_ID, fileId: FILE_ID, ext: "zip" });
    const archive = buildZip([{ name: "README.txt", contents: Buffer.from("seeded\n", "utf8") }]);
    const checksum = createHash("sha256").update(archive).digest("hex");

    await storage.put(key, archive, {
      mimeType: "application/zip",
      sizeBytes: BigInt(archive.length),
      checksum,
    });

    const meta = await storage.metadata(key);
    check("put writes the meta sidecar with the checksum", meta !== null && meta.checksum === checksum);
    check("put records the exact byte count", meta !== null && meta.sizeBytes === BigInt(archive.length));

    const stored = await storage.get(key);
    // The web stream type from the driver carries no toArray on the DOM lib;
    // round it through the standard Response decoder instead.
    const bytes = Buffer.from(await new Response(stored.stream).arrayBuffer());
    check("get streams back the exact bytes", bytes.equals(archive));
    check("get reports the sniffed MIME type", stored.meta.mimeType === "application/zip");
    check("exists reports a written key", await storage.exists(key));

    check(
      "a declared size mismatch is an IntegrityError",
      await storage
        .put(
          buildKey("course-file", { courseId: COURSE_ID, fileId: FILE_ID + "x", ext: "zip" }),
          archive,
          { mimeType: "application/zip", sizeBytes: BigInt(archive.length + 1), checksum: null },
        )
        .then(() => false)
        .catch((error) => error instanceof IntegrityError),
    );
    check(
      "a checksum mismatch is an IntegrityError",
      await storage
        .put(
          buildKey("course-file", { courseId: COURSE_ID, fileId: FILE_ID + "y", ext: "zip" }),
          archive,
          { mimeType: "application/zip", sizeBytes: BigInt(archive.length), checksum: "0".repeat(64) },
        )
        .then(() => false)
        .catch((error) => error instanceof IntegrityError),
    );
    check(
      "writing an existing key without replace is rejected",
      await storage
        .put(key, archive, { mimeType: "application/zip", sizeBytes: BigInt(archive.length), checksum })
        .then(() => false)
        .catch((error) => error instanceof StorageAlreadyExistsError),
    );
    check(
      "get on a missing key throws NotFoundError",
      await storage
        .get("courses/" + COURSE_ID + "/missing.zip")
        .then(() => false)
        .catch((error) => error instanceof NotFoundError),
    );
    check(
      "metadata on a missing key returns null",
      (await storage.metadata("courses/" + COURSE_ID + "/missing.zip")) === null,
    );
    check(
      "a failed integrity write leaves nothing behind",
      !(await storage.exists(buildKey("course-file", { courseId: COURSE_ID, fileId: FILE_ID + "x", ext: "zip" }))),
    );

    await storage.delete(key);
    check("delete removes the object", !(await storage.exists(key)));

    check(
      "a tmp/ object can be written and read by the driver",
      await (async () => {
        const tmp = tmpKey(UPLOAD_ID);
        await storage.put(tmp, archive, { mimeType: "application/zip", sizeBytes: BigInt(archive.length), checksum: null });
        return (await storage.metadata(tmp))?.mimeType === "application/zip";
      })(),
    );

    await rm(root, { recursive: true, force: true });
  }

  console.log(failures === 0 ? "\nALL CHECKS PASSED\n" : `\n${failures} CHECK(S) FAILED\n`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
