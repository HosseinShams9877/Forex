import type { NextConfig } from "next";

const production = process.env.NODE_ENV === "production";
const storageOrigins = [process.env.S3_ENDPOINT].filter(Boolean).flatMap((value) => {
  try { return [new URL(value!).origin]; } catch { return []; }
});
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${production ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  `media-src 'self'${storageOrigins.length ? " " + storageOrigins.join(" ") : ""}`,
  `connect-src 'self'${storageOrigins.length ? " " + storageOrigins.join(" ") : ""}${production ? "" : " ws: wss:"}`,
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  // The shared document varies by locale and session. Use normal request-time SSR.
  // Keep canonical URLs and descriptions in the head for every HTML consumer.
  htmlLimitedBots: /.*/,
  poweredByHeader: false,
  serverExternalPackages: ["@prisma/client", "@node-rs/argon2"],
  outputFileTracingIncludes: { "/*": ["./src/core/db/generated/libquery_engine-rhel-openssl-3.0.x.so.node"] },
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: contentSecurityPolicy },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        ...(production ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }] : []),
      ],
    }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
