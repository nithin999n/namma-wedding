import "server-only";
import { db } from "@/server/db";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";

export interface RateRule {
  /** Bucket name, e.g. "login:email". */
  name: string;
  limit: number;
  windowSeconds: number;
}

/** Shared limits so the numbers live in one place. */
export const RateRules = {
  registerIp: { name: "register:ip", limit: 10, windowSeconds: 60 * 60 },
  otpSendEmail: { name: "otp-send:email", limit: 5, windowSeconds: 60 * 60 },
  otpSendIp: { name: "otp-send:ip", limit: 20, windowSeconds: 60 * 60 },
  otpVerifyEmail: { name: "otp-verify:email", limit: 10, windowSeconds: 15 * 60 },
  otpVerifyIp: { name: "otp-verify:ip", limit: 50, windowSeconds: 15 * 60 },
  loginEmail: { name: "login:email", limit: 10, windowSeconds: 15 * 60 },
  loginIp: { name: "login:ip", limit: 30, windowSeconds: 15 * 60 },
} satisfies Record<string, RateRule>;

/**
 * Fixed-window counter stored in MySQL (works across PM2 processes).
 * The increment is a single atomic upsert; the window is reset when expired.
 * Returns the number of seconds to wait, or 0 if the request is allowed.
 */
async function consume(rule: RateRule, subject: string): Promise<number> {
  const key = `${rule.name}:${subject}`.slice(0, 191);
  const now = new Date();
  const freshReset = new Date(now.getTime() + rule.windowSeconds * 1000);

  let row = await db.rateLimit.upsert({
    where: { key },
    create: { key, count: 1, resetAt: freshReset },
    update: { count: { increment: 1 } },
  });

  if (row.resetAt <= now) {
    row = await db.rateLimit.update({ where: { key }, data: { count: 1, resetAt: freshReset } });
  }

  // Occasionally sweep expired buckets so the table stays small.
  if (Math.random() < 0.01) {
    void db.rateLimit.deleteMany({ where: { resetAt: { lt: now } } }).catch(() => undefined);
  }

  if (row.count > rule.limit) {
    return Math.max(1, Math.ceil((row.resetAt.getTime() - now.getTime()) / 1000));
  }
  return 0;
}

/** Throws RATE_LIMITED if any of the (rule, subject) pairs is over its limit. */
export async function enforceRateLimits(checks: Array<[RateRule, string]>): Promise<void> {
  let wait = 0;
  for (const [rule, subject] of checks) {
    wait = Math.max(wait, await consume(rule, subject.toLowerCase()));
  }
  if (wait > 0) {
    const minutes = Math.ceil(wait / 60);
    throw new AppError(
      ErrorCode.RATE_LIMITED,
      `Too many attempts. Please try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`,
      429,
      { retryAfter: wait },
    );
  }
}
