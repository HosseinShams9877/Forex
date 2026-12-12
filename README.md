# Forex Platform

Forex market analysis, trade ideas, articles, downloadable courses and a role-based administration workspace.

[راهنمای استقرار روی Vercel](docs/vercel.md) · [گزارش دوزبانه‌سازی و آماده‌سازی انتشار](docs/localization-vercel-report.md)

## Local setup

Use Node.js 22.13 or later and npm. SQLite and local file storage support the full sandbox flow.

1. Run `npm ci`. Copy `.env.example` to `.env` with `Copy-Item .env.example .env` on PowerShell or
   `cp .env.example .env` on Unix.
2. Generate a secret with `node -e "console.log(require('node:crypto').randomBytes(48).toString('base64'))"`
   and set `AUTH_SECRET` in `.env`. Leave `DATABASE_URL=file:./dev.db`, `STORAGE_DRIVER=local`
   and the mock payment settings for development.
3. Generate the SQLite client, apply migrations, create an administrator and seed demo content.

   ```sh
   npm run db:generate
   node -e "new (require('node:sqlite').DatabaseSync)('prisma/dev.db').close()"
   npx prisma migrate deploy
   npm run create-admin
   npx prisma db seed
   npm run dev
   ```

4. Open [the local app](http://localhost:3000), sign in with the new admin and open `/admin`.
   Register a separate student to try course checkout. Choose **Approve** on mock checkout
   to unlock the download in **My courses**.

Use `npm run db:migrate -- --name <change>` for new SQLite schema changes.
The administrator command prompts for email, name and password. Using an existing email
grants administrator access, changes the password and revokes the account's sessions.
The demo seed requires the first admin and can be run repeatedly.

## Production setup

1. Provision an empty PostgreSQL database. Set `DATABASE_URL`, `AUTH_SECRET`, the canonical
   HTTPS `APP_URL` and storage credentials using the [environment inventory](docs/09-environment-variables.md).
2. Install locked dependencies, generate the PostgreSQL client, deploy migrations and build.

   ```sh
   npm ci
   npm run db:generate:prod
   npm run db:migrate:prod
   npm run create-admin
   npm run build
   npm start
   ```

   Keep `APP_URL` consistent at build time and runtime so canonical URLs and the sitemap agree.
   A staging database can use `npx prisma db seed --schema prisma/postgres/schema.prisma`
   after bootstrapping the first admin. PostgreSQL has a separate baseline in
   `prisma/postgres/migrations`. Review the baseline and data migration for existing databases.

3. Run behind a trusted HTTPS reverse proxy that replaces forwarded client IP headers.
   Set `PAYMENTS_SANDBOX=false` for live deployments. A live provider integration is
   required before accepting real payments.

For S3-compatible storage, set `STORAGE_DRIVER=s3` and the endpoint, region, bucket
and restricted credentials. Keep the bucket private. The app authorizes course downloads
before issuing a short-lived download URL. The [Vercel guide](docs/vercel.md) covers browser
uploads, bucket CORS and environment setup.

To add a gateway, implement `PaymentProvider` in `src/modules/payments/lib` and register
its factory in `providers.ts`. Add credential validation to the server environment schema.
See the [provider contract](docs/06-payments-contract.md) for signatures, retries and amounts.

## Verification and maintenance

```sh
npm run lint
npm run typecheck
npm run build
npm run smoke:auth
npm run smoke:content
npm run smoke:courses
npm run cleanup:auth
npm run cleanup:uploads -- --dry-run
```

Auth cleanup removes expired sessions and login lockout windows. Remove `--dry-run` to apply
the local upload cleanup. For browser and HTTP test setup see the [Phase 7 report](docs/phase-7-report.md).
Back up the database and corresponding storage together. For PostgreSQL use database
snapshots or `pg_dump`. For SQLite use a consistent backup during a pause in writes.
Restore both the database and storage in staging to verify the backups.

## Scope

The interface defaults to Persian and supports English from the language switcher.
Published articles and courses have optional Persian fields and fall back to the original
copy when a translation is missing. Full-text search, carts, video streaming, password reset
email, OAuth, 2FA, a device list, an audit-log viewer and a shared Redis rate limiter are
outside v1. Account lockouts and sessions persist in the database.
In-memory request limits apply per process.

See the [roadmap](docs/README.md), [release checklist](docs/12-definition-of-done.md)
and [non-functional requirements](docs/11-nonfunctional-requirements.md).
