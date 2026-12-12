import type { Locale } from "@/core/i18n/shared";
import { cache } from "react";

import { prisma } from "@/core/db/prisma";
import { segmentForType } from "../lib/type-route-map";
import {
  COMMENT_SELECT,
  POST_DETAIL_SELECT,
  POST_LIST_SELECT,
  SECTION_SELECT,
  toCommentVM,
  toPostDetailVM,
  toPostListItemVM,
  toSectionVM,
} from "../lib/viewmodels";
import type { ContentType } from "@/core/db/generated/client";
import type {
  CommentVM,
  ContentListPageVM,
  PostDetailVM,
  PostListItemVM,
  SectionVM,
} from "../types/domain";

/**
 * The read side of the content engine. Every Prisma call in this module lives
 * here (never in a page or action), and each query is wrapped in React
 * `cache()` so a post page that calls `getPost` twice (metadata + body)
 * makes ONE database round-trip.
 */

export const PAGE_SIZE = 12;

export type SectionWithCounts = SectionVM;

/** All sections of one content type, ordered for display. */
export const listSections = cache(
  async (type: ContentType, includeCounts = false, locale: Locale = "en"): Promise<SectionWithCounts[]> => {
    const sections = await prisma.section.findMany({
      where: { type },
      select: { ...SECTION_SELECT, ...(includeCounts ? { _count: { select: { posts: true } } } : {}) },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    });
    if (!includeCounts) return sections.map((s) => toSectionVM(s, 0, locale));

    const counts = await prisma.post.groupBy({
      by: ["sectionId"],
      where: { type, status: "PUBLISHED" },
      _count: { _all: true },
    });
    const bySection = new Map(counts.map((c) => [c.sectionId, c._count._all]));
    return sections.map((s) => toSectionVM(s, bySection.get(s.id) ?? 0, locale));
  },
);

export interface ListPostsOptions {
  sectionSlug?: string;
  page?: number;
  locale?: Locale;
}

/** One paginated public listing (`/analysis`, `/trades`, `/blog`, or a
 *  section-scoped variant). Published posts only, freshest first — the
 *  composite index on (type, status, publishedAt) serves this exactly. */
export const listPosts = cache(
  async (type: ContentType, { sectionSlug, page = 1, locale = "en" }: ListPostsOptions): Promise<ContentListPageVM> => {
    const section = sectionSlug
      ? await prisma.section.findUnique({ where: { type_slug: { type, slug: sectionSlug } } })
      : null;
    // Unknown section slug → 404 at the caller, but the query itself just
    // returns an empty page.
    const sectionId = sectionSlug ? (section?.id ?? "__none__") : undefined;

    const where = { type, status: "PUBLISHED" as const, ...(sectionId ? { sectionId } : {}) };
    const [total, rows] = await Promise.all([
      prisma.post.count({ where }),
      prisma.post.findMany({
        where,
        select: POST_LIST_SELECT,
        orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
    ]);

    return {
      type,
      posts: rows.map((row) => toPostListItemVM(row, locale)),
      sections: await listSections(type, true, locale),
      activeSectionSlug: sectionSlug ?? null,
      page,
      totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    };
  },
);

/** Sidebar / homepage widgets — the "latest N" strip per content type. */
export const listLatest = cache(
  async (type: ContentType, limit: number, locale: Locale = "en"): Promise<PostListItemVM[]> => {
    const rows = await prisma.post.findMany({
      where: { type, status: "PUBLISHED" },
      select: POST_LIST_SELECT,
      orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
      take: limit,
    });
    return rows.map((row) => toPostListItemVM(row, locale));
  },
);

/** Most-read posts of one type — served by the (type, views) index. */
export const listPopular = cache(
  async (type: ContentType, limit: number): Promise<PostListItemVM[]> => {
    const rows = await prisma.post.findMany({
      where: { type, status: "PUBLISHED" },
      select: POST_LIST_SELECT,
      orderBy: { views: "desc" },
      take: limit,
    });
    return rows.map((row) => toPostListItemVM(row));
  },
);

export interface PostIdentifier {
  type: ContentType;
  sectionSlug: string;
  postSlug: string;
  locale?: Locale;
}

/**
 * Single post for a public detail page. Returns `null` when the post or its
 * section is unknown **or the post is a draft** — drafts have no public URL,
 * the admin previews them through the phase-6 admin content workspace.
 */
export const getPost = cache(
  async ({ type, sectionSlug, postSlug, locale = "en" }: PostIdentifier): Promise<PostDetailVM | null> => {
    const row = await prisma.post.findUnique({
      where: { type_slug: { type, slug: postSlug } },
      select: POST_DETAIL_SELECT,
    });
    if (!row || row.status !== "PUBLISHED" || row.section.slug !== sectionSlug) return null;
    return toPostDetailVM(row, locale);
  },
);

/** Draft/any-status lookup by id — used by the editor (phase 6) and the
 *  comment guard (comments belong on published posts only). */
export const getPostById = cache(async (postId: string) => {
  const row = await prisma.post.findUnique({
    where: { id: postId },
    select: { id: true, type: true, title: true, slug: true, status: true, sectionId: true, section: { select: { slug: true } } },
  });
  return row;
});

/**
 * Existence checks for the request-time route guard (`src/proxy.ts`).
 *
 * PPR serves the static shell with a 200 before the page's data reads run, so
 * a `notFound()` thrown by the page cannot change the status any more —
 * Next.js only injects a `noindex` meta at that point. These indexed lookups
 * let the proxy reject unknown content *before* the shell is served, so those
 * URLs get an honest 404. The pages still call `notFound()` themselves: the
 * proxy is the fast path, not the only guard.
 *
 * Plain functions rather than `cache()` — they run in the proxy, outside any
 * React render, where `cache()` would memoize nothing.
 */
export async function sectionExistsForType(type: ContentType, sectionSlug: string): Promise<boolean> {
  const section = await prisma.section.findUnique({
    where: { type_slug: { type, slug: sectionSlug } },
    select: { id: true },
  });
  return section !== null;
}

export async function publishedPostExists(
  type: ContentType,
  sectionSlug: string,
  postSlug: string,
): Promise<boolean> {
  const row = await prisma.post.findUnique({
    where: { type_slug: { type, slug: postSlug } },
    select: { status: true, section: { select: { slug: true } } },
  });
  return row !== null && row.status === "PUBLISHED" && row.section.slug === sectionSlug;
}

export interface CommentViewer {
  userId: string | null;
  canModerate: boolean;
}

/**
 * Comment tree for one post, two queries: top-level comments, then their
 * replies batched in a single `findMany` and grouped by parentId in memory.
 * Nesting is capped at depth 1 by the service layer (createComment rejects
 * a reply-to-a-reply), so the tree is always flat under each root.
 */
export const listComments = cache(
  async (postId: string, viewer: CommentViewer): Promise<CommentVM[]> => {
    const [roots, replyRows] = await Promise.all([
      prisma.comment.findMany({
        where: { postId, parentId: null },
        select: COMMENT_SELECT,
        orderBy: { createdAt: "asc" },
      }),
      prisma.comment.findMany({
        where: { postId, parentId: { not: null } },
        select: COMMENT_SELECT,
        orderBy: { createdAt: "asc" },
      }),
    ]);

    const repliesByParent = new Map<string, CommentVM[]>();
    for (const row of replyRows) {
      // parentId is non-null by the where-clause, but the schema type is
      // `string | null` — the runtime guard keeps narrowing honest.
      if (row.parentId === null) continue;
      const vm = toCommentVM(row, viewer);
      const list = repliesByParent.get(row.parentId);
      if (list) list.push(vm);
      else repliesByParent.set(row.parentId, [vm]);
    }

    return roots.map((row) => ({
      ...toCommentVM(row, viewer),
      replies: repliesByParent.get(row.id) ?? [],
    }));
  },
);
export async function listPublicContentPaths() {
  const posts = await prisma.post.findMany({
    where: { status: "PUBLISHED" },
    select: { slug: true, type: true, updatedAt: true, section: { select: { slug: true } } },
  });
  return posts.map(({ type, slug, section, updatedAt }) => ({
    path: `/${segmentForType(type)}/${section.slug}/${slug}`, lastModified: updatedAt,
  }));
}
