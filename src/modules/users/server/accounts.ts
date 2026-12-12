import { AuthorizationError, getSession, hashPassword, PRIVILEGE, type Role } from "@/core/auth";
import { prisma } from "@/core/db";
import type { Prisma } from "@/core/db/generated/client";
import { UserFacingError } from "@/core/lib/user-error";
import type { z } from "zod";
import type { createAdministratorSchema } from "../lib/schemas";

async function withAdministrator<T>(
  mutate: (tx: Prisma.TransactionClient, actorId: string) => Promise<T>,
) {
  const session = await getSession();
  if (!session) throw new AuthorizationError("Sign in to manage accounts.");
  if (session.user.role !== "ADMIN") throw new AuthorizationError("Administrator access required.", 403);

  return prisma.$transaction(async (tx) => {
    const current = await tx.session.findFirst({
      where: { id: session.session.id, expiresAt: { gt: new Date() }, user: { role: "ADMIN", isActive: true } },
      select: { userId: true },
    });
    if (!current) throw new AuthorizationError("Administrator access required.", 403);
    return mutate(tx, current.userId);
  }, { isolationLevel: "Serializable" });
}

export async function createAdministrator(input: z.infer<typeof createAdministratorSchema>) {
  return withAdministrator(async (tx, actorId) => {
    const { password, ...identity } = input;
    if (await tx.user.findUnique({ where: { email: identity.email }, select: { id: true } })) {
      throw new UserFacingError("This email is already registered. Use the user's role settings.");
    }
    const user = await tx.user.create({
      data: { ...identity, passwordHash: await hashPassword(password) },
      select: { id: true, role: true },
    });
    await tx.auditLog.create({
      data: {
        actorId, action: "users.admin.created", entityType: "User", entityId: user.id,
        metadata: { role: user.role },
      },
    });
  });
}

export async function modifyAccount(userId: string, change: { role: Role } | { isActive: boolean }) {
  return withAdministrator(async (tx, actorId) => {
    if (actorId === userId) throw new UserFacingError("Another administrator must change your role or account status.");
    const target = await tx.user.findUnique({
      where: { id: userId },
      select: { role: true, isActive: true },
    });
    if (!target || PRIVILEGE[target.role] > PRIVILEGE.ADMIN) {
      throw new UserFacingError("This account is unavailable.");
    }

    const roleChanged = "role" in change && target.role !== change.role;
    const activityChanged = "isActive" in change && target.isActive !== change.isActive;
    if (!roleChanged && !activityChanged) return;

    await tx.user.update({ where: { id: userId }, data: change });
    await tx.session.deleteMany({ where: { userId } });
    const action = "role" in change
      ? "users.role.changed"
      : change.isActive ? "users.account.reactivated" : "users.account.deactivated";
    await tx.auditLog.create({
      data: { actorId, action, entityType: "User", entityId: userId, metadata: { before: target, ...change } },
    });
  });
}
