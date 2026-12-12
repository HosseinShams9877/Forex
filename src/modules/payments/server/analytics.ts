import { requireWorkspaceAccess } from "@/core/auth";
import { prisma } from "@/core/db";

export async function listUserSpend(ids: string[]) {
  await requireWorkspaceAccess("orders.refund");
  if (!ids.length) return [];
  return prisma.order.groupBy({
    by: ["userId", "currency"],
    where: { userId: { in: ids }, status: "PAID" },
    _count: { _all: true }, _sum: { amountCents: true },
  });
}

export async function listRecentUserOrders(userId: string) {
  await requireWorkspaceAccess("orders.refund");
  return prisma.order.findMany({
    where: { userId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 10,
    select: {
      id: true, orderNumber: true, status: true, amountCents: true, currency: true,
      createdAt: true, course: { select: { title: true } },
    },
  });
}

export async function getSalesMetrics() {
  await requireWorkspaceAccess("orders.refund");
  const [courses, users] = await Promise.all([
    prisma.order.groupBy({
      by: ["courseId", "currency"], where: { status: "PAID" },
      orderBy: [{ _count: { courseId: "desc" } }, { courseId: "asc" }, { currency: "asc" }], take: 15,
      _count: { courseId: true }, _sum: { amountCents: true },
    }),
    prisma.order.groupBy({
      by: ["userId", "currency"], where: { status: "PAID" },
      orderBy: [{ _count: { userId: "desc" } }, { userId: "asc" }, { currency: "asc" }], take: 15,
      _count: { userId: true }, _sum: { amountCents: true },
    }),
  ]);
  const [courseNames, userNames] = await Promise.all([
    prisma.course.findMany({ where: { id: { in: courses.map((row) => row.courseId) } }, select: { id: true, title: true } }),
    prisma.user.findMany({
      where: { id: { in: users.map((row) => row.userId) } },
      select: { id: true, firstName: true, lastName: true, email: true },
    }),
  ]);
  const courseById = new Map(courseNames.map((course) => [course.id, course.title]));
  const userById = new Map(userNames.map((user) => [user.id, user]));
  return {
    courses: courses.map((row) => ({ id: row.courseId, label: courseById.get(row.courseId) ?? row.courseId,
      count: row._count.courseId, amount: row._sum.amountCents ?? 0, currency: row.currency })),
    users: users.map((row) => ({ id: row.userId, user: userById.get(row.userId),
      count: row._count.userId, amount: row._sum.amountCents ?? 0, currency: row.currency })),
  };
}
