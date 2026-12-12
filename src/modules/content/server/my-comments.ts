import { prisma } from "@/core/db";
import { ADMIN_PAGE_SIZE } from "@/core/lib/admin-search";

export async function listMyComments(authorId: string, page: number) {
  const where = { authorId };
  const [rows, count] = await Promise.all([
    prisma.comment.findMany({
      where, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * ADMIN_PAGE_SIZE, take: ADMIN_PAGE_SIZE,
      select: { id: true, body: true, createdAt: true, post: { select: {
        title: true, titleFa: true, slug: true, type: true, status: true, section: { select: { slug: true } },
      } } },
    }),
    prisma.comment.count({ where }),
  ]);
  return { rows, totalPages: Math.max(1, Math.ceil(count / ADMIN_PAGE_SIZE)) };
}

export function countMyComments(authorId: string) {
  return prisma.comment.count({ where: { authorId } });
}
