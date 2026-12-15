import "server-only";
import { db } from "@/server/db";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import { normalizeIndianMobile } from "@/lib/phone";
import type { UserSearch } from "@/lib/validation/admin";
import { sendNotification } from "@/server/providers/email";
import { accountDeletedEmail } from "@/server/emails/notification-emails";
import { adminLogCreate, logAdminAction } from "@/server/services/admin-log.service";
import { clearRateLimitsForEmail } from "@/server/services/rate-limit.service";
import { resendVerification } from "@/server/services/auth.service";
import { revalidateShowcase } from "@/server/services/showcase.service";
import { adminPhotoSelect } from "@/server/services/admin.service";
import type { Prisma, ProfileStatus, UserStatus } from "@/generated/prisma/client";

/** Admin: find members, see everything about one, and act on the account. Every action goes to the action log. */

export const USERS_PAGE_SIZE = 25;

export interface AdminUserRow {
  id: string;
  email: string;
  phone: string | null;
  phoneVerified: boolean;
  name: string | null;
  profileCode: string | null;
  profileStatus: ProfileStatus | null;
  status: UserStatus;
  isDemo: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  photoId: string | null;
  paid: boolean;
}

const rowSelect = {
  id: true, email: true, phone: true, phoneVerifiedAt: true, status: true, isDemo: true, createdAt: true, lastLoginAt: true,
  profile: { select: { firstName: true, lastName: true, profileCode: true, status: true, ...adminPhotoSelect } },
} satisfies Prisma.UserSelect;

function toRow(r: Prisma.UserGetPayload<{ select: typeof rowSelect }>, paidIds: Set<string>): AdminUserRow {
  return {
    id: r.id,
    email: r.email,
    phone: r.phone,
    phoneVerified: r.phoneVerifiedAt !== null,
    name: r.profile ? `${r.profile.firstName} ${r.profile.lastName}`.trim() : null,
    profileCode: r.profile?.profileCode ?? null,
    profileStatus: r.profile?.status ?? null,
    status: r.status,
    isDemo: r.isDemo,
    createdAt: r.createdAt.toISOString(),
    lastLoginAt: r.lastLoginAt?.toISOString() ?? null,
    photoId: r.profile?.photos[0]?.id ?? null,
    paid: paidIds.has(r.id),
  };
}

/** What the search box matches: profile ID (NW123456), a phone number, an email, or a first / last / full name. */
function searchWhere(q: string): Prisma.UserWhereInput {
  const code = q.toUpperCase().replace(/\s+/g, "");
  if (/^NW\d{4,8}$/.test(code)) return { profile: { profileCode: code } };
  const phone = normalizeIndianMobile(q);
  if (phone) return { phone };
  const digits = q.replace(/\D/g, "");
  const or: Prisma.UserWhereInput[] = [{ email: { contains: q.toLowerCase() } }];
  if (digits.length >= 4 && digits.length === q.replace(/[\s+-]/g, "").length) {
    // Part of a number: match on the stored "+91 98765 43210" (spaces kept after the 5th digit).
    const last = digits.slice(-5);
    or.push({ phone: { contains: last } });
  }
  const words = q.split(/\s+/).filter(Boolean).slice(0, 3);
  if (words.length > 1) {
    or.push({ profile: { AND: [{ firstName: { contains: words[0] } }, { lastName: { contains: words.slice(1).join(" ") } }] } });
  }
  or.push({ profile: { firstName: { contains: q } } }, { profile: { lastName: { contains: q } } });
  return { OR: or };
}

async function paidUserIds(ids: string[], now = new Date()): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const subs = await db.subscription.findMany({
    where: { userId: { in: ids }, status: "ACTIVE", startsAt: { lte: now }, endsAt: { gt: now } },
    select: { userId: true },
  });
  return new Set(subs.map((s) => s.userId));
}

export async function searchUsers(f: UserSearch): Promise<{ items: AdminUserRow[]; total: number; page: number; pageCount: number }> {
  const and: Prisma.UserWhereInput[] = [{ role: "USER" }];
  if (f.q) and.push(searchWhere(f.q));
  if (f.status) and.push({ status: f.status });
  else and.push({ status: { not: "DELETED" } });
  const where = { AND: and };
  const [total, rows] = await Promise.all([
    db.user.count({ where }),
    db.user.findMany({ where, select: rowSelect, orderBy: [{ createdAt: "desc" }, { id: "asc" }], skip: (f.page - 1) * USERS_PAGE_SIZE, take: USERS_PAGE_SIZE }),
  ]);
  const paid = await paidUserIds(rows.map((r) => r.id));
  return { items: rows.map((r) => toRow(r, paid)), total, page: f.page, pageCount: Math.max(1, Math.ceil(total / USERS_PAGE_SIZE)) };
}

export interface AdminUserDetail extends AdminUserRow {
  profileId: string | null;
  blockedReason: string | null;
  deletedAt: string | null;
  emailVerifiedAt: string | null;
  hiddenReason: string | null;
  publishedAt: string | null;
  gender: "MALE" | "FEMALE" | null;
  dateOfBirth: string | null;
  city: string | null;
  showInPreview: boolean;
  photoIds: string[];
  reportsAgainst: Array<{ id: string; reason: string; status: string; details: string | null; createdAt: string; reporter: string }>;
  reportsMade: number;
  orders: Array<{ id: string; createdAt: string; amountPaise: number; status: string; provider: string; isTest: boolean; plan: string }>;
  membership: { planName: string; endsAt: string; contactViewsUsed: number; contactViewLimit: number } | null;
}

export async function getUserDetail(userId: string, now = new Date()): Promise<AdminUserDetail | null> {
  const u = await db.user.findUnique({
    where: { id: userId },
    select: {
      ...rowSelect,
      role: true, blockedReason: true, deletedAt: true, emailVerifiedAt: true,
      profile: {
        select: {
          id: true, firstName: true, lastName: true, profileCode: true, status: true, hiddenReason: true, publishedAt: true,
          gender: true, dateOfBirth: true, city: true, showInPreview: true,
          photos: { where: { status: "LIVE" }, orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], select: { id: true } },
        },
      },
      reportsAgainst: {
        orderBy: { createdAt: "desc" },
        take: 50,
        select: { id: true, reason: true, status: true, details: true, createdAt: true, reporter: { select: { email: true, profile: { select: { profileCode: true } } } } },
      },
      _count: { select: { reportsMade: true } },
      orders: {
        orderBy: { createdAt: "desc" },
        take: 20,
        select: { id: true, createdAt: true, amountPaise: true, status: true, provider: true, isTest: true, plan: { select: { name: true } } },
      },
      subscriptions: {
        where: { status: "ACTIVE", startsAt: { lte: now }, endsAt: { gt: now } },
        orderBy: { endsAt: "desc" },
        take: 1,
        select: { endsAt: true, contactViewsUsed: true, contactViewLimit: true, plan: { select: { name: true } } },
      },
    },
  });
  if (!u || u.role !== "USER") return null;
  const sub = u.subscriptions[0];
  const p = u.profile;
  return {
    id: u.id,
    email: u.email,
    phone: u.phone,
    phoneVerified: u.phoneVerifiedAt !== null,
    name: p ? `${p.firstName} ${p.lastName}`.trim() : null,
    profileCode: p?.profileCode ?? null,
    profileStatus: p?.status ?? null,
    status: u.status,
    isDemo: u.isDemo,
    createdAt: u.createdAt.toISOString(),
    lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
    photoId: p?.photos[0]?.id ?? null,
    paid: Boolean(sub),
    profileId: p?.id ?? null,
    blockedReason: u.blockedReason,
    deletedAt: u.deletedAt?.toISOString() ?? null,
    emailVerifiedAt: u.emailVerifiedAt?.toISOString() ?? null,
    hiddenReason: p?.hiddenReason ?? null,
    publishedAt: p?.publishedAt?.toISOString() ?? null,
    gender: p?.gender ?? null,
    dateOfBirth: p?.dateOfBirth.toISOString().slice(0, 10) ?? null,
    city: p?.city ?? null,
    showInPreview: p?.showInPreview ?? false,
    photoIds: p?.photos.map((x) => x.id) ?? [],
    reportsAgainst: u.reportsAgainst.map((r) => ({
      id: r.id,
      reason: r.reason,
      status: r.status,
      details: r.details,
      createdAt: r.createdAt.toISOString(),
      reporter: r.reporter.profile?.profileCode ?? r.reporter.email,
    })),
    reportsMade: u._count.reportsMade,
    orders: u.orders.map((o) => ({
      id: o.id,
      createdAt: o.createdAt.toISOString(),
      amountPaise: o.amountPaise,
      status: o.status,
      provider: o.provider,
      isTest: o.isTest,
      plan: o.plan.name,
    })),
    membership: sub ? { planName: sub.plan.name, endsAt: sub.endsAt.toISOString(), contactViewsUsed: sub.contactViewsUsed, contactViewLimit: sub.contactViewLimit } : null,
  };
}

async function memberOrThrow(userId: string) {
  const u = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, phone: true, role: true, status: true, profile: { select: { id: true, firstName: true, profileCode: true } } },
  });
  if (!u || u.role !== "USER") throw new AppError(ErrorCode.NOT_FOUND, "Member not found.", 404);
  return u;
}

/**
 * Soft delete: the account can no longer log in and the profile is shown nowhere, but payment records stay.
 * The email and phone number are released (replaced with placeholders) so the person can register again;
 * the action log keeps who it was.
 */
export async function softDeleteUser(params: { adminId: string; userId: string; reason?: string | null }): Promise<void> {
  const u = await memberOrThrow(params.userId);
  if (u.status === "DELETED") throw new AppError(ErrorCode.CONFLICT, "This account is already deleted.", 409);
  const reason = params.reason?.trim() || null;
  await db.$transaction([
    db.user.update({
      where: { id: u.id },
      data: {
        status: "DELETED",
        deletedAt: new Date(),
        email: `deleted-${u.id}@deleted.nammawedding.invalid`,
        phone: null,
        phoneVerifiedAt: null,
        tokenVersion: { increment: 1 },
        blockedReason: reason ? `Deleted: ${reason}`.slice(0, 500) : "Deleted by our team",
      },
    }),
    ...(u.profile ? [db.profile.update({ where: { id: u.profile.id }, data: { showInPreview: false, showPhotoToVisitors: false } })] : []),
    // Their open reports against others stay; reports against them are closed.
    db.report.updateMany({ where: { reportedId: u.id, status: "OPEN" }, data: { status: "RESOLVED", adminNote: "Account deleted", resolvedById: params.adminId, resolvedAt: new Date() } }),
    adminLogCreate({
      adminId: params.adminId,
      action: "USER_DELETE",
      targetUserId: u.id,
      targetLabel: u.profile?.profileCode ?? null,
      detail: `Email at deletion: ${u.email}${u.phone ? ` · phone ${u.phone}` : ""}${reason ? ` · reason: ${reason}` : ""}`,
    }),
  ]);
  revalidateShowcase();
  sendNotification(accountDeletedEmail({ to: u.email, name: u.profile?.firstName ?? "there" }));
}

export async function resetUserRateLimits(params: { adminId: string; userId: string }): Promise<number> {
  const u = await memberOrThrow(params.userId);
  const cleared = await clearRateLimitsForEmail(u.email);
  await logAdminAction({ adminId: params.adminId, action: "RATE_LIMIT_RESET", targetUserId: u.id, targetLabel: u.profile?.profileCode ?? null, detail: `${cleared} limit(s) cleared` });
  return cleared;
}

/** Email a new verification code to a member who never verified their email. */
export async function adminResendVerification(params: { adminId: string; userId: string }): Promise<void> {
  const u = await memberOrThrow(params.userId);
  if (u.status !== "PENDING_VERIFICATION") throw new AppError(ErrorCode.CONFLICT, "This member's email is already verified.", 409);
  await resendVerification(u.email);
  await logAdminAction({ adminId: params.adminId, action: "VERIFICATION_RESENT", targetUserId: u.id, targetLabel: u.profile?.profileCode ?? null });
}
