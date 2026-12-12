import { localizedMetadata } from "@/core/i18n/metadata";
import type { Metadata } from "next";
import { AdminPostEditor } from "@/modules/content";

export function generateMetadata(): Promise<Metadata> {
  return localizedMetadata({ title: "Edit post" });
}
export default async function EditPostPage({ params }: PageProps<"/admin/content/[type]/[postId]/edit">) {
  const { type, postId } = await params;
  return <AdminPostEditor segment={type} id={postId} />;
}
