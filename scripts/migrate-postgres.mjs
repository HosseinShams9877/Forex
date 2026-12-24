import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";

if (existsSync(".env")) process.loadEnvFile(".env");
if (process.argv.includes("--production-build") && process.env.VERCEL_ENV !== "production") process.exit(0);

let url = process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!/^postgres(?:ql)?:\/\//i.test(url ?? "")) {
  console.error("A PostgreSQL DIRECT_DATABASE_URL or DATABASE_URL is required.");
  process.exit(1);
}
// Neon exposes a direct endpoint by removing "-pooler" from its endpoint label.
// Keep the credentials, database and connection options from the supplied URL.
let connection;
try {
  connection = new URL(url);
} catch {
  console.error("The PostgreSQL connection URL is invalid.");
  process.exit(1);
}
if (connection.hostname.endsWith(".neon.tech")) {
  connection.hostname = connection.hostname.replace(/^(ep-[a-z0-9-]+)-pooler\./i, "$1.");
  url = connection.href;
}
const result = spawnSync(process.execPath, [
  "node_modules/prisma/build/index.js", "migrate", "deploy", "--schema", "prisma/postgres/schema.prisma",
], { stdio: "inherit", env: { ...process.env, DATABASE_URL: url } });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
