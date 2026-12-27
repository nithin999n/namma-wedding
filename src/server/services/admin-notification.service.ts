import "server-only";
import { db } from "@/server/db";
import { ADMIN_ROLES } from "@/lib/roles";
import { markNotificationsRead, type NotificationItem } from "@/server/services/notification.service";
import type { NotificationType, Prisma } from "@/generated/prisma/client";

/** The bell in the admin bar. Every admin gets their own copy, so each has their own read / unread state. */

export type TeamNotificationType = Extract<NotificationType, `ADMIN_${string}`>;

/** Shown first, and in their own colour, while unread. */
const URGENT: TeamNotificationType[] = ["ADMIN_REPORT", "ADMIN_AUTO_HIDDEN"];

export interface TeamNotification {
  type: TeamNotificationType;
  title: string;
  body?: string | null;
  link: string;
  /** Skip admins who already have a notification with this key (e.g. the same failed order reported twice). */
  dedupeKey?: string;
  /** Only super admins and this admin (new-device logins). */
  superAdminsAnd?: string;
  /** Only super admins. */
  superAdminsOnly?: boolean;
}

/** Tells the team. Never throws: a notification problem must not break the member's action that caused it. */
export async function notifyTeam(n: TeamNotification): Promise<void> {
  try {
    const team = await db.user.findMany({
      where: {
        status: "ACTIVE",
        ...(n.superAdminsOnly ? { role: "SUPER_ADMIN" as const } : n.superAdminsAnd ? { OR: [{ role: "SUPER_ADMIN" }, { id: n.superAdminsAnd }] } : { role: { in: [...ADMIN_ROLES] } }),
        ...(n.dedupeKey ? { notifications: { none: { dedupeKey: n.dedupeKey } } } : {}),
      },
      select: { id: true },
    });
    await db.notification.createMany({
      data: team.map((u) => ({
        userId: u.id, type: n.type, title: n.title.slice(0, 200), body: n.body?.slice(0, 300) ?? null, link: n.link.slice(0, 200), dedupeKey: n.dedupeKey ?? null,
      })),
    });
  } catch (err) {
    console.error("[admin notifications] could not save:", err instanceof Error ? err.message : err);
  }
}

export interface AdminBellSummary {
  unread: number;
  /** Unread reports and automatic hides. */
  urgent: number;
}

export async function adminBellSummary(userId: string): Promise<AdminBellSummary> {
  const [unread, urgent] = await Promise.all([
    db.notification.count({ where: { userId, readAt: null } }),
    db.notification.count({ where: { userId, readAt: null, type: { in: URGENT } } }),
  ]);
  return { unread, urgent };
}

export const ADMIN_NOTIFICATIONS_PAGE = 25;

const select = { id: true, type: true, title: true, body: true, link: true, readAt: true, createdAt: true } satisfies Prisma.NotificationSelect;
const toItem = (r: Prisma.NotificationGetPayload<{ select: typeof select }>): NotificationItem => ({
  id: r.id, type: r.type, title: r.title, body: r.body, link: r.link, read: r.readAt !== null, createdAt: r.createdAt.toISOString(),
});

/** Unread reports first (page 1), then everything else, newest first. */
export async function listAdminNotifications(userId: string, page = 1): Promise<{ items: NotificationItem[]; total: number; page: number; pageCount: number }> {
  const pinned = { userId, readAt: null, type: { in: URGENT } } satisfies Prisma.NotificationWhereInput;
  const rest = { userId, NOT: { readAt: null, type: { in: URGENT } } } satisfies Prisma.NotificationWhereInput;
  const order = [{ createdAt: "desc" }, { id: "desc" }] satisfies Prisma.NotificationOrderByWithRelationInput[];
  const [top, total, others] = await Promise.all([
    page === 1 ? db.notification.findMany({ where: pinned, orderBy: order, take: 50, select }) : [],
    db.notification.count({ where: rest }),
    db.notification.findMany({ where: rest, orderBy: order, skip: (page - 1) * ADMIN_NOTIFICATIONS_PAGE, take: ADMIN_NOTIFICATIONS_PAGE, select }),
  ]);
  return { items: [...top, ...others].map(toItem), total, page, pageCount: Math.max(1, Math.ceil(total / ADMIN_NOTIFICATIONS_PAGE)) };
}

export const markAdminNotificationsRead = markNotificationsRead;
