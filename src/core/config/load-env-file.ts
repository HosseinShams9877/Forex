/**
 * Loads `.env` into `process.env` for processes that Next.js does not bootstrap
 * — tsx-driven scripts (create-admin, smoke tests) get nothing from Next's own
 * env loading. Node's built-in loader is used because it is idempotent in the
 * ways that matter here: it never overwrites variables that are already set
 * (production platforms injecting env stay in control) and a missing file
 * (the norm in production) is ignored. Safe to call from any entry point.
 */
export function loadEnvFileIfPresent(): void {
  try {
    process.loadEnvFile();
  } catch {
    // No .env next to the process cwd — env must arrive from the environment.
  }
}
