import { localizedMetadata } from "@/core/i18n/metadata";
import type { Metadata } from "next";

import { ContentListPage, listPageMetadata } from "@/modules/content";
import { moduleConfig } from "@/modules/analysis";

export function generateMetadata(): Promise<Metadata> {
  return localizedMetadata(listPageMetadata(moduleConfig));
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ sectionSlug: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { sectionSlug } = await params;
  return (
    <ContentListPage
      type={moduleConfig.type}
      heading={moduleConfig.heading}
      sectionSlug={sectionSlug}
      searchParams={await searchParams}
    />
  );
}
