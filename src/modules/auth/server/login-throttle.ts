import { prisma } from "@/core/db";
import { hmacHex } from "@/core/lib/crypto";

const WINDOW_MS = 15 * 60 * 1000;
const FAILURE_LIMIT = 5;

export function loginThrottleKey(email: string) {
  return hmacHex(`login:${email}`);
}

export async function isLoginLocked(key: string) {
  const failure = await prisma.loginThrottle.findUnique({ where: { key } });
  return !!failure && failure.failures >= FAILURE_LIMIT && failure.expiresAtMs > BigInt(Date.now());
}

export async function recordLoginFailure(key: string) {
  const now = BigInt(Date.now());
  const end = now + BigInt(WINDOW_MS);
  // Both supported databases apply this upsert atomically. An expired
  // window starts over; hitting the threshold starts a full lockout window.
  await prisma.$executeRaw`
    INSERT INTO "LoginThrottle" ("key", "failures", "expiresAtMs")
    VALUES (${key}, 1, ${end})
    ON CONFLICT ("key") DO UPDATE SET
      "failures" = CASE WHEN "LoginThrottle"."expiresAtMs" <= ${now}
        THEN 1 ELSE "LoginThrottle"."failures" + 1 END,
      "expiresAtMs" = CASE WHEN "LoginThrottle"."expiresAtMs" <= ${now}
        OR "LoginThrottle"."failures" = ${FAILURE_LIMIT - 1}
        THEN ${end} ELSE "LoginThrottle"."expiresAtMs" END
  `;
}

export function clearLoginFailures(key: string) {
  return prisma.loginThrottle.deleteMany({
    where: { key, OR: [{ failures: { lt: FAILURE_LIMIT } }, { expiresAtMs: { lte: BigInt(Date.now()) } }] },
  });
}
