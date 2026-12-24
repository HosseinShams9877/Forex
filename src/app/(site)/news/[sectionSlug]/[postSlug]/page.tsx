import { ContentPostPage, postPageMetadata } from "@/modules/content";

export async function generateMetadata({ params }: PageProps<"/news/[sectionSlug]/[postSlug]">) {
  return postPageMetadata({ type: "NEWS", heading: "Daily news", ...(await params) });
}

export default async function Page({ params }: PageProps<"/news/[sectionSlug]/[postSlug]">) {
  return <ContentPostPage type="NEWS" pillarName="Daily news" {...(await params)} />;
}
