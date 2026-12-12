# 11 — Non-Functional Requirements

## Performance

| Concern | Target | How we get it |
| --- | --- | --- |
| Public content pages (TTFB) | < 300 ms (p50) on Vercel-class infra | server components, no client waterfalls; queries use the composite indexes from `02-data-model.md` |
| Post detail First Contentful Paint | fast even with markdown | server-rendered markdown → pure HTML; zero client JS for read |
| Course download | starts < 1 s | streaming egress (or signed URL redirect in S3 mode) |
| Homepage | near-static feel | React `cache()` on query layer; list pages paginated (12/page default) |
| JS bundle (public pages) | < 150 KB gzipped | client components only where interactivity is required (theme switcher bootstraps inline, no flash); markdown renderer server-side only |
| Images | optimized automatically | `next/image` everywhere, with tokens-based placeholder (`--color-skeleton` shimmer) |
| DB round trips | counted | session read + KPI queries batched; N+1 banished by `include` discipline and a `groupBy`-based analytics layer (not JS loops over rows) |
| Cache invalidation | correct, not clever | React Query tag-based invalidation after mutations; no time-based guesses for admin data |

Not in v1: CDN caching headers for static assets (Next defaults suffice), ISR for posts
(because admins expect edits to appear instantly — we accept the DB hit and rely on indexes),
` BigInt`-aware payload compression (over-engineering).

## Accessibility (target: WCAG 2.1 AA)

- **Semantics first:** native `<button>`/`<a>`/`<input>` inside our primitives — never a
  `<div>` with a click handler. Tables use real `<table>` markup (admin tables included).
- **Focus:** every interactive primitive has a visible `:focus-visible` ring
  (`--color-ring` + `--shadow-focus`); dialogs/sheets trap focus and return it on close.
- **Color contrast:** tokens are chosen so `foreground/background` pairs hit 4.5:1 (3:1 for
  large text and non-text). Validated with a script in the `dataviz`/design pass that samples
  token pairs — added to the Phase 7 checklist.
- **Motion:** `prefers-reduced-motion` zeroes all transitions (`08-theming-tokens.md`).
- **Dark mode:** treated as a first-class theme, not a variant (contrast re-checked per theme).
- **Labels:** all inputs have programmatic labels (`Field` primitive enforces it); icons-only
  controls carry `aria-label`; toasts are `role="alert"`/`status`.
- **Keyboard:** nav, admin tables, dialogs, dropdowns fully operable; skip link on every layout.
- **Text:** no fixed px font on root (rem-based), `line-height` from tokens; zoom to 200% must
  not break layout (flex/grid chosen with wrap fallbacks).
- **Forms:** errors announced via `aria-describedby` + visible messages; submit disabled until
  valid for critical forms (checkout), but never silently — a live message explains why.

## SEO basics

- **Metadata API** per route: unique `<title>` + meta description (post title/excerpt, course
  title/description). OpenGraph + Twitter cards with cover images.
- **`sitemap.ts`**: static routes + all published posts + active courses; `robots.ts` allows
  content, disallows `/dashboard`, `/admin`, `/api`, `/login`, `/register`.
- **Canonical URLs** from `APP_URL`; no accidental duplicate (`/analysis/x/y` canonical).
- **Structured data:** `Article` JSON-LD on post pages, `Product` + `Offer` on course pages
  (price in `Money` format). One serializer, validated.
- **Headings:** one `<h1>` per page, sensible order; the markdown renderer starts at `<h2>`.
- **Internal links**: server links (no `#` JS navigation) for all crawlable surfaces.
- **Core Web Vitals thinking:** LCP is the hero/cover — `priority` image on detail pages.

## Observability (kept proportionate)

- Structured-ish `console` logging helper (`core/lib/log.ts` — level from env) for auth events,
  payment transitions, upload rejections, and errors. No PII in logs (emails only where
  unavoidable, hashed option documented).
- An `AuditLog` admin view is out of v1 scope, but every audited action writes the row.
- Future hook: Sentry/OTel-ready error boundary (`error.tsx`), no vendor code shipped now.

## Maintainability (checked in review, enforced by tooling)

- TypeScript `strict` + `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` — documented
  exceptions allowed only in `core/db` hydration shims.
- ESLint: module-boundary import rules (see `04`), no `any` without an `// eslint-disable-next-line`
  + a comment explaining why.
- Prettier; conventional file layout; every `server/` function ≤ ~40 lines or it becomes two.
- Seed data deterministic (fixed dates relative to a seed anchor) so tests/demos are reproducible.

## Out of v1 (explicitly documented, not forgotten)

- i18n / RTL full pass (tokens are direction-neutral; app strings are English-only for v1).
- Full-text search (Postgres `tsvector`), cart/multi-item orders, video streaming/uploads,
- password reset email flow, OAuth, 2FA, session device list UI, audit-log viewer,
- Redis-backed shared rate limiting, Redis-backed session store if horizontal scaling arrives.
