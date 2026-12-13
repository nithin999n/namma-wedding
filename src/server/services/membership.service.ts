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

function blocked(reason: PurchaseBlock): PurchaseEligibility {
  return { canPurchase: false, reason, message: MESSAGES[reason] };
}

/**
 * Any member with a verified email whose account is not blocked can buy a plan, whatever the state
 * of their profile (client rule, 13 Dec 2026; replaces "approved profiles only"). Profile approval
 * still decides who appears in search and matches; it no longer gates buying.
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
  return { canPurchase: true, profileIncomplete: profileStatus === undefined || profileStatus === "DRAFT" || profileStatus === "REJECTED" };
}

/**
 * Server-side guard for anything that starts a purchase (order creation, checkout page).
 * Requires a verified email and an account that is not blocked; the profile does not need to be approved.
 */
export async function assertCanPurchase(user: AuthUser | null): Promise<void> {
  const eligibility = await getPurchaseEligibility(user);
  if (!eligibility.canPurchase) {
    const { code, status } = ERROR_FOR[eligibility.reason];
    throw new AppError(code, eligibility.message, status);
  }
}
