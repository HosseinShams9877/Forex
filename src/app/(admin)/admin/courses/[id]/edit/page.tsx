import { localizedMetadata } from "@/core/i18n/metadata";
import type { Metadata } from "next";
import { AdminCourseEditor } from "@/modules/courses";

export function generateMetadata(): Promise<Metadata> {
  return localizedMetadata({ title: "Edit course" });
}
export default async function EditCoursePage({ params }: PageProps<"/admin/courses/[id]/edit">) {
  return <AdminCourseEditor id={(await params).id} />;
}
