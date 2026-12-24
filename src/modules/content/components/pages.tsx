import { getTranslator } from "@/core/i18n/server";
import { notFound } from "next/navigation";
import type { Metadata } from "next";

import { getSession, can } from "@/core/auth";
import { Badge } from "@/core/ui/badge";
import { formatDate } from "@/core/lib/datetime";
import { listPostsQuerySchema } from "../lib/schemas";
import { getPost, listComments, listPosts } from "../server/queries";
import { segmentForType } from "../lib/type-route-map";
import { serializeStructuredData } from "@/core/lib/structured-data";
import { CommentSection } from "./comment-section";
import { MarkdownRenderer } from "./markdown-renderer";
import { PostList } from "./post-list";
import { ViewBeacon } from "./view-beacon";
import type { ContentType } from "@/core/db/generated/client";

/**
 * Page compositions: the route files under `src/app/(site)` are thin shells
 * (metadata + one of these components), so no business logic or data shaping
 * lives in a route.
 *
 * These are async server components — data loading happens here, not in the
 * route, and the queries are `cache()`-wrapped so metadata + body share one
 * database round-trip per request.
 */

export interface ContentListPageProps {
  type: ContentType;
  /** Display heading from the skin module, e.g. "Market Analysis". */
  heading: string;
  /** From the optional `[sectionSlug]` route segment; absent on the pillar
   *  root page. An unknown or malformed slug 404s. */
  sectionSlug?: string;
  /** Raw `searchParams` from the route, still strings. */
  searchParams: Record<string, string | string[] | undefined>;
}

export async function ContentListPage({
  type,
  heading,
  sectionSlug,
  searchParams,
}: ContentListPageProps) {
  const t = await getTranslator();
  const parsed = listPostsQuerySchema.safeParse({ page: searchParams.page, section: sectionSlug });
  if (!parsed.success) notFound();

  const model = await listPosts(type, {
    sectionSlug: parsed.data.section,
    page: parsed.data.page,
    locale: t.locale,
  });

  // An unknown section slug has no page: 404 rather than an empty listing
  // (the query itself would just return an empty page for such a slug).
  if (sectionSlug && !model.sections.some((section) => section.slug === sectionSlug)) {
    notFound();
  }

  return <PostList model={model} heading={t(heading)} />;
}

// ---------------------------------------------------------------------------

export interface ContentPostPageProps {
  type: ContentType;
  /** Pillar label from the skin module, e.g. "Market Analysis". */
  pillarName: string;
  sectionSlug: string;
  postSlug: string;
}

export async function ContentPostPage({ type, pillarName, sectionSlug, postSlug }: ContentPostPageProps) {
  const t = await getTranslator();
  const post = await getPost({ type, sectionSlug, postSlug, locale: t.locale });
  if (!post) notFound();

  // `getSession` is cache()-wrapped, so this and any layout-level call share
  // one round-trip. Moderation flags are computed here — never in the client.
  const session = await getSession();
  const viewer = session ? { role: session.user.role } : null;
  const comments = await listComments(post.id, {
    userId: session?.user.id ?? null,
    canModerate: can(viewer, "content.moderate"),
  });
  const canComment = can(viewer, "comment.write");
  const hostedVideo = post.videoUrl?.startsWith("/api/files/videos/") ? post.videoUrl : null;

  return (
    <article className="w-full px-4 py-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: postJsonLd(post) }}
      />
      <ViewBeacon postId={post.id} />

      <nav aria-label={t("Breadcrumb")} className="mb-6 flex items-center gap-2 text-sm text-subtle">
        <a href={`/${segmentForType(type)}`} className="hover:text-foreground">
          {t(pillarName)}
        </a>
        <span aria-hidden="true">/</span>
        <span className="text-muted">{post.sectionName}</span>
      </nav>

      <header className="flex flex-col gap-4 rounded-2xl border border-border bg-gradient-to-b from-surface-muted to-surface p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-3 text-xs text-subtle">
          <Badge tone="outline">{post.sectionName}</Badge>
          {post.publishedAt && <time dateTime={post.publishedAt}>{formatDate(post.publishedAt, t.intl)}</time>}
          <span aria-hidden="true">·</span>
          <span>{post.views.toLocaleString(t.intl)}{" "}{t("views")}</span>
        </div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground md:text-4xl">{post.title}</h1>
        {post.excerpt && <p className="text-lg text-muted">{post.excerpt}</p>}
        <div className="flex items-center gap-3 border-y border-border py-3 text-sm">
          <span className="font-medium text-foreground">{post.authorName}</span>
          <span aria-hidden="true" className="text-subtle">·</span>
          <span className="text-subtle">{t("Updated")}{" "}{formatDate(post.updatedAt, t.intl)}</span>
        </div>
      </header>

      {post.coverImage && !hostedVideo && (
        // Plain <img>: cover media is author-uploaded static storage with no
        // known aspect ratio, so next/image sizing/cropping has to be decided
        // with the upload flow (phase 4), not guessed here.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={post.coverImage}
          alt=""
          className="mt-8 w-full rounded-lg border border-border"
          loading="lazy"
        />
      )}

      {hostedVideo && (
        <figure className="mt-8 overflow-hidden rounded-xl border border-border bg-black">
          <video src={hostedVideo} poster={post.coverImage ?? undefined} controls preload="metadata" playsInline className="aspect-video w-full" />
        </figure>
      )}

      <div lang={post.contentLocale === "fa" ? "fa" : undefined} dir={post.contentLocale === "fa" ? "rtl" : "auto"}>
        <MarkdownRenderer content={post.content} className="mt-8" />
      </div>

      {post.videoUrl && !post.videoUrl.startsWith("/api/files/") && (
        <p className="mt-8 border-t border-border pt-6 text-sm">
          <a
            href={post.videoUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-link underline-offset-4 hover:underline"
          >{t("Watch the accompanying video")}</a>
          <span className="text-subtle">{" "}{t("(opens in a new tab)")}</span>
        </p>
      )}

      <CommentSection
        postId={post.id}
        comments={comments}
        canComment={canComment}
        signedOut={session === null}
      />
    </article>
  );
}

/**
 * JSON-LD `Article` for a post page. The whole JSON string is `<`-escaped so
 * markdown-derived fields (`headline`, `description`) can never terminate the
 * inline script tag early — the only injection vector for this block.
 */
export function postJsonLd(post: {
  title: string;
  excerpt: string | null;
  authorName: string;
  publishedAt: string | null;
  updatedAt: string;
  sectionName: string;
}): string {
  return serializeStructuredData({
    "@context": "https://schema.org",
    "@type": "Article",
    headline: post.title,
    description: post.excerpt,
    author: { "@type": "Person", name: post.authorName },
    articleSection: post.sectionName,
    datePublished: post.publishedAt,
    dateModified: post.updatedAt,
  });
}

// ---------------------------------------------------------------------------
// Metadata — the route files call these so `generateMetadata` stays a one-liner
// and no data logic lives in a route.
// ---------------------------------------------------------------------------

export function listPageMetadata(config: {
  heading: string;
  description: string;
}): Metadata {
  return {
    title: config.heading,
    description: config.description,
  };
}

export async function postPageMetadata(config: {
  type: ContentType;
  sectionSlug: string;
  postSlug: string;
  /** Site-level title template already appends the brand. */
  heading: string;
}): Promise<Metadata> {
  const t = await getTranslator();
  const post = await getPost({
    type: config.type,
    sectionSlug: config.sectionSlug,
    postSlug: config.postSlug,
    locale: t.locale,
  });
  // A missing post 404s on the page; metadata for it is just empty.
  if (!post) return {};
  const canonical = `/${segmentForType(config.type)}/${post.sectionSlug}/${post.slug}`;
  const images = post.coverImage ? [{ url: post.coverImage, alt: post.title }] : undefined;
  const description = post.excerpt || post.content.replace(/[\n#*_\x60]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 155);
  return {
    title: post.title,
    description,
    alternates: { canonical },
    openGraph: {
      type: "article",
      title: post.title,
      description,
      publishedTime: post.publishedAt ?? undefined,
      modifiedTime: post.updatedAt,
      authors: [post.authorName],
      url: canonical,
      images,
    },
    twitter: { card: images ? "summary_large_image" : "summary", title: post.title, description, images: post.coverImage ?? undefined },
  };
}
