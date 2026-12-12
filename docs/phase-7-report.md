# Phase 7 Report — Student Dashboard, Release Checks and Handover

Phase 7 delivers the remaining student dashboard screens, release configuration and handover
documentation. The verified environment is local and uses sandbox payments.

## 1. Delivered

| Area | Result |
| --- | --- |
| Student dashboard | Real counts on the overview, paginated My Comments, profile name and photo, password rotation and sign-out on other devices |
| Account protection | Five failed logins trigger a 15-minute database-backed lockout. Sensitive profile mutations and course checkout use session-bound form tokens. Password rotation revokes other sessions. |
| Public pages | Mobile navigation, skip links, corrected heading hierarchy and comment lists, stronger light/dark text contrast, valid stored cover paths, canonical metadata, Article and Product structured data, robots, sitemap and manifest |
| Deployment | SQLite migration and separate PostgreSQL baseline, working admin bootstrap and seed, typed S3 driver, dependency lockfile updates and maintenance commands |
| Handover | Local and production setup, environment inventory, storage and provider integration points, backup and restore guidance, and v1 scope in the [README](../README.md) |

The SQLite migration is `20261211200000_account_login_throttle`. The PostgreSQL migration
`20261211201000_postgres_baseline` is for an empty database. During verification, the
schema generator was corrected to change the datasource declaration instead of the
schematic comment. Admin bootstrap, demo seed, auth smoke and schema diff passed on a
disposable PostgreSQL 17 instance. A fresh SQLite database also passed migrations, admin
bootstrap, demo seed and maintenance commands. The working SQLite database has the Phase 7 migration.

## 2. Verification

| Check | Result |
| --- | --- |
| `npm run lint`, `npm run typecheck`, `npm run build` | Pass |
| Auth, content, course and S3 smoke suites | Pass |
| Auth and content HTTP regression | Pass, including actual HTTP 404 responses for unknown and draft content |
| Phase 5 payment HTTP regression | 31/31 pass |
| Phase 6 administration browser regression | 25/25 pass |
| Dependency audit | `npm audit` reported zero vulnerabilities for the locked application dependencies |
| Phase 7 browser suite | 10/10 pass, including profile, avatar, comment history, password rotation, lockout, pre-hydration theme, responsive layout and SEO endpoints |
| PostgreSQL | Fresh migration, admin creation, seed, auth smoke and schema diff pass |
| S3 | Web-stream upload and download, checksum metadata, conditional overwrite, deletion and missing objects verified using a local S3-compatible HTTP fixture |

Development and release tests ran against disposable fixtures. The browser suite uses
`scripts/verify-release-browser.mjs` with `PHASE7_PLAYWRIGHT` and `PHASE7_BROWSER` pointing to
local tooling. For profiling, run `scripts/verify-lighthouse.mjs` and set
`PHASE7_LIGHTHOUSE` to the Lighthouse package directory. Use a seeded test build with the
same `APP_URL` at build time and runtime so crawler metadata matches the measured origin.
The legacy multipart HTTP harness omits browser Origin headers. Next.js logged warnings
and React replay fallbacks during that run. The HTTP assertions and the Chromium
administration regression passed.

## 3. Lighthouse

Desktop targets from the release checklist are 90 for Performance and 95 for
Accessibility, Best Practices and SEO. Results use seeded local data.

| Page | Performance | Accessibility | Best Practices | SEO |
| --- | ---: | ---: | ---: | ---: |
| Home | 91 | 100 | 100 | 100 |
| Analysis list | 100 | 100 | 100 | 100 |
| Blog list | 100 | 100 | 100 | 100 |
| Trades list | 100 | 100 | 100 | 100 |
| Courses catalog | 100 | 100 | 100 | 100 |
| Analysis article | 100 | 100 | 100 | 100 |
| Course details | 100 | 100 | 100 | 100 |

The first pass found placeholder image URLs, low-contrast secondary text, skipped heading
levels and streamed descriptions outside the head. The corresponding renderer, tokens,
card headings and metadata configuration were corrected. Legacy demo chart references that
lack a public storage scope render their caption without triggering a failed image request.

## 4. Release scope and remaining sign-off

- SQLite and PostgreSQL were exercised locally. A hosted deployment, a live S3 bucket and a
  live payment processor require their own environment and credentials. The repository
  ships the sandbox gateway.
- The production Content Security Policy limits sources and denies frames and objects.
  Inline scripts and styles remain enabled for Next.js streamed hydration. This is a
  release variance from a strict nonce-only policy because the current app uses
  Cache Components and partial prerendering.
- Browser checks cover representative keyboard interaction and viewport widths of
  360, 768, 1280 and 2560 pixels. A complete assistive-technology audit remains a separate sign-off.
- Earlier design decisions remain visible in the [roadmap and knowledge layer](README.md).
  The three editorial pillars use one shared content engine. Storage has a provider boundary.
  Version-one refunds preserve enrollment access. Real-money payment integration,
  localization, password reset email, OAuth, 2FA, a device list, full-text search, carts,
  video streaming and the audit-log viewer remain outside the shipped sandbox scope.

Use the [release checklist](12-definition-of-done.md) for final sign-off against the
actual deployment environment.
