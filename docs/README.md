# Forex Platform — Knowledge Layer

> **Phase 1 deliverable.** This is the single source of truth for the whole project.
> Every later phase implements what is written here and must not contradict it.
> If a later phase discovers this spec is wrong, the spec is updated first, then the code.

## Roadmap status

| Phase | Status | Deliverable |
| --- | --- | --- |
| 1 | Delivered | Architecture and product contracts in this directory |
| 2 | Delivered | [Foundation, authentication and theming](./phase-2-report.md) |
| 3 | Delivered | [Content engine, sections, posts, comments and views](./phase-3-report.md) |
| 4 | Delivered | [Course catalog, uploads, downloads and storage](./phase-4-report.md) |
| 5 | Delivered | [Checkout, mock payments, orders and enrollment](./phase-5-report.md) |
| 6 | Delivered | [Administration, user management and analytics](./phase-6-report.md) |
| 7 | Delivered | [Student dashboard, release checks and handover](./phase-7-report.md) |

[گزارش دوزبانه‌سازی و آماده‌سازی Vercel](./localization-vercel-report.md) · [راهنمای استقرار](./vercel.md)

## How to read this

| Doc | Contents | Primary audience |
| --- | --- | --- |
| [`01-architecture.md`](./01-architecture.md) | Folder tree, layering rules, dependency direction | Everyone |
| [`02-data-model.md`](./02-data-model.md) | Every Prisma model, field, relation, enum | Backend, DB |
| [`03-route-map.md`](./03-route-map.md) | Every route, server action, route handler + contracts | Full-stack |
| [`04-module-boundaries.md`](./04-module-boundaries.md) | What each module owns, what it may import | Full-stack |
| [`05-auth-strategy.md`](./05-auth-strategy.md) | Session, roles, guards, CSRF | Backend |
| [`06-payments-contract.md`](./06-payments-contract.md) | `PaymentProvider` interface, order lifecycle | Backend |
| [`07-storage-contract.md`](./07-storage-contract.md) | `FileStorage` interface, upload/download safety | Backend |
| [`08-theming-tokens.md`](./08-theming-tokens.md) | Full CSS variable inventory (light + dark) | Frontend |
| [`09-environment-variables.md`](./09-environment-variables.md) | Every env var, dev vs prod | DevOps |
| [`10-security-checklist.md`](./10-security-checklist.md) | Auth guards, CSRF, upload validation, rate limits | Backend |
| [`11-nonfunctional-requirements.md`](./11-nonfunctional-requirements.md) | Performance, accessibility, SEO | Full-stack |
| [`12-definition-of-done.md`](./12-definition-of-done.md) | Ship readiness checklist | Everyone |

## One-page summary

- **Product:** a Forex content + education platform. Free public content (analyses, trade
  ideas, blog), paid downloadable video courses, personal user dashboard, full admin panel
  with revenue/content analytics.
- **Stack:** Next.js (App Router, TypeScript strict), Prisma 6, Tailwind, TanStack React
  Query, lucide-react. Backend lives inside Next.js (Route Handlers + Server Actions).
  SQLite in dev, PostgreSQL in prod. Payments and file storage behind provider interfaces.
- **Three roles:** `USER` (read/comment/buy), `EDITOR_ADMIN` (publish content, moderate
  comments), `ADMIN` (everything + user management + admin creation).
- **Three identical content modules** (Analysis / Blog / Trades) backed by **one** shared
  content domain (`Post` / `Section` / `Comment` with a `type` discriminator) so logic is
  written once, not three times.
- **Sessions:** custom opaque-token, DB-backed, httpOnly cookie. Chosen over NextAuth v5 —
  rationale in [`05-auth-strategy.md`](./05-auth-strategy.md).
- **Money:** always integer minor units + ISO currency code. Never float.
- **One file controls the whole look:** `src/app/globals.css` (CSS variables consumed by
  Tailwind). Themes: light + dark, runtime-switchable and persisted.
