import { getTranslator } from "@/core/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, FileArchive } from "lucide-react";

import { getSession } from "@/core/auth";
import { getFormToken } from "@/core/auth/form-token";
import { buttonVariants } from "@/core/ui";
import { currencyFactor, formatMoney } from "@/core/lib/money";
import { serializeStructuredData } from "@/core/lib/structured-data";
import { MarkdownRenderer } from "@/modules/content";
import { formatBytes, getCourseBySlug, isUserEnrolled } from "@/modules/courses";
import { OrderActionForm } from "@/modules/payments";

interface PageProps {
  params: Promise<{ courseSlug: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const t = await getTranslator();
  const { courseSlug } = await params;
  const course = await getCourseBySlug(courseSlug, t.locale);
  if (!course) return { title: t("Course not found") };
  const description = course.description.replace(/[\n#*_\x60]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 155);
  const canonical = `/courses/${course.slug}`;
  return {
    title: course.title,
    description,
    alternates: { canonical },
    openGraph: { title: course.title, description, url: canonical, images: course.coverImage ?? undefined },
    twitter: { card: course.coverImage ? "summary_large_image" : "summary", title: course.title, description, images: course.coverImage ?? undefined },
  };
}

export default async function CourseDetailPage({ params }: PageProps) {
  const t = await getTranslator();
  const { courseSlug } = await params;
  const course = await getCourseBySlug(courseSlug, t.locale);
  if (!course) notFound();

  const session = await getSession();
  const isOwner = session ? await isUserEnrolled(session.user.id, course.id) : false;
  const csrf = session && !isOwner ? await getFormToken(session.session.id, `checkout:${course.id}`) : undefined;

  return (
    <article className="w-full px-4 py-10">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeStructuredData({
        "@context": "https://schema.org", "@type": "Product", name: course.title,
        description: course.description, image: course.coverImage ?? undefined,
        offers: { "@type": "Offer", price: course.priceCents / currencyFactor(course.currency),
          priceCurrency: course.currency, availability: "https://schema.org/InStock" },
      }) }} />
      <nav aria-label={t("Breadcrumb")} className="mb-6 flex items-center gap-2 text-sm text-subtle">
        <Link href="/courses" className="hover:text-foreground">{t("Courses")}</Link>
        <span aria-hidden="true">/</span>
        <span className="text-muted">{course.title}</span>
      </nav>

      <header className="flex flex-col gap-4 rounded-2xl border border-border bg-gradient-to-b from-surface-muted to-surface p-4 sm:p-6">
        <h1 className="text-3xl font-bold tracking-tight text-foreground md:text-4xl">
          {course.title}
        </h1>
        <div className="flex flex-wrap items-center gap-4 border-y border-border py-3 text-sm">
          <span className="text-2xl font-bold text-foreground">
            {formatMoney({ amount: course.priceCents, currency: course.currency }, t.intl)}
          </span>
          <span className="inline-flex items-center gap-1.5 text-subtle">
            <FileArchive className="size-4" aria-hidden="true" />
            <span className="tabular-nums">{course.fileCount}{" "}{t("files")}</span>
          </span>
          <span className="text-subtle tabular-nums">
            {formatBytes(BigInt(course.totalSizeBytes))}{" "}{t("bundled")}</span>
        </div>

        {course.includeItems.length > 0 && (
          <div className="rounded-lg border border-border bg-surface p-5">
            <h2 className="pb-3 text-sm font-semibold text-foreground">{t("What's included")}</h2>
            <ul className="grid grid-cols-1 gap-2 text-sm text-muted sm:grid-cols-2">
              {course.includeItems.map((item) => (
                <li key={item} className="flex items-center gap-2">
                  <Check className="size-3.5 shrink-0 text-success" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <BuyCta courseId={course.id} courseSlug={course.slug} isOwner={isOwner} csrf={csrf} />
      </header>

      {course.coverImage && (
        // eslint-disable-next-line @next/next/no-img-element -- Uploaded images have no fixed dimensions.
        <img src={course.coverImage} alt="" loading="lazy" className="mt-8 w-full rounded-lg border border-border" />
      )}

      <div lang={course.descriptionLocale === "fa" ? "fa" : undefined} dir={course.descriptionLocale === "fa" ? "rtl" : "auto"}>
        <MarkdownRenderer content={course.description} className="mt-10" />
      </div>
    </article>
  );
}

async function BuyCta({
  courseId,
  courseSlug,
  csrf,
  isOwner,
}: {
  courseId: string;
  courseSlug: string;
  csrf?: string;
  isOwner: boolean;
}) {
  const t = await getTranslator();
  if (isOwner) {
    return (
      <Link
        href="/dashboard/courses"
        className={buttonVariants({ variant: "primary", size: "lg" })}
      >{t("Go to your downloads")}</Link>
    );
  }

  if (!csrf) {
    return (
      <Link
        href={`/login?next=/courses/${courseSlug}`}
        className={buttonVariants({ variant: "primary", size: "lg" })}
      >{t("Sign in to buy this course")}</Link>
    );
  }

  return <OrderActionForm kind="checkout" id={courseId} csrf={csrf} />;
}
