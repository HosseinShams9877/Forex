import { requireWorkspaceAccess } from "@/core/auth";
import { prisma } from "@/core/db";
import type { ContentType, PostStatus } from "@/core/db/generated/client";
import { ADMIN_PAGE_SIZE } from "@/core/lib/admin-search";

const postOrder = [{ updatedAt: "desc" }, { id: "desc" }] as const;

export async function listEditorialPosts(type: ContentType, page: number, status?: PostStatus) {
  await requireWorkspaceAccess("content.publish");
  const where = { type, status };
  const [rows, total] = await Promise.all([
    prisma.post.findMany({
      where, orderBy: [...postOrder], skip: (page - 1) * ADMIN_PAGE_SIZE, take: ADMIN_PAGE_SIZE,
      select: {
        id: true, slug: true, title: true, status: true, views: true, updatedAt: true,
        section: { select: { name: true, slug: true } }, _count: { select: { comments: true } },
      },
    }),
    prisma.post.count({ where }),
  ]);
  return { rows, totalPages: Math.max(1, Math.ceil(total / ADMIN_PAGE_SIZE)) };
}

export async function getEditorialPost(type: ContentType, id: string) {
  await requireWorkspaceAccess("content.publish");
  return prisma.post.findUnique({
    where: { id, type },
    select: {
      id: true, title: true, titleFa: true, status: true, excerpt: true, excerptFa: true, contentFa: true, coverImage: true, videoUrl: true,
      content: true, sectionId: true, updatedAt: true, slug: true,
      section: { select: { name: true, slug: true } },
    },
  });
}

export async function listEditorialSections(type: ContentType) {
  await requireWorkspaceAccess("content.publish");
  return prisma.section.findMany({
    where: { type }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    select: {
      id: true, name: true, slug: true, sortOrder: true, description: true, nameFa: true, descriptionFa: true,
      _count: { select: { posts: true } },
    },
  });
}

const commentSummary = {
  id: true, body: true, createdAt: true, parentId: true,
  author: { select: { firstName: true, lastName: true } },
  post: { select: {
    id: true, type: true, slug: true, title: true, status: true, section: { select: { slug: true } },
  } },
  _count: { select: { replies: true } },
} as const;

const commentOrder = [{ createdAt: "desc" }, { id: "desc" }] as const;

export async function listModerationComments(page: number, q: string) {
  await requireWorkspaceAccess("content.moderate");
  const where = q ? { OR: [{ body: { contains: q } }, { post: { title: { contains: q } } }] } : {};
  const [rows, total] = await Promise.all([
    prisma.comment.findMany({
      where, orderBy: [...commentOrder],
      take: ADMIN_PAGE_SIZE, skip: (page - 1) * ADMIN_PAGE_SIZE, select: commentSummary,
    }),
    prisma.comment.count({ where }),
  ]);
  return { rows, totalPages: Math.max(1, Math.ceil(total / ADMIN_PAGE_SIZE)) };
}

export async function listUserEditorialComments(authorId: string) {
  await requireWorkspaceAccess("users.manage");
  return prisma.comment.findMany({
    where: { authorId }, orderBy: [...commentOrder], take: 10, select: commentSummary,
  });
}

export async function getEditorialMetrics() {
  await requireWorkspaceAccess("content.publish");
  const types: ContentType[] = ["ANALYSIS", "BLOG", "TRADE"];
  return Promise.all(types.map(async (type) => {
    const [totals, top] = await Promise.all([
      prisma.post.aggregate({ where: { type, status: "PUBLISHED" }, _sum: { views: true } }),
      prisma.post.findMany({
        where: { type, status: "PUBLISHED" }, orderBy: [{ views: "desc" }, { id: "asc" }], take: 5,
        select: { id: true, title: true, views: true },
      }),
    ]);
    return { type, views: totals._sum.views ?? 0, posts: top };
  }));
}
