import { notFound } from "next/navigation";
import { AdminPostEditor } from "@/modules/content";

export default async function Page({ params }: PageProps<"/analyst/[type]/new">) {
  const { type } = await params;
  if (type !== "analysis" && type !== "news") notFound();
  return <AdminPostEditor segment={type} own />;
}
