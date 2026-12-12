import { purgeExpiredSessions } from "../src/core/auth";
import { prisma } from "../src/core/db";

async function main() {
  const [sessions, lockouts] = await Promise.all([
    purgeExpiredSessions(),
    prisma.loginThrottle.deleteMany({ where: { expiresAtMs: { lte: BigInt(Date.now()) } } }),
  ]);
  console.log(`Removed ${sessions} expired sessions and ${lockouts.count} expired login windows.`);
}

main().catch((error) => {
  console.error("Auth cleanup failed", error);
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
