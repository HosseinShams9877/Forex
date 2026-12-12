import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";

if (existsSync(".env")) process.loadEnvFile(".env");
const url = process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL;
if (!/^postgres(?:ql)?:\/\//i.test(url ?? "")) {
  console.error("A PostgreSQL DIRECT_DATABASE_URL or DATABASE_URL is required.");
  process.exit(1);
}
const result = spawnSync(process.execPath, [
  "node_modules/prisma/build/index.js", "migrate", "deploy", "--schema", "prisma/postgres/schema.prisma",
], { stdio: "inherit", env: { ...process.env, DATABASE_URL: url } });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
