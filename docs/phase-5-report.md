# Phase 5 Report — Checkout, Mock Payments, Orders and Enrollment

**Scope delivered:** course checkout, a sandbox payment provider, browser returns and signed
webhooks, order history and retries, and an administrator order screen with refund recording,
manual enrollment, filters and live net revenue. The local SQLite database is on the Phase 5
migration. The project has delivered five of its seven planned phases.

---

## 1. Quality gates

| Gate | Command or check | Result |
| --- | --- | --- |
| Types | `npm run typecheck` | Pass |
| Lint | `npm run lint` | Pass |
| Production build | `npm run build` | Pass, including all three payment API routes and both order pages |
| Payment HTTP suite | `python -I scripts/verify-payments-http.py http://127.0.0.1:3199 prisma/phase5-verify.db` | 31/31 against `next start` |
| Mock disabled | Start the build with a different `PAYMENTS_PROVIDER` and `PAYMENTS_SANDBOX=false` | Checkout GET, checkout POST and mock webhook each returned 404 |
| Auth HTTP regression | `python -I scripts/verify-auth-http.py` | Pass |
| Smoke regression | `npm run smoke:auth`, `npm run smoke:content`, `npm run smoke:courses` | All pass |
| Schema and migration | `npm run db:schemas`, `npm run db:generate`, `prisma migrate deploy`, `prisma migrate status` | SQLite migration applied to the verification copy and local `dev.db`. Migration status is current. |

The HTTP tests used a disposable copy of the seeded SQLite database. Test users, sessions,
payments, downloads and refund records were confined to that copy. A second checkout request
and a second webhook delivery were sent concurrently to check that one order, one paid audit
entry, one enrollment and one purchase increment result. The suite also checked declining,
retrying the same order, an amount mismatch, stale callbacks, refund replay and ZIP access
before and after enrollment.

---

## 2. Architecture as built

| Surface | Responsibility |
| --- | --- |
| `/courses/[courseSlug]` | Send guests through sign-in, start or resume checkout for buyers, and link enrolled students to downloads |
| `/api/payments/mock/checkout` | Display the sandbox screen and issue a signed approve/decline result for the order owner |
| `/api/payments/return` | Verify the signed result and its ownership, apply it and send the buyer to My Courses or My Orders |
| `/api/payments/webhook/[provider]` | Verify the provider's callback and apply the same order transition as the return route |
| `/dashboard/orders` | Show the signed-in student's orders, payment status and continuation or retry controls |
| `/admin/orders` | Filter orders, display revenue, record an issued refund and grant course access manually |

The payment module owns the provider contract, registry, order state machine, authorization,
database queries and services. The registry currently ships with the mock provider. The gateway
reference and signed result use different HMAC purposes. The sandbox requires
`PAYMENTS_PROVIDER=mock` and `PAYMENTS_SANDBOX=true`. The mock form requires an `Origin`
matching `APP_URL`, so a local run on a different port should set `APP_URL` to that origin.

The `20261211163000_payment_attempts_and_checkout_identity` SQLite migration adds a nullable
unique checkout key per buyer and course, an attempt counter and a unique provider/reference
pair. Existing orders are kept. The PostgreSQL schema was regenerated with the same model
changes. Deployment and end-to-end verification used SQLite.

---

## 3. Order behavior and decisions

1. **Checkout and retry.** The service snapshots course price and currency on the order.
   Parallel checkout requests share the same buyer/course key. Retrying a failed payment
   increments the attempt and stores a fresh reference on the original order. Order numbers
   use the UTC year and a random suffix to avoid a cross-instance sequence.
2. **Payment confirmation.** A conditional update claims only the current pending attempt.
   A successful response must match the stored amount and currency. The paid status,
   enrollment, purchase count and audit entry commit together. Delivery retries acknowledge
   the current state, including refunded orders. An old reference ceases to identify the order
   after a retry.
3. **Refunds.** Administrators record refunds already issued. The action keeps the enrollment,
   reduces the paid purchase count and audits the admin and reason. Net revenue groups by
   currency and uses UTC periods, counting sales by payment time and subtracting refunds by
   refund time. Issuing money through a live gateway requires a live provider integration.
4. **Manual enrollment.** An administrator uses a student email and course slug. Repeating
   the grant preserves a single enrollment and a single grant audit entry. Counting revenue
   requires a paid order.
5. **Course history.** A course with order history can be archived. Its order relationships
   prevent hard deletion, including when its orders are pending or failed.

---

## 4. Phase 5 exit status and remaining work

Phase 5 is delivered and verified in sandbox mode. npm reported 12 dependency advisories
during installation. The dependency versions were kept at the existing lockfile.

- **Phase 6 — Administration.** Build the full admin navigation, user and role management,
  content and course management screens, comment moderation, and the remaining analytics
  such as sales by course and user, engagement and signups.
- **Phase 7 — Release and handover.** Finish the remaining student dashboard screens, run
  release checks for accessibility, responsiveness and Lighthouse, and complete PostgreSQL
  deployment verification and onboarding documentation.

The [roadmap](./README.md#roadmap-status) lists all seven phases. The [release checklist](./12-definition-of-done.md)
remains the sign-off for the whole platform.
