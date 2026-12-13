import "server-only";
import { z } from "zod";
import { db } from "@/server/db";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import { formatRupees } from "@/lib/money";
import { siteUrl } from "@/lib/site";
import type { AuthUser } from "@/server/auth/session";
import { assertCanPurchase } from "@/server/services/membership.service";
import { getPaymentProvider, isTestGateway, MockPaymentProvider, paymentsEnabled } from "@/server/providers/payment";
import type { PaymentResult } from "@/server/providers/payment";
import { sendNotification } from "@/server/providers/email";
import { membershipActivatedEmail } from "@/server/emails/notification-emails";
import { Prisma } from "@/generated/prisma/client";

const DAY_MS = 24 * 60 * 60 * 1000;

/** The plan as it was when the member bought it (prices and limits may change later). */
const snapshotSchema = z.object({
  code: z.string(),
  name: z.string(),
  pricePaise: z.number().int(),
  durationDays: z.number().int().positive(),
  contactViewLimit: z.number().int().nonnegative(),
});
export type PlanSnapshot = z.infer<typeof snapshotSchema>;

const dateIN = (d: Date) =>
  new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(d);

// ─── Create order ───────────────────────────────────────────

/** Starts a purchase: checks eligibility, creates the Order and asks the gateway where to pay. */
export async function createOrderForPlan(user: AuthUser, planCode: string): Promise<{ orderId: string; checkoutUrl: string }> {
  await assertCanPurchase(user);
  if (!paymentsEnabled()) {
    throw new AppError(ErrorCode.PAYMENTS_UNAVAILABLE, "Online payments are not open yet. Please check back soon.", 503);
  }
  const plan = await db.plan.findFirst({ where: { code: planCode.toUpperCase(), isActive: true } });
  if (!plan) throw new AppError(ErrorCode.NOT_FOUND, "This plan is not available.", 404);

  const provider = getPaymentProvider();
  const snapshot: PlanSnapshot = {
    code: plan.code,
    name: plan.name,
    pricePaise: plan.pricePaise,
    durationDays: plan.durationDays,
    contactViewLimit: plan.contactViewLimit,
  };
  const order = await db.order.create({
    data: { userId: user.id, planId: plan.id, amountPaise: plan.pricePaise, provider: provider.name, planSnapshot: snapshot },
    select: { id: true },
  });
  const profile = await db.profile.findUnique({ where: { userId: user.id }, select: { firstName: true, lastName: true } });
  const created = await provider.createOrder({
    orderId: order.id,
    amountPaise: plan.pricePaise,
    customer: { id: user.id, email: user.email, name: profile ? `${profile.firstName} ${profile.lastName}` : user.email },
    returnUrl: `${siteUrl()}/checkout/${order.id}`,
  });
  await db.order.update({ where: { id: order.id }, data: { providerOrderId: created.providerOrderId } });
  return { orderId: order.id, checkoutUrl: created.checkoutUrl };
}

// ─── Apply a gateway result (webhook or verify call) ────────

/**
 * Records a payment attempt and, for a successful payment of the right amount, marks the order PAID
 * and creates the Subscription, all in one transaction. Safe to call any number of times for the same
 * payment (webhook retries, verify after webhook): the order can only move to PAID once.
 */
export async function applyPaymentResult(provider: string, result: PaymentResult): Promise<"ACTIVATED" | "FAILED" | "RECORDED" | "IGNORED"> {
  const order = await db.order.findUnique({
    where: { provider_providerOrderId: { provider, providerOrderId: result.providerOrderId } },
    select: { id: true, userId: true, planId: true, amountPaise: true, status: true, planSnapshot: true },
  });
  if (!order) {
    console.warn(`[payments] ${provider} result for unknown order ${result.providerOrderId}`);
    return "IGNORED";
  }
  const status = result.status === "SUCCESS" ? "SUCCESS" : result.status === "FAILED" ? "FAILED" : "PENDING";
  const raw = (result.raw ?? Prisma.JsonNull) as Prisma.InputJsonValue;
  const amountOk = result.amountPaise === order.amountPaise;

  const outcome = await db.$transaction(async (tx) => {
    await tx.payment.upsert({
      where: { provider_providerPaymentId: { provider, providerPaymentId: result.providerPaymentId } },
      create: {
        orderId: order.id,
        provider,
        providerPaymentId: result.providerPaymentId,
        status,
        amountPaise: result.amountPaise,
        method: result.method,
        rawResponse: raw,
        verifiedAt: new Date(),
      },
      update: { status, rawResponse: raw, verifiedAt: new Date() },
    });

    if (status === "FAILED") {
      await tx.order.updateMany({ where: { id: order.id, status: "CREATED" }, data: { status: "FAILED" } });
      return "FAILED" as const;
    }
    if (status !== "SUCCESS") return "RECORDED" as const;
    if (!amountOk) {
      console.error(`[payments] amount mismatch on order ${order.id}: paid ${result.amountPaise}, expected ${order.amountPaise}`);
      return "RECORDED" as const;
    }

    // Only one caller can win this transition, so a membership is never created twice.
    const paid = await tx.order.updateMany({
      where: { id: order.id, status: { in: ["CREATED", "FAILED"] } },
      data: { status: "PAID", paidAt: new Date() },
    });
    if (paid.count !== 1) return "RECORDED" as const;

    const snap = snapshotSchema.parse(order.planSnapshot);
    const now = new Date();
    // Buying again before the current plan ends adds the new period after it.
    const current = await tx.subscription.findFirst({
      where: { userId: order.userId, status: "ACTIVE", endsAt: { gt: now } },
      orderBy: { endsAt: "desc" },
      select: { endsAt: true },
    });
    const startsAt = current ? current.endsAt : now;
    await tx.subscription.create({
      data: {
        userId: order.userId,
        planId: order.planId,
        orderId: order.id,
        startsAt,
        endsAt: new Date(startsAt.getTime() + snap.durationDays * DAY_MS),
        contactViewLimit: snap.contactViewLimit,
      },
    });
    return "ACTIVATED" as const;
  });

  if (outcome === "ACTIVATED") await notifyActivated(order.id);
  return outcome;
}

async function notifyActivated(orderId: string): Promise<void> {
  const o = await db.order.findUniqueOrThrow({
    where: { id: orderId },
    select: {
      id: true,
      amountPaise: true,
      planSnapshot: true,
      user: { select: { email: true, profile: { select: { firstName: true } } } },
      subscription: { select: { endsAt: true, contactViewLimit: true } },
    },
  });
  const snap = snapshotSchema.parse(o.planSnapshot);
  sendNotification(
    membershipActivatedEmail({
      to: o.user.email,
      name: o.user.profile?.firstName ?? "there",
      planName: snap.name,
      amount: formatRupees(o.amountPaise),
      endsOn: o.subscription ? dateIN(o.subscription.endsAt) : "",
      contactViewLimit: o.subscription?.contactViewLimit ?? snap.contactViewLimit,
      orderId: o.id,
    }),
  );
}

/** Webhook entry point (POST /api/v1/payments/webhook/:provider). Retried deliveries are ignored. */
export async function processWebhook(providerName: string, rawBody: string, headers: Headers): Promise<{ duplicate: boolean; outcome?: string }> {
  const provider = getPaymentProvider();
  if (provider.name !== providerName) throw new AppError(ErrorCode.NOT_FOUND, "Unknown payment provider.", 404);

  let event;
  try {
    event = await provider.handleWebhook(rawBody, headers);
  } catch {
    throw new AppError(ErrorCode.FORBIDDEN, "Invalid webhook signature.", 403);
  }
  try {
    await db.webhookEvent.create({
      data: {
        provider: provider.name,
        eventId: event.eventId,
        eventType: event.eventType,
        payload: (event.result.raw ?? {}) as Prisma.InputJsonValue,
      },
    });
  } catch (err) {
    if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== "P2002") throw err;
    // A retried delivery. Skip it, unless the first delivery was recorded but never finished.
    const seen = await db.webhookEvent.findUnique({
      where: { provider_eventId: { provider: provider.name, eventId: event.eventId } },
      select: { processedAt: true },
    });
    if (seen?.processedAt) return { duplicate: true };
  }
  const outcome = await applyPaymentResult(provider.name, event.result);
  await db.webhookEvent.update({
    where: { provider_eventId: { provider: provider.name, eventId: event.eventId } },
    data: { processedAt: new Date() },
  });
  return { duplicate: false, outcome };
}

/** The "verify call": asks the gateway about an order still waiting for payment, and applies the answer. */
export async function verifyOrder(orderId: string): Promise<void> {
  const order = await db.order.findUnique({ where: { id: orderId }, select: { status: true, provider: true, providerOrderId: true } });
  if (!order || order.status !== "CREATED" || !order.providerOrderId) return;
  const provider = getPaymentProvider();
  if (provider.name !== order.provider) return;
  const result = await provider.verifyPayment(order.providerOrderId);
  if (result) await applyPaymentResult(provider.name, result);
}

// ─── Test gateway ───────────────────────────────────────────

/** Test page buttons: simulate the member paying (or failing to pay) for their own order. */
export async function simulateMockPayment(userId: string, orderId: string, outcome: "SUCCESS" | "FAILED"): Promise<{ status: string }> {
  const provider = getPaymentProvider();
  if (!(provider instanceof MockPaymentProvider) || !paymentsEnabled()) {
    throw new AppError(ErrorCode.PAYMENTS_UNAVAILABLE, "Test payments are switched off.", 503);
  }
  const order = await db.order.findFirst({
    where: { id: orderId, userId },
    select: { status: true, providerOrderId: true, amountPaise: true },
  });
  if (!order || !order.providerOrderId) throw new AppError(ErrorCode.NOT_FOUND, "Order not found.", 404);
  if (order.status === "PAID") return { status: "PAID" };
  if (order.status === "EXPIRED") throw new AppError(ErrorCode.CONFLICT, "This order has expired. Please start again from the plans page.", 409);

  const hook = provider.simulateWebhook({ providerOrderId: order.providerOrderId, amountPaise: order.amountPaise, outcome });
  await processWebhook(provider.name, hook.body, hook.headers);
  const after = await db.order.findUniqueOrThrow({ where: { id: orderId }, select: { status: true } });
  return { status: after.status };
}

// ─── Reading orders ─────────────────────────────────────────

export interface OrderSummary {
  id: string;
  status: "CREATED" | "PAID" | "FAILED" | "EXPIRED";
  amountPaise: number;
  plan: PlanSnapshot;
  createdAt: Date;
  paidAt: Date | null;
  paymentId: string | null;
  paymentMethod: string | null;
  membership: { startsAt: Date; endsAt: Date; contactViewLimit: number } | null;
  member: { name: string; email: string; profileCode: string | null };
  testPayment: boolean;
}

/**
 * One of the member's own orders (receipt / status page). An order still waiting for payment is
 * verified with the gateway first, so the page never shows a stale "pending".
 */
export async function getOrderForMember(userId: string, orderId: string): Promise<OrderSummary> {
  const owned = await db.order.findFirst({ where: { id: orderId, userId }, select: { status: true } });
  if (!owned) throw new AppError(ErrorCode.NOT_FOUND, "Order not found.", 404);
  if (owned.status === "CREATED") await verifyOrder(orderId);

  const o = await db.order.findUniqueOrThrow({
    where: { id: orderId },
    select: {
      id: true,
      status: true,
      amountPaise: true,
      planSnapshot: true,
      provider: true,
      createdAt: true,
      paidAt: true,
      payments: { where: { status: "SUCCESS" }, orderBy: { createdAt: "desc" }, take: 1, select: { providerPaymentId: true, method: true } },
      subscription: { select: { startsAt: true, endsAt: true, contactViewLimit: true } },
      user: { select: { email: true, profile: { select: { firstName: true, lastName: true, profileCode: true } } } },
    },
  });
  const p = o.user.profile;
  return {
    id: o.id,
    status: o.status,
    amountPaise: o.amountPaise,
    plan: snapshotSchema.parse(o.planSnapshot),
    createdAt: o.createdAt,
    paidAt: o.paidAt,
    paymentId: o.payments[0]?.providerPaymentId ?? null,
    paymentMethod: o.payments[0]?.method ?? null,
    membership: o.subscription,
    member: { name: p ? `${p.firstName} ${p.lastName}` : o.user.email, email: o.user.email, profileCode: p?.profileCode ?? null },
    testPayment: o.provider === "mock" && isTestGateway(),
  };
}

/** Status only, for the test page and the mobile app to poll. */
export async function getOrderStatus(userId: string, orderId: string): Promise<{ status: string; amountPaise: number; plan: PlanSnapshot }> {
  const o = await getOrderForMember(userId, orderId);
  return { status: o.status, amountPaise: o.amountPaise, plan: o.plan };
}

// ─── Admin ──────────────────────────────────────────────────

export interface AdminPaymentRow {
  orderId: string;
  createdAt: Date;
  memberEmail: string;
  profileCode: string | null;
  planName: string;
  amountPaise: number;
  orderStatus: string;
  paymentStatus: string | null;
  paymentId: string | null;
  provider: string;
}

/** Recent orders that reached the gateway (abandoned checkouts with no payment attempt are left out). */
export async function listPaymentsForAdmin(limit = 50): Promise<AdminPaymentRow[]> {
  const rows = await db.order.findMany({
    where: { payments: { some: {} } },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: {
      id: true,
      createdAt: true,
      amountPaise: true,
      status: true,
      provider: true,
      planSnapshot: true,
      user: { select: { email: true, profile: { select: { profileCode: true } } } },
      payments: { orderBy: { createdAt: "desc" }, take: 1, select: { status: true, providerPaymentId: true } },
    },
  });
  return rows.map((r) => ({
    orderId: r.id,
    createdAt: r.createdAt,
    memberEmail: r.user.email,
    profileCode: r.user.profile?.profileCode ?? null,
    planName: snapshotSchema.safeParse(r.planSnapshot).data?.name ?? "—",
    amountPaise: r.amountPaise,
    orderStatus: r.status,
    paymentStatus: r.payments[0]?.status ?? null,
    paymentId: r.payments[0]?.providerPaymentId ?? null,
    provider: r.provider,
  }));
}

export interface AdminMembershipRow {
  subscriptionId: string;
  memberEmail: string;
  memberName: string | null;
  profileCode: string | null;
  planName: string;
  startsAt: Date;
  endsAt: Date;
  contactViewsUsed: number;
  contactViewLimit: number;
}

/** Memberships that are running now or start later (renewals), soonest to end first. */
export async function listActiveMembershipsForAdmin(limit = 100, now = new Date()): Promise<AdminMembershipRow[]> {
  const rows = await db.subscription.findMany({
    where: { status: "ACTIVE", endsAt: { gt: now } },
    orderBy: { endsAt: "asc" },
    take: limit,
    select: {
      id: true,
      startsAt: true,
      endsAt: true,
      contactViewsUsed: true,
      contactViewLimit: true,
      plan: { select: { name: true } },
      user: { select: { email: true, profile: { select: { firstName: true, lastName: true, profileCode: true } } } },
    },
  });
  return rows.map((r) => ({
    subscriptionId: r.id,
    memberEmail: r.user.email,
    memberName: r.user.profile ? `${r.user.profile.firstName} ${r.user.profile.lastName}` : null,
    profileCode: r.user.profile?.profileCode ?? null,
    planName: r.plan.name,
    startsAt: r.startsAt,
    endsAt: r.endsAt,
    contactViewsUsed: r.contactViewsUsed,
    contactViewLimit: r.contactViewLimit,
  }));
}
