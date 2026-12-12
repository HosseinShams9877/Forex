import { requireWorkspaceAccess } from "@/core/auth";
import { prisma } from "@/core/db";
import { ADMIN_PAGE_SIZE } from "@/core/lib/admin-search";

export async function listManagedCourses(page: number, q: string) {
  await requireWorkspaceAccess("course.manage");
  const where = q ? { OR: [{ title: { contains: q } }, { slug: { contains: q.toLowerCase() } }] } : {};
  const [rows, total] = await Promise.all([
    prisma.course.findMany({
      where, orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      skip: (page - 1) * ADMIN_PAGE_SIZE, take: ADMIN_PAGE_SIZE,
      select: {
        id: true, title: true, slug: true, priceCents: true, currency: true,
        isActive: true, purchaseCount: true, downloadCount: true, _count: { select: { files: true } },
      },
    }),
    prisma.course.count({ where }),
  ]);
  return { rows, totalPages: Math.max(1, Math.ceil(total / ADMIN_PAGE_SIZE)) };
}

export async function getManagedCourse(id: string) {
  await requireWorkspaceAccess("course.manage");
  return prisma.course.findUnique({
    where: { id },
    include: {
      files: { orderBy: { createdAt: "asc" } },
      includeItems: { orderBy: { sortOrder: "asc" } },
      _count: { select: { orders: true, enrollments: true } },
    },
  });
}

export async function getDownloadMetrics() {
  await requireWorkspaceAccess("course.manage");
  const [totals, files] = await Promise.all([
    prisma.courseFile.aggregate({ _sum: { downloadCount: true } }),
    prisma.courseFile.findMany({
      orderBy: [{ downloadCount: "desc" }, { id: "asc" }], take: 15,
      select: { id: true, title: true, downloadCount: true, course: { select: { id: true, title: true } } },
    }),
  ]);
  return { downloads: totals._sum.downloadCount ?? 0, files };
}
