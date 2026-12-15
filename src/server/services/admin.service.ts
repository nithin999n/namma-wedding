import "server-only";
import type { Prisma, ProfileStatus } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import { sendNotification } from "@/server/providers/email";
import { accountBlockedEmail, profileHiddenEmail, profileRestoredEmail } from "@/server/emails/notification-emails";

const DAY_MS = 24 * 60 * 60 * 1000;
/** How far back the admin's "new profiles" list goes. */
export const NEW_PROFILE_DAYS = 7;

export interface DashboardStats {
  totalMembers: number;
  newSignups7d: number;
  newProfiles7d: number;
  newPhotos7d: number;
  hiddenProfiles: number;
  openReports: number;
  paidMembers: number;
  revenuePaise: number;
}

/** Headline numbers for the admin dashboard. Admin accounts are never counted as members. */
export async function getDashboardStats(now = new Date()): Promise<DashboardStats> {
  const weekAgo = new Date(now.getTime() - 7 * DAY_MS);
  const members = { role: "USER" as const, status: { not: "DELETED" as const } };

  const [totalMembers, newSignups7d, newProfiles7d, newPhotos7d, hiddenProfiles, openReports, paid, revenue] = await Promise.all([
    db.user.count({ where: members }),
    db.user.count({ where: { ...members, createdAt: { gte: weekAgo } } }),
    db.profile.count({ where: { publishedAt: { gte: weekAgo }, status: { not: "DRAFT" } } }),
    db.photo.count({ where: { status: "LIVE", createdAt: { gte: weekAgo } } }),
    db.profile.count({ where: { status: "HIDDEN" } }),
    db.report.count({ where: { status: "OPEN" } }),
    db.subscription.groupBy({ by: ["userId"], where: { status: "ACTIVE", endsAt: { gt: now } } }),
    // Real money only: payments made through a test gateway (mock, PayU test mode) are left out.
    db.payment.aggregate({ where: { status: "SUCCESS", order: { isTest: false } }, _sum: { amountPaise: true } }),
  ]);

  return {
    totalMembers,
    newSignups7d,
    newProfiles7d,
    newPhotos7d,
    hiddenProfiles,
    openReports,
    paidMembers: paid.length,
    revenuePaise: revenue._sum.amountPaise ?? 0,
  };
}

// ─── New profiles (spot-check) ──────────────────────────────

export interface AdminProfile {
  id: string;
  profileCode: string;
  fullName: string;
  gender: "MALE" | "FEMALE";
  age: number;
  city: string | null;
  state: string | null;
  motherTongue: string;
  religion: string | null;
  occupation: string | null;
  highestEducation: string | null;
  aboutMe: string | null;
  email: string;
  status: ProfileStatus;
  /** Why it is hidden or blocked. */
  hiddenReason: string | null;
  publishedAt: string | null;
  createdFor: string;
  /** Main live photo, so the admin sees who it is. */
  photoId: string | null;
}

/** Add to a Profile select: the main photo an admin should see (removed photos are left out). */
export const adminPhotoSelect = {
  photos: { where: { status: "LIVE" }, orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], take: 1, select: { id: true } },
} satisfies Prisma.ProfileSelect;

export const adminProfileSelect = {
  id: true, profileCode: true, firstName: true, lastName: true, gender: true, dateOfBirth: true, city: true,
  state: true, motherTongue: true, religion: true, occupation: true, highestEducation: true, aboutMe: true,
  status: true, hiddenReason: true, publishedAt: true, profileCreatedFor: true, user: { select: { email: true } },
  ...adminPhotoSelect,
} satisfies Prisma.ProfileSelect;

function ageOn(dob: Date, now: Date): number {
  let age = now.getFullYear() - dob.getUTCFullYear();
  const m = now.getMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && now.getDate() < dob.getUTCDate())) age -= 1;
  return age;
}

export function toAdminProfile(r: Prisma.ProfileGetPayload<{ select: typeof adminProfileSelect }>, now = new Date()): AdminProfile {
  return {
    id: r.id,
    profileCode: r.profileCode,
    fullName: `${r.firstName} ${r.lastName}`.trim(),
    gender: r.gender,
    age: ageOn(r.dateOfBirth, now),
    city: r.city,
    state: r.state,
    motherTongue: r.motherTongue,
    religion: r.religion,
    occupation: r.occupation,
    highestEducation: r.highestEducation,
    aboutMe: r.aboutMe,
    email: r.user.email,
    status: r.status,
    hiddenReason: r.hiddenReason,
    publishedAt: r.publishedAt?.toISOString() ?? null,
    createdFor: r.profileCreatedFor,
    photoId: r.photos[0]?.id ?? null,
  };
}

/**
 * Profiles published in the last NEW_PROFILE_DAYS days, newest first, for the team to spot-check
 * (there is no pre-approval). Includes ones already hidden or blocked, so the list shows what was done.
 */
export async function listNewProfiles(limit = 50, now = new Date()): Promise<AdminProfile[]> {
  const since = new Date(now.getTime() - NEW_PROFILE_DAYS * DAY_MS);
  const rows = await db.profile.findMany({
    where: { publishedAt: { gte: since }, status: { not: "DRAFT" }, user: { status: { not: "DELETED" } } },
    orderBy: [{ publishedAt: "desc" }, { id: "asc" }],
    take: limit,
    select: adminProfileSelect,
  });
  return rows.map((r) => toAdminProfile(r, now));
}

// ─── Hide / block / restore ─────────────────────────────────

export type ModerationAction = "HIDE" | "BLOCK" | "RESTORE";

/**
 * One-click moderation of a profile:
 * - HIDE: out of search and matches until restored. The member is emailed; the account still works.
 * - BLOCK: hidden, and the account is blocked and signed out everywhere.
 * - RESTORE: back to how it was (live if it was ever published) and the account unblocked. On a live
 *   profile it just dismisses the open reports ("keep live").
 * Open reports on the profile are closed: resolved by hide/block, dismissed by restore.
 */
export async function moderateProfile(params: { adminId: string; profileId: string; action: ModerationAction }): Promise<{ status: ProfileStatus }> {
  const profile = await db.profile.findUnique({
    where: { id: params.profileId },
    select: {
      id: true, status: true, publishedAt: true, firstName: true, profileCode: true, userId: true,
      user: { select: { email: true, role: true, status: true, emailVerifiedAt: true } },
    },
  });
  if (!profile || profile.user.status === "DELETED") throw new AppError(ErrorCode.NOT_FOUND, "Profile not found.", 404);
  if (profile.user.role === "ADMIN") throw new AppError(ErrorCode.FORBIDDEN, "Admin accounts cannot be moderated here.", 403);

  const now = new Date();
  const recipient = { to: profile.user.email, name: profile.firstName, profileCode: profile.profileCode };
  const closeReports = (status: "RESOLVED" | "DISMISSED", note: string) =>
    db.report.updateMany({
      where: { reportedId: profile.userId, status: "OPEN" },
      data: { status, adminNote: note, resolvedById: params.adminId, resolvedAt: now },
    });
  const by = { moderatedAt: now, moderatedById: params.adminId };

  if (params.action === "HIDE") {
    if (profile.status !== "LIVE") {
      throw new AppError(ErrorCode.CONFLICT, profile.status === "DRAFT" ? "This profile is not published, so it is not shown anyway." : "This profile is already hidden.", 409);
    }
    await db.$transaction([
      db.profile.update({ where: { id: profile.id }, data: { status: "HIDDEN", hiddenReason: "Hidden by our team", ...by } }),
      closeReports("RESOLVED", "Profile hidden"),
    ]);
    sendNotification(profileHiddenEmail(recipient));
    return { status: "HIDDEN" };
  }

  if (params.action === "BLOCK") {
    if (profile.status === "BLOCKED") throw new AppError(ErrorCode.CONFLICT, "This profile is already blocked.", 409);
    await db.$transaction([
      db.profile.update({ where: { id: profile.id }, data: { status: "BLOCKED", hiddenReason: "Blocked by our team", ...by } }),
      // Blocked accounts cannot log in, and every existing session stops working at once.
      db.user.update({
        where: { id: profile.userId },
        data: { status: "BLOCKED", blockedReason: "Profile blocked by our team", tokenVersion: { increment: 1 } },
      }),
      closeReports("RESOLVED", "Profile and account blocked"),
    ]);
    sendNotification(accountBlockedEmail(recipient));
    return { status: "BLOCKED" };
  }

  // RESTORE
  if (profile.status === "LIVE" || profile.status === "DRAFT") {
    const { count } = await closeReports("DISMISSED", "Checked: no action needed");
    if (count === 0) throw new AppError(ErrorCode.CONFLICT, "This profile is not hidden or blocked.", 409);
    return { status: profile.status };
  }
  const status: ProfileStatus = profile.publishedAt ? "LIVE" : "DRAFT";
  await db.$transaction([
    db.profile.update({ where: { id: profile.id }, data: { status, hiddenReason: null, ...by } }),
    ...(profile.user.status === "BLOCKED"
      ? [db.user.update({ where: { id: profile.userId }, data: { status: profile.user.emailVerifiedAt ? "ACTIVE" : "PENDING_VERIFICATION", blockedReason: null } })]
      : []),
    closeReports("DISMISSED", "Profile restored"),
  ]);
  sendNotification(profileRestoredEmail({ ...recipient, live: status === "LIVE" }));
  return { status };
}

// ─── Recent members and plans (read-only overviews) ─────────

export interface RecentMember {
  id: string;
  email: string;
  name: string | null;
  profileCode: string | null;
  profileStatus: ProfileStatus | null;
  status: "PENDING_VERIFICATION" | "ACTIVE" | "BLOCKED" | "DELETED";
  createdAt: string;
  photoId: string | null;
}

export async function listRecentMembers(limit = 8): Promise<RecentMember[]> {
  const rows = await db.user.findMany({
    where: { role: "USER", status: { not: "DELETED" } },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: {
      id: true, email: true, status: true, createdAt: true,
      profile: { select: { firstName: true, lastName: true, profileCode: true, status: true, ...adminPhotoSelect } },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    email: r.email,
    name: r.profile ? `${r.profile.firstName} ${r.profile.lastName}`.trim() : null,
    profileCode: r.profile?.profileCode ?? null,
    profileStatus: r.profile?.status ?? null,
    status: r.status,
    createdAt: r.createdAt.toISOString(),
    photoId: r.profile?.photos[0]?.id ?? null,
  }));
}

export interface AdminPlanRow {
  id: string;
  name: string;
  pricePaise: number;
  durationDays: number;
  contactViewLimit: number;
  badge: string | null;
  isActive: boolean;
  activeMembers: number;
}

export async function listPlansForAdmin(now = new Date()): Promise<AdminPlanRow[]> {
  const plans = await db.plan.findMany({
    orderBy: [{ isActive: "desc" }, { sortOrder: "asc" }],
    select: {
      id: true, name: true, pricePaise: true, durationDays: true, contactViewLimit: true, badge: true, isActive: true,
      _count: { select: { subscriptions: { where: { status: "ACTIVE", endsAt: { gt: now } } } } },
    },
  });
  return plans.map(({ _count, ...p }) => ({ ...p, activeMembers: _count.subscriptions }));
}
