import "server-only";
import { db } from "@/server/db";
import { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";

export interface RateRule {
  /** Bucket name, e.g. "login:email". */
  name: string;
  /** What the bucket is keyed on; email buckets can be cleared from /admin, admin ones (user id) never. */
  subject: "email" | "ip" | "admin";
  limit: number;
  windowSeconds: number;
  /** First sentence of the message a blocked member sees; the wait time is added after it. */
  message: string;
}

/** Nobody is ever made to wait longer than this, whatever the window. */
export const MAX_BLOCK_SECONDS = 15 * 60;

const SEND_MESSAGE = "You have asked for several codes in a short time.";
const VERIFY_MESSAGE = "There have been too many code attempts.";
const LOGIN_MESSAGE = "There have been too many sign-in attempts.";

/**
 * Shared limits so the numbers live in one place. Brute force on a code is already stopped by the
 * per-code limit (OTP_MAX_ATTEMPTS wrong tries, then a new code is needed), so the verify buckets
 * here are only a safety net and are set well above what a real member uses.
 */
export const RateRules = {
  /** New registrations (a re-registration of an unverified email is not counted). */
  registerIp: { name: "register:ip", subject: "ip", limit: 30, windowSeconds: 60 * 60, message: "There have been many sign-ups from your network." },
  otpSendEmail: { name: "otp-send:email", subject: "email", limit: 5, windowSeconds: 15 * 60, message: SEND_MESSAGE },
  otpSendIp: { name: "otp-send:ip", subject: "ip", limit: 30, windowSeconds: 60 * 60, message: SEND_MESSAGE },
  otpVerifyEmail: { name: "otp-verify:email", subject: "email", limit: 30, windowSeconds: 15 * 60, message: VERIFY_MESSAGE },
  otpVerifyIp: { name: "otp-verify:ip", subject: "ip", limit: 100, windowSeconds: 15 * 60, message: VERIFY_MESSAGE },
  loginEmail: { name: "login:email", subject: "email", limit: 10, windowSeconds: 15 * 60, message: LOGIN_MESSAGE },
  loginIp: { name: "login:ip", subject: "ip", limit: 30, windowSeconds: 15 * 60, message: LOGIN_MESSAGE },
  /** Photo uploads per member (keyed on their email, so /admin can clear it). Generous: 6 photos, plus retries. */
  photoUploadEmail: { name: "photo-upload:email", subject: "email", limit: 40, windowSeconds: 60 * 60, message: "You have uploaded many photos in a short time." },
  /** Profile reports per member. Each profile can be reported once anyway; this stops report spam. */
  /** SMS codes for the mobile number (keyed by the account's email, so /admin can clear it). Same limits as email codes. */
  phoneOtpSend: { name: "phone-otp-send:email", subject: "email", limit: 5, windowSeconds: 15 * 60, message: SEND_MESSAGE },
  phoneOtpVerify: { name: "phone-otp-verify:email", subject: "email", limit: 30, windowSeconds: 15 * 60, message: VERIFY_MESSAGE },
  reportEmail: { name: "report:email", subject: "email", limit: 10, windowSeconds: 24 * 60 * 60, message: "You have sent several reports today." },
  /** Free members viewing contacts opened by the other member's plan (letMatchesContact). */
  freeContactEmail: { name: "free-contact:email", subject: "email", limit: 20, windowSeconds: 24 * 60 * 60, message: "You have viewed many contact details today." },
  /** Chat messages per member: generous for a real conversation, stops spam bursts. */
  messageSendEmail: { name: "message-send:email", subject: "email", limit: 60, windowSeconds: 10 * 60, message: "You are sending messages very quickly." },
  /** Password checks in Account settings (change password, change email, delete account). */
  accountPasswordEmail: { name: "account-password:email", subject: "email", limit: 10, windowSeconds: 15 * 60, message: "There have been too many password attempts." },
  /** Authenticator and backup codes, per admin account: at login and before sensitive actions. A right code starts it again. */
  adminCode: { name: "admin-code", subject: "admin", limit: 5, windowSeconds: 15 * 60, message: "There have been too many wrong codes." },
  adminCodeIp: { name: "admin-code:ip", subject: "ip", limit: 100, windowSeconds: 15 * 60, message: "There have been too many wrong codes." },
  /** "Download my data". */
  dataExportEmail: { name: "data-export:email", subject: "email", limit: 5, windowSeconds: 24 * 60 * 60, message: "You have downloaded your data several times today." },
} satisfies Record<string, RateRule>;

const bucketKey = (rule: RateRule, subject: string) => `${rule.name}:${subject.toLowerCase()}`.slice(0, 191);

/**
 * Fixed-window counter stored in MySQL (works across PM2 processes).
 * The increment is a single atomic upsert; the window is reset when expired.
 * Returns the number of seconds to wait, or 0 if the request is allowed. The wait never exceeds
 * MAX_BLOCK_SECONDS: once a bucket is over its limit, its window is cut short so it reopens then.
 */
async function consume(rule: RateRule, subject: string): Promise<number> {
  const key = bucketKey(rule, subject);
  const now = new Date();
  const freshReset = new Date(now.getTime() + rule.windowSeconds * 1000);

  const count = () =>
    db.rateLimit.upsert({ where: { key }, create: { key, count: 1, resetAt: freshReset }, update: { count: { increment: 1 } } });
  // Two first requests at the same moment both try to insert the row; the one that loses finds it the second time.
  let row = await count().catch((err: unknown) => {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return count();
    throw err;
  });

  if (row.resetAt <= now) {
    row = await db.rateLimit.update({ where: { key }, data: { count: 1, resetAt: freshReset } });
  }

  // Occasionally sweep expired buckets so the table stays small.
  if (Math.random() < 0.01) {
    void db.rateLimit.deleteMany({ where: { resetAt: { lt: now } } }).catch(() => undefined);
  }

  if (row.count <= rule.limit) return 0;

  const latestReset = new Date(now.getTime() + MAX_BLOCK_SECONDS * 1000);
  if (row.resetAt > latestReset) {
    row = await db.rateLimit.update({ where: { key }, data: { resetAt: latestReset } });
  }
  return Math.max(1, Math.ceil((row.resetAt.getTime() - now.getTime()) / 1000));
}

/** "Please try again in 7 minutes." — always whole minutes, rounded up, never "0". */
export function waitSentence(seconds: number): string {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return `Please try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`;
}

/** Throws RATE_LIMITED if any of the (rule, subject) pairs is over its limit. */
export async function enforceRateLimits(checks: Array<[RateRule, string]>): Promise<void> {
  let wait = 0;
  let blockedBy: RateRule | null = null;
  for (const [rule, subject] of checks) {
    const w = await consume(rule, subject);
    if (w > wait) {
      wait = w;
      blockedBy = rule;
    }
  }
  if (blockedBy) {
    throw new AppError(ErrorCode.RATE_LIMITED, `${blockedBy.message} ${waitSentence(wait)}`, 429, {
      retryAfter: wait,
    });
  }
}

/** Starts one bucket again, e.g. after a correct code. */
export async function clearRateLimit(rule: RateRule, subject: string): Promise<void> {
  await db.rateLimit.deleteMany({ where: { key: bucketKey(rule, subject) } });
}

/** Admin: lifts every email-keyed limit (codes, verification, sign-in) for one address. Returns buckets removed. */
export async function clearRateLimitsForEmail(email: string): Promise<number> {
  const keys = Object.values(RateRules)
    .filter((rule) => rule.subject === "email")
    .map((rule) => bucketKey(rule, email.trim()));
  const { count } = await db.rateLimit.deleteMany({ where: { key: { in: keys } } });
  return count;
}
