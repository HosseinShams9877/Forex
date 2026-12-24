import { requireWorkspaceAccess } from "@/core/auth";
import { prisma } from "@/core/db";
import type { Prisma } from "@/core/db/generated/client";
import { Role } from "@/core/db/generated/enums";
import { ADMIN_PAGE_SIZE, adminPageSchema, adminSearchSchema, type AdminSearchParams } from "@/core/lib/admin-search";
import { utcPeriods } from "@/core/lib/utc-periods";
import { z } from "zod";

const userSummary = {
  id: true, firstName: true, lastName: true, email: true, role: true, isActive: true,
  createdAt: true, lastActivityAt: true,
} satisfies Prisma.UserSelect;

export async function listManagedUsers(search: AdminSearchParams, administrators = false) {
  await requireWorkspaceAccess("users.manage");
  const page = adminPageSchema.parse(search.page);
  const q = adminSearchSchema.parse(search.q);
  const role = z.enum(Role).safeParse(search.role).data;
  const where: Prisma.UserWhereInput = {
    role: administrators ? { in: ["ADMIN", "EDITOR_ADMIN", "ANALYST"] } : role,
    ...(q && { OR: [
      { email: { contains: q.toLowerCase() } }, { firstName: { contains: q } },
      { lastName: { contains: q } },
    ] }),
  };
  const [rows, total] = await Promise.all([
    prisma.user.findMany({
      where, orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { id: "asc" }],
      skip: (page - 1) * ADMIN_PAGE_SIZE, take: ADMIN_PAGE_SIZE, select: userSummary,
    }),
    prisma.user.count({ where }),
  ]);
  return { rows, page, totalPages: Math.max(1, Math.ceil(total / ADMIN_PAGE_SIZE)), q, role };
}

export async function getManagedUser(id: string) {
  const actor = await requireWorkspaceAccess("users.manage");
  const user = await prisma.user.findUnique({ where: { id }, select: userSummary });
  return user ? { user, isSelf: actor.id === id } : null;
}

export async function getAccountMetrics() {
  await requireWorkspaceAccess("users.manage");
  const now = new Date();
  const { week, month } = utcPeriods(now);
  const activeSince = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const [active, thisWeek, thisMonth] = await Promise.all([
    prisma.user.count({ where: { isActive: true, lastActivityAt: { gte: activeSince, lte: now } } }),
    prisma.user.count({ where: { createdAt: { gte: week, lte: now } } }),
    prisma.user.count({ where: { createdAt: { gte: month, lte: now } } }),
  ]);
  return { active, thisWeek, thisMonth };
}
