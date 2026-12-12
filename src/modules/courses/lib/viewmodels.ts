import { localized } from "@/core/i18n/content";
import type { Locale } from "@/core/i18n/shared";
import type { Prisma } from "@/core/db/generated/client";

import type {
  CourseDetailVM,
  CourseFileVM,
  CourseListItemVM,
  MyCourseVM,
} from "../types/domain";

/**
 * Prisma `select` shapes + mappers from table rows to view models.
 *
 * Constant selects mean every query site reads exactly the fields the mapper
 * needs — a VM field cannot appear without the query being widened
 * deliberately, and `include: { course: true }` can never haul a whole row
 * (or a BigInt) into memory by accident.
 */

export const COURSE_LIST_SELECT = {
  id: true,
  slug: true,
  title: true,
  titleFa: true,
  coverImage: true,
  priceCents: true,
  currency: true,
  sortOrder: true,
  includeItems: { select: { label: true, labelFa: true }, orderBy: { sortOrder: "asc" } },
  _count: { select: { files: true } },
} satisfies Prisma.CourseSelect;

export const COURSE_DETAIL_SELECT = {
  ...COURSE_LIST_SELECT,
  description: true,
  descriptionFa: true,
  isActive: true,
  updatedAt: true,
  files: {
    select: { sizeBytes: true },
    orderBy: { createdAt: "asc" },
  },
} satisfies Prisma.CourseSelect;

export const COURSE_FILE_SELECT = {
  id: true,
  title: true,
  storageKey: true,
  sizeBytes: true,
  mimeType: true,
  downloadCount: true,
  createdAt: true,
} satisfies Prisma.CourseFileSelect;

export const ENROLLMENT_SELECT = {
  createdAt: true,
  course: {
    select: {
      ...COURSE_LIST_SELECT,
      files: { select: COURSE_FILE_SELECT, orderBy: { createdAt: "asc" } },
    },
  },
} satisfies Prisma.EnrollmentSelect;

export type CourseListRow = Prisma.CourseGetPayload<{ select: typeof COURSE_LIST_SELECT }>;
export type CourseDetailRow = Prisma.CourseGetPayload<{ select: typeof COURSE_DETAIL_SELECT }>;
export type CourseFileRow = Prisma.CourseFileGetPayload<{ select: typeof COURSE_FILE_SELECT }>;
export type EnrollmentRow = Prisma.EnrollmentGetPayload<{ select: typeof ENROLLMENT_SELECT }>;

export function courseCoverPath(value: string | null) {
  if (value?.startsWith("covers/")) return `/api/files/${value}`;
  return value;
}

/** Human-readable bundle size — 1.5 GiB courses must not overflow Int. */
export function formatBytes(sizeBytes: bigint): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = Number(sizeBytes);
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  // 0 decimals for bytes, 1 for the rest (12.3 MB); no trailing ".0".
  return unit === 0 ? `${value} ${units[unit]}` : `${Number(value.toFixed(1))} ${units[unit]}`;
}

export function toCourseListItemVM(row: CourseListRow, locale: Locale = "en"): CourseListItemVM {
  return {
    id: row.id,
    slug: row.slug,
    title: localized(locale, row.title, row.titleFa),
    coverImage: courseCoverPath(row.coverImage),
    priceCents: row.priceCents,
    currency: row.currency,
    fileCount: row._count.files,
    includeItems: row.includeItems.map((item) => localized(locale, item.label, item.labelFa)),
    sortOrder: row.sortOrder,
  };
}

export function toCourseDetailVM(row: CourseDetailRow, locale: Locale = "en"): CourseDetailVM {
  return {
    ...toCourseListItemVM(row, locale),
    description: localized(locale, row.description, row.descriptionFa),
    descriptionLocale: locale === "fa" && row.descriptionFa ? "fa" : "en",
    isActive: row.isActive,
    totalSizeBytes: row.files.reduce((sum, file) => sum + file.sizeBytes, BigInt(0)).toString(),
  };
}

export function toCourseFileVM(row: CourseFileRow): CourseFileVM {
  return {
    id: row.id,
    title: row.title,
    // The raw key never reaches a page; the href is the only handle the UI
    // gets, and the egress route re-validates it before serving anything.
    href: `/api/files/${row.storageKey}`,
    sizeBytes: row.sizeBytes.toString(),
    mimeType: row.mimeType,
    downloadCount: row.downloadCount,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toMyCourseVM(row: EnrollmentRow, locale: Locale = "en"): MyCourseVM {
  return {
    courseId: row.course.id,
    slug: row.course.slug,
    title: localized(locale, row.course.title, row.course.titleFa),
    coverImage: courseCoverPath(row.course.coverImage),
    enrolledAt: row.createdAt.toISOString(),
    files: row.course.files.map(toCourseFileVM),
  };
}

