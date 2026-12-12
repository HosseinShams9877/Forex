# 01 — Architecture Overview

## Mental model

Five layers, one dependency direction:

```
UI primitives ──> module components/hooks ──> module server (actions/services) ──> Prisma
   (src/core/ui)        (src/modules/*)              (src/modules/*/server)          (src/core/db)
```

1. **Routes (`src/app`)** — thin. Parse the URL, call a module's public server function,
   render a module component. No Prisma imports, no business logic, no validation logic
   (validation lives in the module's `lib/schemas.ts` and is invoked from `server`).
2. **Modules (`src/modules`)** — the product. Each module owns its pages' components,
   client hooks, Zod schemas, and server actions/services. All Prisma queries for a
   module's domain live in that module's `server` folder.
3. **Core (`src/core`)** — cross-cutting infrastructure reused by every module. Contains
   **no** product/business knowledge (no "course", no "order" — only buttons, inputs,
   db client, env parser, auth session machinery, shared formatters).
4. **Server Actions / Route Handlers** — the only mutation entry points. Both validate
   with Zod, check the session, check the role, then call a service function.
5. **Prisma** — one schema, one client singleton (`src/core/db`), migrations checked in.

## Full folder tree (target state)

```
D:\New folder\Forex\
├─ docs/                          # this knowledge layer
├─ prisma/
│  ├─ schema.prisma               # single schema, SQLite (dev) / PostgreSQL (prod)
│  ├─ migrations/                 # one folder per meaningful change, checked in
│  ├─ seed.ts                     # demo data (Phase 7)
│  └─ scripts/
│     └─ create-admin.ts          # create/upgrade an admin (kept out of seed)
├─ public/                        # static assets only (favicon, og default)
├─ storage/                       # local file storage ROOT (dev only, git-ignored, served via API)
├─ src/
│  ├─ app/                        # ROUTES ONLY — thin orchestration
│  │  ├─ (site)/                  # public marketing/content layout group
│  │  │  ├─ layout.tsx            # nav + footer + theme switcher
│  │  │  ├─ page.tsx              # homepage
│  │  │  ├─ about/page.tsx
│  │  │  ├─ login/page.tsx
│  │  │  ├─ register/page.tsx
│  │  │  ├─ analysis/
│  │  │  │  ├─ page.tsx                      # all analyses
│  │  │  │  ├─ [sectionSlug]/page.tsx        # one section
│  │  │  │  └─ [sectionSlug]/[postSlug]/page.tsx
│  │  │  ├─ blog/                # identical shape to /analysis
│  │  │  ├─ trades/              # identical shape to /analysis
│  │  │  └─ courses/
│  │  │     ├─ page.tsx
│  │  │     └─ [courseSlug]/page.tsx
│  │  ├─ (dashboard)/             # logged-in user area
│  │  │  ├─ layout.tsx            # auth guard
│  │  │  └─ dashboard/
│  │  │     ├─ page.tsx           # overview
│  │  │     ├─ courses/page.tsx   # My Courses + download buttons
│  │  │     ├─ orders/page.tsx    # order history
│  │  │     ├─ comments/page.tsx  # my comments
│  │  │     └─ profile/page.tsx   # profile settings
│  │  ├─ (admin)/                 # admin area
│  │  │  ├─ layout.tsx            # ADMIN/EDITOR_ADMIN guard
│  │  │  └─ admin/
│  │  │     ├─ page.tsx                     # KPI dashboard
│  │  │     ├─ users/ …                     # list, detail, role/deactivate
│  │  │     ├─ admins/page.tsx              # create admin / assign role
│  │  │     ├─ content/
│  │  │     │  ├─ [type]/ …                 # type ∈ analysis|blog|trade: posts table + editor
│  │  │     │  └─ sections/page.tsx         # section CRUD per type
│  │  │     ├─ courses/ …                   # course CRUD + file upload
│  │  │     ├─ orders/ …                    # orders table with filters
│  │  │     └─ comments/ …                  # moderation queue
│  │  ├─ api/                    # Route Handlers (see route map)
│  │  │  ├─ auth/ …               # none needed (actions) — placeholder only if required
│  │  │  ├─ files/[…key]/route.ts # gated, streaming file download (course ZIPs, avatars)
│  │  │  ├─ payments/
│  │  │  │  ├─ return/route.ts    # provider redirect-back (browser)
│  │  │  │  └─ webhook/[provider]/route.ts  # server-to-server callback
│  │  │  └─ uploads/route.ts      # multipart upload (admin only)
│  │  ├─ globals.css             # ALL design tokens — the one theme file
│  │  ├─ layout.tsx              # root: providers, fonts, metadata
│  │  ├─ error.tsx / not-found.tsx / loading.tsx
│  │  ├─ robots.ts / sitemap.ts  # SEO
│  └─ core/
│     ├─ auth/                   # session read/write, password hashing, role guards, permissions
│     ├─ config/                 # env parsing (zod) + typed app config singleton
│     ├─ db/                     # prismaClient singleton + transaction helpers
│     ├─ lib/                    # formatting (money, dates), cn(), slugify, pagination, id gen
│     ├─ types/                  # global shared types (never product types — those live in modules)
│     ├─ ui/                     # design-system primitives (see below)
│     └─ providers/              # ReactQueryProvider, ThemeProvider, ToasterProvider
│  └─ modules/
│     ├─ content/                # SHARED engine for analysis+blog+trades (see 04)
│     │    ├─ components/  hooks/  lib/  server/  types/  index.ts
│     ├─ analysis/  blog/  trades/   # thin "skins": labels + module config delegating to content
│     ├─ users/
│     ├─ auth/                   # signup/login forms + actions (session machinery in core/auth)
│     ├─ courses/
│     ├─ payments/
│     ├─ dashboard/
│     └─ admin/
├─ .env / .env.example
├─ next.config.ts / tailwind.config.ts / tsconfig.json (strict)
└─ README.md
```

## `src/core/ui` — the design system (must exist before any feature)

`Button`, `Input`, `Textarea`, `Select`, `Checkbox`, `Label`, `Field` (label+error slot),
`Card` (+ `CardHeader/Title/Content/Footer`), `Dialog`, `Sheet`/`Drawer`, `Tabs`,
`Table` (+ `THead/TBody/TR/TH/TD`), `Badge`, `Avatar`, `Skeleton`, `Spinner`, `EmptyState`,
`Pagination`, `Toast` (via `ToasterProvider`), `Alert`, `Tooltip`, `DropdownMenu`,
`MarkdownRenderer`, `ThemeSwitcher`.

Every one of them is token-backed (`bg-background`, `text-foreground`, `border-border`, …).
**Zero hardcoded color literals** anywhere outside `globals.css`.

## Conventions

- **Naming:** kebab-case files for components (`post-card.tsx` → `PostCard`); server files
  `actions.ts` (form-callable) + `services.ts` (pure-ish queries) + `queries.ts` (React
  Query keys + fetchers where used).
- **Server/client boundary:** `"use client"` only on leaves that need it; pages stay server
  components. Client components get data via TanStack Query or action props, never direct Prisma.
- **Public index:** each module exports its public API from `src/modules/<m>/index.ts`.
  Cross-module imports go through that index only (enforced by an ESLint `no-restricted-imports`
  rule + `boundaries` if we add it).
- **Errors:** a `Result`-shaped return from actions (`{ ok: true, data } | { ok: false, errors }`)
  — never thrown into a form. Server components throw for 404/500 and rely on `error.tsx`.
- **Money, dates, ids:** helpers in `src/core/lib` only. `Money` is `{ amount: number (minor units), currency: string }`.
- **Migrations:** `prisma migrate dev --name <meaningful>` in dev; every change to
  `schema.prisma` produces a migration before the phase report is written.

## Deliberate deviations from the brief, and why

1. **A shared `modules/content` engine instead of triplicated logic** for
   analysis/blog/trades. The brief itself calls them "parallel, structurally identical".
   One `Post`/`Section`/`Comment` schema with a `type` discriminator keeps indexing,
   commenting, view tracking and admin tooling DRY. `/modules/analysis|blog|trades`
   still exist — as thin shells with labels/URLs/skins so the product keeps its
   three distinct faces. Full rationale in `04-module-boundaries.md`.
2. **`src/core/types` holds only cross-cutting types.** Product/domain types (e.g.
   `CourseWithFiles`) live in their module's `types` folder and are re-exported from the
   module index.
3. **`storage/` at repo root, not under `src`** — it is runtime data, not source.
