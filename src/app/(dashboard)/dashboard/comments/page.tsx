import { localizedMetadata } from "@/core/i18n/metadata";
import type { Metadata } from "next";
import { MyComments } from "@/modules/content";

export function generateMetadata(): Promise<Metadata> {
  return localizedMetadata({ title: "My comments" });
}
export default async function CommentsPage({ searchParams }: PageProps<"/dashboard/comments">) {
  return <MyComments search={await searchParams} />;
}
