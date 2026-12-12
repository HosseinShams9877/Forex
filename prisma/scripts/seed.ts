import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

for (const script of ["scripts/seed-content.ts", "scripts/seed-courses.ts", "scripts/seed-localizations.ts"]) {
  const runner = resolve("node_modules/tsx/dist/cli.mjs");
  const result = spawnSync(process.execPath, [runner, script], { stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
