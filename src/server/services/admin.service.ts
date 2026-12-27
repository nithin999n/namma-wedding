import "server-only";
import type { Prisma, ProfileStatus } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import { isAdminRole } from "@/lib/roles";
import { sendNotification } from "@/server/providers/email";
import { accountActivatedEmail, accountDisabledEmail, memberWarningEmail, profileHiddenEmail, profileRestoredEmail } from "@/server/emails/notification-emails";
import { adminLogCreate, adminLogRow, type AdminActionType } from "@/server/services/admin-log.service";
import { revalidateShowcase } from "@/server/services/showcase.service";

const DAY_MS = 24 * 60 * 60 * 1000;
/** How far back the admin's "new profiles" list goes. */
export const NEW_PROFILE_DAYS = 7;

export interface DashboardStats {
  totalMembers: number;
  /** Members (active accounts) who logged in during the last 30 days. */
  activeMembers30d: number;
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

  const monthAgo = new Date(now.getTime() - 30 * DAY_MS);
  const [totalMembers, activeMembers30d, newSignups7d, newProfiles7d, newPhotos7d, hiddenProfiles, openReports, paid, revenue] = await Promise.all([
    db.user.count({ where: members }),
    db.user.count({ where: { role: "USER", status: "ACTIVE", lastLoginAt: { gte: monthAgo } } }),
    db.user.count({ where: { ...members, createdAt: { gte: weekAgo } } }),
    db.profile.count({ where: { publishedAt: { gte: weekAgo }, status: { not: "DRAFT" } } }),
    db.photo.count({ where: { status: "LIVE", createdAt: { gte: weekAgo } } }),
    db.profile.count({ where: { status: "HIDDEN" } }),
    db.report.count({ where: { status: "OPEN" } }),
    // Paid right now (a renewal that starts later is not counted twice, nor before it starts).
    db.subscription.groupBy({ by: ["userId"], where: { status: "ACTIVE", startsAt: { lte: now }, endsAt: { gt: now }, user: { role: "USER" } } }),
    // Real money only: payments made through a test gateway (mock, PayU test mode) are left out.
    db.payment.aggregate({ where: { status: "SUCCESS", order: { isTest: false } }, _sum: { amountPaise: true } }),
  ]);

  return {
    totalMembers,
    activeMembers30d,
    newSignups7d,
    newProfiles7d,
    newPhotos7d,
    hiddenProfiles,
    openReports,
    paidMembers: paid.length,
    revenuePaise: revenue._sum.amountPaise ?? 0,
  };
}

/** "2026-12-15" for a moment, in India time (the dashboard counts IST days). */
const istDay = (d: Date) => new Date(d.getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);

/** New member accounts per IST day for the last `days` days (oldest first, today last; days with none are 0). */
export async function signupsPerDay(days = 30, now = new Date()): Promise<Array<{ day: string; count: number }>> {
  const todayIst = istDay(now);
  const start = new Date(new Date(`${todayIst}T00:00:00+05:30`).getTime() - (days - 1) * DAY_MS);
  const rows = await db.user.findMany({ where: { role: "USER", createdAt: { gte: start } }, select: { createdAt: true } });
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(istDay(r.createdAt), (counts.get(istDay(r.createdAt)) ?? 0) + 1);
  return Array.from({ length: days }, (_, i) => {
    const day = istDay(new Date(start.getTime() + i * DAY_MS + 12 * 60 * 60 * 1000));
    return { day, count: counts.get(day) ?? 0 };
  });
}

export interface FunnelStep {
  key: "registered" | "verified" | "live" | "paid";
  label: string;
  count: number;
}

/** How far members get: registered → email verified → profile published → paid (real money only, never test payments). */
export async function memberFunnel(): Promise<FunnelStep[]> {
  const members = { role: "USER" as const, status: { not: "DELETED" as const } };
  const verified = { ...members, emailVerifiedAt: { not: null } };
  const [registered, verifiedCount, live, paid] = await Promise.all([
    db.user.count({ where: members }),
    db.user.count({ where: verified }),
    db.user.count({ where: { ...verified, profile: { publishedAt: { not: null } } } }),
    db.user.count({ where: { ...verified, orders: { some: { status: "PAID", isTest: false } } } }),
  ]);
  return [
    { key: "registered", label: "Registered", count: registered },
    { key: "verified", label: "Email verified", count: verifiedCount },
    { key: "live", label: "Profile live", count: live },
    { key: "paid", label: "Paid", count: paid },
  ];
}

// ─── New profiles (spot-check) ──────────────────────────────

export interface AdminProfile {
  id: string;
  userId: string;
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
  id: true, userId: true, profileCode: true, firstName: true, lastName: true, gender: true, dateOfBirth: true, city: true,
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
    userId: r.userId,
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

// ─── Hide / block / restore / warn / resolve ─────────────────

export type ModerationAction = "HIDE" | "BLOCK" | "RESTORE" | "WARN" | "RESOLVE";

/**
 * One-click moderation of a profile (every action is written to the admin action log):
 * - HIDE: out of search and matches until restored. The member is emailed; the account still works.
 * - BLOCK: hidden, and the account is blocked and signed out everywhere.
 * - RESTORE: back to how it was (live if it was ever published) and the account unblocked. On a live
 *   profile it just dismisses the open reports ("keep live").
 * - WARN: the member is emailed a warning (with an optional note); the profile stays as it is; reports resolved.
 * - RESOLVE: the open reports are marked resolved without changing the profile.
 * Open reports on the profile are closed: resolved by hide / block / warn / resolve, dismissed by restore.
 */
export async function moderateProfile(params: {
  adminId: string;
  profileId: string;
  action: ModerationAction;
  note?: string | null;
}): Promise<{ status: ProfileStatus }> {
  const profile = await db.profile.findUnique({
    where: { id: params.profileId },
    select: {
      id: true, status: true, publishedAt: true, firstName: true, profileCode: true, userId: true,
      user: { select: { email: true, role: true, status: true, emailVerifiedAt: true } },
    },
  });
  if (!profile || profile.user.status === "DELETED") throw new AppError(ErrorCode.NOT_FOUND, "Profile not found.", 404);
  if (isAdminRole(profile.user.role)) throw new AppError(ErrorCode.FORBIDDEN, "Admin accounts cannot be moderated here.", 403);

  const now = new Date();
  const note = params.note?.trim() || null;
  const recipient = { to: profile.user.email, name: profile.firstName, profileCode: profile.profileCode };
  const closeReports = (status: "RESOLVED" | "DISMISSED", text: string) =>
    db.report.updateMany({
      where: { reportedId: profile.userId, status: "OPEN" },
      data: { status, adminNote: note ? `${text}: ${note}`.slice(0, 1000) : text, resolvedById: params.adminId, resolvedAt: now },
    });
  const log = (action: AdminActionType, detail?: string | null) =>
    adminLogCreate({ adminId: params.adminId, action, targetUserId: profile.userId, targetLabel: profile.profileCode, detail: detail ?? note });
  const by = { moderatedAt: now, moderatedById: params.adminId };

  if (params.action === "HIDE") {
    if (profile.status !== "LIVE") {
      throw new AppError(ErrorCode.CONFLICT, profile.status === "DRAFT" ? "This profile is not published, so it is not shown anyway." : "This profile is already hidden.", 409);
    }
    await db.$transaction([
      db.profile.update({ where: { id: profile.id }, data: { status: "HIDDEN", hiddenReason: note ? `Hidden by our team: ${note}`.slice(0, 500) : "Hidden by our team", ...by } }),
      closeReports("RESOLVED", "Profile hidden"),
      log("PROFILE_HIDE"),
    ]);
    revalidateShowcase();
    sendNotification(profileHiddenEmail(recipient));
    return { status: "HIDDEN" };
  }

  // The same as "Disable account" on the member page.
  if (params.action === "BLOCK") {
    await disableMember({ adminId: params.adminId, userId: profile.userId, reason: note ?? "Your profile does not follow our terms of use." });
    return { status: "BLOCKED" };
  }

  if (params.action === "WARN" || params.action === "RESOLVE") {
    const warn = params.action === "WARN";
    const closed = await db.$transaction(async (tx) => {
      const r = await tx.report.updateMany({
        where: { reportedId: profile.userId, status: "OPEN" },
        data: {
          status: "RESOLVED",
          adminNote: (note ? `${warn ? "Member warned" : "Resolved"}: ${note}` : warn ? "Member warned" : "Resolved").slice(0, 1000),
          resolvedById: params.adminId,
          resolvedAt: now,
        },
      });
      // A warning can be sent without reports; "mark resolved" needs something to resolve.
      if (warn || r.count > 0) {
        await tx.adminAction.create({
          data: { adminId: params.adminId, action: warn ? "MEMBER_WARNED" : "REPORTS_RESOLVED", targetUserId: profile.userId, targetLabel: profile.profileCode, detail: note },
        });
      }
      return r.count;
    });
    if (!warn && closed === 0) throw new AppError(ErrorCode.CONFLICT, "There are no open reports on this profile.", 409);
    if (warn) sendNotification(memberWarningEmail({ ...recipient, note }));
    return { status: profile.status };
  }

  // RESTORE
  if (profile.status === "LIVE" || profile.status === "DRAFT") {
    const count = await db.$transaction(async (tx) => {
      const r = await tx.report.updateMany({
        where: { reportedId: profile.userId, status: "OPEN" },
        data: { status: "DISMISSED", adminNote: "Checked: no action needed", resolvedById: params.adminId, resolvedAt: now },
      });
      if (r.count > 0) {
        await tx.adminAction.create({
          data: { adminId: params.adminId, action: "REPORTS_DISMISSED", targetUserId: profile.userId, targetLabel: profile.profileCode, detail: note },
        });
      }
      return r.count;
    });
    if (count === 0) throw new AppError(ErrorCode.CONFLICT, "This profile is not hidden or blocked.", 409);
    return { status: profile.status };
  }
  // A blocked profile belongs to a disabled account: activating it brings both back.
  if (profile.status === "BLOCKED" && profile.user.status === "BLOCKED") {
    return { status: (await activateMember({ adminId: params.adminId, userId: profile.userId })).profileStatus ?? "DRAFT" };
  }
  const status: ProfileStatus = profile.publishedAt ? "LIVE" : "DRAFT";
  await db.$transaction([
    db.profile.update({ where: { id: profile.id }, data: { status, hiddenReason: null, ...by } }),
    closeReports("DISMISSED", "Profile restored"),
    log("PROFILE_RESTORE", "Profile shown again"),
  ]);
  revalidateShowcase();
  sendNotification(profileRestoredEmail({ ...recipient, live: status === "LIVE" }));
  return { status };
}

// ─── Disable / activate an account ───────────────────────────

async function memberAccount(userId: string) {
  const u = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true, email: true, role: true, status: true, emailVerifiedAt: true,
      profile: { select: { id: true, status: true, firstName: true, profileCode: true, publishedAt: true, pausedAt: true } },
    },
  });
  if (!u || u.role !== "USER" || u.status === "DELETED") throw new AppError(ErrorCode.NOT_FOUND, "Member not found.", 404);
  return u;
}

/**
 * Disables an account, with a reason the member is emailed: logged out everywhere at once, cannot log in, and out
 * of search. A profile the team had already hidden stays marked hidden, so activating the account later does not
 * undo that decision. Open reports are resolved.
 */
export async function disableMember(params: { adminId: string; userId: string; reason: string }): Promise<void> {
  const u = await memberAccount(params.userId);
  const now = new Date();
  await db.$transaction(async (tx) => {
    const { count } = await tx.user.updateMany({
      where: { id: u.id, status: { in: ["ACTIVE", "PENDING_VERIFICATION"] } },
      data: { status: "BLOCKED", blockedReason: params.reason.slice(0, 500), tokenVersion: { increment: 1 } },
    });
    if (count !== 1) throw new AppError(ErrorCode.CONFLICT, "This account is already disabled.", 409);
    await tx.profile.updateMany({
      where: { userId: u.id, status: { in: ["LIVE", "DRAFT"] } },
      data: { status: "BLOCKED", hiddenReason: "Account disabled by our team", moderatedAt: now, moderatedById: params.adminId },
    });
    await tx.report.updateMany({
      where: { reportedId: u.id, status: "OPEN" },
      data: { status: "RESOLVED", adminNote: `Account disabled: ${params.reason}`.slice(0, 1000), resolvedById: params.adminId, resolvedAt: now },
    });
    await tx.adminAction.create({
      data: adminLogRow({ adminId: params.adminId, action: "MEMBER_DISABLE", targetUserId: u.id, targetLabel: u.profile?.profileCode, detail: `Reason: ${params.reason}` }),
    });
  });
  revalidateShowcase();
  sendNotification(accountDisabledEmail({ to: u.email, name: u.profile?.firstName ?? "there", profileCode: u.profile?.profileCode ?? null, reason: params.reason }));
}

/** Undoes disableMember: the member can log in again and the profile is back as it was. The member is emailed. */
export async function activateMember(params: { adminId: string; userId: string }): Promise<{ profileStatus: ProfileStatus | null }> {
  const u = await memberAccount(params.userId);
  const p = u.profile;
  const profileStatus: ProfileStatus | null = p ? (p.status === "BLOCKED" ? (p.publishedAt ? "LIVE" : "DRAFT") : p.status) : null;
  await db.$transaction(async (tx) => {
    const { count } = await tx.user.updateMany({
      where: { id: u.id, status: "BLOCKED" },
      data: { status: u.emailVerifiedAt ? "ACTIVE" : "PENDING_VERIFICATION", blockedReason: null },
    });
    if (count !== 1) throw new AppError(ErrorCode.CONFLICT, "This account is not disabled.", 409);
    if (p?.status === "BLOCKED" && profileStatus) {
      await tx.profile.update({ where: { id: p.id }, data: { status: profileStatus, hiddenReason: null, moderatedAt: new Date(), moderatedById: params.adminId } });
    }
    await tx.adminAction.create({ data: adminLogRow({ adminId: params.adminId, action: "MEMBER_ACTIVATE", targetUserId: u.id, targetLabel: p?.profileCode }) });
  });
  revalidateShowcase();
  sendNotification(
    accountActivatedEmail({ to: u.email, name: p?.firstName ?? "there", profileCode: p?.profileCode ?? null, live: profileStatus === "LIVE" && !p?.pausedAt }),
  );
  return { profileStatus };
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
