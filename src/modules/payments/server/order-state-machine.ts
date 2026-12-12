import type { OrderStatus } from "@/core/db/generated/enums";

const transitions: Record<OrderStatus, readonly OrderStatus[]> = {
  PENDING: ["PAID", "FAILED"],
  FAILED: ["PENDING"],
  PAID: ["REFUNDED"],
  REFUNDED: [],
};

export function canTransition(from: OrderStatus, to: OrderStatus) {
  return transitions[from].includes(to);
}
