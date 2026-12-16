import "server-only";
import { db } from "@/server/db";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import type { EmailSettings, EmailSettingKey } from "@/lib/validation/account";
import type { NotificationType, Prisma } from "@/generated/prisma/client";

/**
 * In-app notifications (the bell) and the member's email settings. The bell is always on; each kind of email
 * can be turned off in Account settings. Callers decide whether to email; this module only stores and reads.
 */

export interface NotificationItem {
  id: string;
  type: NotificationType;
  title: string;
  body: string | null;
  link: string;
  read: boolean;
  createdAt: string;
}

export interface UnreadCounts {
  /** Unread bell notifications. */
  notifications: number;
  /** Unread messages across all conversations. */
  messages: number;
}

/**
 * Adds a notification. With a dedupeKey, an earlier UNREAD notification with the same key is refreshed
 * (new text, moved to the top) instead of adding another, e.g. one "new message" line per conversation.
 */
export async function notify(
  userId: string,
  n: { type: NotificationType; title: string; body?: string | null; link: string; dedupeKey?: string },
): Promise<void> {
  const data = { type: n.type, title: n.title.slice(0, 200), body: n.body?.slice(0, 300) ?? null, link: n.link.slice(0, 200) };
  if (n.dedupeKey) {
    const existing = await db.notification.findFirst({
      where: { userId, dedupeKey: n.dedupeKey, readAt: null },
      select: { id: true },
    });
    if (existing) {
      await db.notification.update({ where: { id: existing.id }, data: { ...data, createdAt: new Date() } });
      return;
    }
  }
  await db.notification.create({ data: { ...data, userId, dedupeKey: n.dedupeKey ?? null } });
}

/** Same as notify, for code that must never fail because of a notification (logged instead). */
export function notifySafely(userId: string, n: Parameters<typeof notify>[1]): Promise<void> {
  return notify(userId, n).catch((err: unknown) => {
    console.error("[notifications] could not save:", err instanceof Error ? err.message : err);
  });
}

export const NOTIFICATIONS_PAGE_SIZE = 30;

export async function listNotifications(
  userId: string,
  before?: string | null,
): Promise<{ items: NotificationItem[]; nextBefore: string | null }> {
  const where: Prisma.NotificationWhereInput = { userId };
  if (before) {
    const d = new Date(before);
    if (Number.isNaN(d.getTime())) throw new AppError(ErrorCode.VALIDATION_ERROR, "Invalid cursor.", 400);
    where.createdAt = { lt: d };
  }
  const rows = await db.notification.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: NOTIFICATIONS_PAGE_SIZE + 1,
    select: { id: true, type: true, title: true, body: true, link: true, readAt: true, createdAt: true },
  });
  const more = rows.length > NOTIFICATIONS_PAGE_SIZE;
  const items = rows.slice(0, NOTIFICATIONS_PAGE_SIZE).map((r) => ({
    id: r.id,
    type: r.type,
    title: r.title,
    body: r.body,
    link: r.link,
    read: r.readAt !== null,
    createdAt: r.createdAt.toISOString(),
  }));
  return { items, nextBefore: more ? items[items.length - 1]!.createdAt : null };
}

/** Marks the given notifications (only the member's own), or all of them, as read. */
export async function markNotificationsRead(userId: string, ids: string[] | "ALL"): Promise<number> {
  const { count } = await db.notification.updateMany({
    where: { userId, readAt: null, ...(ids === "ALL" ? {} : { id: { in: ids } }) },
    data: { readAt: new Date() },
  });
  return count;
}

/** The two badges: the bell and Messages. Cheap enough to poll. */
export async function unreadCounts(userId: string): Promise<UnreadCounts> {
  const [notifications, a, b] = await Promise.all([
    db.notification.count({ where: { userId, readAt: null } }),
    db.conversation.aggregate({ where: { userAId: userId }, _sum: { aUnread: true } }),
    db.conversation.aggregate({ where: { userBId: userId }, _sum: { bUnread: true } }),
  ]);
  return { notifications, messages: (a._sum.aUnread ?? 0) + (b._sum.bUnread ?? 0) };
}

// ─── Email settings ──────────────────────────────────────────

const settingsSelect = {
  emailInterestReceived: true,
  emailInterestAccepted: true,
  emailNewMessage: true,
  emailProfileViewed: true,
  emailMembership: true,
} as const satisfies Prisma.UserSelect;

export async function getEmailSettings(userId: string): Promise<EmailSettings> {
  return db.user.findUniqueOrThrow({ where: { id: userId }, select: settingsSelect });
}

export async function updateEmailSettings(userId: string, patch: Partial<EmailSettings>): Promise<EmailSettings> {
  return db.user.update({ where: { id: userId }, data: patch, select: settingsSelect });
}

/** Where to send an email of this kind, or null if the member turned it off (or the account is not active). */
export async function emailRecipient(
  userId: string,
  setting: EmailSettingKey,
): Promise<{ email: string; firstName: string } | null> {
  const u = await db.user.findUnique({
    where: { id: userId },
    select: { email: true, status: true, ...settingsSelect, profile: { select: { firstName: true } } },
  });
  if (!u || u.status !== "ACTIVE" || !u[setting]) return null;
  return { email: u.email, firstName: u.profile?.firstName ?? "there" };
}
