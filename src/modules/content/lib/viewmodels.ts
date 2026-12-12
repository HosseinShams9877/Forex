import { localized } from "@/core/i18n/content";
import type { Locale } from "@/core/i18n/shared";
import type { Prisma } from "@/core/db/generated/client";

import { fullName } from "@/core/auth/permissions";
import type {
  CommentVM,
  PostDetailVM,
  PostListItemVM,
  SectionVM,
} from "../types/domain";

/**
 * Prisma `select` shapes + mappers from table rows to view models.
 *
 * Keeping the selects as constants means every query site reads exactly the
 * fields the mapper needs — adding a field to a VM forces the query to be
 * widened deliberately, rather than an `include: { author: true }` that hauls
 * `passwordHash` into memory by accident.
 */

export const SECTION_SELECT = {
  id: true,
  type: true,
  name: true,
  nameFa: true,
  slug: true,
  description: true,
  descriptionFa: true,
  sortOrder: true,
} satisfies Prisma.SectionSelect;

export const POST_LIST_SELECT = {
  id: true,
  type: true,
  title: true,
  titleFa: true,
  slug: true,
  excerpt: true,
  excerptFa: true,
  coverImage: true,
  status: true,
  views: true,
  publishedAt: true,
  section: { select: { name: true, nameFa: true, slug: true } },
  author: { select: { firstName: true, lastName: true } },
  _count: { select: { comments: true } },
} satisfies Prisma.PostSelect;

export const POST_DETAIL_SELECT = {
  ...POST_LIST_SELECT,
  content: true,
  contentFa: true,
  videoUrl: true,
  authorId: true,
  updatedAt: true,
} satisfies Prisma.PostSelect;

export const COMMENT_SELECT = {
  id: true,
  body: true,
  parentId: true,
  createdAt: true,
  authorId: true,
  author: { select: { firstName: true, lastName: true } },
} satisfies Prisma.CommentSelect;

export type SectionRow = Prisma.SectionGetPayload<{ select: typeof SECTION_SELECT }>;
export type PostListRow = Prisma.PostGetPayload<{ select: typeof POST_LIST_SELECT }>;
export type PostDetailRow = Prisma.PostGetPayload<{ select: typeof POST_DETAIL_SELECT }>;
export type CommentRow = Prisma.CommentGetPayload<{ select: typeof COMMENT_SELECT }>;

export function toSectionVM(row: SectionRow, postCount: number, locale: Locale = "en"): SectionVM {
  return {
    id: row.id,
    type: row.type,
    name: localized(locale, row.name, row.nameFa),
    slug: row.slug,
    description: localized(locale, row.description, row.descriptionFa),
    sortOrder: row.sortOrder,
    postCount,
  };
}

/** ~200 words per minute — the standard estimate; the markdown body is a fair
 *  proxy for prose length. */
const WORDS_PER_MINUTE = 200;

export function toPostListItemVM(row: PostListRow, locale: Locale = "en"): PostListItemVM {
  const title = localized(locale, row.title, row.titleFa);
  const excerpt = localized(locale, row.excerpt, row.excerptFa);
  return {
    id: row.id,
    type: row.type,
    title,
    slug: row.slug,
    excerpt,
    coverImage: row.coverImage,
    authorName: fullName(row.author),
    sectionName: localized(locale, row.section.name, row.section.nameFa),
    sectionSlug: row.section.slug,
    status: row.status,
    views: row.views,
    commentCount: row._count.comments,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    readingMinutes: Math.max(1, Math.ceil(wordCount(excerpt ?? title) / WORDS_PER_MINUTE)),
  };
}

export function toPostDetailVM(row: PostDetailRow, locale: Locale = "en"): PostDetailVM {
  return {
    ...toPostListItemVM(row, locale),
    content: localized(locale, row.content, row.contentFa),
    contentLocale: locale === "fa" && row.contentFa ? "fa" : "en",
    videoUrl: row.videoUrl,
    authorId: row.authorId,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toCommentVM(
  row: CommentRow,
  viewer: { userId: string | null; canModerate: boolean },
): CommentVM {
  const isOwn = viewer.userId === row.authorId;
  return {
    id: row.id,
    body: row.body,
    authorName: fullName(row.author),
    authorId: row.authorId,
    canDelete: isOwn || viewer.canModerate,
    isOwn,
    createdAt: row.createdAt.toISOString(),
    replies: [],
  };
}

function wordCount(text: string): number {
  return text.trim().split(/\s+/u).filter(Boolean).length;
}
