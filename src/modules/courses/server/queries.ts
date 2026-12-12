import type { Locale } from "@/core/i18n/shared";
import { cache } from "react";

import { prisma } from "@/core/db/prisma";

import {
  COURSE_DETAIL_SELECT,
  COURSE_LIST_SELECT,
  ENROLLMENT_SELECT,
  toCourseDetailVM,
  toCourseListItemVM,
  toMyCourseVM,
} from "../lib/viewmodels";
import type {
  CourseDetailVM,
  CourseListItemVM,
  MyCourseVM,
} from "../types/domain";

/**
 * Read-side course queries. Every read used by a page goes through `cache()`
 * (React's per-request memo), so the listing, the homepage strip and the
 * detail page never duplicate work within one request.
 */

/** Public listing (docs/03: only active courses are exposed publicly). */
export const listActiveCourses = cache(async (locale: Locale = "en"): Promise<CourseListItemVM[]> => {
  const rows = await prisma.course.findMany({
    where: { isActive: true },
    select: COURSE_LIST_SELECT,
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
  return rows.map((row) => toCourseListItemVM(row, locale));
});

/** Homepage strip — best sellers first (docs/04: denormalized `purchaseCount`). */
export const listFeaturedCourses = cache(
  async (limit = 3, locale: Locale = "en"): Promise<CourseListItemVM[]> => {
    const rows = await prisma.course.findMany({
      where: { isActive: true },
      select: COURSE_LIST_SELECT,
      orderBy: [{ purchaseCount: "desc" }, { sortOrder: "asc" }],
      take: limit,
    });
    return rows.map((row) => toCourseListItemVM(row, locale));
  },
);

/** Detail page; inactive courses do not exist for the public. */
export const getCourseBySlug = cache(
  async (slug: string, locale: Locale = "en"): Promise<CourseDetailVM | null> => {
    const row = await prisma.course.findUnique({
      where: { slug },
      select: COURSE_DETAIL_SELECT,
    });
    if (row === null || !row.isActive) return null;
    return toCourseDetailVM(row, locale);
  },
);

/** “My courses” — the enrollment is the access fact (docs/07). */
export const listMyCourses = cache(async (userId: string, locale: Locale = "en"): Promise<MyCourseVM[]> => {
  const rows = await prisma.enrollment.findMany({
    where: { userId },
    select: ENROLLMENT_SELECT,
    orderBy: { createdAt: "desc" },
  });
  return rows.map((row) => toMyCourseVM(row, locale));
});

/** Does this viewer own the course? (The detail page CTA branches on it.) */
export const isUserEnrolled = cache(
  async (userId: string, courseId: string): Promise<boolean> => {
    const enrollment = await prisma.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId } },
      select: { id: true },
    });
    return enrollment !== null;
  },
);

/**
 * Proxy-side existence guard — NOT wrapped in `cache()`. Proxy runs outside
 * the React render tree, where the cache context is not the request scope;
 * a stale-then-fresh read is harmless here (a single indexed `findUnique`),
 * whereas a memoized answer could outlive the request that asked for it.
 * See `src/proxy.ts` for why the guard exists at all (PPR + honest 404s).
 */
export async function activeCourseSlugExists(slug: string): Promise<boolean> {
  const course = await prisma.course.findUnique({
    where: { slug },
    select: { id: true, isActive: true },
  });
  return course !== null && course.isActive;
}
export function countMyCourses(userId: string) {
  return prisma.enrollment.count({ where: { userId } });
}
export async function listPublicCoursePaths() {
  const courses = await prisma.course.findMany({ where: { isActive: true }, select: { slug: true, updatedAt: true } });
  return courses.map(({ slug, updatedAt }) => ({ path: `/courses/${slug}`, lastModified: updatedAt }));
}
