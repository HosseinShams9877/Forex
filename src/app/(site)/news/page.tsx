import { localizedMetadata } from "@/core/i18n/metadata";
import { ContentListPage } from "@/modules/content";

export function generateMetadata() {
  return localizedMetadata({ title: "Daily news", alternates: { canonical: "/news" } });
}

export default async function Page({ searchParams }: PageProps<"/news">) {
  return <ContentListPage type="NEWS" heading="Daily news" searchParams={await searchParams} />;
}
