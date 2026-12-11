import "server-only";
import { db } from "@/server/db";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import type { AuthUser } from "@/server/auth/session";

/** Why someone cannot buy a plan yet. */
export type PurchaseBlock =
  | "NOT_LOGGED_IN"
  | "NOT_A_MEMBER"
  | "PROFILE_INCOMPLETE"
  | "PROFILE_IN_REVIEW"
  | "PROFILE_REJECTED";

export type PurchaseEligibility =
  | { canPurchase: true }
  | { canPurchase: false; reason: PurchaseBlock; message: string };

/** Friendly, member-facing explanations (shown on /plans and, later, at checkout). */
const MESSAGES: Record<PurchaseBlock, string> = {
  NOT_LOGGED_IN:
    "Register free and create your profile. Once our team approves it, you can choose any plan.",
  NOT_A_MEMBER: "Membership plans are for members with an approved matrimony profile.",
  PROFILE_INCOMPLETE:
    "Almost there! Complete your profile and submit it for review. You can choose a plan as soon as our team approves it.",
  PROFILE_IN_REVIEW:
    "Thank you! Our team is reviewing your profile. You can choose a plan as soon as it is approved.",
  PROFILE_REJECTED:
    "Your profile needs a few changes before it can be approved. Please update it from your account, and you can choose a plan once it is approved.",
};

function blocked(reason: PurchaseBlock): PurchaseEligibility {
  return { canPurchase: false, reason, message: MESSAGES[reason] };
}

/**
 * Plans can only be bought by members whose profile is APPROVED (client rule, 11 Dec 2026).
 * Use this to decide what to show; use `assertCanPurchase` to enforce it.
 */
export async function getPurchaseEligibility(user: AuthUser | null): Promise<PurchaseEligibility> {
  if (!user) return blocked("NOT_LOGGED_IN");
  if (user.role !== "USER") return blocked("NOT_A_MEMBER");

  const profile = await db.profile.findUnique({ where: { userId: user.id }, select: { status: true } });
  switch (profile?.status) {
    case "APPROVED":
      return { canPurchase: true };
    case "PENDING_REVIEW":
      return blocked("PROFILE_IN_REVIEW");
    case "REJECTED":
      return blocked("PROFILE_REJECTED");
    default:
      return blocked("PROFILE_INCOMPLETE");
  }
}

/**
 * Server-side guard for anything that starts a purchase (order creation, checkout page).
 * Throws PROFILE_NOT_APPROVED (403) with the friendly message when the profile is not approved.
 */
export async function assertCanPurchase(user: AuthUser): Promise<void> {
  const eligibility = await getPurchaseEligibility(user);
  if (!eligibility.canPurchase) {
    throw new AppError(ErrorCode.PROFILE_NOT_APPROVED, eligibility.message, 403);
  }
}
