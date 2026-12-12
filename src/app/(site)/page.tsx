import { getTranslator } from "@/core/i18n/server";
import Link from "next/link";
import { ArrowRight, BookOpen, CandlestickChart, LineChart, Newspaper } from "lucide-react";

import { PostCard, listLatest } from "@/modules/content";
import { CourseCard, listFeaturedCourses } from "@/modules/courses";

const PILLARS = [
  {
    href: "/analysis",
    title: "Market Analysis",
    description: "Daily breakdowns of major pairs, macro drivers, and key technical levels.",
    icon: LineChart,
    iconClass: "text-analysis",
  },
  {
    href: "/trades",
    title: "Trade Ideas",
    description: "Actionable, annotated trade setups with entry, invalidation, and targets.",
    icon: CandlestickChart,
    iconClass: "text-trades",
  },
  {
    href: "/blog",
    title: "Blog",
    description: "Strategy notes, risk management, and psychology for consistent trading.",
    icon: Newspaper,
    iconClass: "text-blog",
  },
  {
    href: "/courses",
    title: "Courses",
    description: "Structured, downloadable trading courses with lifetime access.",
    icon: BookOpen,
    iconClass: "text-courses",
  },
] as const;

export default async function HomePage() {
  const t = await getTranslator();
  // The two pillars that update daily get a teaser strip, and the catalog's
  // best sellers get one — all three are database reads that run in parallel.
  const [latestAnalysis, latestTrades, featuredCourses] = await Promise.all([
    listLatest("ANALYSIS", 3, t.locale),
    listLatest("TRADE", 3, t.locale),
    listFeaturedCourses(3, t.locale),
  ]);

  return (
    <div className="flex flex-col">
      <section className="border-b border-border bg-gradient-to-b from-surface-muted to-background">
        <div className="mx-auto flex w-full max-w-[var(--container-page)] flex-col items-center gap-6 px-4 py-20 text-center">
          <span className="rounded-full border border-border-strong bg-surface px-4 py-1.5 text-xs font-medium text-muted">{t("Professional forex trading education")}</span>
          <h1 className="max-w-3xl text-4xl font-bold tracking-tight text-foreground sm:text-5xl">{t("Trade the currency markets with clarity and discipline")}</h1>
          <p className="max-w-2xl text-base text-muted sm:text-lg">{t("Daily analysis, actionable trade ideas and structured courses — everything you need to build a consistent, professional trading process.")}</p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Link
              href="/register"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-primary px-6 text-base font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
            >{t("Start learning")}<ArrowRight className="size-4" aria-hidden="true" />
            </Link>
            <Link
              href="/analysis"
              className="inline-flex h-11 items-center justify-center rounded-md border border-border-strong bg-surface px-6 text-base font-medium text-foreground transition-colors hover:bg-surface-muted"
            >{t("Browse analysis")}</Link>
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-[var(--container-page)] px-4 py-16">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <Link
                key={pillar.href}
                href={pillar.href}
                className="group flex flex-col gap-3 rounded-lg border border-border bg-surface p-6 shadow-sm transition-colors hover:border-border-strong hover:bg-surface-muted"
              >
                <Icon className={`size-8 ${pillar.iconClass}`} aria-hidden="true" />
                <div className="flex flex-col gap-1">
                  <h2 className="font-semibold text-foreground">{t(pillar.title)}</h2>
                  <p className="text-sm text-subtle">{t(pillar.description)}</p>
                </div>
                <span className="mt-auto flex items-center gap-1 text-sm font-medium text-link">{t("Explore")}<ArrowRight
                    className="size-3.5 transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      <section className="mx-auto w-full max-w-[var(--container-page)] px-4 pb-16">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
          <LatestColumn title={t("Latest analysis")} href="/analysis" posts={latestAnalysis} />
          <LatestColumn title={t("Latest trade ideas")} href="/trades" posts={latestTrades} />
        </div>
      </section>

      <FeaturedCourses courses={featuredCourses} />
    </div>
  );
}

/**
 * Best sellers (denormalized `purchaseCount`, docs/04). Rendered only when
 * the catalog has something to show — an empty shop window is worse than no
 * window.
 */
async function FeaturedCourses({ courses }: { courses: React.ComponentProps<typeof CourseCard>["course"][] }) {
  const t = await getTranslator();
  if (courses.length === 0) return null;

  return (
    <section className="mx-auto w-full max-w-[var(--container-page)] px-4 py-16">
      <div className="flex items-baseline justify-between gap-4 pb-6">
        <h2 className="text-lg font-semibold text-foreground">{t("Featured courses")}</h2>
        <Link
          href="/courses"
          className="inline-flex items-center gap-1 text-sm font-medium text-link hover:underline"
        >{t("View all")}<ArrowRight className="size-3.5" aria-hidden="true" />
        </Link>
      </div>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {courses.map((course) => (
          <CourseCard key={course.id} course={course} />
        ))}
      </div>
    </section>
  );
}

async function LatestColumn({
  title,
  href,
  posts,
}: {
  title: string;
  href: string;
  posts: React.ComponentProps<typeof PostCard>["post"][];
}) {
  const t = await getTranslator();
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-lg font-semibold text-foreground">{t(title)}</h2>
        <Link
          href={href}
          className="inline-flex items-center gap-1 text-sm font-medium text-link hover:underline"
        >{t("View all")}<ArrowRight className="size-3.5" aria-hidden="true" />
        </Link>
      </div>
      {posts.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border-strong bg-surface px-4 py-6 text-sm text-muted">{t("Nothing published yet — check back soon.")}</p>
      ) : (
        <div className="flex flex-col gap-4">
          {posts.map((post) => (
            <PostCard key={post.id} post={post} />
          ))}
        </div>
      )}
    </div>
  );
}
