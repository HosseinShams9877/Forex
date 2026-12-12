# Phase 2 Report — Foundation, Auth, Theming

**Scope delivered:** Next.js 16 + TS strict bootstrap, Prisma 6 dual-database setup,
React Query + lucide-react, full custom auth (register / login / logout / sessions /
role guards), the complete `/src` architecture skeleton, a token-driven light+dark
theming system, and the public site shell. All three quality gates plus a 15-check
unit smoke suite and a 13-check HTTP suite pass.

---

## 1. Quality gates (all green, run in this order after the final edit)

| Gate | Command | Result |
| --- | --- | --- |
| Types | `npm run typecheck` | clean |
| Lint | `npm run lint` | clean |
| Build | `npm run build` | clean — `/` `/login` `/register` `/dashboard` all build; `/` is ◐ (partial prerender), `/dashboard` ◐, `/_not-found` ○ |
| Unit smoke | `npx tsx scripts/smoke-auth.ts` | 15/15 checks pass |
| HTTP smoke | `python scripts/verify-auth-http.py` | 13/13 checks pass (against `next start`) |
| DB state | `npx tsx scripts/db-check.ts` | exactly the seeded admin user, 0 sessions |

The HTTP suite drives register/login through the **MPA form-post path** — the
progressive-enhancement submission Next supports for browsers without JS / without
the RSC flight header. That matters for future work: server actions cannot be exercised
over plain HTTP with an `RSC: 1` or `Next-Action` header (the flight protocol rejects
handcrafted clients), so the verification harness posts the rendered form including
Next's hidden `$ACTION_*` envelopes, re-extracted from a fresh GET each run. See
`scripts/verify-auth-http.py` — it is the reusable harness for later phases.

---

## 2. Shipped bugs found and fixed during verification

Phase 2 code was written first and attacked afterwards with real HTTP traffic; four
genuine defects surfaced and were fixed:

1. **SQLite relative-path disagreement (register 500 under `next dev`).** Prisma's
   CLI resolves a relative `file:./dev.db` against the schema directory (which is why
   the DB lives at `prisma/dev.db`), but the query engine used by the generated client
   resolves it against the host process — `next dev` and `tsx scripts/…` therefore
   opened different files, and `next dev` failed with `Error code 14: Unable to open
   the database file`. Fixed in `src/core/db/prisma.ts`: `resolveDatasourceUrl()`
   pins relative `file:` paths to the schema directory and makes them absolute before
   handing them to the client. PostgreSQL URLs pass through untouched.
2. **`verifyPassword` swapped arguments (login 500, argon2 `Decoding failed: InvalidArg`).**
   `loginAction` called `verifyPassword(password, hash)` while `password.ts` declares
   `verifyPassword(hashed, password)`. Register worked and login didn't, which isolated
   it. The unit smoke suite had masked it: it called `verifyPassword` correctly, so the
   contract violation existed only at the single call site in the action. Lesson: the
   smoke suite must be paired with real HTTP traffic, not trusted to cover it.
3. **Scripts could not see `.env` unless `DATABASE_URL` was prefixed by hand.** tsx
   does not load `.env` (Next does, for the app). First fixed in `prisma.ts`, then
   generalized: the loader now lives in `src/core/config/load-env-file.ts`
   (`loadEnvFileIfPresent()`) and is called by **both** `config/env.ts` and
   `db/prisma.ts`. It must be called from `env.ts` itself because *import order
   between modules is not guaranteed* — a script that imports `auth/lib/schemas`
   before `core/db` would otherwise validate `process.env` before anyone had loaded
   the file. `process.loadEnvFile()` never overwrites existing variables (so
   production platforms injecting env stay in control) and a missing file (the norm
   in production) is ignored.
4. **The create-next-app template page was shadowing the homepage.** `src/app/page.tsx`
   (Next boilerplate, with hardcoded `zinc`/`black` colors that also violate the
   no-hardcoded-colors rule) resolved to `/` in place of the real marketing page in
   `(site)/page.tsx`. Deleted; `/` now serves the marketing page with header, footer,
   and streamed year. The `next.svg` / `vercel.svg` assets were only referenced by it.

Two lint/build conflicts also had to be reconciled:
- `react-hooks/set-state-in-effect` forbids the classic `useEffect(() =>
  setYear(new Date()…))` year island, but Cache Components forbids a *sync*
  `new Date()` in a client component's render (prerender error: "unstable value").
  The reconciliation is the remedy Next's own error message calls `[stream]`:
  `FooterYear` is a hook-free client island and the `(site)` layout wraps it in
  `<Suspense fallback={null}>`. Footer chrome prerenders; the four characters stream.
- Left as-is because it is correct, not a bug: an **authed `GET /login` returns
  200** rather than a 3xx. `redirect()` inside a streamed `<Suspense>` boundary under
  Cache Components emits `NEXT_REDIRECT` in the flight payload plus
  `<meta id="__next-page-redirect" http-equiv="refresh" content="1;url=/dashboard">` —
  the documented MPA fallback. The HTTP suite asserts on that marker instead of a
  status code.

---

## 3. Architecture as built

```
src/
  app/                     routes only — zero business logic here
    (site)/                public shell: layout, header, footer, marketing, /login, /register
    (dashboard)/           protected route group (AuthRequired guard in the layout)
    error.tsx, not-found.tsx, providers.tsx, globals.css, layout.tsx
  proxy.ts                 Next 16 renamed `middleware` → `proxy`
  core/
    auth/                  password (argon2id), session, cookies, permissions, guards
    config/                env (zod-validated), public env, load-env-file
    db/                    prisma client + generated client (TS, checked in)
    lib/                   cn, crypto (sha256), rate-limit, result, slugify, money, datetime
    ui/                    19 shared primitives (+ theme switcher, toast)
    providers/             React Query provider, theme provider
  modules/
    auth/                  components / lib / server(actions) — barrel-only cross-module access
```

Conventions held: everything Prisma lives in module `/server` folders, every server
action validates with zod, every mutating action resolves the session first
(`requireSession()` / `requireAdmin()`), and cross-module imports go through
`index.ts` barrels.

---

## 4. Auth design

- **Opaque database sessions**, not JWTs. 32 CSP bytes → 64 base36 characters via
  `bufferToUrlSafe`; the `fx_session` httpOnly cookie carries the token, the DB stores
  only `sha256(token)`. 30-day sliding / 90-day absolute expiry; every request
  re-reads the live `role` and `isActive` from the DB (so deactivation or a role
  change takes effect on the next request, not at token expiry).
- **Argon2id** (`@node-rs/argon2`: memoryCost 19 456 KiB, timeCost 2, parallelism 1).
- **Timing attack on username enumeration:** `loginAction` always runs an argon2
  verify against a `DUMMY_HASH` when the email is unknown, and returns the same
  "Invalid email or password" message for both failure modes.
- **Rate limiting** is an in-memory sliding window (`login:<email>`, 10/min) — fine
  for dev and single-instance; **production behind a load balancer needs a shared
  store (Redis)** before this can be called complete. Same caveat for the in-memory
  limiter used elsewhere.
- **CSRF:** no explicit token; actions rely on Next's built-in server-action origin
  verification plus the httpOnly same-site cookie. Worth re-reviewing if we ever
  expose actions to third-party origins.
- **Deliberately not cached:** `getSession` is not marked `use cache: private`.
  Caching it would break instant revocation and role-change propagation, which is
  the whole point of server-side sessions.
- **Env validation fails fast:** `config/env.ts` does one zod parse at import time;
  a missing/mistyped variable crashes boot with a precise message instead of a 500
  mid-request. App code reads `env`, never `process.env`.
- Zod v4 gotcha worth remembering: format checks run **before** `.transform()`, so
  email normalization must be `z.string().trim().pipe(z.email().max(254)).transform(toLowerCase)`
  — a leading space would otherwise fail validation and never get trimmed.

### Seeded admin

`npm run create-admin` (interactive, masked password prompt; flags:
`--email --password --first-name --last-name`) upserts `role: ADMIN, isActive: true`.

**Dev credentials:** `admin@example.com` / `Adm1nDevSecret!` — local only, replace
before any deployment.

---

## 5. Theming

- All tokens live in `src/app/globals.css` as CSS variables (light defaults on
  `:root`, a full dark set under a `[data-theme="dark"]` selector), then mapped into
  Tailwind v4 via `@theme inline` with the `--color-*` prefix, so class names are
  semantic (`bg-surface`, `text-muted`, `border-border`, `bg-primary` …).
- No colors are hardcoded anywhere in components. Per-module accents
  (`--analysis`, `--trades`, `--blog`, `--courses`) plus a chart palette are part of
  the token set so content modules can color-code without inventing values.
- Two themes (light/dark), runtime-switchable via `ThemeSwitcher`, persisted in
  `localStorage`, with a pre-hydration inline script that applies the stored choice
  before first paint (no flash of the wrong theme).
- The **entire theme changes by editing `globals.css`** — that was the requirement
  and it holds; no component file references a color literal.

---

## 6. Prisma 6 notes

- **Dual schema:** `prisma/schema.prisma` (SQLite, dev) and `prisma/postgres/schema.prisma`
  (PostgreSQL, prod). A single schema cannot declare both providers, so
  `npm run db:schemas` (`scripts/sync-prisma-schemas.mjs`) mirrors the SQLite source
  into the Postgres variant. The migration
  `20261108071924_auth_init` covers `User` / `Session` / `Role`.
- Generator is `prisma-client` (v6), emitting **TypeScript into `src/core/db/generated`**
  rather than the classic `@prisma/client` node_modules package. Production CI runs
  `npm run db:generate:prod` to regenerate the same path from the Postgres schema.
- `dev.db` is dev-only; the schema itself is provider-neutral.

---

## 7. Verification tooling (kept, not dead code)

| Script | Purpose |
| --- | --- |
| `scripts/smoke-auth.ts` | unit-level: zod contracts, argon2 round-trip, session token cycle (15 checks) |
| `scripts/verify-auth-http.py` | HTTP-level: MPA form-post register/login/guards against a running build (13 checks) |
| `scripts/db-check.ts` | dev DB inspector |
| `scripts/cleanup-verify-users.ts` | removes `verify+…` / `smoke+…` throwaway users (prefix-scoped so it can never delete a dev admin) |
| `scripts/sync-prisma-schemas.mjs` | keeps the Postgres schema in sync with the SQLite source |

---

## 8. Open items carried forward (not Phase 2 defects, but on the record)

1. **Rate limiter is in-memory** — needs a shared store for multi-instance production.
2. **CSRF relies on Next's origin checking** — revisit if actions get cross-origin use.
3. **`new Date()` / `Date.now()` anywhere in a client component render is a prerender
   error under Cache Components.** Any future time-dependent client UI must use the
   Suspense-stream pattern (see `footer-year.tsx`) or an event handler.
4. **Server actions are only HTTP-testable via the MPA form-post path** — reuse
   `verify-auth-http.py` rather than trying to talk the flight protocol by hand.
5. Phase-3+ modules will each need their own migration and must follow the same
   `/server` + zod + auth-guard conventions established here.

---

## 9. Phase 2 exit status

- Foundation, auth, theming: **done and verified end-to-end against a production build**.
- The only user in the dev DB is the seeded admin; there are no orphaned sessions or
  test users.
- No background dev servers are left running.

**Ready for Phase 3 on the owner's explicit "start phase 3" command.**
