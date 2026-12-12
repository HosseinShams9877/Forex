import { localizedMetadata } from "@/core/i18n/metadata";
import { getTranslator } from "@/core/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";

import { listActiveCourses, CourseCard } from "@/modules/courses";

export function generateMetadata(): Promise<Metadata> {
  return localizedMetadata({
  title: "Courses",
  alternates: { canonical: "/courses" },
  description:
    "Structured, downloadable forex trading courses with lifetime access and every asset you need.",
});
}

/**
 * Public course listing. The catalog is database-driven (only active courses
 * are exposed — an unpublished course has no public surface at all), so the
 * page is dynamic: the proxy guard rejects unknown *course slugs*, but the
 * listing itself can only be correct when it is rendered on demand.
 */
export default async function CoursesPage() {
  const t = await getTranslator();
  const courses = await listActiveCourses(t.locale);

  return (
    <div className="mx-auto w-full max-w-[var(--container-page)] px-4 py-12">
      <div className="flex flex-col gap-3 pb-8">
        <h1 className="text-3xl font-bold tracking-tight text-foreground">{t("Courses")}</h1>
        <p className="max-w-2xl text-muted">{t("Structured trading programs with downloadable materials and lifetime access — bought once, yours forever.")}</p>
      </div>

      {courses.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border-strong bg-surface px-4 py-12 text-center text-sm text-muted">{t("No courses are available yet — check back soon.")}</p>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {courses.map((course) => (
            <CourseCard key={course.id} course={course} heading="h2" />
          ))}
        </div>
      )}

      <p className="pt-8 text-sm text-subtle">{t("Looking for daily reads?")}{" "}
        <Link href="/analysis" className="font-medium text-link hover:underline">{t("Browse the latest analysis")}</Link>
        .
      </p>
    </div>
  );
}
