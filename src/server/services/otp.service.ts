import "server-only";
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { db } from "@/server/db";
import { env } from "@/server/env";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import { getEmailProvider, logEmailFailure } from "@/server/providers/email";
import { otpEmail } from "@/server/emails/otp-email";
import type { OtpPurpose } from "@/generated/prisma/enums";

export const OTP_TTL_MINUTES = 10;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_SECONDS = 60;

/**
 * HMAC (keyed with a value derived from JWT_SECRET) instead of a plain hash:
 * a 6-digit code has only a million values, so an unkeyed hash leaked from
 * the database could be brute-forced instantly.
 */
function hashCode(code: string): string {
  return createHmac("sha256", `otp:${env().JWT_SECRET}`).update(code).digest("hex");
}

function sameHash(a: string, b: string): boolean {
  const ab = Buffer.from(a, "hex");
  const bb = Buffer.from(b, "hex");
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** Seconds left before a new code may be sent (0 = can send now). */
export async function otpCooldownRemaining(userId: string, purpose: OtpPurpose): Promise<number> {
  const last = await db.otp.findFirst({
    where: { userId, purpose },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  if (!last) return 0;
  const elapsed = (Date.now() - last.createdAt.getTime()) / 1000;
  return Math.max(0, Math.ceil(OTP_RESEND_COOLDOWN_SECONDS - elapsed));
}

/**
 * Creates a fresh 6-digit code (invalidating older ones for the same purpose)
 * and emails it. Throws OTP_COOLDOWN if the last one was sent < 60s ago.
 */
export async function issueOtp(params: {
  userId: string;
  email: string;
  name: string;
  purpose: OtpPurpose;
}): Promise<void> {
  const wait = await otpCooldownRemaining(params.userId, params.purpose);
  if (wait > 0) {
    throw new AppError(
      ErrorCode.OTP_COOLDOWN,
      `Please wait ${wait} seconds before requesting a new code.`,
      429,
      { retryAfter: wait },
    );
  }

  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  const now = new Date();

  const [, created] = await db.$transaction([
    db.otp.updateMany({
      where: { userId: params.userId, purpose: params.purpose, consumedAt: null },
      data: { consumedAt: now },
    }),
    db.otp.create({
      data: {
        userId: params.userId,
        purpose: params.purpose,
        codeHash: hashCode(code),
        expiresAt: new Date(now.getTime() + OTP_TTL_MINUTES * 60_000),
      },
      select: { id: true },
    }),
  ]);

  const message = otpEmail({
    to: params.email,
    name: params.name,
    code,
    kind: params.purpose,
    expiresInMinutes: OTP_TTL_MINUTES,
  });
  try {
    await getEmailProvider().send(message);
  } catch (err) {
    logEmailFailure(message.subject, err);
    // The code never reached the member: remove it so the resend cooldown does not block a retry.
    await db.otp.delete({ where: { id: created.id } }).catch(() => undefined);
    throw new AppError(
      ErrorCode.EMAIL_SEND_FAILED,
      "We could not send the email right now. Please try again in a minute.",
      503,
    );
  }
}

/** Checks a code against the latest active OTP and consumes it on success. */
export async function verifyOtp(params: { userId: string; purpose: OtpPurpose; code: string }): Promise<void> {
  const otp = await db.otp.findFirst({
    where: { userId: params.userId, purpose: params.purpose, consumedAt: null },
    orderBy: { createdAt: "desc" },
  });

  if (!otp) {
    throw new AppError(ErrorCode.INVALID_OTP, "This code is not valid. Please request a new one.", 400);
  }
  if (otp.expiresAt <= new Date()) {
    throw new AppError(ErrorCode.OTP_EXPIRED, "This code has expired. Please request a new one.", 400);
  }
  if (otp.attempts >= OTP_MAX_ATTEMPTS) {
    throw new AppError(
      ErrorCode.OTP_ATTEMPTS_EXCEEDED,
      "Too many wrong attempts. Please request a new code.",
      400,
    );
  }

  if (!sameHash(otp.codeHash, hashCode(params.code))) {
    const updated = await db.otp.update({
      where: { id: otp.id },
      data: { attempts: { increment: 1 } },
      select: { attempts: true },
    });
    const left = OTP_MAX_ATTEMPTS - updated.attempts;
    throw new AppError(
      left > 0 ? ErrorCode.INVALID_OTP : ErrorCode.OTP_ATTEMPTS_EXCEEDED,
      left > 0
        ? `Incorrect code. ${left} attempt${left === 1 ? "" : "s"} left.`
        : "Too many wrong attempts. Please request a new code.",
      400,
    );
  }

  // Conditional update: a code can only be consumed once, even under concurrent requests.
  const consumed = await db.otp.updateMany({
    where: { id: otp.id, consumedAt: null, attempts: { lt: OTP_MAX_ATTEMPTS } },
    data: { consumedAt: new Date() },
  });
  if (consumed.count !== 1) {
    throw new AppError(ErrorCode.INVALID_OTP, "This code is not valid. Please request a new one.", 400);
  }
}
