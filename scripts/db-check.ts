/**
 * Dev-only DB inspector: `npx tsx scripts/db-check.ts`
 */
import { prisma } from "../src/core/db/prisma";

async function main() {
  const users = await prisma.user.findMany({
    select: { id: true, email: true, firstName: true, role: true, isActive: true },
  });
  const sessions = await prisma.session.findMany({ select: { id: true, userId: true, expiresAt: true } });
  console.log("USERS:", JSON.stringify(users, null, 1));
  console.log("SESSIONS:", JSON.stringify(sessions, null, 1));
  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
