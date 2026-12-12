# 04 — Module Boundaries & Responsibilities

## The core question: three content modules, one engine

The brief requires `analysis`, `blog`, `trades` as "parallel, structurally identical
modules with different labels/URLs". Building three copies of `schema/models/CRUD/comments/
views/sections` would violate the project's own maintainability rule. The professional
resolution, used by every mature CMS-shaped product:

- **One shared content engine — `modules/content`** — owns `Post`, `Section`, `Comment`
  (schema is also shared: one `Post` table with a `ContentType` discriminator).
- **`modules/analysis`, `modules/blog`, `modules/trades` are thin skins:** each exports a
  `moduleConfig` (label singular/plural, `ContentType` enum value, URL segment, nav icon,
  theme accent token default) plus any genuinely distinct UI (e.g. a trade post card might
  show a direction badge one day). They import the engine's public API, never its internals.

Everything below is written so that if `analysis` ever needs real divergence, the split can
happen later by copying the engine into that module — no API changes for the other two.

## Module inventory

| Module | Owns | Public exports (`index.ts`) | May import |
| --- | --- | --- | --- |
| `core/*` | design system, db, config, auth machinery, formatters, providers | `core/ui/*`, `core/db`, `core/config`, `core/auth/*`, `core/lib/*` | nothing from `modules` |
| `modules/auth` | login/register forms, `auth.actions`, session cookie handling | `actions`, `AuthForm` components | `core` |
| `modules/content` | **engine:** post/section/comment schemas, services, actions, queries, comments UI, markdown renderer wiring, admin content tables | `actions`, `queries`, `PostListView`, `PostDetailView`, `CommentSection`, `SectionChips`, admin `ContentTable`, `PostForm` | `core` |
| `modules/analysis` / `blog` / `trades` | module config + page composition + any module-specific card chrome | `moduleConfig`, route page components (or page-level wiring in `app/`) | `core`, `modules/content` (public index only) |
| `modules/users` | profile editing, avatar upload client logic, admin user tables/actions | `actions`, `UserTable` | `core`, `modules/content`? no — none |
| `modules/courses` | course CRUD, file linkage, public listing/detail, user library, download client | `actions`, `queries`, `CourseCard`, `CourseForm`, `MyCoursesList` | `core`, `modules/storage` (public index), `modules/payments` (types only) |
| `modules/storage` | `FileStorage` abstraction, LocalStorage impl, upload validation, key generation | `putFile`, `getFileStream`, `deleteFile`, `parseMultipart` | `core` |
| `modules/payments` | provider registry, interface, mock provider, order state machine, verify flow | `getProvider`, `createPaymentIntent`, `verify`, order actions | `core`, `modules/courses` (types only) |
| `modules/dashboard` | user dashboard views | `DashboardPages` composition | `core`, `modules/courses`, `modules/payments`, `modules/content` |
| `modules/admin` | admin shell, navigation and composition of domain KPIs and tables | `AdminShell`, `AdminOverview` | `core`, all modules' public indexes |

Note: `modules/storage` and `modules/content` are additions beyond the brief's module list,
added for the reasons in `01-architecture.md`. Everything else maps 1:1.

## The four layering rules (enforced, not aspirational)

1. **`/app` files import only from `modules/*/index.ts` or `core/*`.** No Prisma, no zod
   schemas, no `fs` in a page. A page body should read as 10–25 lines.
2. **A module never imports another module's internals.** Only its `index.ts`. Enforced by
   ESLint `no-restricted-imports` patterns (`../server/*`, `src/modules/x/lib/*` outside x).
3. **`core` never imports from `modules`.** Violating this creates a cycle; PR review fails it.
4. **Server/client split inside a module:**
   - `server/` — actions + services + queries. Only place that touches Prisma. No JSX.
   - `components/` — `.client.tsx` suffix not required; `"use client"` at top when needed.
   - `hooks/` — TanStack Query hooks (client).
   - `lib/` — pure functions, schemas, mappers (e.g. `PostRow → PostCardVM`).
   - `types/` — domain types, e.g. `CourseWithFiles`.

## Cross-module patterns we accept (and why they're not violations)

- **`modules/courses` ↔ `modules/payments` share types**: checkout creates an order for a
  course, so `payments` imports the `CourseSnapshot` **type** from `courses`' index (types
  only, zero runtime coupling). Circular runtime imports are structurally impossible:
  purchase flow is `courses.startCheckout → payments.createIntent`.
- **`modules/admin` reads everything**: its KPIs span all domains; it imports only public
  query functions from each module. Queries live in the owning module (Prisma access stays
  where the model lives) — admin module composes, never queries Prisma directly.

## What "no business logic in routes" means concretely

A page file may: call one query/action per interaction, `notFound()`, set metadata, compose
components. It may not: branch on role beyond choosing which component to render, compute
totals, touch the filesystem, or hold a Zod schema. Guards belong in `core/auth/guards`
invoked from the action/service layer.
