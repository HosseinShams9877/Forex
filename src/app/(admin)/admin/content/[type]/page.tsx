import { localizedMetadata } from "@/core/i18n/metadata";
import type { Metadata } from "next";
import { AdminPostList } from "@/modules/content";

export function generateMetadata(): Promise<Metadata> {
  return localizedMetadata({ title: "Manage posts" });
}
export default async function PostsPage({ params, searchParams }: PageProps<"/admin/content/[type]">) {
  return <AdminPostList segment={(await params).type} search={await searchParams} />;
}
