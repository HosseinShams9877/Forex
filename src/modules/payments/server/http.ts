import { connection } from "next/server";
import { getTranslator } from "@/core/i18n/server";

import { getSession } from "@/core/auth";
import { env } from "@/core/config";
import { formatMoney } from "@/core/lib/money";
import { getProvider, isMockEnabled } from "../lib/providers";
import { inspectMockReference, signMockDecision } from "../lib/mock";
import { callbackReferenceSchema, mockDecisionSchema, providerKeySchema, referenceSchema } from "../lib/schemas";
import { applyPaymentVerification, findOwnedPendingOrder } from "./services";

const privateHeaders = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
const errorResponse = (status: number) => new Response(null, { status, headers: privateHeaders });
const redirectTo = (path: string) => new Response(null, {
  status: 303,
  headers: { ...privateHeaders, Location: path },
});

async function readPaymentBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return Buffer.concat(chunks);
    size += value.byteLength;
    if (size > 8192) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
}

export async function paymentReturn(request: Request) {
  await connection();
  const { searchParams } = new URL(request.url);
  const key = providerKeySchema.safeParse(searchParams.get("provider"));
  const ref = callbackReferenceSchema.safeParse(searchParams.get("ref"));
  if (!key.success || !ref.success) return errorResponse(400);
  const provider = await getProvider(key.data);
  if (!provider) return errorResponse(404);
  const user = (await getSession())?.user;
  if (!user) {
    const next = `/api/payments/return?${new URLSearchParams({ provider: key.data, ref: ref.data })}`;
    return redirectTo(`/login?${new URLSearchParams({ next })}`);
  }
  const verified = await provider.verifyCallback({
    headers: request.headers, rawBody: Buffer.alloc(0), params: Object.fromEntries(searchParams),
  });
  if (!verified) return errorResponse(400);
  const order = await applyPaymentVerification(key.data, verified, user.id);
  if (!order) return errorResponse(404);
  if (order.status === "PAID" || order.status === "REFUNDED") {
    return redirectTo(`/dashboard/courses?order=${order.id}`);
  }
  return redirectTo(order.status === "FAILED" ? `/dashboard/orders?failed=${order.id}` : "/dashboard/orders");
}

export async function paymentWebhook(request: Request, providerKey: string) {
  const key = providerKeySchema.safeParse(providerKey);
  const provider = key.success ? await getProvider(key.data) : undefined;
  if (!provider) return errorResponse(404);

  const rawBody = await readPaymentBody(request);
  if (!rawBody) return errorResponse(413);
  const verified = await provider.verifyCallback({ rawBody, headers: request.headers, params: {} });
  if (!verified) return errorResponse(400);
  const order = await applyPaymentVerification(provider.key, verified);
  return order ? Response.json({ ok: true }, { headers: privateHeaders }) : errorResponse(404);
}

export async function mockCheckout(request: Request) {
  await connection();
  if (!isMockEnabled()) return errorResponse(404);
  const parsed = referenceSchema.safeParse(new URL(request.url).searchParams.get("ref"));
  if (!parsed.success || !await inspectMockReference(parsed.data)) return errorResponse(404);
  const order = await findOwnedPendingOrder((await getSession())?.user ?? null, "mock", parsed.data);
  if (!order) return errorResponse(404);

  // The reference is limited to base64url and a hex signature. The amount is
  // formatted locally from a signed three-letter currency and integer snapshot.
  const t = await getTranslator();
  const amount = formatMoney({ amount: order.amountCents, currency: order.currency }, t.intl);
  return new Response(`<!doctype html>
<html lang="${t.locale}" dir="${t.locale === "fa" ? "rtl" : "ltr"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${t("Mock checkout")}</title></head>
<body><main><h1>${t("Mock checkout")}</h1><p>${t("Test payment")} · ${amount}</p>
<form method="post">
<input type="hidden" name="ref" value="${parsed.data}">
<button name="decision" value="approve">${t("Approve")}</button>
<button name="decision" value="decline">${t("Decline")}</button>
</form></main></body></html>`, {
    headers: {
      ...privateHeaders,
      // Chromium omits the Origin of a form POST under no-referrer. Send
      // just the origin so the decision can still enforce the origin check.
      "Referrer-Policy": "strict-origin",
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": "default-src 'none'; form-action 'self'; frame-ancestors 'none'",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function submitMockCheckout(request: Request) {
  if (!isMockEnabled()) return errorResponse(404);
  if (request.headers.get("origin") !== new URL(env.APP_URL).origin) return errorResponse(403);
  if (!request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) return errorResponse(415);
  const rawBody = await readPaymentBody(request);
  if (!rawBody) return errorResponse(413);
  const form = new URLSearchParams(rawBody.toString("utf8"));
  const input = mockDecisionSchema.safeParse({ ref: form.get("ref"), decision: form.get("decision") });
  if (!input.success) return errorResponse(400);
  const { ref, decision } = input.data;
  if (!await inspectMockReference(ref)) return errorResponse(404);
  const order = await findOwnedPendingOrder((await getSession())?.user ?? null, "mock", ref);
  if (!order) return errorResponse(404);
  const signed = await signMockDecision(ref, decision);
  return redirectTo(`/api/payments/return?${new URLSearchParams({ provider: "mock", ref: signed })}`);
}
