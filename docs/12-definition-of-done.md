# 12 — Definition of Done

The project is "done" when **every** line below is true. Sign-off runs top to bottom;
a failing item blocks release, no exceptions for "it mostly works".

## Discipline gates (process)

- [ ] No phase report was filed without a matching, meaningfully-named Prisma migration.
- [ ] Every mutating action/route handler validates with Zod and checks session + role inside
      the service layer — verified by grep, not by memory.
- [ ] `grep -E "#[0-9a-fA-F]{3,8}\b|rgba?\(" src` (outside `src/app/globals.css`) returns nothing.
- [x] ESLint + `tsc --noEmit` pass with zero warnings on `strict` settings.
- [ ] No `any` without an inline justification comment; no dead exports; no TODOs without an issue link.
- [ ] All cross-module imports go through `modules/*/index.ts` (lint rule active).
- [ ] `README.md` walks a new dev from `git clone` to working app in **under 15 minutes**
      (SQLite dev DB, seed data, first-admin script, mock payments, local storage).

## Architecture

- [ ] `src/app` pages are thin (≈10–30 lines): URL parsing + one query/action + components.
- [ ] Zero Prisma imports outside `modules/*/server` (grep-verifiable).
- [ ] `core` imports nothing from `modules` (grep-verifiable).
- [x] A new theme can be added by editing only `globals.css` (verified by adding a test theme
      during the Phase 7 pass).
- [ ] Local file storage can be swapped for S3 by changing env vars only (`STORAGE_DRIVER=s3`
      + S3_* keys) — the code path difference is confined to `modules/storage`.
- [ ] A new payment gateway can be added by implementing `PaymentProvider` + registering it —
      no changes to order/enrollment logic.

## Feature completeness (each must be demoable end to end)

**Auth & users**
- [ ] Guest registers, logs in, logs out; session persists 30 days and survives a server restart.
- [x] Login failure gives identical messages; 5 failures lock the account for 15 min.
- [ ] Admin deactivates a user → their sessions die instantly; they cannot log in.
- [ ] Roles enforced: an `EDITOR_ADMIN` cannot reach user management; a `USER` cannot reach
      admin content pages; direct URL navigation is rejected at the service layer.

**Content (analysis / blog / trades)**
- [ ] Admin creates a section in each module, publishes a post into it, sees author's
      first + last name and publish date rendered on the public page.
- [ ] View counter increments once per session per post (repeat refresh does not inflate it).
- [ ] Any logged-in user comments; nested replies work exactly 1 level deep; reply-to-a-reply
      is rejected with a clear message.
- [ ] Admin deletes a user's comment; author can delete their own (only while it has no replies).
- [ ] Guests read everything without login; commenting requires login (login prompt shown).

**Courses**
- [ ] Admin uploads a ZIP (real `PK` magic bytes) — rejected if it's a renamed `.exe`, if it
      exceeds the cap, or if mime is unexpected.
- [ ] User without login clicks Buy → redirected to login with `next` preserved.
- [ ] Enrolled user sees the course in My Courses and downloads the ZIP; the download is
      recorded (who, when, which file) and both counts increment.
- [ ] Non-enrolled user hitting a course-file URL gets 403.

**Payments**
- [ ] Checkout → mock provider → return → course unlocked, order `PAID`, revenue KPI updated.
- [ ] A simulated webhook arriving twice for the same order produces one enrollment, no errors.
- [ ] Admin filters orders by user/course/status/date-range, marks a paid order refunded,
      sees net revenue reflect it.
- [ ] Mock provider endpoints return 404 when `PAYMENTS_PROVIDER != mock`.

**Admin dashboard & analytics**
- [ ] KPIs are live, not hardcoded: revenue today/week/month/all-time; sales per course; sales
      per user; views per analysis/blog/trade post; downloads per course file; active users;
      new signups this week/month.
- [ ] Admin creates a new `EDITOR_ADMIN` and a new `ADMIN`; privilege self-lockout is impossible.
- [ ] Every privileged mutation (role change, refund, deactivation, admin creation, comment
      deletion) produces an `AuditLog` row.

**User dashboard & polish**
- [x] My Courses / My Orders / My Comments / Profile all render with real data and proper
      empty states (no console errors on fresh accounts).
- [ ] Loading skeletons, error boundaries, and toasts are present on every async surface.
- [ ] Light/dark themes toggle at runtime, persist across reload, match OS preference by default,
      and show no flashes of wrong theme on first paint.
- [ ] Responsive at 360 px, 768 px, 1280 px, and ultrawide; all tables scroll horizontally on mobile.
- [ ] Keyboard-only walkthrough reaches every nav item, form control, and dialog action.
- [x] Lighthouse (public pages, desktop): Performance ≥ 90, Accessibility ≥ 95, SEO ≥ 95, Best
      Practices ≥ 95 — scores recorded in the final report.

## Handover

- [ ] `.env.example` documents every variable with the exact table from `09-environment-variables.md`.
- [x] `README.md` covers: install, dev DB, seed, admin bootstrap, prod Postgres + migrations
      (`prisma migrate deploy`), switching storage to S3, adding a payment provider, running
      cleanup scripts, and known v1 limitations (the list from `11-nonfunctional-requirements.md`).
- [ ] Every documented deviation from the brief (content engine, module additions, v1 cutoffs)
      appears in the final report so the product owner can veto any of them.
