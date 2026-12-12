import { can, requireWorkspaceAccess, type SessionUser } from "@/core/auth";
import { utcPeriods } from "@/core/lib/utc-periods";
import { prisma } from "@/core/db";
import type { Prisma } from "@/core/db/generated/client";
import type { OrderFilters } from "../lib/schemas";

const PAGE_SIZE = 25;
export function countPendingOrders(userId: string) {
  return prisma.order.count({ where: { userId, status: "PENDING" } });
}
const orderSort = [{ createdAt: "desc" }, { id: "desc" }] as const;

export async function listMyOrders(user: SessionUser, page: number) {
  const where = { userId: user.id };
  const [orders, count] = await Promise.all([
    prisma.order.findMany({
      where,
      orderBy: [...orderSort],
      take: PAGE_SIZE,
      skip: (page - 1) * PAGE_SIZE,
      select: {
        id: true, orderNumber: true, status: true, amountCents: true, currency: true,
        createdAt: true, course: { select: { title: true, titleFa: true } },
      },
    }),
    prisma.order.count({ where }),
  ]);
  return { orders, pages: Math.max(1, Math.ceil(count / PAGE_SIZE)) };
}

export async function listAdminOrders(user: SessionUser | undefined, filters: OrderFilters) {
  if (!user?.isActive || !can(user, "orders.refund")) return null;
  const { q, userId, courseId, status, from, to, page = 1 } = filters;
  const nextDay = to ? new Date(`${to}T00:00:00.000Z`) : undefined;
  if (nextDay) nextDay.setUTCDate(nextDay.getUTCDate() + 1);
  const where: Prisma.OrderWhereInput = {
    userId: userId || undefined,
    courseId: courseId || undefined,
    status: status || undefined,
    createdAt: {
      gte: from ? new Date(`${from}T00:00:00.000Z`) : undefined,
      lt: nextDay,
    },
    ...(q && { OR: [{ orderNumber: { contains: q.toUpperCase() } }, { user: { email: { contains: q.toLowerCase() } } }] }),
  };
  const [orders, count, revenue] = await Promise.all([
    prisma.order.findMany({
      where,
      orderBy: [...orderSort],
      take: PAGE_SIZE,
      skip: (page - 1) * PAGE_SIZE,
      select: {
        id: true, orderNumber: true, amountCents: true, currency: true, status: true, createdAt: true,
        course: { select: { id: true, title: true, titleFa: true } },
        user: { select: { id: true, email: true } },
      },
    }),
    prisma.order.count({ where }),
    getNetRevenue(),
  ]);
  return { orders, pages: Math.max(1, Math.ceil(count / PAGE_SIZE)), revenue };
}

export async function getNetRevenue() {
  await requireWorkspaceAccess("orders.refund");
  const now = new Date();
  const { today, week, month } = utcPeriods(now);
  const periods = [
    { label: "Today", from: today },
    { label: "This week", from: week },
    { label: "This month", from: month },
    { label: "All time", from: undefined },
  ];

  return Promise.all(periods.map(async ({ label, from }) => {
    const [sales, refunds] = await Promise.all([
      prisma.order.groupBy({
        by: ["currency"], where: { paidAt: { gte: from, lte: now } }, _sum: { amountCents: true },
      }),
      prisma.order.groupBy({
        by: ["currency"], where: { refundedAt: { gte: from, lte: now } }, _sum: { amountCents: true },
      }),
    ]);
    const amounts = new Map(sales.map((row) => [row.currency, row._sum.amountCents ?? 0]));
    for (const row of refunds) {
      amounts.set(row.currency, (amounts.get(row.currency) ?? 0) - (row._sum.amountCents ?? 0));
    }
    return { label, totals: [...amounts].map(([currency, amount]) => ({ currency, amount })) };
  }));
}
