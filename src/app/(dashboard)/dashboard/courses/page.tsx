import { localizedMetadata } from "@/core/i18n/metadata";
import { getTranslator } from "@/core/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, GraduationCap } from "lucide-react";
import { ButtonLink } from "@/core/ui/button";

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
        <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">{t("My courses")}</h1>
        <EmptyState
          icon={GraduationCap}
          className="rounded-2xl"
          title={t("You have not enrolled in a course yet")}
          description={t("Browse the catalog — every course comes with downloadable materials and lifetime access.")}
          action={
            <ButtonLink href="/courses" variant="outline" size="sm">{t("Browse courses")}</ButtonLink>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">{t("My courses")}</h1>

      <div className="grid items-start gap-4 xl:grid-cols-2">
        {courses.map((course) => (
          <section
            key={course.courseId}
            className="min-w-0 space-y-4 rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-5"
          >
            <header className="flex items-center gap-3 border-b border-border pb-4">
              {course.coverImage ? (
                // eslint-disable-next-line @next/next/no-img-element -- Uploaded covers have no fixed dimensions.
                <img src={course.coverImage} alt="" loading="lazy" className="size-12 shrink-0 rounded-xl object-cover" />
              ) : (
                <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                  <GraduationCap className="size-5" aria-hidden="true" />
                </span>
              )}
              <div className="min-w-0 flex-1 space-y-1">
                <h2 className="font-semibold [overflow-wrap:anywhere]">
                  <Link href={`/courses/${course.slug}`} className="inline-flex items-center gap-2 hover:text-primary">
                    {course.title}<ArrowUpRight className="size-4 shrink-0 text-subtle rtl:-scale-x-100" aria-hidden="true" />
                  </Link>
                </h2>
                <p className="text-xs text-subtle">{t("Enrolled")}{" "}{formatDate(course.enrolledAt, t.intl)}</p>
              </div>
            </header>
            <CourseFileList files={course.files} />
          </section>
        ))}
      </div>
    </div>
  );
}
