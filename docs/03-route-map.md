# 03 — Route Map

Every route in the App Router, every Server Action, every Route Handler, with its contract.
Notation: **[protected]** = requires `USER`+; **[editor]** = requires `EDITOR_ADMIN`+;
**[admin]** = requires `ADMIN`.

## 1. Pages (App Router)

### Public (guest + logged-in)

| Route | Purpose | Data |
| --- | --- | --- |
| `/ | Home: hero, latest published analyses (3–6), latest trades, featured courses, CTA | `content.queries.listLatest(type, n)`, `courses.queries.listFeatured()` |
| `/about` | Static about page | markdown/MDX content |
| `/login` | email+password form, redirect on success | `auth.actions.login` |
| `/register` | signup form (firstName, lastName, email, password) | `auth.actions.register` |
| `/analysis` | All published analyses, section filter chips, pagination | `content.queries.listPosts(ANALYSIS, { section?, page })` |
| `/analysis/[sectionSlug]` | Posts in one section | `content.queries.listPosts(ANALYSIS, { section: slug })` |
| `/analysis/[sectionSlug]/[postSlug]` | Post detail: markdown, author full name, published date, view count, comments list + comment box | `content.queries.getPost(type, section, slug)`; view increment via `POST /api/views` |
| `/blog`, `/blog/[sectionSlug]`, `/blog/[sectionSlug]/[postSlug]` | identical to /analysis with `type=BLOG` | same |
| `/trades`, `/trades/[sectionSlug]`, `/trades/[sectionSlug]/[postSlug]` | identical with `type=TRADE` | same |
| `/courses` | Active course cards (title, cover, price, includes, purchase count) | `courses.queries.listActive()` |
| `/courses/[courseSlug]` | Course detail + "Buy" CTA. Guest → redirect `/login?next=…`; owned → go to dashboard | `courses.queries.getBySlug()` + enrollment check |

### User area — **[protected]**

| Route | Purpose |
| --- | --- |
| `/dashboard` | Overview: enrolled courses count, active orders, quick links |
| `/dashboard/courses` | "My Courses": file list per course with download buttons (only if enrolled) |
| `/dashboard/orders` | Order history: number, course, amount formatted, status badge, date |
| `/dashboard/comments` | My comments (post link, body, date) |
| `/dashboard/profile` | Edit firstName, lastName, avatar upload, change password |

### Admin area — **[editor]** for content pages, **[admin]** for user/payment management

| Route | Role | Purpose |
| --- | --- | --- |
| `/admin` | [editor] | Published-content views. Administrators also see revenue, sales, downloads, new signups, and active users |
| `/admin/users` | [admin] | Users table: name, email, role, joined, purchases count, total spend, last activity; search + role filter |
| `/admin/users/[id]` | [admin] | User detail: profile, orders, comments; actions: change role, deactivate/reactivate |
| `/admin/admins` | [admin] | List privileged users; form to promote/create an admin (email, firstName, lastName, password, role) |
| `/admin/content/[type]` | [editor] | `type ∈ analysis, blog, trades` — posts table (status, views, comments count) + "New post" |
| `/admin/content/[type]/new` | [editor] | Post editor: title, section select, markdown editor, excerpt, cover image, video URL, status |
| `/admin/content/[type]/[postId]/edit` | [editor] | Same form prefilled; delete (drafts only) / unpublish |
| `/admin/content/sections` | [editor] | Section CRUD per type (name, slug auto, description, order) |
| `/admin/courses` | [admin] | Course table: price, files count, purchase/download counts, active toggle |
| `/admin/courses/new`, `/admin/courses/[id]/edit` | [admin] | Course form + **file upload (ZIP)** with progress; includeItems editor; delete file |
| `/admin/orders` | [admin] | Orders: filters (status, user, course, date range), row actions (view, mark refunded) |
| `/admin/comments` | [editor] | Moderation table: comment, author, post, date, delete |

---

## 2. Server Actions

All actions live in `src/modules/<m>/server/actions.ts`, are `use server`, take/return
plain Zod-validated values, and return `ActionResult<T>`. Every mutating action checks
session + role before touching Prisma.

### `modules/auth`

| Action | Input schema | Auth | Effect |
| --- | --- | --- | --- |
| `register` | `{ firstName, lastName, email, password }` | guest | create `USER`, create `Session`, set cookie |
| `login` | `{ email, password }` | guest | verify argon2, create session, set cookie |
| `logout` | `{}` | session | delete `Session` row, clear cookie |

Cookie details (`core/auth/cookies.ts`): name `fx_session`, `httpOnly`, `secure` (prod),
`sameSite=Lax`, `path=/`, 30 days, value = opaque 32-byte URL-safe token; DB stores `sha256(token)`.

### `modules/content` (used by analysis/blog/trades + admin)

| Action | Input schema | Auth | Effect |
| --- | --- | --- | --- |
| `createPost` | `{ type: ContentType, sectionId, title, excerpt?, content, coverImage?, videoUrl?, status }` | [editor] | create post, set author=me, slug=slugify+retry, `publishedAt` when PUBLISHED, audit log |
| `updatePost` | `{ postId, …same fields, expectedUpdatedAt }` | [editor] | optimistic-concurrency guard; audit log |
| `publishPost` / `unpublishPost` | `{ postId }` | [editor] | flip status, set/clear `publishedAt` |
| `deletePost` | `{ postId }` | [editor] | hard delete (drafts) or block if published w/ comments → force unpublish+delete cascade decision documented in code |
| `createSection` / `updateSection` / `deleteSection` | `{ type, name, description?, sortOrder? }` / `{ sectionId, … }` / `{ sectionId }` | [editor] | delete blocked while posts attached |
| `createComment` | `{ postId, parentId?, body }` | user | depth-1 validation, 2000-char cap, audit-free |
| `deleteComment` | `{ commentId }` | [editor], or **author** of that comment | cascade delete its replies (admin deletion only; self-delete leaves replies orphaned → blocked) |
| `incrementView` (or endpoint, see §3) | `{ postId }` | any (guest ok) | `views++` with session/anonymous dedupe |

### `modules/courses`

| Action | Input schema | Auth | Effect |
| --- | --- | --- | --- |
| `createCourse` | `{ title, slug?, description, priceCents, currency, coverImage?, isActive }` | [admin] | create + includeItems |
| `updateCourse` | `{ courseId, …, expectedUpdatedAt }` | [admin] | incl. reordering includeItems |
| `toggleCourseActive` | `{ courseId }` | [admin] | hide/show |
| `deleteCourse` | `{ courseId }` | [admin] | blocked when any order exists (archive with `isActive=false`) |
| `addCourseFile` | `{ courseId, title, uploadId }` | [admin] | `uploadId` = result of `POST /api/uploads` (temp → final move, create `CourseFile`) |
| `deleteCourseFile` | `{ courseFileId }` | [admin] | delete storage object + row (counts decremented) |

### `modules/payments`

| Action | Input schema | Auth | Effect |
| --- | --- | --- | --- |
| `checkoutAction` | `{ courseId }` | user | guard repurchase, create or resume one `PENDING` order and redirect to the provider |
| `markOrderRefunded` | `{ orderId, reason? }` | [admin] | `PAID → REFUNDED` (state machine), keep enrollment? **v1: keeps access; flagged in report** + audit log |
| `retryFailedOrder` | `{ orderId }` | user/owner | re-initiate provider flow for a FAILED order |
| `grantEnrollmentAction` | `{ email, courseSlug }` | [admin] | grant access to the course manually and audit the new enrollment |

### `modules/users` / `modules/admin`

| Action | Input schema | Auth | Effect |
| --- | --- | --- | --- |
| `updateProfileAction` | `{ firstName, lastName, csrf }` | user | update display name |
| `attachAvatarAction` | `{ uploadId, proof, csrf }` | user/owner | promote an avatar uploaded to temporary storage |
| `changeProfilePasswordAction` | `{ currentPassword, newPassword, confirmPassword, csrf }` | user | rotate the password and revoke other sessions |
| `createAdmin` | `{ firstName, lastName, email, password, role: EDITOR_ADMIN|ADMIN }` | [admin] | create privileged user (reject if email exists as USER → instead see promote) |
| `changeRoleAction` | `{ userId, role }` | [admin] | change another account's role, revoke its sessions and audit in one transaction |
| `setUserActive` | `{ userId, isActive }` | [admin] | deactivate/reactivate; **deleting their sessions is part of the same transaction** |
| `adminDeleteComment` | `{ commentId }` | [editor] | same as content.deleteComment w/ audit log |

---

## 3. Route Handlers (`src/app/api`)

| Route | Method | Auth | Contract | Purpose |
| --- | --- | --- | --- | --- |
| `/api/uploads` | POST (multipart) | [editor] / user(avatar) | accepts `file` and `purpose`. Returns `uploadId`, metadata and a session owner's proof for avatars | validates magic bytes and size before staging under `tmp/` |
| `/api/files/[...key]` | GET | per-key policy: course files → enrolled user only; avatars/covers → public | streams bytes from the configured driver, as an attachment for course files and inline for images | gated egress |
| `/api/views` | POST | any | `{ postId }` → `{ ok: true, views: n }` | lightweight view increment (guests allowed; dedupe via signed `fx_view` cookie, 12h) |
| `/api/payments/return` | GET | user | `?provider=&ref=` → verify → redirect to `/dashboard/courses?order=<id>` or `/dashboard/orders?failed=<id>` | browser redirect-back from gateway |
| `/api/payments/webhook/[provider]` | POST | **none — signature-verified by provider impl** | raw body + headers passed to `provider.verifyCallback()` | server-to-server confirmation; idempotent |
| `/api/payments/mock/checkout` | GET / POST | user/owner, sandbox mock only | GET displays the checkout and POST issues a signed decision | sandbox approve/decline simulation |

Also generated files (not API but route-level): `robots.ts`, `sitemap.ts`, `manifest.ts`,
`opengraph-image` (future). Metadata API per-route for SEO.

---

## 4. Layouts & guards

| Layout | Guard mechanism |
| --- | --- |
| `(site)/layout.tsx` | none; shows nav + footer + theme switcher; session passed via `auth.getServerSession()` for nav state |
| `(dashboard)/layout.tsx` | server redirect to `/login?next=<path>` when no valid session |
| `(admin)/admin/layout.tsx` | editorial workspace shell with role-specific navigation. Domain queries and mutations validate permissions independently |
| `proxy.ts` | checks dashboard cookie presence and validates the indexed admin session and current role before streaming. Guests are redirected to sign-in and insufficient roles get HTTP 403 |

## 5. URL conventions

- Content: `/<type>/<sectionSlug>/<postSlug>` — type ∈ `analysis | blog | trades`.
  (URL segment for TRADES is `trades` while the enum is `TRADE`; a single mapping constant
  in `modules/content/lib/type-route-map.ts`.)
- Admin mirrors public names: `/admin/content/[type]`.
- All list pages: `?page=1&section=…` query params, validated by Zod in the page's server
  component (422 → `notFound()`).
- Locale/i18n: out of v1 scope (strings English, Persian friendly only via RTL-ready
  tokens — documented later).
