import { localizedMetadata } from "@/core/i18n/metadata";
import type { Metadata } from "next";
import { AdminCourseList } from "@/modules/courses";

export function generateMetadata(): Promise<Metadata> {
  return localizedMetadata({ title: "Manage courses" });
}
export default async function CoursesPage({ searchParams }: PageProps<"/admin/courses">) {
  return <AdminCourseList search={await searchParams} />;
}
