import { localizedMetadata } from "@/core/i18n/metadata";
import type { Metadata } from "next";
import { AdminCourseEditor } from "@/modules/courses";

export function generateMetadata(): Promise<Metadata> {
  return localizedMetadata({ title: "New course" });
}
export default function NewCoursePage() { return <AdminCourseEditor />; }
