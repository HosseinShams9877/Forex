import type { Metadata } from "next";

import { ContentPostPage, postPageMetadata } from "@/modules/content";
import { moduleConfig } from "@/modules/analysis";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ sectionSlug: string; postSlug: string }>;
}): Promise<Metadata> {
  const { sectionSlug, postSlug } = await params;
  return postPageMetadata({ ...moduleConfig, sectionSlug, postSlug });
}

export default async function Page({
  params,
}: {
  params: Promise<{ sectionSlug: string; postSlug: string }>;
}) {
  const { sectionSlug, postSlug } = await params;
  return (
    <ContentPostPage
      type={moduleConfig.type}
      pillarName={moduleConfig.heading}
      sectionSlug={sectionSlug}
      postSlug={postSlug}
    />
  );
}
