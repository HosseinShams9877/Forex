const env = process.env;
const required = ["AUTH_SECRET", "DATABASE_URL"];
const errors = required.filter((key) => !env[key]?.trim()).map((key) => `${key} is required.`);
if (!/^postgres(?:ql)?:\/\//i.test(env.DATABASE_URL ?? "")) errors.push("DATABASE_URL must use PostgreSQL.");
if ((env.AUTH_SECRET?.length ?? 0) < 32) errors.push("AUTH_SECRET must be at least 32 characters.");
const storageKeys = ["S3_ENDPOINT", "S3_REGION", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"];
const configureS3 = env.STORAGE_DRIVER === "s3" && storageKeys.some((key) => env[key]?.trim());
if (configureS3) errors.push(...storageKeys.filter((key) => !env[key]?.trim()).map((key) => `${key} is required for S3.`));
const appHost = env.VERCEL_ENV === "production" ? (env.VERCEL_PROJECT_PRODUCTION_URL || env.VERCEL_URL) : env.VERCEL_URL;
const urls = { APP_URL: env.APP_URL || (appHost ? `https://${appHost}` : ""), ...(configureS3 && { S3_ENDPOINT: env.S3_ENDPOINT }) };
for (const [name, address] of Object.entries(urls)) {
  try {
    const url = new URL(address);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || url.pathname !== "/") throw new Error();
  } catch {
    errors.push(`${name} must be an HTTPS origin without a path, credentials or query.`);
  }
}
if (errors.length) {
  console.error(errors.join("\n"));
  process.exitCode = 1;
}
