import { localizedMetadata } from "@/core/i18n/metadata";
import { ContentListPage } from "@/modules/content";

export function generateMetadata() {
  return localizedMetadata({ title: "Daily news" });
}

export default async function Page({ params, searchParams }: PageProps<"/news/[sectionSlug]">) {
  return <ContentListPage type="NEWS" heading="Daily news" sectionSlug={(await params).sectionSlug} searchParams={await searchParams} />;
}
