import { localizedMetadata } from "@/core/i18n/metadata";
import { getTranslator } from "@/core/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import { GraduationCap } from "lucide-react";

import { EmptyState } from "@/core/ui/empty-state";
import { getSession } from "@/core/auth";
import { formatDate } from "@/core/lib/datetime";
import { CourseFileList, listMyCourses } from "@/modules/courses";

export function generateMetadata(): Promise<Metadata> {
  return localizedMetadata({
  title: "My courses",
});
}

/**
 * The enrolled user's course library. Enrollment is the access fact — every
 * file link renders only because an Enrollment row exists, and each link is
 * served by the egress route which re-checks that fact before any byte.
 */
export default async function MyCoursesPage() {
  const t = await getTranslator();
  const session = await getSession();
  if (!session) return null; // layout redirects; narrow type for the compiler

  const courses = await listMyCourses(session.user.id, t.locale);

  if (courses.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">{t("My courses")}</h1>
        <EmptyState
          icon={GraduationCap}
          title={t("You have not enrolled in a course yet")}
          description={t("Browse the catalog — every course comes with downloadable materials and lifetime access.")}
          action={
            <Link
              href="/courses"
              className="text-sm font-medium text-link hover:underline"
            >{t("Browse courses")}</Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">{t("My courses")}</h1>
        <p className="text-sm text-subtle">{t("Download links are personal: each one is checked against your enrollment, counted, and rate-limited.")}</p>
      </div>

      <div className="flex flex-col gap-8">
        {courses.map((course) => (
          <section
            key={course.courseId}
            className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-5 shadow-sm"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <Link
                href={`/courses/${course.slug}`}
                className="text-lg font-semibold text-foreground hover:text-primary"
              >
                {course.title}
              </Link>
              <span className="text-xs text-subtle">{t("Enrolled")}{" "}{formatDate(course.enrolledAt, t.intl)}</span>
            </div>
            <CourseFileList files={course.files} />
          </section>
        ))}
      </div>
    </div>
  );
}
