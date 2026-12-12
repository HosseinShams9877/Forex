# Phase 6 Report — Administration, User Management and Analytics

**Scope delivered:** the role-aware administration workspace, user and administrator
management, editorial workflows for all three content types, comment moderation, course
and ZIP management, and live operational metrics. The Phase 5 orders, refunds and manual
enrollment screens now sit inside the administration workspace.

---

## 1. Quality gates

| Gate | Command or check | Result |
| --- | --- | --- |
| TypeScript | `npm run typecheck` | Pass |
| ESLint | `npm run lint` | Pass |
| Production build | `npm run build` | Pass |
| Administration browser suite | `node scripts/verify-admin-browser.mjs http://127.0.0.1:3199 prisma/phase6-verify.db` | 25/25 in Chromium against `next start` |
| Payment HTTP regression | `scripts/verify-payments-http.py` | 31/31 |
| Auth and content HTTP regression | `scripts/verify-auth-http.py`, `scripts/verify-content-http.py` | Both pass |
| Auth, content and course smoke suites | `npm run smoke:auth`, `npm run smoke:content`, `npm run smoke:courses` | All pass |
| Migration and schema comparison | `prisma migrate deploy`, `prisma migrate status`, `prisma migrate diff --exit-code` | Local SQLite is current and matches the schema |

The browser suite exercised the actual forms. It created both privileged roles, checked real
HTTP 403 responses, attempted administrator self-lockout, and verified session revocation,
deactivation and reactivation. It published content in all three categories, moderated a
thread, uploaded and purchased a real ZIP, checked the downloaded bytes, verified live
metrics, recorded a refund, and checked table overflow at 360 px.

To rerun it, start the production build against a disposable, migrated copy named
`prisma/phase6-verify.db`. Set `APP_URL` to the test origin and `STORAGE_LOCAL_DIR` to a separate
test directory. With a local installation of `playwright-core`, set `PHASE6_PLAYWRIGHT` to its
absolute module directory and `PHASE6_BROWSER` to Chrome or Edge. The browser and HTTP
regressions isolated test records from the working database. The browser test writes its
upload artifacts only to the temporary storage directory.

---

## 2. Administration surfaces

| Route | Role | Behavior |
| --- | --- | --- |
| `/admin` | Editor and administrator | Editors see published-content views. Administrators also see UTC net revenue, sales by course and buyer, active users, signups and per-file downloads. |
| `/admin/users`, `/admin/users/[id]` | Administrator | Search and role filters, purchase totals by currency, recent orders and comments, role updates, deactivation and reactivation. |
| `/admin/admins` | Administrator | List privileged accounts and create an editor or administrator. Existing accounts are promoted from user details. |
| `/admin/content/[type]` and its new/edit routes | Editor and administrator | Filter posts, compose and edit Markdown, publish or unpublish, and delete drafts. |
| `/admin/content/sections` | Editor and administrator | Create and edit sections by content type. Delete empty sections. |
| `/admin/comments` | Editor and administrator | Search comments, find the corresponding post, and remove an individual comment or its thread. |
| `/admin/courses` and its new/edit routes | Administrator | Create and edit courses, manage inclusion items and visibility, and upload ZIP attachments with progress and delete them. |
| `/admin/orders` | Administrator | Reuses Phase 5 filtering, refunds and manual enrollment with the shared admin navigation. |

---

## 3. Implementation decisions and fixes

1. **Authorization and audit.** Proxy checks the current session and role before rendering
   admin routes. Domain queries and services enforce their permissions independently.
   Account changes verify the actor's live session inside a serializable transaction and
   commit the change, target session revocation and audit entry together. Administrators
   cannot modify their own role or activation status. Deactivated accounts need reactivation
   before they can sign in. Activity includes sign-in and subsequent session use.
2. **Editorial moderation.** A moderator deletes a comment and its replies in one
   transaction with the audit entry. Regular authors can delete their own comments when
   they have no replies. Cover fields accept paths to files already stored by the platform.
3. **Course forms.** Creating a course uses Prisma's nested create input for inclusion
   items. Updating it can replace the full list, including with an empty list. Files go
   through the existing validation and temporary upload endpoint before attachment.
4. **Browser checkout regression.** Chromium hit the mock form's origin guard while
   submitting the Phase 5 page. The checkout document now uses `strict-origin` so the
   browser can send the origin without including the checkout reference in the referrer.
   The configured-origin check stays enforced. The Phase 6 browser suite includes a real
   click through approval and download.
5. **Live metrics.** Revenue is calculated by UTC period and currency from paid and refunded
   timestamps. Sales lists use currently paid orders, and per-file download and published
   post view lists use persisted counts. The overview shows leading results, with complete
   per-account, per-course and per-post data in the corresponding management screens.

Migration `20261211180000_admin_analytics_indexes` adds five indexes covering activity,
published-post views, file downloads, payments and refunds. The PostgreSQL schema mirrors
the index definitions. Deployment verification in this phase used SQLite.

---

## 4. Exit status

Phase 6 completes the administration milestone. Six of seven phases are delivered.
Phase 7 covers the remaining student dashboard pages, broader accessibility and responsive
verification, release and deployment checks, onboarding, and final handover.

See the [roadmap](./README.md#roadmap-status) and [release checklist](./12-definition-of-done.md).
