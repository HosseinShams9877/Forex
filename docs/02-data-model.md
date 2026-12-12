# 02 — Data Model Spec (Prisma)

> Implemented in `prisma/schema.prisma` from Phase 2 onward. This is the **spec**: every
> model, field, relation and enum, with intent notes. Types are Prisma/TS types.

## Conventions (apply to every model)

- **Primary key:** `id String @id @default(cuid())` — URL-safe, no sequence guessing.
- **Timestamps:** `createdAt DateTime @default(now())`, `updatedAt DateTime @updatedAt` on
  every mutable model. **All stored as UTC**; formatting to the user's locale happens in
  `src/core/lib/datetime.ts` at render time.
- **Money:** integer minor units (`amountCents Int`) + separate `currency String` (ISO 4217).
  Never a float, never a single amount without currency.
- **Soft keys for humans:** slugs are unique per `(type)` scope, generated server-side with
  collision retry.
- **Indexes:** every foreign key gets an index; every filterable/sortable column used by an
  admin table gets a composite index matching the query (see index notes per model).
- **Free-text search:** PostgreSQL `@db.Text` + future `全文` search is out of v1 scope;
  `contains` filters are sufficient. Documented in `11-nonfunctional-requirements.md`.

## Enums

```prisma
enum Role {
  USER            // browse free content, comment, purchase, personal dashboard
  EDITOR_ADMIN    // + create/publish/edit content & sections, moderate comments
  ADMIN           // + everything: user management, admin creation, orders, settings
}

enum ContentType {
  ANALYSIS
  BLOG
  TRADE
}

enum PostStatus {
  DRAFT
  PUBLISHED
}

enum OrderStatus {
  PENDING   // created, awaiting payment
  PAID      // provider confirmed, course unlocked
  FAILED    // provider declined / verification failed
  REFUNDED  // admin-marks refund
}
```

- `Role` is **ordered by privilege** (`USER < EDITOR_ADMIN < ADMIN`) so permission checks
  are `role >= X`-style via a helper, not scattered string comparisons.
- `ContentType` is closed — adding a 4th content type = schema change + new route group.
- Providers are **not** an enum: `Order.provider` is a plain `String` so a new gateway
  ships without a migration (registry in `modules/payments/lib/providers.ts`).

---

## User

```prisma
model User {
  id            String    @id @default(cuid())
  email         String    @unique
  emailVerified DateTime?            // set on first verified login; v1 trusts signup, reserved for future email flow
  passwordHash  String               // argon2id, never selected into client payloads
  firstName     String
  lastName     String
  avatarUrl     String?              // storage key, served through /api/files/…
  role          Role      @default(USER)
  isActive      Boolean   @default(true)   // soft deactivate by ADMIN; blocks login & mutations
  lastActivityAt DateTime?           // updated on session use → "active users" KPI
  createdAt     DateTime  @default(now())
  updatedAt     DateTime  @updatedAt

  sessions      Session[]
  posts         Post[]               // authored (author is set by id at creation)
  comments      Comment[]
  orders        Order[]
  enrollments   Enrollment[]
  downloads     DownloadEvent[]
  auditLogs     AuditLog[]

  @@index([role])
  @@index([isActive])
  @@index([createdAt])               // "new signups this week/month"
  @@index([lastName, firstName])     // admin user table sorting
}
```

Notes
- `email` is the login identifier, case-insensitive in app logic (store lowercased).
- Deactivation (`isActive = false`) is reversible; deletion is **not** offered in v1
  (referential integrity with orders/comments). Documented limitation.
- No phone/social links in v1.

## Session

```prisma
model Session {
  id         String   @id @default(cuid())
  userId     String
  user       User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  tokenHash  String   @unique         // sha256 of the opaque cookie token (never store raw)
  expiresAt  DateTime                  // absolute; sliding refresh happens via touch (see 05)
  ip         String?
  userAgent  String?
  createdAt  DateTime @default(now())
  lastUsedAt DateTime @default(now())

  @@index([userId])
  @@index([expiresAt])
}
```

Why DB sessions over stateless JWT → `05-auth-strategy.md`. Cascade delete lets an admin
"sign everyone out" by deleting rows; `isAdmin`/role changes invalidate by re-checking the
`User` row on **every** request, so stale role in a token is impossible.

## Section (admin-defined categories per content type)

```prisma
model Section {
  id          String      @id @default(cuid())
  type        ContentType
  name        String
  slug        String
  description String?
  sortOrder   Int         @default(0)
  createdAt   DateTime    @default(now())
  updatedAt   DateTime    @updatedAt
  posts       Post[]

  @@unique([type, slug])
  @@index([type, sortOrder])
}
```

Notes
- e.g. `{ type: TRADE, name: "Weekly Trades" }`, `{ type: ANALYSIS, name: "Daily Analysis" }`.
- `sortOrder` is the admin's manual ordering; ties broken by `createdAt`.
- Deleting a section with posts is **blocked** by the service (reassign or unpublish first).

## Post (one table for analysis + blog + trade posts)

```prisma
model Post {
  id           String       @id @default(cuid())
  type         ContentType
  sectionId    String
  section      Section      @relation(fields: [sectionId], references: [id])
  authorId     String
  author       User         @relation(fields: [authorId], references: [id])
  title        String
  slug         String
  excerpt      String?      // optional manual summary; homepage/cards use this
  content      String       // markdown source
  coverImage   String?      // storage key
  videoUrl     String?      // external URL only (YouTube/Vimeo/file link) in v1
  status       PostStatus   @default(DRAFT)
  views        Int          @default(0)   // increment via view-track endpoint (deduped per session)
  publishedAt  DateTime?    // set on first publish; public listings sort by this
  createdAt    DateTime     @default(now())
  updatedAt    DateTime     @updatedAt
  comments     Comment[]

  @@unique([type, slug])
  @@index([type, status, publishedAt(sort: Desc)])   // public listing feed query
  @@index([sectionId, status])
  @@index([authorId])
  @@index([type, views(sort: Desc)])                 // "most viewed" KPI
}
```

Notes
- **Slug is unique per `type`**, so `/analysis/weekly-analysis/xyz` and `/blog/…/xyz` may coexist.
- `videoUrl` is a URL (embedded/streamed externally); uploaded videos are v1-out-of-scope
  because of storage/streaming cost — courses carry the video content as ZIPs instead.
- `views` is a hot counter; dedupe strategy + increment path → `03-route-map.md` and `10-security-checklist.md`.
- Hard delete is allowed (drafts); admins also get `status=DRAFT` (unpublish) for moderation.
- Author name displayed publicly is always `author.firstName + " " + author.lastName`,
  resolved server-side; it is **never** a stored string, so renames propagate.

## Comment (1 level of nesting)

```prisma
model Comment {
  id        String     @id @default(cuid())
  postId    String
  post      Post       @relation(fields: [postId], references: [id], onDelete: Cascade)
  authorId  String
  author    User       @relation(fields: [authorId], references: [id])
  parentId  String?    // NULL = top-level; non-NULL = reply (replies to replies are rejected by service)
  parent    Comment?   @relation("CommentReplies", fields: [parentId], references: [id], onDelete: NoAction, onUpdate: NoAction)
  replies   Comment[]  @relation("CommentReplies")
  body      String     // plain text, max 2000 chars; markdown NOT rendered (XSS-safe by default)
  createdAt DateTime   @default(now())
  updatedAt DateTime   @updatedAt

  @@index([postId, createdAt])
  @@index([authorId, createdAt])    // "My Comments" page
  @@index([parentId])
}
```

Notes
- Nesting depth is **enforced in the service layer** (a reply whose parent already has a
  `parentId` is rejected). Schema allows the graph; domain rules keep it 1 level.
- Comment **edits** are not offered in v1 (keeps the moderation story simple); admins can delete.
- Body stored raw, escaped at render — no rich markup in comments.

## Course

```prisma
model Course {
  id             String             @id @default(cuid())
  title          String
  slug           String             @unique
  description    String             // markdown
  coverImage     String?            // storage key
  priceCents     Int                // minor units; 0 = free (v1 keeps paid-only but schema allows free)
  currency       String             @default("USD")   // ISO 4217, per-course (gateways must support it)
  isActive       Boolean            @default(true)     // hidden from listing when false
  sortOrder      Int                @default(0)
  purchaseCount  Int                @default(0)        // denormalized from paid Orders
  downloadCount  Int                @default(0)        // denormalized from DownloadEvent
  createdAt      DateTime           @default(now())
  updatedAt      DateTime           @updatedAt

  files          CourseFile[]
  includeItems   CourseIncludeItem[]
  orders         Order[]
  enrollments    Enrollment[]

  @@index([isActive, sortOrder])
  @@index([isActive, purchaseCount(sort: Desc)])   // "best sellers"
}
```

Notes
- `priceCents`/`currency` are copied onto each `Order` at checkout time (price snapshot —
  later price edits never mutate historical orders).
- Counts are denormalized for KPI speed and reconciled inside the same transaction as the
  mutation that changes them.

## CourseFile (the downloadable ZIPs)

```prisma
model CourseFile {
  id            String     @id @default(cuid())
  courseId      String
  course        Course     @relation(fields: [courseId], references: [id], onDelete: Cascade)
  title         String     // admin-visible label, e.g. "Part 1 — Price Action"
  storageKey    String     @unique  // opaque storage path, generated by storage layer (never user input)
  sizeBytes     BigInt              // BigInt: video ZIPs may exceed 2 GB (Int max)
  mimeType      String              // verified from file magic bytes, not the client header
  checksum      String?             // sha256, integrity check on download
  downloadCount Int        @default(0)
  createdAt     DateTime   @default(now())

  downloads     DownloadEvent[]

  @@index([courseId, createdAt])
}
```

Notes
- `storageKey` is generated (`courses/<courseId>/<fileId>.zip`) — **no user-controlled path
  segments**; `title` is metadata only.
- `mimeType` is validated server-side by sniffing magic bytes; `.zip` only for course files
  (see `07-storage-contract.md`).
- BigInt → JSON serialization handled in `src/core/lib/serialize.ts`.

## CourseIncludeItem ("what's included")

```prisma
model CourseIncludeItem {
  id        String  @id @default(cuid())
  courseId  String
  course    Course  @relation(fields: [courseId], references: [id], onDelete: Cascade)
  label     String
  sortOrder Int     @default(0)

  @@index([courseId, sortOrder])
}
```

## Order

```prisma
model Order {
  id               String      @id @default(cuid())
  orderNumber      String      @unique   // human-facing, e.g. "FX-2026-000123", generated by service
  userId           String
  user             User        @relation(fields: [userId], references: [id])
  courseId         String
  course           Course      @relation(fields: [courseId], references: [id])
  amountCents      Int                    // snapshot at checkout
  currency         String                 // snapshot at checkout
  status           OrderStatus @default(PENDING)
  provider         String                 // provider key, e.g. "mock" | "zarinpal" | "stripe"
  providerReference String?               // gateway's own reference, set at initiation & confirmed at verify
  checkoutKey      String?    @unique     // buyerId:courseId for Phase 5 checkout; nullable for historical rows
  paymentAttempt   Int        @default(0) // incremented when retrying a failed order
  failureReason    String?
  paidAt           DateTime?
  refundedAt       DateTime?
  createdAt        DateTime    @default(now())
  updatedAt        DateTime    @updatedAt

  enrollment       Enrollment?

  @@index([userId, createdAt(sort: Desc)])          // user order history
  @@index([status, createdAt])                      // admin filters
  @@index([courseId, status])                       // sales-per-course KPI
  @@index([provider, status])
  @@index([createdAt])                              // revenue-over-time windows
}
```

Notes
- One order = one course (no cart in v1 — document the upgrade path: an `OrderLine` table
  with `order.orderNumber` shared across lines; the current schema doesn't block it).
- Status machine: `PENDING → PAID | FAILED`, `FAILED → PENDING` on retry,
  and `PAID → REFUNDED` by an admin. Transitions are validated in
  `modules/payments/server/order-state-machine.ts`.
- **Idempotency:** verifying the same `providerReference` twice must not double-unlock —
  guarded by a unique-enforced lookup + status check (see `06-payments-contract.md`).

## Enrollment (the user's "My Courses" library row)

```prisma
model Enrollment {
  id        String    @id @default(cuid())
  userId    String
  user      User      @relation(fields: [userId], references: [id])
  courseId  String
  course    Course    @relation(fields: [courseId], references: [id])
  orderId   String?   @unique  // the PAID order that granted access (nullable for manual/admin grants)
  order     Order?    @relation(fields: [orderId], references: [id])
  createdAt DateTime  @default(now())
  updatedAt DateTime  @updatedAt

  @@unique([userId, courseId])   // one library row per course, idempotent repurchase
  @@index([courseId])
}
```

Notes
- Repurchase of an owned course is blocked at checkout (service check) — the unique
  constraint is the backstop.
- Lifetime access in v1 (no `expiresAt`; adding it is additive).

## DownloadEvent (who/when/how many)

```prisma
model DownloadEvent {
  id           String      @id @default(cuid())
  userId       String
  user         User        @relation(fields: [userId], references: [id])
  courseId     String
  course       Course      @relation(fields: [courseId], references: [id])
  courseFileId String
  courseFile   CourseFile  @relation(fields: [courseFileId], references: [id], onDelete: Cascade)
  ip           String?
  userAgent    String?
  createdAt    DateTime    @default(now())

  @@index([userId, createdAt])
  @@index([courseFileId, createdAt])
  @@index([createdAt])
}
```

Notes
- One **row per download** (audit trail), while `CourseFile.downloadCount` /
  `Course.downloadCount` are the fast aggregates incremented in the same transaction.
- No hard cap in v1; rate limiting handles abuse (see `10-security-checklist.md`).

## AuditLog (admin traceability)

```prisma
model AuditLog {
  id         String   @id @default(cuid())
  actorId    String?
  actor      User?    @relation(fields: [actorId], references: [id])
  action     String   // dotted constant, e.g. "admin.user.role.change"
  entityType String
  entityId   String
  metadata   Json?    // before/after payload (SQLite: stored as text-typed JSON)
  createdAt DateTime @default(now())

  @@index([actorId, createdAt])
  @@index([entityType, entityId])
  @@index([action, createdAt])
}
```

Notes
- Covers: admin creation, role changes, deactivations, refunds, comment deletion,
  content unpublish. Non-negotiable for a platform that sells money transactions.
- `actorId` nullable so system-triggered events (webhook refunds) still log.

## View tracking — deliberate non-table choice

View counts are a denormalized `Post.views` counter, incremented by a dedicated endpoint
with per-session dedupe (signed cookie "seen" set, 1 increment per post per session per 12h).
A `PostView` fact table is **out of v1**; if unique-viewer analytics are later required,
`Post.views` keeps its meaning and a new table is introduced alongside. Documented in `11-nonfunctional-requirements.md`.

## Cardinality reference

```
User      1—N Session
User      1—N Post           (author)
User      1—N Comment
User      1—N Order
User      1—N Enrollment
User      1—N DownloadEvent
User      1—N AuditLog
Section   1—N Post           (scoped by type)
Post      1—N Comment        (cascade delete)
Comment   1—N Comment        (self, 1 level enforced in service)
Course    1—N CourseFile     (cascade)
Course    1—N CourseIncludeItem (cascade)
Course    1—N Order
Course    1—N Enrollment
Order     1—0..1 Enrollment  (PAID orders only)
CourseFile 1—N DownloadEvent (cascade)
```

## Database portability (SQLite dev / PostgreSQL prod)

- No DB-specific column types in v1 (`@db.Text` etc. avoided). `BigInt` and `Json` behave
  acceptably on both; `Json` on SQLite is stored as text and **cannot be queried into** —
  all `AuditLog.metadata` filtering is done in app code (documented).
- `cuid()` is DB-independent, so no `@db.Serial`/sequence dependency.
- Migrations are authored once (`prisma migrate dev` on SQLite is fine) and validated
  against PostgreSQL before any prod deploy (`prisma migrate diff` sanity check in CI later).
- Case-sensitivity differs (`String @unique` on `email`): app lowercases email before
  insert and lookup, so behavior is identical on both engines.
