import { randomUUID } from "node:crypto";

import { AuthorizationError, can, type SessionUser } from "@/core/auth";
import { env } from "@/core/config";
import { prisma } from "@/core/db";
import type { Order } from "@/core/db/generated/client";
import { UserFacingError } from "@/core/lib/user-error";
import { getProvider } from "../lib/providers";
import type { PaymentProvider, PaymentVerification } from "../lib/types";
import { canTransition } from "./order-state-machine";

function requireBuyer(user: SessionUser | null): SessionUser {
  if (!user?.isActive) throw new AuthorizationError("Sign in to continue.");
  return user;
}

async function hasEnrollment(userId: string, courseId: string) {
  return Boolean(await prisma.enrollment.findUnique({
    where: { userId_courseId: { userId, courseId } },
    select: { id: true },
  }));
}

async function initiate(order: Order, user: SessionUser, title: string, provider: PaymentProvider) {
  if (order.status !== "PENDING") return "/dashboard/orders";
  if (!provider.supportedCurrencies.includes(order.currency)) {
    throw new UserFacingError("This payment provider does not support the order currency.");
  }

  const intent = await provider.createPayment({
    orderId: order.id,
    orderNumber: order.orderNumber,
    attempt: order.paymentAttempt,
    money: { amount: order.amountCents, currency: order.currency },
    description: title,
    customer: { userId: user.id, email: user.email },
    appUrl: env.APP_URL,
  });
  const saved = await prisma.order.updateMany({
    where: {
      id: order.id,
      paymentAttempt: order.paymentAttempt,
      status: "PENDING",
      OR: [{ providerReference: null }, { providerReference: intent.providerReference }],
    },
    data: { providerReference: intent.providerReference },
  });

  return saved.count ? intent.redirectUrl : "/dashboard/orders";
}

export async function startCheckout(user: SessionUser | null, courseId: string) {
  const buyer = requireBuyer(user);
  const course = await prisma.course.findUnique({ where: { id: courseId } });
  if (!course?.isActive) throw new UserFacingError("This course is unavailable.");
  if (await hasEnrollment(buyer.id, courseId)) return "/dashboard/courses";

  const checkoutKey = `${buyer.id}:${courseId}`;
  const existing = await prisma.order.findUnique({ where: { checkoutKey } });
  const provider = await getProvider(existing?.provider);
  if (!provider?.supportedCurrencies.includes(existing?.currency ?? course.currency)) {
    throw new UserFacingError("Checkout is currently unavailable for this course.");
  }
  const order = existing ?? await prisma.order.upsert({
    where: { checkoutKey },
    update: { checkoutKey },
    create: {
      checkoutKey,
      orderNumber: `FX-${new Date().getUTCFullYear()}-${randomUUID().replaceAll("-", "").toUpperCase()}`,
      userId: buyer.id,
      courseId,
      amountCents: course.priceCents,
      currency: course.currency,
      provider: provider.key,
    },
  });
  if (await hasEnrollment(buyer.id, courseId)) return "/dashboard/courses";

  const savedProvider = order.provider === provider.key ? provider : await getProvider(order.provider);
  if (!savedProvider) throw new UserFacingError("The original payment provider is unavailable.");
  return initiate(order, buyer, course.title, savedProvider);
}

export async function retryFailedOrder(user: SessionUser | null, orderId: string) {
  const buyer = requireBuyer(user);
  const order = await prisma.order.findFirst({
    where: { id: orderId, userId: buyer.id },
    include: { course: { select: { title: true, isActive: true } } },
  });
  if (!order?.course.isActive) throw new UserFacingError("This order is unavailable.");
  if (await hasEnrollment(buyer.id, order.courseId)) return "/dashboard/courses";

  const provider = await getProvider(order.provider);
  if (!provider?.supportedCurrencies.includes(order.currency)) {
    throw new UserFacingError("The original payment provider is unavailable.");
  }
  if (canTransition(order.status, "PENDING")) {
    await prisma.order.updateMany({
      where: { id: orderId, status: order.status, paymentAttempt: order.paymentAttempt },
      data: {
        status: "PENDING",
        paymentAttempt: { increment: 1 },
        providerReference: null,
        failureReason: null,
      },
    });
  }
  const current = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
  return initiate(current, buyer, order.course.title, provider);
}

export async function findOwnedPendingOrder(user: SessionUser | null, provider: string, ref: string) {
  if (!user?.isActive) return null;
  return prisma.order.findFirst({
    where: { userId: user.id, provider, providerReference: ref, status: "PENDING" },
    select: { orderNumber: true, amountCents: true, currency: true },
  });
}

export async function applyPaymentVerification(
  provider: string,
  verified: PaymentVerification,
  ownerId?: string,
) {
  const order = await prisma.order.findUnique({
    where: { provider_providerReference: { provider, providerReference: verified.providerReference } },
  });
  if (!order || (ownerId && order.userId !== ownerId)) return null;
  if (verified.status === "PENDING" || !canTransition(order.status, verified.status)) return order;

  let failureReason: string | null = null;
  if (verified.status === "FAILED") {
    failureReason = verified.failureReason.slice(0, 500);
  } else if (verified.paidMoney.amount !== order.amountCents || verified.paidMoney.currency !== order.currency) {
    failureReason = "amount mismatch";
  }
  const targetStatus = failureReason === null ? "PAID" : "FAILED";
  const paidAt = targetStatus === "PAID" ? new Date() : null;

  return prisma.$transaction(async (tx) => {
    // Claim the attempt before any enrollment, counter or audit write.
    const changed = await tx.order.updateMany({
      where: { id: order.id, status: "PENDING", providerReference: verified.providerReference },
      data: { status: targetStatus, paidAt, failureReason },
    });
    if (!changed.count) return tx.order.findUnique({ where: { id: order.id } });

    if (targetStatus === "PAID") {
      const grant = await tx.enrollment.upsert({
        where: { userId_courseId: { userId: order.userId, courseId: order.courseId } },
        create: { userId: order.userId, courseId: order.courseId, orderId: order.id },
        update: {},
      });
      // Manual grants can overlap checkout. Count this payment once even when
      // the buyer already has access through a manual grant.
      if (grant.orderId === null) {
        await tx.enrollment.updateMany({
          where: { id: grant.id, orderId: null },
          data: { orderId: order.id },
        });
      }
      await tx.course.update({
        where: { id: order.courseId },
        data: { purchaseCount: { increment: 1 } },
      });
    }

    await tx.auditLog.create({
      data: {
        action: targetStatus === "PAID" ? "payments.order.paid" : "payments.order.failed",
        entityType: "Order",
        entityId: order.id,
        metadata: { provider, paymentAttempt: order.paymentAttempt, failureReason },
      },
    });
    return tx.order.findUnique({ where: { id: order.id } });
  });
}

export async function refundOrder(user: SessionUser | null, orderId: string, reason: string) {
  const actor = requireBuyer(user);
  if (!can(actor, "orders.refund")) throw new AuthorizationError("Administrator access required.", 403);

  await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: orderId } });
    if (!order || !canTransition(order.status, "REFUNDED")) {
      throw new UserFacingError("Only paid orders can be marked refunded.");
    }
    const changed = await tx.order.updateMany({
      where: { id: orderId, status: order.status },
      data: { status: "REFUNDED", refundedAt: new Date() },
    });
    if (!changed.count) throw new UserFacingError("The order has already changed.");

    await tx.course.updateMany({
      where: { id: order.courseId, purchaseCount: { gt: 0 } },
      data: { purchaseCount: { decrement: 1 } },
    });
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        action: "payments.order.refunded",
        entityType: "Order",
        entityId: orderId,
        metadata: { reason, accessRetained: true },
      },
    });
  });
}

export async function grantEnrollment(user: SessionUser | null, email: string, courseSlug: string) {
  const actor = requireBuyer(user);
  if (!can(actor, "course.manage")) throw new AuthorizationError("Administrator access required.", 403);
  const [student, course] = await Promise.all([
    prisma.user.findUnique({ where: { email }, select: { id: true, isActive: true } }),
    prisma.course.findUnique({ where: { slug: courseSlug }, select: { id: true } }),
  ]);
  if (!student?.isActive || !course) throw new UserFacingError("Enter an active student's email and a valid course slug.");

  const id = randomUUID();
  await prisma.$transaction(async (tx) => {
    const grant = await tx.enrollment.upsert({
      where: { userId_courseId: { userId: student.id, courseId: course.id } },
      update: {},
      create: { id, userId: student.id, courseId: course.id },
    });
    if (grant.id !== id) return;
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        action: "payments.enrollment.granted",
        entityType: "Enrollment",
        entityId: id,
        metadata: { userId: student.id, courseId: course.id },
      },
    });
  });
}
