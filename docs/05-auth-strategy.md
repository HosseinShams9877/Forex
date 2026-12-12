# 05 — Auth & Session Strategy

## Decision: custom opaque-token DB sessions (not NextAuth v5)

**Chosen** because for this product it is simpler *and* stronger:

| Criterion | Custom (chosen) | NextAuth v5 |
| --- | --- | --- |
| Credentials-only auth (no OAuth needed in v1) | native | works, but the Credentials provider is officially discouraged for new apps |
| Role checks (`USER/EDITOR_ADMIN/ADMIN`) | one `Role` enum column, read with the session | custom callbacks + token typing |
| Force-logout / deactivate a user **now** | delete their `Session` rows; `isActive` checked on every request | requires adapter session handling, more moving parts |
| "Active users" / last-activity analytics | free (`Session.lastUsedAt`, `User.lastActivityAt`) | needs extra adapter wrangling |
| Edge middleware compatibility | middleware only checks cookie **presence** (no DB) | same |
| Scope | ~200 lines in `core/auth` | a config file + adapter + callbacks, plus its own page conventions |

NextAuth remains a fine option generally — it is simply more machinery than a 3-role,
credentials-only platform with session-revocation requirements needs.

## Password storage

- **argon2id** via `@node-rs/argon2` (pure-Rust binding, Windows-friendly; no bcrypt native pain).
- Parameters: `memoryCost=19456 (19 MiB)`, `timeCost=2`, `parallelism=1` (OWASP baseline).
- Validation rules: `minLength 8, maxLength 72` (argon2 input cap), at least 1 letter + 1 digit.
- `passwordHash` is **never** included in any Prisma `select`/`include` used by responses.
  A lint helper (`core/db/no-hash-leak.ts` — documented convention) keeps it that way.

## Session cookie

```
name:     fx_session
value:    32-byte cryptographically-random URL-safe token (crypto.randomUUID-free: webcrypto)
stored:   sha256(token) hex in Session.tokenHash    ← only the hash exists in the DB
httpOnly: true
secure:   true in production (NODE_ENV=production), false on localhost
sameSite: Lax                        ← cross-site POSTs are not sent → first CSRF layer
path:    /
maxAge:  30 days sliding:
         - expiresAt = now + 30d at creation
         - on each use, if more than 1 day from renewal, slide expiresAt forward (DB update)
         - absolute cap: created + 90 days (re-login), preventing infinite sessions
```

`crypto.randomUUID` is **not** used for tokens (it is only 122 bits of a guessable
structure); tokens are `crypto.getRandomValues`.

## Request-time flow (`core/auth/session.ts`)

1. Read `fx_session` cookie (server components, actions, route handlers via `next/headers`).
2. `sha256(token)` → `Session.findUnique({ where: { tokenHash } })` joined with `User`.
3. Invalid | expired | `user.isActive === false` → treat as anonymous; cookie cleared on next response.
4. Authenticated → **always read the current role/active state from the `User` row** (never
   cache role beyond the request): role changes and deactivations take effect immediately.
5. Slide expiry (rule above), update `Session.lastUsedAt` and `User.lastActivityAt` —
   batched into one Prisma call per request, only when stale by >5 min (perf).

Edge middleware does **only** cookie-presence + path checks (no Prisma on the edge runtime);
real authorization happens in step 2–4 and the guards below.

## Permission model

```ts
// core/auth/permissions.ts
type Role = "USER" | "EDITOR_ADMIN" | "ADMIN";
const PRIVILEGE: Record<Role, number> = { USER: 0, EDITOR_ADMIN: 1, ADMIN: 2 };

can(user | null, perm):
  content.publish   → role >= EDITOR_ADMIN
  content.moderate  → role >= EDITOR_ADMIN
  users.manage      → role === ADMIN
  admins.create     → role === ADMIN
  orders.refund     → role === ADMIN
  course.manage     → role >= EDITOR_ADMIN   (v1: ADMIN-only per brief → keep ADMIN)
  comment.write     → authenticated
  comment.delete    → ADMIN/EDITOR_ADMIN **or** own comment (no replies attached)
  download.own      → authenticated + enrollment for the course
```

Enforcement is **service-layer first**: every mutation function calls `requireSession()`
and `requirePermission(perm)` before touching Prisma. Route/middleware guards exist only to
avoid rendering pages a user can't use.

## Signup / login specifics

- `register`: lowercase email (unique-checked), argon2 hash, create `User` + `Session`,
  set cookie, redirect `?next=` or `/dashboard`.
- `login`: identical failure message for incorrect credentials and a lockout. Five failed attempts
  open a 15-minute lockout in the database, keyed by a signed digest of the normalized email.
  The separate per-IP request limit is in memory and depends on trusted proxy headers.
- `logout`: delete the row, clear cookie (works from any device session — only this one).
- "Deactivate all other sessions" is available on the profile page (delete rows where
  `sessionId != current`).

## CSRF strategy (three layers)

1. **`SameSite=Lax` cookie** blocks cross-site `POST` from carrying the session.
2. **Origin/Referer check** on all mutations: for every action/route handler that mutates,
   `Origin` (fallback `Referer`) must match the app's configured origin (`APP_URL`,
   trusted-forwarded-host aware). This is the mechanism Next.js Server Actions also rely on
   internally — we implement it explicitly so route handlers are covered too.
3. **Action-scoped CSRF token:** profile forms and course checkout embed a signed token bound
   to the current session and action scope. A signed checkout decision has its own origin check.

## Admin creation & seeding

- `prisma/scripts/create-admin.ts` — CLI (env-driven email/password) creates or upgrades a
  user to `EDITOR_ADMIN`/`ADMIN`. Used for the first admin (bootstrap) — the chicken-and-egg
  case before the admin panel exists. Documented in README.
- `ADMIN` can promote existing users or create new admin accounts via `/admin/admins`.
- A promotion side-effect: **all target's sessions are invalidated** so the new role is
  picked up on next request (with rule 4 above, actually unnecessary — role is read fresh —
  but the invalidation stands as intent and for future JWT migration).

## Out of v1 (documented, schema-reserved)

- Password reset by email (no mail provider configured; `User.emailVerified` reserved).
- OAuth, 2FA, email verification.
- "Remember this device" / device list.
