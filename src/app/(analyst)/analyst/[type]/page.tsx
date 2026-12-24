import { notFound } from "next/navigation";
import { AdminPostList } from "@/modules/content";

export default async function Page({ params, searchParams }: PageProps<"/analyst/[type]">) {
  const { type } = await params;
  if (type !== "analysis" && type !== "news") notFound();
  return <AdminPostList segment={type} search={await searchParams} own />;
}
