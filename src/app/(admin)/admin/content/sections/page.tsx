import { localizedMetadata } from "@/core/i18n/metadata";
import type { Metadata } from "next";
import { AdminSections } from "@/modules/content";

export function generateMetadata(): Promise<Metadata> {
  return localizedMetadata({ title: "Manage sections" });
}
export default async function SectionsPage({ searchParams }: PageProps<"/admin/content/sections">) {
  return <AdminSections search={await searchParams} />;
}
