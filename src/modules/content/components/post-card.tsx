import { getTranslator } from "@/core/i18n/server";
import Link from "next/link";
import { Eye, MessageSquare } from "lucide-react";

import { Badge } from "@/core/ui/badge";
import { formatDate } from "@/core/lib/datetime";
import { segmentForType } from "../lib/type-route-map";
import type { PostListItemVM } from "../types/domain";

/**
 * One item of a content listing. All colors are token-based; the per-type
 * accent (`text-analysis`, `text-trades`, `text-blog`) is what color-codes a
 * card to its pillar without a hardcoded value anywhere.
 */

export interface PostCardProps {
  post: PostListItemVM;
  heading?: "h2" | "h3";
}

export async function PostCard({ post, heading: Heading = "h3" }: PostCardProps) {
  const t = await getTranslator();
  const base = `/${segmentForType(post.type)}/${post.sectionSlug}`;
  const href = `${base}/${post.slug}`;

  return (
    <article className="group relative flex min-w-0 flex-col gap-3 rounded-2xl border border-border bg-surface p-5 shadow-sm transition-colors hover:border-primary/40">
      {post.coverImage && (
        // eslint-disable-next-line @next/next/no-img-element -- Uploaded images have no fixed dimensions.
        <img src={post.coverImage} alt="" loading="lazy" className="h-36 w-full rounded-md border border-border object-cover" />
      )}
      <div className="flex flex-wrap items-center gap-2 text-xs text-subtle">
        <Badge tone="outline">{post.sectionName}</Badge>
        {post.publishedAt && <time dateTime={post.publishedAt}>{formatDate(post.publishedAt, t.intl)}</time>}
        <span aria-hidden="true">·</span>
        <span>{post.readingMinutes}{" "}{t("min read")}</span>
      </div>

      <Heading className="text-base font-semibold leading-snug">
        <Link href={href} className="text-foreground after:absolute after:inset-0 group-hover:text-primary">
          {post.title}
        </Link>
      </Heading>

      {post.excerpt && <p className="line-clamp-2 text-sm text-muted">{post.excerpt}</p>}

      <div className="mt-auto flex items-center justify-between gap-3 border-t border-border pt-3 text-xs text-subtle">
        <span className="font-medium text-muted">{post.authorName}</span>
        <span className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <Eye className="size-3.5" aria-hidden="true" />
            {post.views.toLocaleString()}
          </span>
          <span className="inline-flex items-center gap-1">
            <MessageSquare className="size-3.5" aria-hidden="true" />
            {post.commentCount}
          </span>
        </span>
      </div>
    </article>
  );
}
