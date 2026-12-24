import { z } from "zod";

import { loadEnvFileIfPresent } from "./load-env-file";

/**
 * Typed, fail-fast environment configuration.
 *
 * One zod parse at import time means a missing/mistyped env var crashes the
 * boot with a precise message instead of surfacing as a 500 mid-request.
 * App code imports `config` — never `process.env` directly.
 *
 * This module is server-only: it reads secrets (`AUTH_SECRET`, driver keys).
 */

// Next.js has already loaded .env for the app, but scripts that import this
// module through tsx have not — and import order between modules is not
// guaranteed, so the load must happen here, next to the read.
loadEnvFileIfPresent();

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

  // --- database -----------------------------------------------------------
  DATABASE_URL: z
    .string()
    .min(1, "DATABASE_URL is required (SQLite path or PostgreSQL URL)"),

  // --- auth / sessions -----------------------------------------------------
  AUTH_SECRET: z
    .string()
    .min(32, "AUTH_SECRET must be at least 32 characters — run `openssl rand -base64 48`"),
  SESSION_MAX_AGE_DAYS: z.coerce.number().int().positive().default(30),
  SESSION_ABSOLUTE_MAX_DAYS: z.coerce.number().int().positive().default(90),

  // --- app --------------------------------------------------------------------
  APP_URL: z.string().url().default("http://localhost:3000"),
  STORAGE_LOCAL_DIR: z.string().default("./storage"),

  // --- payments ----------------------------------------------------------------
  PAYMENTS_PROVIDER: z.string().default("mock"),
  PAYMENTS_SANDBOX: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
  PAYMENTS_CURRENCY: z.string().default("USD"),

  // --- storage ------------------------------------------------------------------
  STORAGE_DRIVER: z.enum(["local", "s3", "database"]).default("local"),
  S3_ENDPOINT: z.string().url().optional(),
  S3_REGION: z.string().min(1).optional(),
  S3_BUCKET: z.string().min(1).optional(),
  S3_ACCESS_KEY_ID: z.string().min(1).optional(),
  S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
  S3_PUBLIC_BASE_URL: z.string().url().optional(),

  // --- uploads -------------------------------------------------------------------
  UPLOAD_MAX_FILE_SIZE: z.coerce.number().int().positive().default(2_147_483_648), // 2 GB

  // --- rate limiting (in-memory tier — dev/single-instance only) --------------
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(30),
  RATE_LIMIT_WINDOW: z.coerce.number().int().positive().default(60_000),

  // --- first-admin bootstrap (optional) --------------------------------------
  ADMIN_BOOTSTRAP_EMAIL: z.string().email().optional(),
});

const vercelHost = process.env.VERCEL_ENV === "production"
  ? process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL
  : process.env.VERCEL_URL;
const onVercel = process.env.VERCEL === "1" || Boolean(process.env.VERCEL_ENV);
const storageDriver = process.env.STORAGE_DRIVER;
const cloudStorageConfigured = Boolean(process.env.S3_ENDPOINT?.trim());
const parsed = envSchema.safeParse({
  ...process.env,
  APP_URL: process.env.APP_URL || (vercelHost ? `https://${vercelHost}` : undefined),
  STORAGE_DRIVER: onVercel && (!storageDriver || storageDriver === "local" || (storageDriver === "s3" && !cloudStorageConfigured))
    ? "database"
    : storageDriver,
  S3_ENDPOINT: process.env.S3_ENDPOINT?.trim() || undefined,
  S3_REGION: process.env.S3_REGION?.trim() || undefined,
  S3_BUCKET: process.env.S3_BUCKET?.trim() || undefined,
  S3_ACCESS_KEY_ID: process.env.S3_ACCESS_KEY_ID?.trim() || undefined,
  S3_SECRET_ACCESS_KEY: process.env.S3_SECRET_ACCESS_KEY?.trim() || undefined,
  S3_PUBLIC_BASE_URL: process.env.S3_PUBLIC_BASE_URL?.trim() || undefined,
  PAYMENTS_SANDBOX: onVercel && process.env.VERCEL_ENV === "production" ? "false"
    : process.env.PAYMENTS_SANDBOX ?? (onVercel ? "false" : undefined),
});

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((i) => `  env.${i.path.join(".")}: ${i.message}`)
    .join("\n");
  console.error(`\nInvalid environment configuration:\n${issues}\n`);
  throw new Error("Invalid environment configuration — see messages above.");
}

export type Env = z.infer<typeof envSchema>;

export const env: Env = parsed.data;

/** Convenience flags used across the app. */
export const isProduction = env.NODE_ENV === "production";
export const isDevelopment = env.NODE_ENV === "development";
