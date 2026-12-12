import { z } from "zod";

import { hmacHex, verifyHmacHex } from "@/core/lib/crypto";
import { orderIdSchema, referenceSchema } from "./schemas";
import type { PaymentIntent, PaymentProvider, PaymentVerification } from "./types";

const checkoutClaims = z.object({
  orderId: orderIdSchema,
  attempt: z.number().int().nonnegative(),
  amount: z.number().int().nonnegative(),
  currency: z.string().regex(/^[A-Z]{3}$/),
});
const resultClaims = z.object({
  ref: referenceSchema,
  decision: z.enum(["approve", "decline"]),
});

async function seal(purpose: string, claims: object): Promise<string> {
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return `${payload}.${await hmacHex(`payments.mock.${purpose}:${payload}`)}`;
}

async function unseal<T>(purpose: string, token: string, schema: z.ZodType<T>): Promise<T | null> {
  if (!referenceSchema.safeParse(token).success) return null;
  const [payload, signature] = token.split(".");
  if (!payload || !signature || !await verifyHmacHex(`payments.mock.${purpose}:${payload}`, signature)) return null;
  try {
    const parsed = schema.safeParse(JSON.parse(Buffer.from(payload, "base64url").toString("utf8")));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function signMockDecision(ref: string, decision: "approve" | "decline") {
  return seal("result", { ref, decision });
}

export async function inspectMockReference(ref: string) {
  return unseal("checkout", ref, checkoutClaims);
}

/** Sandbox simulator. Enable it only on a development or isolated test deployment. */
export class MockProvider implements PaymentProvider {
  readonly key = "mock";
  readonly displayName = "Mock checkout";
  readonly mode = "sandbox";
  readonly supportedCurrencies = Intl.supportedValuesOf("currency");

  async createPayment(intent: PaymentIntent) {
    const providerReference = await seal("checkout", {
      orderId: intent.orderId,
      attempt: intent.attempt,
      amount: intent.money.amount,
      currency: intent.money.currency,
    });
    const url = new URL("/api/payments/mock/checkout", intent.appUrl);
    url.searchParams.set("ref", providerReference);
    return { providerReference, redirectUrl: url.href };
  }

  async verifyTransaction(ref: string): Promise<PaymentVerification | null> {
    const result = await unseal("result", ref, resultClaims);
    if (!result) return await inspectMockReference(ref) ? { status: "PENDING", providerReference: ref } : null;

    const checkout = await inspectMockReference(result.ref);
    if (!checkout) return null;
    return result.decision === "approve"
      ? { status: "PAID", providerReference: result.ref, paidMoney: { amount: checkout.amount, currency: checkout.currency } }
      : { status: "FAILED", providerReference: result.ref, failureReason: "Payment declined" };
  }

  async verifyCallback({ rawBody, params }: Parameters<PaymentProvider["verifyCallback"]>[0]) {
    return this.verifyTransaction(params.ref ?? rawBody.toString("utf8"));
  }
}
