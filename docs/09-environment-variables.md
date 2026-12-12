# 09 — Environment Variable Inventory

All variables are parsed **once** in `src/core/config/env.ts` (Zod), which fails fast at boot
with a precise message when a required value is wrong/missing. App code imports the typed
`config` object — never `process.env` directly (one exception: `NEXT_PUBLIC_*` values that
must be inlined at build time; they're still funneled through `config`).

## Table

| Variable | Required | Dev default | Prod | Notes |
| --- | --- | --- | --- | --- |
| `DATABASE_URL` | yes | `file:./dev.db` (SQLite) | `postgresql://user:pass@host:5432/forex?schema=public` | SQLite paths are relative to the Prisma schema by default. |
| `AUTH_SECRET` | yes | — (generated, see below) | — | 32+ random bytes, base64. Signs view cookie + mock payment tokens. `.env` only, never committed. |
| `APP_URL` | yes | `http://localhost:3000` | `https://yourdomain.com` | Canonical origin: CSRF origin check, payment callback URLs, absolute links in metadata. |
| `NODE_ENV` | auto | `development` | `production` | Drives cookie `secure` flag. |
| `PAYMENTS_PROVIDER` | yes | `mock` | Registered live provider | Registry key. Checkout is unavailable when no matching provider is registered. Phase 5 registers `mock`. |
| `PAYMENTS_SANDBOX` | no | `true` | `false` | The mock provider is enabled only when this is true and `PAYMENTS_PROVIDER=mock`. |
| `PAYMENTS_CURRENCY` | no | `USD` | e.g. `USD` or `IRR` | Platform default currency for new courses. |
| `STORAGE_DRIVER` | no | `local` | `s3` | `local` writes under `storage/`; `s3` uses SDK. |
| `STORAGE_LOCAL_DIR` | no | `./storage` | — | Root for local storage. |
| `S3_ENDPOINT` | conditional | — | MinIO/R2/`s3.acme.com` | Also enables S3-compatible providers. |
| `S3_BUCKET` | conditional | — | bucket name | |
| `S3_REGION` | conditional | — | region | |
| `S3_ACCESS_KEY_ID` | conditional | — | key | |
| `S3_SECRET_ACCESS_KEY` | conditional | — | secret | |
| `S3_PUBLIC_BASE_URL` | no | — | CDN front | `getPublicUrl` for covers/avatars. |
| `UPLOAD_MAX_FILE_SIZE` | no | `2147483648` (2 GB) | as needed | Bytes; enforced mid-stream. |
| `SESSION_MAX_AGE_DAYS` | no | `30` | | Sliding session lifetime |
| `SESSION_ABSOLUTE_MAX_DAYS` | no | `90` | | Hard re-login cap |
| `NEXT_PUBLIC_APP_NAME` | yes | `Forex Platform` | | Branding, metadata. |
| `NEXT_PUBLIC_SUPPORT_EMAIL` | no | — | — | Shown in footer/about. |
| `RATE_LIMIT_MAX` / `RATE_LIMIT_WINDOW` | no | `30 / 60s` per IP | | In-memory limiter config (dev-only tier — see 10). |
| `ADMIN_BOOTSTRAP_EMAIL` | no | — | — | Default email in the interactive first-admin command. |

## `.env.example` rules

- `.env.example` is **committed** and contains every variable above with a placeholder and a
  one-line comment. `.env` is git-ignored.
- generate a secret: `openssl rand -base64 48` (documented in README; Windows fallback:
  `node -e "console.log(crypto.randomBytes(48).toString('base64'))"`).

## Prisma's two datasources

Prisma uses `prisma/schema.prisma` for SQLite and `prisma/postgres/schema.prisma` for PostgreSQL.
Generate the client for the selected database before building. Each schema has its own
migration history. The README covers installation, baseline deployment and seeding.
