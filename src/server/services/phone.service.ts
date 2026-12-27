import "server-only";
import { db } from "@/server/db";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import { isAdminRole } from "@/lib/roles";
import { maskMobile } from "@/lib/phone";
import type { AuthUser } from "@/server/auth/session";
import { smsEnabled } from "@/server/providers/sms";
import { issuePhoneOtp, otpCooldownRemaining, verifyOtp } from "@/server/services/otp.service";
import { enforceRateLimits, RateRules } from "@/server/services/rate-limit.service";

/**
 * Mobile number verification by SMS code. Only when SMS_ENABLED=true (after DLT approval); until then numbers are
 * saved at registration but not verified, and these calls answer "not available".
 */

export interface PhoneStatus {
  smsEnabled: boolean;
  /** "+91 ••••• •3210" — the member's own number, masked. */
  phone: string | null;
  verified: boolean;
  /** Seconds before another code may be sent. */
  resendIn: number;
}

function assertEnabled(): void {
  if (!smsEnabled()) {
    throw new AppError(ErrorCode.CONFLICT, "Mobile number verification is not switched on yet.", 409);
  }
}

export async function getPhoneStatus(userId: string): Promise<PhoneStatus> {
  const u = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { phone: true, phoneVerifiedAt: true } });
  return {
    smsEnabled: smsEnabled(),
    phone: u.phone ? maskMobile(u.phone) : null,
    verified: u.phoneVerifiedAt !== null,
    resendIn: await otpCooldownRemaining(userId, "PHONE_VERIFICATION"),
  };
}

/** True when the member may use the site: SMS verification is off, or their number is verified. */
export async function phoneOk(userId: string): Promise<boolean> {
  if (!smsEnabled()) return true;
  const u = await db.user.findUnique({ where: { id: userId }, select: { role: true, phoneVerifiedAt: true } });
  return isAdminRole(u?.role) || u?.phoneVerifiedAt != null;
}

/** For actions that put a member in front of others (publishing, interests) once SMS verification is on. */
export async function requireVerifiedPhone(userId: string): Promise<void> {
  if (!(await phoneOk(userId))) {
    throw new AppError(ErrorCode.PHONE_NOT_VERIFIED, "Please verify your mobile number first.", 403);
  }
}

/** Send a code to the member's number; `phone` (optional) replaces the number first (it must be free). */
export async function sendPhoneCode(user: AuthUser, phone?: string): Promise<PhoneStatus> {
  assertEnabled();
  const current = await db.user.findUniqueOrThrow({ where: { id: user.id }, select: { phone: true, phoneVerifiedAt: true } });
  const target = phone ?? current.phone;
  if (!target) {
    throw new AppError(ErrorCode.VALIDATION_ERROR, "Please enter your mobile number.", 400, { fields: { phone: "Enter your mobile number" } });
  }
  if (target === current.phone && current.phoneVerifiedAt) {
    throw new AppError(ErrorCode.CONFLICT, "This mobile number is already verified.", 409);
  }
  await enforceRateLimits([[RateRules.phoneOtpSend, user.email]]);
  if (target !== current.phone) {
    const owner = await db.user.findUnique({ where: { phone: target }, select: { id: true } });
    if (owner && owner.id !== user.id) {
      throw new AppError(ErrorCode.PHONE_TAKEN, "This mobile number is used by another account.", 409, {
        fields: { phone: "This mobile number is already registered" },
      });
    }
    await db.user.update({ where: { id: user.id }, data: { phone: target, phoneVerifiedAt: null } });
  }
  await issuePhoneOtp({ userId: user.id, phone: target });
  return getPhoneStatus(user.id);
}

export async function verifyPhoneCode(user: AuthUser, code: string): Promise<PhoneStatus> {
  assertEnabled();
  await enforceRateLimits([[RateRules.phoneOtpVerify, user.email]]);
  const u = await db.user.findUniqueOrThrow({ where: { id: user.id }, select: { phone: true } });
  if (!u.phone) throw new AppError(ErrorCode.INVALID_OTP, "This code is not valid. Please request a new one.", 400);
  await verifyOtp({ userId: user.id, purpose: "PHONE_VERIFICATION", code });
  await db.user.update({ where: { id: user.id }, data: { phoneVerifiedAt: new Date() } });
  return getPhoneStatus(user.id);
}
