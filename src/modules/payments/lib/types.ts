import type { Money } from "@/core/lib/money";

export interface PaymentIntent {
  orderId: string;
  orderNumber: string;
  attempt: number;
  money: Money;
  description: string;
  customer: { userId: string; email: string };
  appUrl: string;
}

export interface PaymentInitiation {
  providerReference: string;
  redirectUrl: string;
  metadata?: Record<string, string>;
}

export type PaymentVerification = {
  providerReference: string;
} & (
  | { status: "PAID"; paidMoney: Money }
  | { status: "FAILED"; failureReason: string }
  | { status: "PENDING" }
);

export interface PaymentProvider {
  readonly key: string;
  readonly displayName: string;
  readonly mode: "sandbox" | "live";
  readonly supportedCurrencies: readonly string[];
  createPayment(intent: PaymentIntent): Promise<PaymentInitiation>;
  verifyTransaction(reference: string): Promise<PaymentVerification | null>;
  verifyCallback(input: {
    rawBody: Buffer;
    headers: Headers;
    params: Record<string, string>;
  }): Promise<PaymentVerification | null>;
  refund?(reference: string, money: Money): Promise<{ status: "REFUNDED" | "FAILED"; failureReason?: string }>;
}
