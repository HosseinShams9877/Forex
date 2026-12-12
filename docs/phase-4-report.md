# Phase 4 Report — Course Catalog, Uploads, Downloads, Storage Abstraction

**Scope delivered:** the storage module (`src/modules/storage`), the course engine
(`src/modules/courses`), the public course surface (`/courses`, `/courses/[courseSlug]`), the
student library (`/dashboard/courses`), the two HTTP endpoints that move bytes
(`POST /api/uploads`, `GET /api/files/[...key]`), the two Phase 4 migrations, and the course
seed. Uploads park under server-generated `tmp/<uploadId>` keys and are promoted to their
final key by a module action; downloads are gated by session + enrollment, rate limited and
audit-logged. All quality gates green, 95 unit checks and 34 HTTP checks pass, and every
defect found by attacking the real build has been fixed.

---

## 1. Quality gates (all green, run in this order after the final edit)

| Gate | Command | Result |
| --- | --- | --- |
| Types | `npm run typecheck` | clean |
| Lint (incl. module-boundary rules) | `npm run lint` | clean (0 errors, 0 warnings) |
| Build | `npm run build` | clean — 22 routes; new this phase: `◐ /courses`, `◐ /courses/[courseSlug]`, `◐ /dashboard/courses`, `ƒ /api/files/[...key]`, `ƒ /api/uploads` |
| Unit smoke (new) | `npm run smoke:courses` | 95/95 checks pass |
| Content smoke (regression) | `npm run smoke:content` | 35/35 checks pass |
| Auth smoke (regression) | `npm run smoke:auth` | 15/15 checks pass |
| HTTP suite (new) | `python3 -I scripts/verify-courses-http.py` | 34/34 checks pass — against a fresh `next start` build |
| Auth + content HTTP (regression) | `python3 -I scripts/verify-auth-http.py`, `verify-content-http.py` | both pass (14 + 38 checks) |
| Seed | `npm run seed:courses` | idempotent upsert; 3 courses (1 deliberately inactive), 4 course files, 3 covers |
| DB + storage state | inspection after the suites + `scripts/cleanup-verify-users.ts` + `scripts/cleanup-orphan-uploads.ts` | 1 user (`admin@example.com`), 0 sessions, 3 seeded enrollments, 0 download events, all runtime counters at 0, 0 orphaned `tmp/` objects; storage holds exactly the 3 seeded covers + 4 seeded archives |

The verify suites create throwaway users, enrollment grants and download rows; they are
removed with `npx tsx scripts/cleanup-verify-users.ts` (extended this phase — §5), and the
`tmp/` objects the upload gate parks are swept by
`npx tsx scripts/cleanup-orphan-uploads.ts` (the suite removes its own; the sweep caught 54
left by earlier interrupted runs).

**Environment note:** the machine's `C:` drive was at 100% (≈5 MB free) for the whole phase;
`D:` has ~20 GB free, and every shell command ran with `TMPDIR`/`TMP`/`TEMP` redirected to
`D:\tmp`. Nothing on `C:` was touched.

---

## 2. Architecture as built

```
src/
  app/                              routes only — zero business logic
    (site)/courses/page.tsx         catalog (active courses only)
    (site)/courses/[courseSlug]/    detail page + Buy CTA (§4.7)
    (dashboard)/dashboard/courses/  the student library: enrolled courses, their files,
                                    every file linked to /api/files/<key>
    api/uploads/route.ts            origin + session + caps + sniff → parks under tmp/
    api/files/[...key]/route.ts     Zod → policy → (session + enrollment) → stream
  modules/
    storage/                        pure server module — no components, no hooks
      lib/ types · keys · policy · validation · errors · local · s3 · factory
      index.ts                      the only public surface (drivers are NOT exported)
    courses/
      components/                   course-card, course-file-list
      lib/                          schemas (zod), viewmodels
      server/                       actions (zod + session) · services (auth + writes)
                                    queries (all Prisma reads) · audit
      types/                        domain + skin
      index.ts                      the only public surface
```

Conventions held (and still enforced by the P3 lint rules):

- **No business logic in either route file.** `/api/uploads` is a validation-and-park
  adapter: it never builds a final storage key and never writes a DB row. `/api/files` is a
  policy adapter: it validates the key, asks `egressPolicy()` what class it is, and hands the
  rest to the course engine (`prepareCourseDownload` / `recordCourseDownload`). Access policy
  lives in the module, so a second caller cannot bypass it.
- All Prisma queries live in `modules/courses/server/queries.ts` (reads) and `services.ts`
  (writes); no `prisma` reference exists in `/app`.
- Every server action parses with zod **first** (`modules/courses/server/actions.ts`), then
  resolves the session; every mutating **service** re-checks the permission inside itself.
- `storage` imports `@/core` only, and nothing imports `storage`'s internals past its barrel
  (`S3Storage` is deliberately not exported — the driver is reached only through
  `getStorage()`).

Migrations (both created via `prisma migrate dev`, names describe exactly what they add):

- `20261110081912_courses_enrollments_orders_downloads` — `Course`, `CourseFile`,
  `CourseIncludeItem`, `Enrollment`, `Order`, `DownloadEvent` + indexes (`Course_slug`
  unique, `CourseFile_storageKey` unique, the `isActive, sortOrder` catalog index, the
  `isActive, purchaseCount DESC` "popular" index, per-user/per-file audit indexes).
- `20261110085652_download_events_survive_file_deletion` — the first cut had
  `DownloadEvent.courseFileId` cascade on `CourseFile`, which would erase the audit trail
  the moment a file was deleted. Redefined to `ON DELETE RESTRICT` on `user` and
  `courseFile`, cascade only on `course`, plus the three audit indexes. The audit trail is
  owned by policy, not by the FK.

---

## 3. Shipped bugs found and fixed during verification

Code first, then attacked with real HTTP traffic — same discipline as Phases 2 and 3. Two
genuine defects surfaced; both were in security-critical paths.

### 3.1 The Zod key gate accepted path traversal

`storageKeySchema` was `z.string().regex(/^[a-z0-9][a-z0-9._/-]*$/i)`. The character class
allows `.` and `/`, so `courses/../../etc/passwd` **passed the route's Zod gate** and was
stopped only by the deeper `egressPolicy`/`classifyKey` check. That is a real
defense-in-depth failure: the schema is the route's documented validation layer, so the
traversal rule belongs in the schema itself, not in a layer the route might later bypass.

Fixed with a negative lookahead:
`/^(?!.*\.\.)[a-z0-9][a-z0-9._/-]*$/i` (documented inline where the schema is declared).
Verified by the suite: literal traversal (`/api/files/courses/../../etc/passwd`) and encoded
traversal both return 404 — and the 404 body is byte-identical to any other unknown key, so
the route is not an oracle for which layer rejected a key.

### 3.2 `Content-Length` on egress responses is silently dropped (framework behavior)

The contract wanted `Content-Length` on downloads. The route declared it and streamed the
body; `curl` showed every response arriving with `Transfer-Encoding: chunked` instead. Two
fixes were attempted:

1. materialize the body into a `Buffer` → TS2345 (typed-array generics: `Buffer` is not
   assignable to the DOM `BodyInit`, only `ArrayBuffer`/`Blob`/string are);
2. return an `ArrayBuffer` (typechecks, fully buffered) → **still chunked**, curl-verified
   on a cover image.

**Established empirically: this Next route-handler layer pipes every response, so a
`Content-Length` set on a `Response` never reaches the wire — even when the body is a
buffered `ArrayBuffer`.** Resolution was to ship the honest version: the inert headers were
removed (dead code that implied a contract the stack does not keep), the route streams
straight from the driver, and docs/07 was amended:

> Egress responses are streamed straight from the driver, so they arrive with
> `Transfer-Encoding: chunked` and no `Content-Length` … The client learns the byte count
> from the file's library card (from `CourseFile.sizeBytes`) instead.

The suite asserts the **complete body's byte count** against `CourseFile.sizeBytes` rather
than trusting a header — a stronger check that survives the framework's transport.

### 3.3 Harness defects (not app bugs — but they produced false red)

1. **The download check compared the body length to a download *counter*.** `course_db_counts()`
   returned `(fileDownloadCount, courseDownloadCount, courseId)`; the check read
   `expected[0]` as the size. Fixed with a separate `SELECT sizeBytes` — the 463-byte body
   then matched.
2. **Anonymous uploads crashed the probe** (`TypeError: … got 'NoneType'`) because
   `cookie=None` was sent as a header value; fixed by omitting the header when there is no
   session.
3. **A cross-site-no-session request was expected to 401.** The route's origin gate runs
   *before* the session check, so the correct expectation is 403 — which is also the
   desirable behavior: an anonymous cross-site request gets the same 403 as an
   authenticated one and never reveals whether a victim session exists. The check (and its
   comment) now assert that ordering.
4. **An interrupted run before counter-restore existed left stale `downloadCount`s**, and
   the suite's snapshot/restore then faithfully preserved the polluted baseline. Fixed by
   resetting both counters to the seeded baseline (§4.6 documents why restore-to-snapshot is
   the right suite semantics and the baseline is the operator's job).

---

## 4. Design decisions

### 4.1 Storage module shape and the lazy S3 driver

`modules/storage` is a pure server module (no components, no hooks — it has no UI). The app
calls only `getStorage(): Promise<FileStorage>`:

```ts
driverPromise = env.STORAGE_DRIVER === "s3"
  ? import(/* webpackIgnore: true */ "./s3").then(({ S3Storage }) => new S3Storage())
  : Promise.resolve(new LocalStorage(env.STORAGE_LOCAL_DIR));
```

- **Async, with a cached `driverPromise`**: the S3 branch is a dynamic import, so the
  factory cannot be synchronous. Created once per process.
- **`webpackIgnore: true`** keeps *both* bundlers (Webpack and Turbopack — verified against
  the guides in `node_modules/next/dist/docs/`) from resolving `@aws-sdk/client-s3` at build
  time. The SDK is a production-only optional dependency, absent from dev installs where
  this branch never runs; the driver's types come from an ambient shim (`s3-client.d.ts`),
  and a deployment that sets `STORAGE_DRIVER=s3` installs the SDK and the same `import()`
  resolves at runtime.
- **`createLocalStorage(root)`** is the script entry point (used by `smoke-courses.ts` via
  `mkdtemp`) so the dev `./storage` tree never accumulates test artifacts.
- `LocalStorage` writes a `.meta.json` sidecar next to every object (mimeType, size,
  checksum) — the local driver honors the same metadata contract as S3, so the egress route
  and the checksum bookkeeping are driver-agnostic.

### 4.2 Upload contract: park under `tmp/`, promote in a module action

An accepted upload is **never** written to its final key by the upload route. The route parks
it at `tmp/<uploadId>` (`uploadId = generateToken()`, 64 chars) and returns the id; a module
action (`addCourseFile`) is what moves it to `courses/<courseId>/<fileId>.zip` and creates
the DB row. Consequences:

- **Storage keys are 100% server-generated** — no user-controlled segment ever reaches the
  filesystem or S3 (`buildKey`). Original filenames survive only as the display title used
  for the download's suggested name.
- **`tmp/**` is never served** — `classifyKey`/`egressPolicy` return `not-found` for it, and
  the suite asserts a parked upload 404s while the same client *can* fetch a real cover.
- The upload route holds **no DB row and no business rule**; orphaned tmp objects are
  filesystem age and swept by the documented cleanup script (no cron dependency in v1).

### 4.3 Upload gate ladder — order is the design

`POST /api/uploads`: origin (`isSameOriginPost()`, no args) → session (401) → **declared**
Content-Length cap (413 *before* any body is read) → parse (a counting `TransformStream`
aborts the body mid-stream the moment the real byte count passes the cap, so no temp file
ever exceeds it) → purpose/file shape (400) → privilege floor `can(session.user,
"content.publish")` for content purposes, `null` for avatars (403) → per-user rate limit
(10/10 min, 429) → sniff + extension gates (415) → park.

Two orderings are deliberate:

- **Origin gate before the session check.** A cross-site POST gets 403 whether or not the
  victim is signed in — it never learns session state (§3.3.3).
- **Rate limit before sniffing.** Rejected uploads still cost the server work, so a 415
  counts against the budget. The suite proves the budget is per user: after the admin's 11th
  upload 429s, the *student's* avatar upload still succeeds.
- **Privilege floor before sniff** so a 403 costs no IO.

Size cap from config: `UPLOAD_MAX_FILE_SIZE`, default 2 GiB (2147483648).

### 4.4 Egress gate ladder

`GET /api/files/[...key]`: `storageKeySchema` (Zod, bars `..` — §3.1) → `egressPolicy(key)`
(public-image / course-file / not-found) → public images served inline; course files:
session (401) → `prepareCourseDownload` (AuthorizationError → 403; `null` → 404) →
per-user rate limit (20/min, 429) → **`recordCourseDownload` before the stream starts**
(DownloadEvent insert + both counters in one transaction, so an in-flight cancel cannot lose
an event) → driver stream.

Response policy per class: images are `inline` + `public, max-age=3600` (content-addressed
server-generated keys); archives are `attachment` + `private, no-store`. **Both carry
`X-Content-Type-Options: nosniff`** — the Content-Type on disk is data we produced, never
something for the browser to second-guess. The served filename comes from the file's
admin-facing title, never from the storage key.

### 4.5 Egress is chunked by design — see §3.2

The framework pipes route-handler responses, so `Content-Length` is unreachable; the docs/07
contract was amended rather than shipping an inert header. The byte count the client needs
comes from `CourseFile.sizeBytes` on the library card.

### 4.6 Counters

`Course.downloadCount` and `CourseFile.downloadCount` are denormalized (docs/02: a fact
table is not worth it at this volume) and updated **in the same transaction** as the
`DownloadEvent` insert. The suite burns the 20/min download budget to prove the 429, then
snapshots-and-restores so the seeded counters are not polluted — restore-to-snapshot is the
correct suite semantics (it preserves *any* baseline, including a real one); the baseline
itself is the operator's to keep clean, which is why the interrupted-run residue in §3.3.4
was reset by hand.

### 4.7 Inactive-course semantics, and the P4/P5 boundary

- **`isActive=false` removes the entire public surface**: no catalog card, detail page 404,
  and 404 on its files **even for an enrolled user**. Publishing is the switch; enrollment
  grants access to what is *published*. The suite asserts the enrolled-but-unpublished case
  explicitly.
- **Checkout is Phase 5.** The detail page's `BuyCta` has three states: enrolled →
  "Go to your downloads"; anonymous → "Sign in to buy this course" (with `next=`); signed-in
  non-owner → a **disabled** "Buy this course" button with the note "Online checkout opens
  with the payments update — access can be granted manually in the meantime." The `Order`
  and `Enrollment` tables already exist from the Phase 4 migration, so Phase 5 wires
  payments without a schema change.
- **Money stays integer** minor units; the admin-facing price is a zod-validated *decimal
  string* converted once in the service layer (`parseMoneyAmount`), never a float, and
  `BigInt` size fields are serialized as strings at the JSON boundary (documented inline at
  both boundaries).

### 4.8 Smaller decisions worth recording

- **`Course` has no `excerpt` column** (unlike `Post`): the catalog card renders the
  description directly, so a second summary field would be duplicated content with no
  consumer.
- **Public data exposure:** course pages expose only the title, description, price and
  "what's included" list — courses have no author surface, so no user data is exposed at
  all; no internal ids appear in any URL (routes are `/courses/<slug>`), and
  `viewmodels.ts` is the single chokepoint that shapes a Prisma row into a public view
  model.
- **`Enrollment` is `@@unique([userId, courseId])` with `orderId?`** — an enrollment may
  exist without an order (manual grant, free course, or a refunded order later), and
  re-enrolling cannot create a duplicate. Its user FK is `RESTRICT`: a user with
  enrollments is not silently deletable.
- **System colors only via tokens**; no component hardcodes a color — the two runtime
  themes from Phase 2 cover the new pages unmodified.

---

## 5. Verification tooling (kept, not dead code)

| Script | Purpose |
| --- | --- |
| `scripts/smoke-courses.ts` | unit-level: zod contracts (incl. the traversal lookahead), key building, policy classification, validation chain rejections, money/format helpers — 95 checks against a `mkdtemp` storage root, no DB |
| `scripts/verify-courses-http.py` | HTTP-level against a running build: three personas registered through the real `/register` form (one promoted to ADMIN in SQLite, one granted `Enrollment` rows), then the catalog, the 11-check upload gate ladder, the per-user rate limits, the 11-check egress ladder, and both student surfaces — 34 checks |
| `scripts/seed-courses.ts` | idempotent seed: 3 courses (1 inactive), 4 archives, 3 covers, admin enrolled in all three |
| `scripts/cleanup-verify-users.ts` | extended this phase: now also deletes the probe users' `DownloadEvent` and `Enrollment` rows (both FKs are `RESTRICT`, so the user delete is rejected unless they go first) |
| `scripts/cleanup-orphan-uploads.ts` | sweeps `tmp/` by filesystem mtime (docs/07); run by hand, `--hours=` cutoff |

Notes for reuse in Phase 5: the courses suite's three-persona pattern (register through the
real form → mutate role/enrollment in SQLite → exercise the real gates) is the template for
any paid-surface testing, and the multipart helper plus the raw-socket 413 check
(`http.client`, because `urllib` recomputes `Content-Length` and would tell the truth about
the wire) carry over unchanged.

---

## 6. Open items carried forward

1. **The course CRUD actions are not reachable over HTTP yet.** `addCourseFile`,
   `createCourse`, `updateCourse`, `toggleCourseActive`, `deleteCourse`,
   `deleteCourseFile` are written, zod-validated and service-layer-authenticated, but no
   admin page exists to invoke them — **Phase 6** (admin dashboard) is their first caller.
   Phase 4's HTTP coverage is therefore the endpoints and the public/dashboard catalog
   pages; the actions are covered by the 95-check unit suite (zod contracts, service-level
   permission floors, key/promotion logic) but not yet by end-to-end form posts. This is a
   scoping boundary, not a gap in the shipped surface.
2. **In-memory rate limiters are per-process** (uploads 10/10 min, downloads 20/min) — same
   caveat as Phases 2–3: fine for dev and single-instance, a shared store (Redis) for a
   load-balanced production.
3. **Egress is chunked with no `Content-Length`** (§3.2/§4.5) — a framework property. If a
   progress-bar UX ever needs the count, it must come from `CourseFile.sizeBytes` (already
   on the library card), not from a header.
4. **`DownloadEvent.ip` trusts `x-forwarded-for`** when present — attacker-controllable
   unless a trusted proxy strips it first. It feeds an audit trail only (and a forged header
   can at worst poison its own audit rows, since the counter increment is driven by the
   authenticated user, not the header).
5. **Checksums are recorded at promotion** (`CourseFile.checksum`) but the egress route does
   not verify them on read — LocalStorage integrity is sidecar-based and S3 does its own;
   a read-time verify is worth adding only if the audit trail ever demands it.
6. Phase 5 will need: the pluggable payment provider interface + mock provider, order
   creation/enrollment granting in one transaction, webhook-style provider callbacks behind
   the same origin/auth discipline, and the admin-side enrollment tools — on top of the
   `Order`/`Enrollment` tables already shipped.

---

## 7. Phase 4 exit status

- Storage abstraction (local + lazily-imported S3), upload pipeline, egress pipeline, course
  engine and public/library surfaces are **done and verified end-to-end against a production
  build**: 34/34 HTTP checks, 95/95 unit checks, all build gates clean.
- Every defect found by verification was fixed in the app (§3.1–3.2), and the harness
  artifacts were fixed in the harness (§3.3).
- Dev DB holds the seeded admin, the seeded courses/files/enrollments and nothing else; no
  probe users, no sessions, no download events, all counters 0; the storage tree holds
  exactly the seeded covers and archives and no `tmp/` orphans.
- No background servers are left running.
- Environment caveat reported for the record: `C:` at 100% full all phase; all temp
  directories were redirected to `D:\tmp` and no work was blocked by it.

**Ready for Phase 5 on the owner's explicit "start phase 5" command.**
