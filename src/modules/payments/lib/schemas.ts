import { z } from "zod";
import { OrderStatus } from "@/core/db/generated/enums";

export const orderIdSchema = z.string().cuid();
export const checkoutSchema = z.object({ courseId: z.string().cuid() });
export const callbackReferenceSchema = z.string().min(1).max(4096);
export const grantSchema = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  courseSlug: z.string().trim().max(150).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
});
export const referenceSchema = z.string().max(4096).regex(/^[\w-]+\.[a-f0-9]{64}$/);
export const providerKeySchema = z.string().max(32).regex(/^[a-z][a-z0-9-]*$/);
export const mockDecisionSchema = z.object({
  ref: referenceSchema,
  decision: z.enum(["approve", "decline"]),
});
export const refundSchema = z.object({
  orderId: orderIdSchema,
  reason: z.string().trim().max(500),
});
export const orderFiltersSchema = z.object({
  q: z.string().trim().max(150).optional(),
  status: z.enum(OrderStatus).or(z.literal("")).optional(),
  userId: orderIdSchema.or(z.literal("")).optional(),
  courseId: orderIdSchema.or(z.literal("")).optional(),
  from: z.iso.date().or(z.literal("")).optional(),
  to: z.iso.date().or(z.literal("")).optional(),
  page: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(1).max(100000)).optional(),
}).refine(({ from, to }) => !from || !to || from <= to, "The date range is invalid.");

export type OrderFilters = z.infer<typeof orderFiltersSchema>;
