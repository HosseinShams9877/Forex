# 06 — Payments Module Contract

## Money type (shared, defined once in `core/lib/money.ts`)

```ts
type Money = { amount: number; currency: string }; // amount = integer minor units (e.g. cents)
// formatting: Intl.NumberFormat(currency) with maximumFractionDigits from currency exponent
```

No float arithmetic anywhere; every display goes through `formatMoney(m)`.

## `PaymentProvider` interface

```ts
// modules/payments/lib/types.ts

interface PaymentIntent {
  orderId: string;            // our order id
  orderNumber: string;        // human-facing "FX-2026-000123"
  attempt: number;            // starts at zero, increments when a failed order is retried
  money: Money;               // snapshot from the Order row
  description: string;        // e.g. "Course: Price Action Mastery"
  customer: { userId: string; email: string };
  appUrl: string;             // for callback URLs (from APP_URL)
}

interface PaymentInitiation {
  providerReference: string;  // gateway reference to store on Order.providerReference
  redirectUrl: string;        // browser goes here to pay (sandbox or live)
  metadata?: Record<string, string>;
}

interface PaymentVerificationResult {
  status: "PAID" | "FAILED" | "PENDING";
  providerReference: string;
  paidMoney?: Money;          // gateway-confirmed amount — must match the Order
  failureReason?: string;
  rawPayload?: unknown;       // for AuditLog, never surfaced to users
}

interface RefundResult { status: "REFUNDED" | "FAILED"; failureReason?: string; }

interface PaymentProvider {
  readonly key: string;             // "mock" | "zarinpal" | "stripe" ...
  readonly displayName: string;
  readonly mode: "sandbox" | "live";
  readonly supportedCurrencies: readonly string[];

  createPayment(intent: PaymentIntent): Promise<PaymentInitiation>;
  verifyTransaction(providerReference: string): Promise<PaymentVerificationResult>; // S2S pull
  verifyCallback(payload: { rawBody: Buffer; headers: Headers; params: Record<string,string> }): Promise<PaymentVerificationResult>; // webhook/redirect push
  refund?(providerReference: string, money: Money): Promise<RefundResult>;
}
```

### Contract rules every implementation must obey

1. **Never trust amounts from the browser.** Amounts come from the `Order` row (created
   server-side from the `Course` price snapshot).
2. `verifyCallback` MUST validate the payload signature itself — it is the only unauthenticated
   entry point. Raw body, headers, and query params are handed in untouched.
3. A provider that cannot do S2S verification (`verifyTransaction`) must throw `Unsupported` —
   the flow then relies on the signed callback only, and this is recorded in the provider's docs.
4. `createPayment` must be **idempotent per orderId and attempt**. Re-calling with the same
   pair returns the same or a reusable reference. A retry of a failed order increments the attempt.
5. Providers must not know about Prisma. They translate intent → gateway and gateway → result.
   Persistence is the module's job.

## Provider registry

```ts
// modules/payments/lib/providers.ts
const providers = new Map<string, () => PaymentProvider>();   // lazy factory
register("mock", () => new MockProvider());
register("zarinpal", () => new ZarinpalProvider({ merchantId: env.ZARINPAL_MERCHANT_ID, sandbox: env.PAYMENT_SANDBOX }));
getProvider(key = env.PAYMENT_PROVIDER /* default "mock" */);
```

- Provider selection is a factory keyed on `PAYMENTS_PROVIDER`; **implementation files are only
  imported when selected from the registry**. Checkout reports unavailable when the registry has
  no matching provider.
- `Order.provider` stores the key used, so an order is always verifiable by the provider that
  created it as long as that provider remains enabled. Selecting another default disables mock callbacks.

## `MockProvider` (dev/sandbox)

- Returns `redirectUrl = /api/payments/mock/checkout?ref=<signed-token>` (a dev-only page
  that simulates Approve/Declade buttons). Approval signs a HMAC token with `AUTH_SECRET`.
- `verifyTransaction` decodes that token; `verifyCallback` checks its HMAC.
- Both checkout methods and the mock webhook require `PAYMENTS_PROVIDER=mock` and
  `PAYMENTS_SANDBOX=true`. Checkout also requires the order owner's session and the decision
  POST requires an `Origin` equal to `APP_URL`.
- The mock webhook accepts the signed result token as its raw request body. The browser return
  carries the same token as `ref`. A signed checkout reference can report `PENDING`.
- **Not for prod**: documented in README and in the provider's class docs.

## Order lifecycle state machine

```
[created] → PENDING ──verified payment──> PAID ──admin──> REFUNDED
               │
               └──declined or amount mismatch──> FAILED ──retry──> PENDING
```

Rules (implemented in `modules/payments/server/order-state-machine.ts` and applied transactionally by services):

1. **PENDING → PAID** (verified): inside one Prisma transaction —
   `status=PAID`, `paidAt`, `providerReference`, **`upsert Enrollment({userId, courseId})`**
   (unique constraint = idempotent repurchase guard), `course.purchaseCount++`, AuditLog.
   A second verify arriving for an already-PAID order is a no-op **success** — that is the
   idempotency guarantee, and any `Enrollment` insert conflict is swallowed as an upsert.
2. **PENDING → FAILED**: store `failureReason`; no enrollment. User may retry
   (`retryFailedOrder`) — the same order gets a fresh provider reference (no duplicate rows).
3. **PAID → REFUNDED** (admin, optional `reason`): records a refund already issued, sets
   `refundedAt`, updates the purchase count and creates an audit entry.
   **v1 decision: enrollment access is kept** (mirrors most content-platform policy and
   avoids revoking downloaded files); surfaced in the admin UI so the operator's intent is
   clear. A hard-revoke flag is a documented future toggle.
4. Amount verification: `PaymentVerificationResult.paidMoney` must equal the order snapshot
   (`amountCents + currency`) or the order goes FAILED with `failureReason="amount mismatch"`.

## Checkout flow (end to end)

```
/courses/[slug] page ──[guest]──> /login?next=/courses/[slug]
        │ [user, not enrolled]
        ▼
  payments.checkoutAction  (Zod: courseId)
        ├─ session required
        ├─ course isActive & not already enrolled (unique Enrollment) → else redirect dashboard
        ├─ create Order(PENDING, snapshot price)
        ├─ provider.createPayment(intent) → store providerReference
        └─ return redirectUrl  ──browser──> gateway (or mock page)
                                        │
   ┌────────────────────────────────────┴──────────────┐
   ▼                                                   ▼
GET /api/payments/return                  POST /api/payments/webhook/[provider]
   └─ verify → state machine → redirect              └─ verify → state machine → acknowledge
      /dashboard/courses?order=<id> or /dashboard/orders?failed=<id>
```

## Admin views (queries, not new models)

- `/admin/orders`: filter by `status`, `userId`, `courseId`, `createdAt` range (`gte`/`lte`),
  search by `orderNumber` or user email. Sort by `createdAt desc`.
- The orders page shows net revenue by currency for today, the week starting Monday, the month and
  all time in UTC. Payments count by `paidAt` and refunds subtract by `refundedAt`.
- Per-course and per-user sales aggregates belong to the full admin analytics phase.
