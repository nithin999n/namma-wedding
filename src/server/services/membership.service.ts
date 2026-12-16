import "server-only";
import { db } from "@/server/db";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import { business } from "@/lib/site";
import type { AuthUser } from "@/server/auth/session";

/** Why someone cannot buy a plan yet. */
export type PurchaseBlock = "NOT_LOGGED_IN" | "NOT_A_MEMBER" | "EMAIL_NOT_VERIFIED" | "ACCOUNT_BLOCKED";

export type PurchaseEligibility =
  | {
      canPurchase: true;
      /** Profile not yet submitted (or sent back): show the "complete your profile" tip. Never blocks buying. */
      profileIncomplete: boolean;
    }
  | { canPurchase: false; reason: PurchaseBlock; message: string };

/** Friendly, member-facing explanations (shown on /plans and, later, at checkout). */
const MESSAGES: Record<PurchaseBlock, string> = {
  NOT_LOGGED_IN: "Register free and verify your email, then choose any plan.",
  NOT_A_MEMBER: "Membership plans are for member accounts.",
  EMAIL_NOT_VERIFIED: "Please verify your email address to choose a plan.",
  ACCOUNT_BLOCKED: `This account has been suspended. Please contact ${business.supportEmail}.`,
};

const ERROR_FOR: Record<PurchaseBlock, { code: ErrorCode; status: number }> = {
  NOT_LOGGED_IN: { code: ErrorCode.UNAUTHENTICATED, status: 401 },
  NOT_A_MEMBER: { code: ErrorCode.FORBIDDEN, status: 403 },
  EMAIL_NOT_VERIFIED: { code: ErrorCode.EMAIL_NOT_VERIFIED, status: 403 },
  ACCOUNT_BLOCKED: { code: ErrorCode.ACCOUNT_BLOCKED, status: 403 },
};

/** The member's current paid membership, or null for free members. */
export interface ActiveSubscription {
  id: string;
  planName: string;
  planCode: string;
  startsAt: Date;
  endsAt: Date;
  contactViewLimit: number;
  contactViewsUsed: number;
  /** Contact details of members who accepted an interest do not count against the limit. */
  unlimitedForAccepted: boolean;
  /** Shown first in search and matches, with a gold badge. */
  highlightProfile: boolean;
  /** Any member who can see this member's profile may view their contact details, free. */
  letMatchesContact: boolean;
  /** Their profile visits are never recorded, so they never appear in "Who viewed my profile". */
  privateBrowsing: boolean;
}

/** The ACTIVE subscriptions running right now (a renewal waiting to start is not running yet). */
export function runningSubscriptionWhere(now = new Date()) {
  return { status: "ACTIVE" as const, startsAt: { lte: now }, endsAt: { gt: now } };
}

/**
 * "Is this member paid right now?" — the one check every paid-only feature uses (server-side).
 * A renewal bought before expiry starts when the current one ends, so the one running now is the
 * ACTIVE subscription with the earliest end date that has already started.
 */
export async function getActiveSubscription(userId: string, now = new Date()): Promise<ActiveSubscription | null> {
  const sub = await db.subscription.findFirst({
    where: { userId, ...runningSubscriptionWhere(now) },
    orderBy: { endsAt: "asc" },
    select: {
      id: true,
      startsAt: true,
      endsAt: true,
      contactViewLimit: true,
      contactViewsUsed: true,
      plan: { select: { name: true, code: true, unlimitedForAccepted: true, highlightProfile: true, letMatchesContact: true, privateBrowsing: true } },
    },
  });
  if (!sub) return null;
  return {
    id: sub.id,
    planName: sub.plan.name,
    planCode: sub.plan.code,
    startsAt: sub.startsAt,
    endsAt: sub.endsAt,
    contactViewLimit: sub.contactViewLimit,
    contactViewsUsed: sub.contactViewsUsed,
    unlimitedForAccepted: sub.plan.unlimitedForAccepted,
    highlightProfile: sub.plan.highlightProfile,
    letMatchesContact: sub.plan.letMatchesContact,
    privateBrowsing: sub.plan.privateBrowsing,
  };
}

/** Throws PAYMENT_REQUIRED unless the member has an active paid membership. */
export async function requireActiveSubscription(userId: string, action: string): Promise<ActiveSubscription> {
  const sub = await getActiveSubscription(userId);
  if (!sub) {
    throw new AppError(ErrorCode.PAYMENT_REQUIRED, `Upgrade to a paid plan to ${action}.`, 402);
  }
  return sub;
}

function blocked(reason: PurchaseBlock): PurchaseEligibility {
  return { canPurchase: false, reason, message: MESSAGES[reason] };
}

/**
 * Any member with a verified email whose account is not blocked can buy a plan, whatever the state
 * of their profile (client rule, 13 Dec 2026). Whether the profile is published (live) decides who
 * appears in search and matches; it does not gate buying.
 * Use this to decide what to show; use `assertCanPurchase` to enforce it.
 */
export async function getPurchaseEligibility(user: AuthUser | null): Promise<PurchaseEligibility> {
  if (!user) return blocked("NOT_LOGGED_IN");
  if (user.role !== "USER") return blocked("NOT_A_MEMBER");

  // Re-read the account rather than trusting the session: status can change after sign-in.
  const account = await db.user.findUnique({
    where: { id: user.id },
    select: { status: true, emailVerifiedAt: true, profile: { select: { status: true } } },
  });
  if (!account || account.status === "BLOCKED" || account.status === "DELETED") return blocked("ACCOUNT_BLOCKED");
  if (account.status !== "ACTIVE" || account.emailVerifiedAt === null) return blocked("EMAIL_NOT_VERIFIED");

  const profileStatus = account.profile?.status;
  return { canPurchase: true, profileIncomplete: profileStatus === undefined || profileStatus === "DRAFT" };
}

/**
 * Server-side guard for anything that starts a purchase (order creation, checkout page).
 * Requires a verified email and an account that is not blocked; the profile does not need to be published.
 */
export async function assertCanPurchase(user: AuthUser | null): Promise<void> {
  const eligibility = await getPurchaseEligibility(user);
  if (!eligibility.canPurchase) {
    const { code, status } = ERROR_FOR[eligibility.reason];
    throw new AppError(code, eligibility.message, status);
  }
}
