import { localizedMetadata } from "@/core/i18n/metadata";
import { getTranslator } from "@/core/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import { publicConfig } from "@/core/config";

export function generateMetadata(): Promise<Metadata> {
  return localizedMetadata({
  title: "About",
  description: "Explore Forex Platform’s market analysis, trade ideas and downloadable trading courses.",
  alternates: { canonical: "/about" },
});
}

export default async function AboutPage() {
  const t = await getTranslator();
  return (
    <article className="mx-auto w-full max-w-[var(--container-prose)] space-y-4 px-4 py-12">
      <h1 className="text-3xl font-bold">{t("About")}{" "}{publicConfig.appName}</h1>
      <p className="text-muted">{t("Read market analysis, trade ideas and educational articles. Download purchased courses from your dashboard.")}</p>
      <ul className="list-disc space-y-2 ps-5 text-link">
        <li><Link className="underline" href="/analysis">{t("Read market analysis")}</Link></li>
        <li><Link className="underline" href="/courses">{t("Browse courses")}</Link></li>
        {publicConfig.supportEmail && <li><a className="underline" href={`mailto:${publicConfig.supportEmail}`}>{t("Contact support")}</a></li>}
      </ul>
    </article>
  );
}
