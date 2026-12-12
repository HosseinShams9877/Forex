import { env } from "@/core/config";
import type { PaymentProvider } from "./types";

const factories = new Map<string, () => Promise<PaymentProvider>>([
  ["mock", async () => new (await import("./mock")).MockProvider()],
]);

export function isMockEnabled() {
  return env.PAYMENTS_PROVIDER === "mock" && env.PAYMENTS_SANDBOX;
}

export function getProvider(key = env.PAYMENTS_PROVIDER) {
  if (key === "mock" && !isMockEnabled()) return undefined;
  return factories.get(key)?.();
}
