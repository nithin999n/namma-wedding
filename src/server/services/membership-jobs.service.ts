import "server-only";
import { db } from "@/server/db";
import { emailRecipient, notifySafely } from "@/server/services/notification.service";
import { sendNotification } from "@/server/providers/email";
import { membershipExpiredEmail, membershipExpiringEmail } from "@/server/emails/notification-emails";

/**
 * Membership lifecycle, run every 15 minutes by the server (instrumentation.ts) and on demand from the admin
 * panel. Safe to run any number of times, also at the same moment: each step is claimed with a conditional update,
 * so a member never gets the same reminder twice.
 *
 * Access never depends on this job: "is paid" always compares the end date with the clock (getActiveSubscription).
 * The job only tidies the status and tells the member.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
export const REMIND_DAYS_BEFORE = 7;

const dateIN = (d: Date) =>
  new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(d);

export interface MembershipJobResult {
  reminded: number;
  expired: number;
}

/** True if another plan (a renewal or upgrade) continues after `endsAt`, so there is nothing to warn about. */
async function continues(userId: string, subscriptionId: string, endsAt: Date): Promise<boolean> {
  const n = await db.subscription.count({
    where: { userId, id: { not: subscriptionId }, status: "ACTIVE", endsAt: { gt: endsAt } },
  });
  return n > 0;
}

export async function runMembershipJobs(now = new Date()): Promise<MembershipJobResult> {
  let reminded = 0;
  let expired = 0;

  // 1. Ending within 7 days and not reminded yet.
  const ending = await db.subscription.findMany({
    where: { status: "ACTIVE", reminderSentAt: null, startsAt: { lte: now }, endsAt: { gt: now, lte: new Date(now.getTime() + REMIND_DAYS_BEFORE * DAY_MS) } },
    select: { id: true, userId: true, endsAt: true, plan: { select: { name: true } } },
    take: 500,
  });
  for (const s of ending) {
    const claimed = await db.subscription.updateMany({ where: { id: s.id, reminderSentAt: null }, data: { reminderSentAt: now } });
    if (claimed.count !== 1) continue;
    if (await continues(s.userId, s.id, s.endsAt)) continue;
    const daysLeft = Math.max(1, Math.ceil((s.endsAt.getTime() - now.getTime()) / DAY_MS));
    await notifySafely(s.userId, {
      type: "MEMBERSHIP_EXPIRING",
      title: `Your ${s.plan.name} membership ends ${daysLeft <= 1 ? "tomorrow" : `in ${daysLeft} days`}`,
      body: `Valid until ${dateIN(s.endsAt)}. Renew now and lose no days.`,
      link: "/plans",
    });
    const to = await emailRecipient(s.userId, "emailMembership");
    if (to) sendNotification(membershipExpiringEmail({ to: to.email, name: to.firstName, planName: s.plan.name, endsOn: dateIN(s.endsAt), daysLeft }));
    reminded++;
  }

  // 2. Past the end date: mark EXPIRED, and tell the member unless another plan carries on.
  const over = await db.subscription.findMany({
    where: { status: "ACTIVE", endsAt: { lte: now } },
    select: { id: true, userId: true, endsAt: true, plan: { select: { name: true } } },
    take: 500,
  });
  for (const s of over) {
    const claimed = await db.subscription.updateMany({
      where: { id: s.id, status: "ACTIVE" },
      data: { status: "EXPIRED", expiredNoticeAt: now },
    });
    if (claimed.count !== 1) continue;
    expired++;
    if (await continues(s.userId, s.id, s.endsAt)) continue;
    await notifySafely(s.userId, {
      type: "MEMBERSHIP_EXPIRED",
      title: `Your ${s.plan.name} membership has ended`,
      body: "Choose a plan to see contact details, send interests and start conversations again.",
      link: "/plans",
    });
    const to = await emailRecipient(s.userId, "emailMembership");
    if (to) sendNotification(membershipExpiredEmail({ to: to.email, name: to.firstName, planName: s.plan.name }));
  }

  return { reminded, expired };
}
