# 10 — Security Checklist

Every item is a ticket-level requirement, not a "best effort". The phase that implements it
is marked; items are re-checked at the Phase 7 polish pass.

## Auth & session

- [ ] **P2** Argon2id password hashing (`@node-rs/argon2`, OWASP parameters).
- [ ] **P2** `passwordHash` never present in any API response, log, or serialized session;
      Prisma calls use explicit `select` that omits it, and a review convention enforces it.
- [ ] **P2** Session token: 32 bytes `crypto.getRandomValues` (no `randomUUID`), stored only as
      `sha256(token)` in the DB.
- [ ] **P2** Cookie flags: `httpOnly: true`, `secure` in prod, `sameSite: "lax"`, `path: "/"`.
- [ ] **P2** Sliding 30-day expiry with a 90-day absolute cap; expired rows are deleted by a
      cleanup run on session read (and the seed/Cleanup script).
- [ ] **P2** Role and `isActive` are re-read from the `User` row **on every request** — role
      changes and deactivations are effective immediately; stale tokens carry no privilege.
- [ ] **P2** Deactivation deletes all of the user's `Session` rows in the same transaction.
- [ ] **P2** Login failure message is identical for wrong-email and wrong-password.
- [ ] **P2** Admin promotion invalidates the target user's sessions (belt & braces).

## Authorization

- [ ] **All phases** Every mutating Server Action / Route Handler calls `requireSession()` and
      `requirePermission(perm)` **inside the service layer**, not only in the UI/middleware.
- [ ] **P3–P6** Route guards (`middleware.ts`, layouts) are UX only — a page rendered without
      permission must be impossible to act on.
- [ ] **P5** Course download authorization is re-checked at the storage egress route
      (`/api/files/*`) and at the signed-URL mint — never trusts the client route.
- [x] **P6** An `ADMIN` cannot demote or deactivate **their own** account (self-lockout guard),
      and cannot target a user with higher privilege.

## CSRF

- [ ] **P2** `SameSite=Lax` session cookie (first layer).
- [ ] **P2** Origin/Referer equality check (against `APP_URL`/trusted forwarded host) on every
      mutating action and on all `POST` route handlers, including uploads/downloads.
- [x] **P5/P7** Signed session-bound form token on starting checkout and on profile/password mutations.

## Input validation

- [ ] **All phases** Every action and route handler validates input with the matching Zod schema
      (`modules/*/lib/schemas.ts`); server components do the same for query params.
- [ ] **P3** Comment body: trimmed, 1..2000 chars, stored raw and HTML-escaped at render — no
      Markdown/HTML injection path in comments.
- [ ] **P3** Post content is Markdown rendered by a hardened renderer with a strict allowlist
      (no raw HTML, `javascript:` links stripped, images to storage keys only).
- [ ] **P4** Upload chain (see storage contract): size cap enforced mid-stream, extension
      allowlist per purpose, **magic-byte sniff** overrides client `Content-Type`, sha256 stored.
- [ ] **P4** Download/Content-Disposition filenames sanitized (no path chars, no control chars).

## File safety

- [ ] **P4** Storage keys are 100% server-generated (`courses/<id>/<fileId>.zip`); user input
      is never a path segment — path traversal is structurally impossible.
- [ ] **P4** Egress sets `X-Content-Type-Options: nosniff` and forces `Content-Disposition:
      attachment` on ZIPs (XSS/sniffing via uploaded files).
- [ ] **P4** Course files only reachable when authenticated AND enrolled. Covers/avatars public.
- [ ] **P4** `storage/` served **only** through `/api/files/*` — never a `public/` static route
      (verification step: static serving of `storage/` must not resolve).

## Rate limiting & abuse

- [x] **P2/P7** Login: 5 failures per email per 15 min → a 15-minute database-backed lockout.
      The 30-request per-IP limit uses a per-process 10-minute window and trusted proxy headers.
- [ ] **P3** Comment creation: 10/min per user; View increment: 1 per post per session per 12h.
- [ ] **P4** Download endpoint: 20/min per user (legitimate use is well under this).
- [ ] **P2** Generic limiter middleware factory used by all route handlers; enum of buckets.

## Payments

- [ ] **P5** Amount is read from the `Order` row (server snapshot), never from the request.
- [ ] **P5** Webhook signature verified **by the provider implementation** before any state
      change; unauthenticated webhooks never reach the state machine.
- [ ] **P5** `PAID` transition is idempotent (unique `Enrollment(userId, courseId)` + status check);
      double webhooks/redirects are no-ops, not double unlocks.
- [ ] **P5** Paid amount must equal the order snapshot or the order fails with "amount mismatch".
- [ ] **P5** Mock provider is unavailable when `PAYMENTS_PROVIDER != mock` (route 404s) — the
      sandbox cannot leak into a production deploy.
- [x] **P6** Refund action is admin-only, audit-logged, and state-machine validated.

## Data exposure & privacy

- [ ] **P2+** Public pages expose **first + last name** and publish date of authors/commenters
      only — no emails, no ids in URLs where avoidable (ids in admin URLs only).
- [x] **P6** Admin user list is admin-only; the KPI/metrics queries resolve names server-side.
- [ ] **P2** No secrets, tokens, or `AUTH_SECRET` in any client bundle; `NEXT_PUBLIC_*` audit.
- [ ] **All phases** Error responses to the client are generic; stack traces never leave prod
      (`-next-data`/error pages scrubbed via custom `error.tsx` + a `sentry-ready` hook).
- [ ] **P2** `storage/` and `.env` are in `.gitignore`; `git-secrets`-style check documented.

## Infrastructure / ops

- [x] **P7** Headers in `next.config.ts`: `Strict-Transport-Security` (prod), `Referrer-Policy:
      strict-origin-when-cross-origin`, `Permissions-Policy` minimal, `X-Content-Type-Options.
- [ ] **P7** CSP: `default-src 'self'`, scripts self + inline-styles for Next (documented
      exception), images: self + data: + CDN domain, `frame-ancestors 'none'`.
- [x] **P7** Dependency audit (`npm audit`) clean at verification; npm lockfile updated.
- [x] **P7** Backups: `prisma/migrations` + storage backup strategy documented in README
      (Postgres tooling out of repo scope).
