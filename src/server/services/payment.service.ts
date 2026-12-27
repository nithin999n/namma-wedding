import "server-only";
import { z } from "zod";
import { db } from "@/server/db";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import { formatRupees } from "@/lib/money";
import { istDayStart } from "@/lib/time";
import { siteUrl } from "@/lib/site";
import type { AuthUser } from "@/server/auth/session";
import { assertCanPurchase, runningSubscriptionWhere } from "@/server/services/membership.service";
import { getPaymentProvider, MockPaymentProvider, paymentsEnabled, testPricePaise } from "@/server/providers/payment";
import type { CheckoutForm, PaymentResult } from "@/server/providers/payment";
import { sendNotification } from "@/server/providers/email";
import { notifyTeam } from "@/server/services/admin-notification.service";
import { membershipActivatedEmail } from "@/server/emails/notification-emails";
import { Prisma } from "@/generated/prisma/client";
import type { PaymentFilter } from "@/lib/validation/admin";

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

// ─── When a new plan starts ─────────────────────────────────

/**
 * NEW: no plan running, starts now. RENEWAL: the same plan, or one that costs the same or less, bought while a
 * plan is running: it starts when the last plan already bought ends, so no days are lost. UPGRADE: a plan that
 * costs more than the running one: it starts on the payment date and replaces the running plan (its remaining
 * days and contact views end; contacts already viewed stay visible). Explained on the plans and checkout pages.
 */
export type PurchaseMode = "NEW" | "RENEWAL" | "UPGRADE";

export interface PlanTiming {
  mode: PurchaseMode;
  startsAt: Date;
  /** UPGRADE: the running plan that ends on the payment date. */
  replaces: { id: string; planName: string; endsAt: Date } | null;
}

type Tx = Pick<typeof db, "subscription">;

async function planTiming(tx: Tx, userId: string, planId: string, pricePaise: number, now: Date): Promise<PlanTiming> {
  const running = await tx.subscription.findFirst({
    where: { userId, ...runningSubscriptionWhere(now) },
    orderBy: { endsAt: "asc" },
    select: { id: true, planId: true, endsAt: true, plan: { select: { name: true } }, order: { select: { amountPaise: true, planSnapshot: true } } },
  });
  // Plan prices, not the amount charged, so an order at a test price (TEST_PRICE_RUPEES) is compared fairly.
  const runningPrice = running ? (snapshotSchema.safeParse(running.order.planSnapshot).data?.pricePaise ?? running.order.amountPaise) : 0;
  if (running && running.planId !== planId && pricePaise > runningPrice) {
    return { mode: "UPGRADE", startsAt: now, replaces: { id: running.id, planName: running.plan.name, endsAt: running.endsAt } };
  }
  const last = await tx.subscription.findFirst({
    where: { userId, status: "ACTIVE", endsAt: { gt: now } },
    orderBy: { endsAt: "desc" },
    select: { endsAt: true },
  });
  return last ? { mode: "RENEWAL", startsAt: last.endsAt, replaces: null } : { mode: "NEW", startsAt: now, replaces: null };
}

/** What buying this plan now would do (checkout page, mobile app). Dates move to the payment date when paid. */
export async function previewPurchase(userId: string, planCode: string): Promise<PlanTiming & { planName: string }> {
  const plan = await db.plan.findFirst({ where: { code: planCode.toUpperCase(), isActive: true }, select: { id: true, name: true, pricePaise: true } });
  if (!plan) throw new AppError(ErrorCode.NOT_FOUND, "This plan is not available.", 404);
  return { ...(await planTiming(db, userId, plan.id, plan.pricePaise, new Date())), planName: plan.name };
}

// ─── Create order ───────────────────────────────────────────

/** Starts a purchase: checks eligibility, creates the Order and asks the gateway where to pay. */
export async function createOrderForPlan(
  user: AuthUser,
  planCode: string,
): Promise<{ orderId: string; checkoutUrl: string; form: CheckoutForm | null }> {
  await assertCanPurchase(user);
  if (!paymentsEnabled()) {
    throw new AppError(ErrorCode.PAYMENTS_UNAVAILABLE, "Online payments are not open yet. Please check back soon.", 503);
  }
  const plan = await db.plan.findFirst({ where: { code: planCode.toUpperCase(), isActive: true } });
  if (!plan) throw new AppError(ErrorCode.NOT_FOUND, "This plan is not available.", 404);

  const provider = getPaymentProvider();
  // TEST_PRICE_RUPEES (testing only) charges a small fixed amount instead of the plan price; the plan snapshot keeps the real price.
  const amountPaise = testPricePaise() ?? plan.pricePaise;
  const snapshot: PlanSnapshot = {
    code: plan.code,
    name: plan.name,
    pricePaise: plan.pricePaise,
    durationDays: plan.durationDays,
    contactViewLimit: plan.contactViewLimit,
  };
  const order = await db.order.create({
    data: {
      userId: user.id,
      planId: plan.id,
      amountPaise,
      provider: provider.name,
      isTest: provider.testMode,
      planSnapshot: snapshot,
    },
    select: { id: true },
  });
  const [profile, contact] = await Promise.all([
    db.profile.findUnique({ where: { userId: user.id }, select: { firstName: true, lastName: true } }),
    db.user.findUnique({ where: { id: user.id }, select: { phone: true } }),
  ]);
  let created: Awaited<ReturnType<typeof provider.createOrder>>;
  try {
    created = await provider.createOrder({
      orderId: order.id,
      amountPaise,
      productInfo: `Nammawedding ${plan.name} membership`,
      customer: {
        id: user.id,
        email: user.email,
        name: profile ? `${profile.firstName} ${profile.lastName}` : "Member",
        phone: contact?.phone ?? null,
      },
      returnUrl: `${siteUrl()}/checkout/${order.id}`,
      callbackUrl: `${siteUrl()}/api/v1/payments/return/${provider.name}`,
    });
  } catch (err) {
    // Paytm's Initiate Transaction is a network call; the order stays unused (no gateway reference).
    console.error(`[payments] ${provider.name} could not start order ${order.id}:`, err instanceof Error ? err.message : err);
    throw new AppError(ErrorCode.PAYMENTS_UNAVAILABLE, "We could not reach the payment gateway. Please try again in a minute.", 503);
  }
  await db.order.update({ where: { id: order.id }, data: { providerOrderId: created.providerOrderId } });
  return { orderId: order.id, checkoutUrl: created.checkoutUrl, form: created.form ?? null };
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
    if (paid.count !== 1) {
      const other = await tx.payment.count({
        where: { orderId: order.id, status: "SUCCESS", providerPaymentId: { not: result.providerPaymentId } },
      });
      if (other > 0) {
        console.error(`[payments] order ${order.id} has a second successful ${provider} payment ${result.providerPaymentId}: refund it in the gateway dashboard`);
      }
      return "RECORDED" as const;
    }

    const snap = snapshotSchema.parse(order.planSnapshot);
    const now = new Date();
    const timing = await planTiming(tx, order.userId, order.planId, snap.pricePaise, now);
    const endsAt = new Date(timing.startsAt.getTime() + snap.durationDays * DAY_MS);
    if (timing.mode === "UPGRADE" && timing.replaces) {
      // The running plan ends now; renewals already bought move to after the new plan.
      await tx.subscription.update({ where: { id: timing.replaces.id }, data: { status: "CANCELLED", endsAt: now } });
      const queued = await tx.subscription.findMany({
        where: { userId: order.userId, status: "ACTIVE", startsAt: { gt: now } },
        orderBy: { startsAt: "asc" },
        select: { id: true, startsAt: true, endsAt: true },
      });
      let next = endsAt;
      for (const q of queued) {
        const length = q.endsAt.getTime() - q.startsAt.getTime();
        await tx.subscription.update({ where: { id: q.id }, data: { startsAt: next, endsAt: new Date(next.getTime() + length) } });
        next = new Date(next.getTime() + length);
      }
    }
    await tx.subscription.create({
      data: {
        userId: order.userId,
        planId: order.planId,
        orderId: order.id,
        startsAt: timing.startsAt,
        endsAt,
        contactViewLimit: snap.contactViewLimit,
      },
    });
    return "ACTIVATED" as const;
  });

  if (outcome === "ACTIVATED") await notifyActivated(order.id);
  if (outcome === "ACTIVATED" || (outcome === "FAILED" && order.status === "CREATED")) {
    await tellTeamAboutPayment(order.id, outcome).catch((err: unknown) => console.error("[payments] could not tell the team:", err instanceof Error ? err.message : err));
  }
  return outcome;
}

/** The bell in /admin: a payment went through, or failed. Each order is told once per outcome. */
async function tellTeamAboutPayment(orderId: string, outcome: "ACTIVATED" | "FAILED"): Promise<void> {
  const o = await db.order.findUniqueOrThrow({
    where: { id: orderId },
    select: { userId: true, amountPaise: true, planSnapshot: true, provider: true, isTest: true, user: { select: { email: true, profile: { select: { firstName: true, profileCode: true } } } } },
  });
  const who = o.user.profile ? `${o.user.profile.firstName} (${o.user.profile.profileCode})` : o.user.email;
  await notifyTeam({
    type: outcome === "ACTIVATED" ? "ADMIN_PAYMENT" : "ADMIN_PAYMENT_FAILED",
    title: `${outcome === "ACTIVATED" ? "New payment" : "Payment failed"}: ${formatRupees(o.amountPaise)} from ${who}`,
    body: `${snapshotSchema.parse(o.planSnapshot).name} · ${GATEWAY_NAMES[o.provider] ?? o.provider}${o.isTest ? " · test, no money moved" : ""}`,
    link: `/admin/users/${o.userId}#payments`,
    dedupeKey: `payment:${orderId}:${outcome}`,
  });
}

async function notifyActivated(orderId: string): Promise<void> {
  const o = await db.order.findUniqueOrThrow({
    where: { id: orderId },
    select: {
      id: true,
      amountPaise: true,
      planSnapshot: true,
      provider: true,
      user: { select: { email: true, profile: { select: { firstName: true } } } },
      subscription: { select: { endsAt: true, contactViewLimit: true } },
      payments: { where: { status: "SUCCESS" }, orderBy: { createdAt: "desc" }, take: 1, select: { providerPaymentId: true } },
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
      paymentId: o.payments[0]?.providerPaymentId ?? null,
      gatewayName: GATEWAY_NAMES[o.provider] ?? o.provider,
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
  let result: PaymentResult | null = event.result;
  let settled = true;
  if (provider.confirmWebhookSuccess && result.status === "SUCCESS") {
    // Paytm: a signed "success" webhook still needs the Transaction Status API to agree before anything is granted.
    // If Paytm cannot be reached, the event stays unprocessed (503) so a retried delivery is handled again.
    try {
      result = await provider.verifyPayment(result.providerOrderId);
    } catch (err) {
      console.error(`[payments] ${provider.name} status check for a webhook failed:`, err instanceof Error ? err.message : err);
      throw new AppError(ErrorCode.PAYMENTS_UNAVAILABLE, "Could not confirm the payment with the gateway.", 503);
    }
    // Not confirmed yet: keep the event open, so a repeat of this webhook is checked again instead of skipped.
    settled = result?.status === "SUCCESS";
  }
  const outcome = result ? await applyPaymentResult(provider.name, result) : "RECORDED";
  if (settled) {
    await db.webhookEvent.update({
      where: { provider_eventId: { provider: provider.name, eventId: event.eventId } },
      data: { processedAt: new Date() },
    });
  }
  return { duplicate: false, outcome };
}

/**
 * The "verify call": asks the gateway (server to server) about an order still waiting for payment, and
 * applies the answer. Returns false if the gateway could not be reached; the page then shows "pending"
 * and the next visit (or the webhook) settles it.
 */
export async function verifyOrder(orderId: string, opts: { includeFailed?: boolean } = {}): Promise<boolean> {
  const order = await db.order.findUnique({ where: { id: orderId }, select: { status: true, provider: true, providerOrderId: true } });
  const open = order?.status === "CREATED" || (opts.includeFailed === true && order?.status === "FAILED");
  if (!order || !open || !order.providerOrderId) return true;
  if (!paymentsEnabled()) return true;
  const provider = getPaymentProvider();
  if (provider.name !== order.provider) return true;
  try {
    const result = await provider.verifyPayment(order.providerOrderId);
    if (result) await applyPaymentResult(provider.name, result);
    return true;
  } catch (err) {
    console.error(`[payments] ${provider.name} verify failed for order ${orderId}:`, err instanceof Error ? err.message : err);
    return false;
  }
}

/**
 * The gateway sent the member back (PayU POSTs to surl/furl through the browser). The browser post is
 * never trusted on its own: its hash must check out, and a success only counts once the gateway
 * confirms it server to server (Verify Payment API). Failures and pending states from a correctly
 * signed post are recorded directly, since they never grant anything. Returns our order ID, for the
 * redirect to the receipt / "try again" page.
 */
export async function processGatewayReturn(providerName: string, rawBody: string): Promise<string | null> {
  const provider = getPaymentProvider();
  if (provider.name !== providerName || !provider.handleReturn) return null;
  const back = provider.handleReturn(rawBody);
  if (!back.providerOrderId) return null;
  const order = await db.order.findUnique({
    where: { provider_providerOrderId: { provider: provider.name, providerOrderId: back.providerOrderId } },
    select: { id: true },
  });
  if (!order) {
    console.warn(`[payments] ${provider.name} return for unknown order`);
    return null;
  }
  if (!back.result) {
    console.warn(`[payments] ${provider.name} return for order ${order.id} failed the hash check; asking the gateway instead`);
    await verifyOrder(order.id, { includeFailed: true });
    return order.id;
  }
  if (back.result.status === "SUCCESS") {
    // A member can retry on PayU's page with the same txnid, so the order may already be FAILED
    // from an earlier attempt's webhook.
    await verifyOrder(order.id, { includeFailed: true });
  } else {
    await applyPaymentResult(provider.name, back.result);
  }
  return order.id;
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
  /** "PayU" etc., for the receipt. */
  gatewayName: string;
  /** Charged a test price (TEST_PRICE_RUPEES) instead of the plan price. */
  testPrice: boolean;
  /** The latest attempt on an unpaid order: whether the member cancelled, and the bank's message. */
  lastAttempt: { status: "SUCCESS" | "FAILED" | "PENDING" | "REFUNDED"; cancelled: boolean; message: string | null } | null;
}

/** The payment that activated the order: the earliest full-amount success (payments are listed newest first). */
function paidBy<P extends { status: string; amountPaise: number }>(payments: P[], orderAmountPaise: number): P | undefined {
  return payments.findLast((p) => p.status === "SUCCESS" && p.amountPaise === orderAmountPaise);
}

export const GATEWAY_NAMES: Record<string, string> = { mock: "Test gateway", payu: "PayU", paytm: "Paytm", cashfree: "Cashfree" };

/** PayU (unmappedstatus, error_Message, field9) and Paytm (RESPCODE, RESPMSG) audit fields. */
const auditSchema = z
  .object({
    unmappedstatus: z.string().optional(),
    error_Message: z.string().optional(),
    field9: z.string().optional(),
    RESPCODE: z.string().optional(),
    RESPMSG: z.string().optional(),
  })
  .loose();

/** Paytm response code for "the member left the payment page without completing it". */
const PAYTM_CANCELLED = new Set(["141"]);

/** The bank's reason for a failure, when it says something more useful than "no error". */
function attemptInfo(p: { status: NonNullable<OrderSummary["lastAttempt"]>["status"]; rawResponse: unknown }): NonNullable<OrderSummary["lastAttempt"]> {
  const raw = auditSchema.safeParse(p.rawResponse).data;
  const unmapped = (raw?.unmappedstatus ?? "").toLowerCase();
  const msg = (raw?.error_Message || raw?.field9 || raw?.RESPMSG || "").trim();
  const useful = msg && !/^(no error|txn success|transaction (is |completed )?successful(ly)?)\.?$/i.test(msg) ? msg.slice(0, 160) : null;
  const cancelled = unmapped === "usercancelled" || unmapped === "dropped" || PAYTM_CANCELLED.has(raw?.RESPCODE ?? "");
  return { status: p.status, cancelled, message: useful };
}

/** The gateway's own detailed status for the admin list: PayU's unmappedstatus, or Paytm's code and message. */
function gatewayStatusOf(rawResponse: unknown): string | null {
  const raw = auditSchema.safeParse(rawResponse).data;
  if (raw?.unmappedstatus) return raw.unmappedstatus;
  if (raw?.RESPCODE) return `${raw.RESPCODE}${raw.RESPMSG ? ` ${raw.RESPMSG}` : ""}`.slice(0, 80);
  return null;
}

/** True when the order was charged less than its plan's price because TEST_PRICE_RUPEES was set. */
const chargedTestPrice = (amountPaise: number, planSnapshot: unknown): boolean => {
  const price = snapshotSchema.safeParse(planSnapshot).data?.pricePaise;
  return price !== undefined && price !== amountPaise;
};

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
      isTest: true,
      payments: { orderBy: { createdAt: "desc" }, select: { providerPaymentId: true, method: true, status: true, amountPaise: true, rawResponse: true } },
      subscription: { select: { startsAt: true, endsAt: true, contactViewLimit: true } },
      user: { select: { email: true, profile: { select: { firstName: true, lastName: true, profileCode: true } } } },
    },
  });
  const p = o.user.profile;
  const paid = paidBy(o.payments, o.amountPaise);
  return {
    id: o.id,
    status: o.status,
    amountPaise: o.amountPaise,
    plan: snapshotSchema.parse(o.planSnapshot),
    createdAt: o.createdAt,
    paidAt: o.paidAt,
    paymentId: paid?.providerPaymentId ?? null,
    paymentMethod: paid?.method ?? null,
    membership: o.subscription,
    member: { name: p ? `${p.firstName} ${p.lastName}` : o.user.email, email: o.user.email, profileCode: p?.profileCode ?? null },
    testPayment: o.isTest,
    gatewayName: GATEWAY_NAMES[o.provider] ?? o.provider,
    testPrice: chargedTestPrice(o.amountPaise, o.planSnapshot),
    lastAttempt: o.payments[0] ? attemptInfo(o.payments[0]) : null,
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
  /** The gateway's own reference for the order (PayU txnid). */
  providerOrderId: string | null;
  provider: string;
  gatewayName: string;
  isTest: boolean;
  paymentMethod: string | null;
  /** The gateway's detailed status, e.g. PayU's unmappedstatus ("captured", "userCancelled") or Paytm's "01 Txn Success". */
  gatewayStatus: string | null;
  /** Charged a test price (TEST_PRICE_RUPEES) instead of the plan price. */
  testPrice: boolean;
  attempts: number;
  /** More than one means money was taken more than once for one order (or a wrong amount): check and refund extras. */
  successfulPayments: number;
}

/** The payment that paid the order, else the latest attempt. Payments newest first. */
const shown = <P extends { status: string; amountPaise: number }>(r: { amountPaise: number; payments: P[] }): P | undefined =>
  paidBy(r.payments, r.amountPaise) ?? r.payments[0];

/** Recent orders that reached the gateway (abandoned checkouts with no payment attempt are left out). */
export async function listPaymentsForAdmin(limit = 50): Promise<AdminPaymentRow[]> {
  return paymentRows({ payments: { some: {} } }, 0, limit);
}

/** Orders matching the admin's filters (date = order date in IST, inclusive). Only orders that reached the gateway. */
export function paymentWhere(f: Omit<PaymentFilter, "page">): Prisma.OrderWhereInput {
  const created: Prisma.DateTimeFilter = {};
  if (f.from) created.gte = istDayStart(f.from);
  if (f.to) created.lt = new Date(istDayStart(f.to).getTime() + 24 * 60 * 60 * 1000);
  return {
    payments: { some: {} },
    ...(f.from || f.to ? { createdAt: created } : {}),
    ...(f.status ? { status: f.status } : {}),
    ...(f.provider ? { provider: f.provider } : {}),
    ...(f.mode ? { isTest: f.mode === "test" } : {}),
  };
}

export const ADMIN_PAYMENTS_PAGE_SIZE = 50;

export async function searchPaymentsForAdmin(f: PaymentFilter): Promise<{
  items: AdminPaymentRow[];
  total: number;
  page: number;
  pageCount: number;
  /** Money actually received for the filtered orders (test payments never count). */
  receivedPaise: number;
}> {
  const where = paymentWhere(f);
  const [total, items, received] = await Promise.all([
    db.order.count({ where }),
    paymentRows(where, (f.page - 1) * ADMIN_PAYMENTS_PAGE_SIZE, ADMIN_PAYMENTS_PAGE_SIZE),
    db.payment.aggregate({ where: { status: "SUCCESS", order: { AND: [where, { isTest: false }] } }, _sum: { amountPaise: true } }),
  ]);
  return { items, total, page: f.page, pageCount: Math.max(1, Math.ceil(total / ADMIN_PAYMENTS_PAGE_SIZE)), receivedPaise: received._sum.amountPaise ?? 0 };
}

/** Every filtered order (capped), for the CSV export. */
export async function exportPaymentsForAdmin(f: Omit<PaymentFilter, "page">, cap = 20_000): Promise<AdminPaymentRow[]> {
  return paymentRows(paymentWhere(f), 0, cap);
}

async function paymentRows(where: Prisma.OrderWhereInput, skip: number, take: number): Promise<AdminPaymentRow[]> {
  const rows = await db.order.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    skip,
    take,
    select: {
      id: true,
      createdAt: true,
      amountPaise: true,
      status: true,
      provider: true,
      providerOrderId: true,
      isTest: true,
      planSnapshot: true,
      user: { select: { email: true, profile: { select: { profileCode: true } } } },
      payments: { orderBy: { createdAt: "desc" }, select: { status: true, providerPaymentId: true, method: true, amountPaise: true, rawResponse: true } },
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
    paymentStatus: shown(r)?.status ?? null,
    paymentId: shown(r)?.providerPaymentId ?? null,
    providerOrderId: r.providerOrderId,
    provider: r.provider,
    gatewayName: GATEWAY_NAMES[r.provider] ?? r.provider,
    isTest: r.isTest,
    paymentMethod: shown(r)?.method ?? null,
    gatewayStatus: gatewayStatusOf(shown(r)?.rawResponse),
    testPrice: chargedTestPrice(r.amountPaise, r.planSnapshot),
    attempts: r.payments.length,
    successfulPayments: r.payments.filter((p) => p.status === "SUCCESS").length,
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
  status: string;
}

/** Memberships that are running now or start later (renewals), soonest to end first. */
export async function listActiveMembershipsForAdmin(limit = 100, now = new Date()): Promise<AdminMembershipRow[]> {
  return membershipRows({ status: "ACTIVE", endsAt: { gt: now } }, { endsAt: "asc" }, 0, limit);
}

/** "running": active now or starting later, ending soonest first. "ended": expired or cancelled, latest first. */
export function membershipWhere(state: "running" | "ended" | undefined, now = new Date()): Prisma.SubscriptionWhereInput {
  if (state === "ended") return { OR: [{ status: { not: "ACTIVE" } }, { endsAt: { lte: now } }] };
  return { status: "ACTIVE", endsAt: { gt: now } };
}

export async function searchMembershipsForAdmin(state: "running" | "ended" | undefined, page: number, size = 50): Promise<{
  items: AdminMembershipRow[];
  total: number;
  page: number;
  pageCount: number;
}> {
  const where = membershipWhere(state);
  const order: Prisma.SubscriptionOrderByWithRelationInput = state === "ended" ? { endsAt: "desc" } : { endsAt: "asc" };
  const [total, items] = await Promise.all([db.subscription.count({ where }), membershipRows(where, order, (page - 1) * size, size)]);
  return { items, total, page, pageCount: Math.max(1, Math.ceil(total / size)) };
}

export async function exportMembershipsForAdmin(state: "running" | "ended" | undefined, cap = 20_000): Promise<AdminMembershipRow[]> {
  return membershipRows(membershipWhere(state), state === "ended" ? { endsAt: "desc" } : { endsAt: "asc" }, 0, cap);
}

async function membershipRows(
  where: Prisma.SubscriptionWhereInput,
  orderBy: Prisma.SubscriptionOrderByWithRelationInput,
  skip: number,
  take: number,
): Promise<AdminMembershipRow[]> {
  const rows = await db.subscription.findMany({
    where,
    orderBy: [orderBy, { id: "asc" }],
    skip,
    take,
    select: {
      id: true,
      status: true,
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
    status: r.status,
  }));
}
