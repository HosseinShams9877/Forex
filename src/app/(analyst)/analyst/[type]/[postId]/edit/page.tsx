import { notFound } from "next/navigation";
import { AdminPostEditor } from "@/modules/content";

export default async function Page({ params }: PageProps<"/analyst/[type]/[postId]/edit">) {
  const { type, postId } = await params;
  if (type !== "analysis" && type !== "news") notFound();
  return <AdminPostEditor segment={type} id={postId} own />;
}
