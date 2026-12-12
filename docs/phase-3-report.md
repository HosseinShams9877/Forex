# Phase 3 Report — Content Engine (Sections, Posts, Comments, Views)

**Scope delivered:** the content module (`src/modules/content`) and the entire public
content surface — three pillars (`/analysis`, `/trades`, `/blog`), each with a listing
page, a section page, and a post page; a hardened markdown renderer; a one-level comment
thread with server-action create/delete; a deduped view counter behind an origin-guarded
route handler; the editor action set (post CRUD, publish/unpublish, section CRUD) wired to
zod-validated server actions; the content migration; and the seed content. All quality
gates green, 35 unit checks and 38 HTTP checks pass, and every shipped defect found by
attacking the real build has been fixed.

---

## 1. Quality gates (all green, run in this order after the final edit)

| Gate | Command | Result |
| --- | --- | --- |
| Types | `npm run typecheck` | clean |
| Lint (incl. module-boundary rules) | `npm run lint` | clean |
| Build | `npm run build` | clean — 18 routes; every content page is ◐ (partial prerender), `/api/views` is ƒ, `/not-found` is ◐ |
| Unit smoke | `npm run smoke:content` | 35/35 checks pass |
| Auth smoke (regression) | `npm run smoke:auth` | 15/15 checks pass |
| HTTP suite | `python -I scripts/verify-content-http.py` | 38/38 checks pass (against `next start` on a fresh build) |
| DB state | read-only `sqlite3` inspection | seeded content intact (7 sections, 4 posts incl. 1 draft, 2 comments); the only user is `admin@example.com`, 0 sessions |

Note on the build: one `npm run build` invocation crashed with
`MarkCompactCollector: young object promotion failed … JavaScript heap out of memory`
inside a static-generation **worker** while the machine had ~2.4 GB free. TypeScript had
already passed ("Finished TypeScript in 3.0s") and the rerun was clean, so this was
worker-heap flakiness under memory pressure, not a code defect — recorded here because a
crash in `next build` that says "Failed to type check" at the bottom is easy to
misdiagnose. The app source was unchanged between the two runs.

---

## 2. Architecture as built

```
src/
  app/                            routes only — zero business logic
    (site)/analysis|trades|blog/  page.tsx per level (listing / [sectionSlug] / [postSlug])
    (site)/not-found/page.tsx     a REAL route that exists only for the Proxy rewrite (§4.2)
    api/views/route.ts            origin guard + zod, then one call into the module
  proxy.ts                        cheap route guard: slug validation + protected-prefix check
  modules/content/
    components/                   markdown-renderer, post-card, post-list, section-chips,
                                  comment-section, comment-item, comment-form, reply-form,
                                  delete-comment-button, view-beacon, pages (page-level shells)
    lib/                          schemas (zod), type-route-map, viewmodels
    server/                       actions (zod + session) · services (auth + writes)
                                  queries (all Prisma reads) · views (dedupe) · audit
    types/                        domain + skin
    index.ts                      the ONLY public surface; app and other modules import from here
```

Conventions held, and now **enforced by lint**, not just by review:

- `eslint.config.mjs` adds two `no-restricted-imports` rules:
  - `src/**` may not import `@/modules/*/*` (and 3–4 levels deep) — cross-module access
    must go through the module's public barrel `@/modules/<name>`;
  - `src/core/**` may not import `@/modules/*` at all — the dependency direction is
    `modules → core`, full stop.
- All Prisma queries live in `src/modules/content/server/queries.ts` (reads) and
  `services.ts` (writes); no `prisma` reference exists in `/app`.
- Every server action parses with zod **first** (`src/modules/content/server/actions.ts`),
  then resolves the session; every mutating **service** re-checks auth inside itself
  (`assertCanEditContent` / `assertCanManageSections` / `assertCanComment`), so a second
  caller (a route handler, a future admin tool) cannot bypass the permission check.
- The one route handler (`/api/views`) validates with zod and guards the origin, then
  delegates; all policy lives in the module.

Migration: `20261109060304_content_engine_sections_posts_comments` (created via
`prisma migrate dev`, name describes exactly what it adds). Seed content lives in
`scripts/seed-content.ts` (`npm run seed:content`): 7 sections across the three types,
4 posts (1 draft, deliberately, so the draft-only code paths have data), and a 2-comment
thread.

---

## 3. Shipped bugs found and fixed during verification

Code was written first, then attacked with real HTTP traffic — same discipline as Phase 2.
Four genuine defects surfaced:

### 3.1 Unknown content URLs returned 200 (PPR soft-404)

The most serious one. Under Partial Pretching/PPR a content page starts streaming its
static shell at **status 200** before the page's data reads run, so a `notFound()` thrown
by the page can no longer change the status — Next only injects
`<meta name="robots" content="noindex">`. Next documents exactly this in
`node_modules/next/dist/docs/` → `01-app/03-api-reference/03-file-conventions/loading.md`
("### Status codes") and `not-found.md`, with the recipe: validate **before** the shell
streams, e.g. in Proxy, and rewrite to a not-found route.

Fixed in `src/proxy.ts` + a new real route `src/app/(site)/not-found/page.tsx`:
`contentUrlLooksValid()` runs three single-row indexed lookups (`sectionExistsForType`,
`publishedPostExists`, plus a `?page=` shape check on listing pages) and an invalid URL is
rewritten to `/not-found`, which carries an honest 404 because it has no dynamic data of
its own. The pages still call `notFound()` themselves — Proxy is the fast path, not the
only guard — and a DB hiccup in Proxy **fails open** so a database problem cannot take the
whole site down. Verified: `/analysis/nope`, `/analysis/nope/some-post`, a post under the
wrong section, and a garbage `?page=` all return real 404s.

### 3.2 Comment deletion was JavaScript-only (React 19 action serialization)

**The finding, established empirically:** React only serializes the server-action reference
into the hidden `$ACTION_REF_N` / `$ACTION_N:0` / `$ACTION_N:1` / `$ACTION_KEY` envelope
when the form's `action` IS the (wrapped) action returned by
`useActionState(serverAction, …)`. If you hand the form a **wrapper closure**
(`async function action(formData) { … }`), React emits
`action="javascript:throw new Error('React form unexpectedly submitted.')"` and **no
envelope** — the form then works only with JavaScript.

`delete-comment-button.tsx` had exactly that flaw. Fixed by posting `formAction` directly
(`<form action={formAction}>`); the post-submit `router.refresh()` moved into the
`useEffect` that already watched the action state, so nothing was lost. With JS off, the
delete button is now a plain form post.

Correction for the record: the earlier "ReplyForm progressive-enhancement gap" hypothesis
was **wrong** — `comment-form.tsx` always posted `formAction` directly, so both top-level
comments and replies worked without JS from day one. The gap was only the delete button.

### 3.3 Zod vs `FormData` null trap

`formData.get("missing")` returns `null`, but zod's `.optional()` / `.default()` react to
`undefined` only — an omitted HTML form field (a top-level comment has no `parentId`; an
editor form may hide `coverImage`) failed validation with "expected string, received null".
Fixed with an `optional()` normalizer in `actions.ts` that turns `null` into `undefined`
**only for fields that are allowed to be absent**; required fields deliberately keep the
null so a missing `title` still fails.

### 3.4 /api/views could be driven by any origin

The first cut of the beacon endpoint had no origin check: any third-party page could POST
to it. Fixed with `isSameOriginPost()` in `src/core/lib/origin-check.ts` (browsers always
send `Origin` on a cross-origin fetch, so a mismatch is conclusive) → 403, verified from a
forged `Origin: https://evil.example`.

### 3.5 Harness defects (not app bugs — but they produced false red, and matter for reuse)

1. **Form POSTs without the session cookie.** `post_form()` in the verification script
   never attached `fx_session`, so every authenticated action reported
   `{"ok":false,"error":"Sign in to join the discussion."}` on a server that was behaving
   correctly — a browser attaches the cookie to an MPA form post automatically, urllib
   does not. Fixed by threading a `cookie` parameter through `post_form`/`submit_comment`/
   the delete POST. This is the single bug that made the whole comment surface look broken.
2. **Constant comment lookup bodies.** The suite looked its own comment up in the DB by
   body text; with a fixed body, a previous run's comment (still in the DB) matched and the
   suite tried to delete **another run's user's** comment — which the action correctly
   refuses. Fixed with per-run unique bodies (`RUN_ID`).
3. **Non-idempotent view budgets.** The view dedupe fallback is `max: 1` per post per IP
   per 12h, so only the first suite run in a window could ever see `counted: true`; every
   later run looked red while the app was fine (the `counted: false` responses were
   themselves the proof dedupe works). Fixed by cycling over all published posts for a
   post with an unspent budget, and reporting an explicit SKIPPED — never a failure — when
   every budget is exhausted.
4. **Two parser gaps in the probe:** forms must be collected including `<textarea>` text
   content (otherwise `with_field("body")` finds nothing), and `forms[0]` on a page where
   the user already has comments is the **delete** form, not the comment form — a probe
   that posted there silently deleted a comment instead of replying.

Also worth recording for any future MPA probing: **the `$ACTION_REF_N` index grows with the
number of action forms on the page.** On a signed-in post page with one own comment, the
delete form is `$ACTION_REF_2` and the comment form is `$ACTION_REF_3` (the register page
is `$ACTION_REF_1`). Each form's envelope is page-state-specific; a stale envelope
dispatches the wrong action.

---

## 4. Design decisions

### 4.1 Content model and URL structure

- Three content types (`ANALYSIS` / `TRADE` / `BLOG`) map 1:1 to URL segments
  (`/analysis` `/trades` `/blog`) via `src/modules/content/lib/type-route-map.ts`. The map
  is the single source of truth and is round-trip tested (`segmentForType` ↔
  `typeForSegment`, every advertised segment covered) so a pillar can never drift from its
  route. **Post slugs are uniquified per content type**, not per section, because the type
  is the URL root.
- **Section slugs are immutable** (`updateSection` deliberately does not accept `slug`):
  renaming a section would break every published `/section/post` URL under it. A section
  with posts cannot be deleted either ("Move or delete the posts in this section first") —
  a section with content is structural.
- **Post type and section cannot be changed after creation** (an update that tries is
  rejected with a user-facing message) — moving a post would change its URL.
- **Optimistic-concurrency guard on post edits:** `updatePost` requires `expectedUpdatedAt`
  and rejects a stale edit with "This post was edited by someone else. Reload and apply
  your changes again." — a real correctness guard against clobbering, not a nicety.
- **`publishedAt` is stamped once**, at first publish; unpublish→republish keeps the
  original date so a post does not jump to the top of "latest" on re-review.
- **Post delete semantics:** a draft can always be deleted; a published post may be deleted
  only when it has **no comments** — once readers have discussed it, the discussion is part
  of the record and the owner must unpublish instead (unpublishing hides it from public URLs
  without erasing anything). The HTTP suite covers all three branches.

### 4.2 404 handling — see §3.1

`/not-found` is a real, greppable route that exists **only** so Proxy can rewrite unknown
content URLs somewhere which renders the app's 404 UI *and* carries a 404 status. Rewriting
to an arbitrary non-existent path would work too; the explicit route documents the intent.

### 4.3 Markdown hardening (the security-critical surface)

Pipeline in `src/modules/content/components/markdown-renderer.tsx`, in order:
remark-gfm → a hand-written `restrictMedia` rehype plugin → `rehype-sanitize` with a schema
derived from GitHub's `defaultSchema`. **There is no `rehype-raw` anywhere in the pipeline**
— that omission is the actual reason raw HTML never executes: react-markdown leaves raw
markup as text, and the sanitizer would drop it anyway.

Verified behavior (unit smoke, then re-verified in the real rendered HTML):

- raw `<script>` in a markdown body **never survives** — zero `<script>` elements outside
  JSON-LD, the framework, and the RSC flight payload;
- **no `<iframe>` anywhere** — iframe markup is dropped entirely;
- **raw HTML is dropped, its text kept** (an `<a onclick=…>` becomes its text, `onclick`
  with it) — information survives, markup does not;
- `javascript:` links are neutralized;
- **images may only come from our own storage route** (`/api/files/…`): `protocols.src` is
  emptied so absolute http(s) image URLs fail the sanitize check, and `restrictMedia`
  rewrites a foreign image to its **alt text** (or removes it) so the information degrades
  gracefully instead of hotlinking;
- external http(s) **links** get `target=_blank` + `rel=noopener noreferrer`;
- an `h1` in the body is demoted to `h2` — the post title is the page's single `<h1>`;
- GFM tables, task lists, strikethrough survive.

Comment bodies are plain text — stored raw, HTML-escaped by React at render
(`whitespace-pre-line`) — and never go near the markdown renderer or
`dangerouslySetInnerHTML`.

**Framework inline-script inventory (observation, not a defect):** a hardened content page
still ships Next's framework scripts, the RSC flight payload, the JSON-LD block, and the
theme bootstrap inline script from Phase 2 (the pre-hydration theme applicator). The suite
asserts *no script beyond that set* — so anything new added to a content page that needs an
inline script is a deliberate decision that must be added to the allowlist or it will fail
verification.

### 4.4 Comments

- **One level of replies only.** `createComment` enforces it structurally: a reply must
  target a **top-level** comment of **that same post** (`parent.postId !== postId` →
  "could not be found"; `parent.parentId !== null` → "Replies are only one level deep").
  Verified both ways: a reply to a top-level comment is accepted, a reply to a reply is
  rejected. Rationale: deep threads on a trading site become unreadable and unmoderatable;
  one level keeps the "answer the author" shape.
- **Permission model:** any signed-in user may comment (`comment.write` is a user
  privilege); content authoring/editing/section management requires `content.publish`
  (editor). Deletion: the author of a comment, **or** anyone with `content.moderate` —
  and the moderation path is recorded in the audit log with `moderated: true` so a
  moderator deleting someone else's words is visible.
- **Rate limit** is per **user** (10 comments/minute), applied before the write so a flood
  never reaches Prisma; comment *creation* is not audited (volume), deletion is.
- **Progressive enhancement:** the comment form and the delete button both post
  `formAction` directly (§3.2), so the entire comment surface works without JavaScript.
  Anonymous visitors see a sign-in prompt, never the form.

### 4.5 View counting

Denormalized `Post.views` (docs/02: a fact table is not worth it for a vanity metric), so
dedupe must be stateful:

- primary dedupe: a **signed** `fx_view` cookie (`<ids>|<hmac>`) listing the post ids this
  client already counted — signed, not encrypted, because **integrity** is what matters;
  the only payoff for forging one is *skipping* an increment, i.e. deflating a number;
- fallback for cookieless clients (and forged signatures): an in-memory fixed window,
  `max: 1` per **post per client IP** per **12h**;
- drafts and unknown ids return `counted: false` — a guessed id must never produce an
  increment;
- the endpoint is always 200 (the beacon shows nothing either way); `counted` tells the
  client whether the number changed;
- `x-forwarded-for` is attacker-controlled unless a trusted proxy strips it first — a
  forged header can only reset a rate bucket (deflate a vanity metric), never read another
  user's data. Noted as acceptable for a vanity metric, and re-verified by the suite: a
  **forged cookie does not inflate the count**.

Note the cookie value is URL-encoded on the wire (`|` arrives as `%7C`) — anything that
reads or replays the header must `unquote` first; the suite keeps both forms for exactly
this reason.

### 4.6 Video, decisions deferred to Phase 4

`videoUrl` renders as a **link, never an embed** — Phase 3 has no upload pipeline and no
media review, so an `<iframe>`-based embed would reintroduce exactly the attack surface
§4.3 removes. The link becomes a real embed in Phase 4, when uploads exist and can be
reviewed alongside the post. The `coverImage` / storage-image path is already restricted to
relative `/api/files/…` keys, so Phase 4's storage abstraction slots in without touching the
renderer.

### 4.7 Public data exposure

Public pages expose the author's **first + last name and the publish date** only — no
emails, no internal ids in any URL (routes are `/<pillar>/<sectionSlug>/<postSlug>`), and
`viewmodels.ts` is the only place that shapes a Prisma row into a public view model, so the
rule has one chokepoint instead of a convention. Post ids appear only in the
`/api/views` beacon body (an internal id over a same-origin POST — acceptable, and the
draft/unknown-id check means it is not an oracle).

---

## 5. Verification tooling (kept, not dead code)

| Script | Purpose |
| --- | --- |
| `scripts/smoke-content.ts` | unit-level: zod contracts, list-query parsing, type↔segment round-trip, markdown hardening output (35 checks) |
| `scripts/verify-content-http.py` | HTTP-level against a running build: listings, real 404s, rendered HTML assertions, the full comment surface via MPA form posts, `/api/views` negative + positive paths (38 checks) |
| `scripts/seed-content.ts` | seed content for the three pillars (7 sections, 4 posts, 1 draft, 2 comments) |
| `scripts/cleanup-verify-users.ts` | removes throwaway users/sessions created by the suites — prefix/regex-scoped to `@example.com` probe addresses (`verify+…`, `smoke+…`, `debug…+…`, `de.bug`), never a dev admin; deletes the dependent Comment/AuditLog/Post rows first because those FKs do not cascade |

The HTTP suite remains the only way to exercise server actions over plain HTTP (the flight
protocol rejects handcrafted clients), and it is now **repeatable** — unique comment bodies
per run and a cycling view-budget pick (§3.5). Reuse it in later phases; do not write a new
MPA form parser from scratch.

---

## 6. Open items carried forward

1. **The in-memory rate limiters are per-process** (comment flooding, view dedupe fallback).
   Fine for dev and single-instance; a load-balanced production needs a shared store
   (Redis). Same caveat as Phase 2.
2. **CSRF relies on Next's origin verification + same-site cookies** for server actions;
   `/api/views` has its own explicit origin guard. Revisit if any action is ever exposed to
   third-party origins.
3. **The view counter's per-IP fallback trusts `x-forwarded-for`** when present. Behind a
   real proxy that header must be stripped by the proxy; keep the "deflate-only" risk
   assessment in §4.5 if the metric ever becomes load-bearing (billing, rankings).
4. **`next build` worker OOM flakiness** (§1) — observed once under low host memory; if it
   recurs, raise the worker heap rather than "fixing" phantom type errors.
5. **A `$ACTION_REF_N` envelope is page-state-specific** (§3.5). Any future test that posts
   a captured form from a different page state will dispatch the wrong action — always
   re-parse the envelopes from a fresh GET.
6. Phase 4 will need: the upload/storage abstraction (S3-swappable, local dev FS), the file
   serving route behind `/api/files/`, downloads, and the course module — with its own
   meaningfully-named migration, following the `/server` + zod + service-layer-auth
   conventions established here.

---

## 7. Phase 3 exit status

- Content engine (sections, posts, comments, views) is **done and verified end-to-end
  against a production build**: 38/38 HTTP checks, 35/35 unit checks, all three build gates
  clean.
- Every defect found by verification was fixed in the app (§3.1–3.4); the remaining
  verification reds were harness artifacts, now fixed in the harness (§3.5).
- Dev DB holds the seeded admin and the seeded content only; no probe users, no sessions.
- No background dev servers are left running.

**Ready for Phase 4 on the owner's explicit "start phase 4" command.**
