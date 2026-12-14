import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import { sendNotification } from "@/server/providers/email";
import { profileApprovedEmail, profileRejectedEmail } from "@/server/emails/notification-emails";

export interface DashboardStats {
  totalMembers: number;
  newSignups7d: number;
  pendingProfiles: number;
  pendingPhotos: number;
  openReports: number;
  paidMembers: number;
  revenuePaise: number;
}

/** Headline numbers for the admin dashboard. Admin accounts are never counted as members. */
export async function getDashboardStats(now = new Date()): Promise<DashboardStats> {
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const members = { role: "USER" as const, status: { not: "DELETED" as const } };

  const [totalMembers, newSignups7d, pendingProfiles, pendingPhotos, openReports, paid, revenue] = await Promise.all([
    db.user.count({ where: members }),
    db.user.count({ where: { ...members, createdAt: { gte: weekAgo } } }),
    db.profile.count({ where: { status: "PENDING_REVIEW" } }),
    db.photo.count({ where: { status: "PENDING" } }),
    db.report.count({ where: { status: "OPEN" } }),
    db.subscription.groupBy({ by: ["userId"], where: { status: "ACTIVE", endsAt: { gt: now } } }),
    // Real money only: payments made through a test gateway (mock, PayU test mode) are left out.
    db.payment.aggregate({ where: { status: "SUCCESS", order: { isTest: false } }, _sum: { amountPaise: true } }),
  ]);

  return {
    totalMembers,
    newSignups7d,
    pendingProfiles,
    pendingPhotos,
    openReports,
    paidMembers: paid.length,
    revenuePaise: revenue._sum.amountPaise ?? 0,
  };
}

// ─── Profile review queue ───────────────────────────────────

export interface PendingProfile {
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
  submittedAt: string | null;
  createdFor: string;
  /** Main photo (pending or approved) so the reviewer sees who it is. */
  photoId: string | null;
}

/** Add to a Profile select: the main photo an admin should see (any status except rejected). */
const adminPhotoSelect = {
  photos: { where: { status: { not: "REJECTED" } }, orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], take: 1, select: { id: true } },
} satisfies Prisma.ProfileSelect;

function ageOn(dob: Date, now: Date): number {
  let age = now.getFullYear() - dob.getUTCFullYear();
  const m = now.getMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && now.getDate() < dob.getUTCDate())) age -= 1;
  return age;
}

/** Oldest submissions first, so nobody waits too long. Admin-only data (includes the member's email). */
export async function listPendingProfiles(limit = 20, now = new Date()): Promise<PendingProfile[]> {
  const rows = await db.profile.findMany({
    where: { status: "PENDING_REVIEW", user: { status: "ACTIVE" } },
    orderBy: [{ submittedAt: "asc" }, { createdAt: "asc" }],
    take: limit,
    select: {
      id: true, profileCode: true, firstName: true, lastName: true, gender: true, dateOfBirth: true, city: true,
      state: true, motherTongue: true, religion: true, occupation: true, highestEducation: true, aboutMe: true,
      submittedAt: true, profileCreatedFor: true, user: { select: { email: true } }, ...adminPhotoSelect,
    },
  });
  return rows.map((r) => ({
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
    submittedAt: r.submittedAt?.toISOString() ?? null,
    createdFor: r.profileCreatedFor,
    photoId: r.photos[0]?.id ?? null,
  }));
}

/** Approve, or reject with a reason the member will see in their account. */
export async function reviewProfile(params: {
  adminId: string;
  profileId: string;
  decision: "APPROVE" | "REJECT";
  reason?: string | null;
}): Promise<void> {
  const profile = await db.profile.findUnique({ where: { id: params.profileId }, select: { status: true } });
  if (!profile) throw new AppError(ErrorCode.NOT_FOUND, "Profile not found.", 404);
  if (profile.status !== "PENDING_REVIEW") {
    throw new AppError(ErrorCode.CONFLICT, "This profile is no longer waiting for review.", 409);
  }
  const reason = params.reason?.trim() || null;
  if (params.decision === "REJECT" && !reason) {
    throw new AppError(ErrorCode.VALIDATION_ERROR, "Please give a reason so the member knows what to change.", 400, {
      fields: { reason: "Required when rejecting" },
    });
  }
  const reviewed = await db.profile.update({
    where: { id: params.profileId },
    data: {
      status: params.decision === "APPROVE" ? "APPROVED" : "REJECTED",
      rejectionReason: params.decision === "REJECT" ? reason : null,
      reviewedAt: new Date(),
      reviewedById: params.adminId,
    },
    select: { firstName: true, profileCode: true, user: { select: { email: true } } },
  });

  const recipient = { to: reviewed.user.email, name: reviewed.firstName, profileCode: reviewed.profileCode };
  sendNotification(
    params.decision === "APPROVE"
      ? profileApprovedEmail(recipient)
      : profileRejectedEmail({ ...recipient, reason: reason ?? "" }),
  );
}

// ─── Recent members and plans (read-only overviews) ─────────

export interface RecentMember {
  id: string;
  email: string;
  name: string | null;
  profileCode: string | null;
  profileStatus: "DRAFT" | "PENDING_REVIEW" | "APPROVED" | "REJECTED" | null;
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
