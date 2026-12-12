/**
 * First-admin bootstrap.
 *
 *   npm run create-admin -- --email admin@example.com --password 's3cret-Aa' \
 *     --first-name Site --last-name Admin
 *
 * Interactive prompts cover any missing flag, and password input is masked.
 * Runs against DATABASE_URL (SQLite in dev, PostgreSQL in prod) via the same
 * Prisma client the app uses.
 */
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { Writable } from "node:stream";

import { hashPassword } from "@/core/auth/password";
import { env } from "@/core/config";
import { prisma } from "@/core/db/prisma";
import { registerSchema } from "@/modules/auth";

interface Args {
  email?: string;
  password?: string;
  firstName?: string;
  lastName?: string;
}

function parseArgs(): Args {
  const args: Args = {};
  const argv = process.argv.slice(2);
  for (let i = 0; i + 1 < argv.length; i += 2) {
    const flag = argv[i];
    const value = argv[i + 1];
    switch (flag) {
      case "--email":
        args.email = value;
        break;
      case "--password":
        args.password = value;
        break;
      case "--first-name":
        args.firstName = value;
        break;
      case "--last-name":
        args.lastName = value;
        break;
    }
  }
  return args;
}

function ask(question: string, fallback?: string): Promise<string> {
  const rl = createInterface({ input, output });
  return rl
    .question(question)
    .then((answer) => {
      void rl.close();
      return answer.trim() || fallback || "";
    });
}

function askPassword(): Promise<string> {
  output.write("Password: ");
  const silent = new Writable({ write(_chunk, _encoding, done) { done(); } });
  const rl = createInterface({ input, output: silent, terminal: Boolean(input.isTTY) });
  return rl
    .question("")
    .finally(() => { rl.close(); output.write("\n"); });
}

async function main() {
  const args = parseArgs();

  const email = args.email || await ask("Admin email: ", env.ADMIN_BOOTSTRAP_EMAIL);
  const firstName = args.firstName || (await ask("First name: "));
  const lastName = args.lastName || (await ask("Last name: "));
  const password = args.password || (await askPassword());

  const input = registerSchema.safeParse({ email, password, firstName, lastName });
  if (!input.success) {
    console.error(input.error.issues.map((issue) => issue.message).join("\n"));
    process.exitCode = 1;
    return;
  }

  const { password: validatedPassword, ...identity } = input.data;
  const passwordHash = await hashPassword(validatedPassword);

  const user = await prisma.$transaction(async (tx) => {
    const admin = await tx.user.upsert({
      where: { email: identity.email },
      create: { ...identity, passwordHash, role: "ADMIN", isActive: true },
      update: { ...identity, passwordHash, role: "ADMIN", isActive: true },
      select: { id: true, email: true, role: true },
    });
    await tx.session.deleteMany({ where: { userId: admin.id } });
    return admin;
  });

  console.log(`\n✓ ADMIN ready: ${user.email} (${user.id})`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
