import { localizedMetadata } from "@/core/i18n/metadata";
import type { Metadata } from "next";
import { AdminComments } from "@/modules/content";

export function generateMetadata(): Promise<Metadata> {
  return localizedMetadata({ title: "Moderate comments" });
}
export default async function CommentsPage({ searchParams }: PageProps<"/admin/comments">) {
  return <AdminComments search={await searchParams} />;
}
