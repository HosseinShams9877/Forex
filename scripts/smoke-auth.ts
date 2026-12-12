/**
 * Phase 2 smoke test: exercises the auth core directly against the dev DB.
 *
 * The HTTP layer is already covered (build + route 200s + proxy redirect);
 * this script verifies the pieces curl cannot reach — the zod contracts,
 * argon2 round-trip, and the opaque-token session cycle.
 *
 * Run: npx tsx scripts/smoke-auth.ts  (src/core/db/prisma.ts loads .env)
 */
import { registerSchema, loginSchema } from "../src/modules/auth/lib/schemas";
import { hashPassword, verifyPassword } from "../src/core/auth/password";
import { createSession, revokeOtherSessions, purgeExpiredSessions } from "../src/core/auth/session";
import { sha256Hex } from "../src/core/lib/crypto";
import { prisma } from "../src/core/db";

let failures = 0;
function check(name: string, condition: boolean, detail?: string) {
  if (condition) {
    console.log(`  v ${name}`);
  } else {
    failures++;
    console.log(`  X ${name}${detail ? ` -- ${detail}` : ""}`);
  }
}

async function main() {
  const email = `smoke+${Date.now()}@example.com`;

  console.log("\n1) Zod contracts");
  {
    const good = registerSchema.safeParse({
      firstName: "Ada",
      lastName: "Lovelace",
      email: "  ADA@Example.COM ",
      password: "CorrectHorse9",
    });
    check("register accepts + normalizes email", good.success && good.data.email === "ada@example.com");

    const bad = registerSchema.safeParse({
      firstName: "Ada",
      lastName: "Lovelace",
      email: "not-an-email",
      password: "alllowercase9",
    });
    check("register rejects invalid email / weak password", !bad.success);

    const login = loginSchema.safeParse({ email: " ADA@x.io ", password: "x" });
    check("login normalizes email", login.success && login.data.email === "ada@x.io");
    check("login rejects missing password", !loginSchema.safeParse({ email: "a@b.io" }).success);
  }

  console.log("\n2) Password hashing (argon2id)");
  {
    const hash = await hashPassword("CorrectHorse9");
    check("hash differs from plaintext", hash !== "CorrectHorse9");
    check("verify accepts correct password", await verifyPassword(hash, "CorrectHorse9"));
    check("verify rejects wrong password", !(await verifyPassword(hash, "wrong-password")));
  }

  console.log("\n3) Session token cycle");
  {
    const user = await prisma.user.create({
      data: {
        email,
        firstName: "Ada",
        lastName: "Lovelace",
        passwordHash: await hashPassword("CorrectHorse9"),
        role: "USER",
        isActive: true,
      },
    });

    const { token, session } = await createSession(user, { ip: "127.0.0.1", userAgent: "smoke/1.0" });
    // generateToken encodes 32 CSP bytes as 2 base36 chars each → 64 chars.
    check("token is 64 opaque chars", /^[0-9a-z]{64}$/.test(token));

    const stored = await prisma.session.findUnique({ where: { tokenHash: await sha256Hex(token) } });
    check("DB stores sha256(token), never the token", stored !== null && stored.tokenHash !== token);
    check("session points at the user", stored?.userId === user.id);
    check("session expires ~30d out", stored ? stored.expiresAt.getTime() > Date.now() + 29 * 86_400_000 : false);
    check("session records ip/userAgent meta", stored?.ip === "127.0.0.1" && stored?.userAgent === "smoke/1.0");

    // A second session for the same user (another device).
    const second = await createSession(user);
    await revokeOtherSessions(user.id, await sha256Hex(token));
    const remaining = await prisma.session.count({ where: { userId: user.id } });
    check("revokeOtherSessions keeps the current device", remaining === 1);
    check(
      "revokeOtherSessions dropped the other session",
      !(await prisma.session.findUnique({ where: { tokenHash: await sha256Hex(second.token) } })),
    );

    const expired = await prisma.session.create({
      data: {
        userId: user.id,
        tokenHash: await sha256Hex("expired-token"),
        expiresAt: new Date(Date.now() - 60_000),
      },
    });
    const purged = await purgeExpiredSessions();
    check(
      "purgeExpiredSessions removes expired rows",
      purged >= 1 && !(await prisma.session.findUnique({ where: { id: expired.id } })),
    );

    await prisma.session.deleteMany({ where: { userId: user.id } });
    await prisma.user.delete({ where: { id: user.id } });
    void session;
  }

  console.log(failures === 0 ? "\nALL CHECKS PASSED\n" : `\n${failures} CHECK(S) FAILED\n`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
