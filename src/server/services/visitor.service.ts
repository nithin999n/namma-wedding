import "server-only";
import { db } from "@/server/db";
import { getActiveSubscription, type ActiveSubscription } from "@/server/services/membership.service";
import { cardSelect, getViewer, toCard, visibleTo, type ProfileCard } from "@/server/services/search.service";
import { emailRecipient, notifySafely } from "@/server/services/notification.service";
import { sendNotification } from "@/server/providers/email";
import { profileViewedEmail } from "@/server/emails/notification-emails";

/**
 * "Who viewed my profile". A visit is one row per viewer and profile (count + last time). Members on a plan with
 * private browsing are never recorded. Paid members see the list and get a notification (and, if they want, an
 * email at most once a day); free members only see how many members viewed them.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
/** The "viewed you" count and list cover this period. */
export const VISITORS_WINDOW_DAYS = 90;

/**
 * Records that `viewerId` opened `viewedUserId`'s profile. Never throws (a page view must not fail because of it).
 * `viewerSub` is the viewer's running plan, already loaded by the caller.
 */
export async function recordVisit(viewerId: string, viewedUserId: string, viewerSub: ActiveSubscription | null): Promise<void> {
  if (viewerSub?.privateBrowsing) return;
  try {
    const now = new Date();
    const before = await db.profileVisit.findUnique({
      where: { viewerId_viewedId: { viewerId, viewedId: viewedUserId } },
      select: { lastViewedAt: true },
    });
    await db.profileVisit.upsert({
      where: { viewerId_viewedId: { viewerId, viewedId: viewedUserId } },
      create: { viewerId, viewedId: viewedUserId },
      update: { visits: { increment: 1 }, lastViewedAt: now },
    });
    // Tell the member about a new visitor, or one coming back after a day. Not for every page refresh.
    const isNews = !before || now.getTime() - before.lastViewedAt.getTime() > DAY_MS;
    if (isNews) await tellViewedMember(viewerId, viewedUserId, now);
  } catch (err) {
    console.error("[visits] could not record a profile visit:", err instanceof Error ? err.message : err);
  }
}

/** Paid members only: a bell notification, and an email at most once a day if they want it. */
async function tellViewedMember(viewerId: string, viewedUserId: string, now: Date): Promise<void> {
  if (!(await getActiveSubscription(viewedUserId, now))) return;
  const by = await db.profile.findUnique({ where: { userId: viewerId }, select: { firstName: true, profileCode: true } });
  if (!by) return;
  await notifySafely(viewedUserId, {
    type: "PROFILE_VIEWED",
    title: `${by.firstName} (${by.profileCode}) viewed your profile`,
    link: "/account/visitors",
    dedupeKey: `visit:${by.profileCode}`,
  });
  const to = await emailRecipient(viewedUserId, "emailProfileViewed");
  if (!to) return;
  // One email a day at most: only the request that moves lastVisitEmailAt sends it.
  const claimed = await db.user.updateMany({
    where: { id: viewedUserId, OR: [{ lastVisitEmailAt: null }, { lastVisitEmailAt: { lt: new Date(now.getTime() - DAY_MS) } }] },
    data: { lastVisitEmailAt: now },
  });
  if (claimed.count === 1) {
    sendNotification(profileViewedEmail({ to: to.email, name: to.firstName, byName: by.firstName, byCode: by.profileCode }));
  }
}

export interface VisitorItem {
  card: ProfileCard;
  lastViewedAt: string;
  visits: number;
}

export interface Visitors {
  /** Members who viewed this profile in the last VISITORS_WINDOW_DAYS days and can still be seen. */
  count: number;
  isPaid: boolean;
  /** Null for free members: they see the count and an upgrade prompt, never who it was. */
  items: VisitorItem[] | null;
}

/** Just the number, for the dashboard. */
export async function visitorCount(userId: string): Promise<number> {
  const viewer = await getViewer(userId);
  const since = new Date(Date.now() - VISITORS_WINDOW_DAYS * DAY_MS);
  return db.profileVisit.count({ where: { viewedId: userId, lastViewedAt: { gte: since }, viewer: { profile: visibleTo(viewer) } } });
}

/** The member's visitors. The list is built only for paid members, so it can never reach free members. */
export async function listVisitors(userId: string): Promise<Visitors> {
  const viewer = await getViewer(userId);
  const since = new Date(Date.now() - VISITORS_WINDOW_DAYS * DAY_MS);
  // Only visitors this member could see back (live, opposite gender, not blocked either way).
  const where = { viewedId: userId, lastViewedAt: { gte: since }, viewer: { profile: visibleTo(viewer) } };
  const count = await db.profileVisit.count({ where });
  if (!viewer.isPaid) return { count, isPaid: false, items: null };

  const rows = await db.profileVisit.findMany({
    where,
    orderBy: { lastViewedAt: "desc" },
    take: 100,
    select: { lastViewedAt: true, visits: true, viewer: { select: { profile: { select: cardSelect } } } },
  });
  const now = new Date();
  return {
    count,
    isPaid: true,
    items: rows.flatMap((r) =>
      r.viewer.profile ? [{ card: toCard(r.viewer.profile, true, now), lastViewedAt: r.lastViewedAt.toISOString(), visits: r.visits }] : [],
    ),
  };
}
