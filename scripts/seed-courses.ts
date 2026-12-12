/**
 * Phase 4 course seed — the catalog, its files and one enrollment.
 *
 * Idempotent: courses are upserted on `slug`, include items are replaced on
 * rerun, course files are upserted on `storageKey` (the storage driver's
 * `replace` flag lets the object be rewritten), and the admin enrollment is
 * `upsert` on `userId_courseId`. Run after `npm run seed:content` (courses
 * need no content rows, but the admin comes from `npm run create-admin`).
 *
 * ZIP payloads and cover PNGs are written through the real `getStorage()`, so
 * the seed exercises the same driver the app uses — including the checksum and
 * declared-size checks in LocalStorage.put. Archives are opened by the seeded
 * README entries, not by file reads, so a rerun overwrites cleanly.
 *
 * Run: npm run seed:courses  (src/core/db/prisma.ts loads .env)
 */
import { createHash } from "node:crypto";

import { prisma } from "../src/core/db/prisma";
import { generateToken } from "../src/core/lib/crypto";
import { buildPng } from "./lib/png";
import { buildZip } from "./lib/zip";
import { getStorage, buildKey } from "../src/modules/storage";

interface SeedFile {
  title: string;
  entries: { name: string; body: string }[];
}

interface SeedCourse {
  slug: string;
  title: string;
  description: string;
  priceCents: number;
  sortOrder: number;
  isActive: boolean;
  purchaseCount: number;
  cover: [number, number, number];
  includeItems: string[];
  files: SeedFile[];
}

const COURSES: SeedCourse[] = [
  {
    slug: "price-action-foundations",
    title: "Price Action Foundations",
    description: [
      "Most traders drown their charts in indicators before they learn to read price. This course does the opposite: everything you need to trade off structure alone.",
      "",
      "## What you will learn",
      "",
      "- How markets move between equilibrium and imbalance",
      "- Candlestick context — reading the *footprint*, not the shape",
      "- Drawing levels that other traders are watching too",
      "- A repeatable daily routine, from scan to entry",
      "",
      "## Format",
      "",
      "Six modules, each with a worksheet and a recorded walkthrough. The bundled archives hold every chart, worksheet and cheat sheet — download them once, keep them forever.",
      "",
      "> The chart is always talking. The course teaches you the language.",
    ].join("\n"),
    priceCents: 14_900,
    sortOrder: 10,
    isActive: true,
    purchaseCount: 142,
    cover: [15, 76, 129],
    includeItems: [
      "6 video modules (4h 20m)",
      "Printable worksheets",
      "Chart-pattern cheat sheet",
      "Lifetime access",
    ],
    files: [
      {
        title: "Module 1 — Market structure",
        entries: [
          { name: "README.txt", body: "Price Action Foundations, module 1.\nStart with the worksheet, then the walkthrough.\n" },
          { name: "structure-worksheet.md", body: "# Market structure worksheet\n\n1. Mark the last three swing highs and lows.\n2. Which one broke? Which held?\n3. Where does that put the trend?\n" },
        ],
      },
      {
        title: "Module 2 — Candlestick context",
        entries: [
          { name: "README.txt", body: "Module 2 — read the close, not the color.\n" },
          { name: "engulfing-vs-wick.md", body: "# Engulfing vs wick\n\nAn engulfing candle at a level says one thing; the same candle mid-range says another. Context first.\n" },
        ],
      },
    ],
  },
  {
    slug: "position-sizing-mastery",
    title: "Position Sizing Mastery",
    description: [
      "Edge is only half of trading; the other half is bet size. This course covers the Kelly fraction, fixed-fractional sizing, and the drawdown math that decides whether a system survives its own losing streak.",
      "",
      "## What you will learn",
      "",
      "- Expected value, and why a positive-EV system can still go broke",
      "- Fixed-fractional vs fixed-lot sizing",
      "- Drawdown tables: what a 20% hit actually requires to recover",
      "- Correlated positions, and the hidden risk in 'independent' trades",
      "",
      "## Format",
      "",
      "Four modules with spreadsheets you can plug your own numbers into. The bundle also carries the sizing calculator workbook.",
      "",
      "> Risk is the only variable you fully control. Size accordingly.",
    ].join("\n"),
    priceCents: 19_900,
    sortOrder: 20,
    isActive: true,
    purchaseCount: 88,
    cover: [22, 101, 72],
    includeItems: [
      "4 video modules (3h 05m)",
      "Sizing calculator workbook",
      "Drawdown reference tables",
      "Lifetime access",
    ],
    files: [
      {
        title: "Sizing calculator + module notes",
        entries: [
          { name: "README.txt", body: "Position Sizing Mastery bundle.\nOpen the sizing workbook (CSV) and set risk per trade first.\n" },
          { name: "sizing-rules.md", body: "# Sizing rules\n\n- Risk is set in account-currency per trade, never in lots.\n- Stop distance in pips * position size = risk. Solve for size.\n- Never size up to make back a loss.\n" },
        ],
      },
    ],
  },
  {
    slug: "order-flow-internals",
    title: "Order Flow Internals",
    description: [
      "An advanced look at what is happening *behind* the tape — where resting liquidity sits, how stop runs print, and what absorption looks like before the move.",
      "",
      "> This course is unpublished while the last module is being recorded — it is seeded with `isActive: false`, so it has no public surface: no card, no detail page, no download.",
    ].join("\n"),
    priceCents: 29_900,
    sortOrder: 30,
    isActive: false,
    purchaseCount: 0,
    cover: [90, 46, 14],
    includeItems: [" Liquidity maps ", "Stop-run playbook", "Recorded session reviews"],
    files: [
      {
        title: "Preview — liquidity map template",
        entries: [
          { name: "README.txt", body: "Order Flow Internals (preview).\n" },
        ],
      },
    ],
  },
];

async function main() {
  const admin = await prisma.user.findFirst({ where: { role: "ADMIN" }, select: { id: true, email: true } });
  if (!admin) {
    console.error("No ADMIN user found — run `npm run create-admin` first.");
    process.exit(1);
  }
  console.log(`seeding courses (admin: ${admin.email})`);

  const storage = await getStorage();

  for (const seed of COURSES) {
    const coverId = generateToken();
    const coverKey = buildKey("cover-image", { fileId: coverId, ext: "png" });
    const coverPng = buildPng(640, 360, seed.cover);

    const course = await prisma.course.upsert({
      where: { slug: seed.slug },
      create: {
        slug: seed.slug,
        title: seed.title,
        description: seed.description,
        coverImage: coverKey,
        priceCents: seed.priceCents,
        isActive: seed.isActive,
        sortOrder: seed.sortOrder,
        purchaseCount: seed.purchaseCount,
        includeItems: {
          create: seed.includeItems.map((label, sortOrder) => ({ label: label.trim(), sortOrder })),
        },
      },
      update: {
        title: seed.title,
        description: seed.description,
        priceCents: seed.priceCents,
        isActive: seed.isActive,
        sortOrder: seed.sortOrder,
        purchaseCount: seed.purchaseCount,
        includeItems: { deleteMany: {}, create: seed.includeItems.map((label, sortOrder) => ({ label: label.trim(), sortOrder })) },
      },
      select: { id: true, slug: true },
    });

    // Cover images are public objects: written with the driver's checksum
    // enforced, so a corrupt write cannot quietly serve a broken image.
    await storage.put(coverKey, coverPng, {
      mimeType: "image/png",
      sizeBytes: BigInt(coverPng.length),
      checksum: checksumOf(coverPng),
    }, { replace: true });

    console.log(`  course  [${seed.isActive ? "active" : "hidden"}] ${course.slug}`);

    for (const file of seed.files) {
      const archive = buildZip(file.entries.map((e) => ({ name: e.name, contents: Buffer.from(e.body, "utf8") })));
      const fileId = generateToken();
      const storageKey = buildKey("course-file", { courseId: course.id, fileId, ext: "zip" });

      await prisma.courseFile.upsert({
        where: { storageKey },
        create: {
          id: fileId,
          courseId: course.id,
          title: file.title,
          storageKey,
          sizeBytes: BigInt(archive.length),
          mimeType: "application/zip",
          checksum: checksumOf(archive),
        },
        update: {
          title: file.title,
          sizeBytes: BigInt(archive.length),
          checksum: checksumOf(archive),
        },
      });

      await storage.put(storageKey, archive, {
        mimeType: "application/zip",
        sizeBytes: BigInt(archive.length),
        checksum: checksumOf(archive),
      }, { replace: true });

      console.log(`    file   ${file.title} (${formatBytes(archive.length)})`);
    }

    // The demo enrollment — what `isUserEnrolled` checks against on the
    // detail page and in the egress route. Manual grant: no order in P4.
    await prisma.enrollment.upsert({
      where: { userId_courseId: { userId: admin.id, courseId: course.id } },
      create: { userId: admin.id, courseId: course.id },
      update: {},
    });
  }

  const adminEnrollments = await prisma.enrollment.count({ where: { userId: admin.id } });
  const counts = {
    courses: await prisma.course.count(),
    files: await prisma.courseFile.count(),
    enrollments: await prisma.enrollment.count(),
  };
  console.log(
    `\ndone: ${counts.courses} courses, ${counts.files} files, ${counts.enrollments} enrollments (${adminEnrollments} for the admin).`,
  );
}

function checksumOf(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

function formatBytes(sizeBytes: number): string {
  if (sizeBytes < 1024) return `${sizeBytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = sizeBytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(1)} ${units[unit]}`;
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
