import { localizedMetadata } from "@/core/i18n/metadata";
import type { Metadata } from "next";
import { AdminPostEditor } from "@/modules/content";

export function generateMetadata(): Promise<Metadata> {
  return localizedMetadata({ title: "New post" });
}
export default async function NewPostPage({ params }: PageProps<"/admin/content/[type]/new">) {
  return <AdminPostEditor segment={(await params).type} />;
}
