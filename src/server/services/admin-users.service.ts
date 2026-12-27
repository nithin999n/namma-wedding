import "server-only";
import { db } from "@/server/db";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import { normalizeIndianMobile } from "@/lib/phone";
import { istDayStart } from "@/lib/time";
import type { UserSearch } from "@/lib/validation/admin";
import { LABELS } from "@/lib/validation/profile";
import { PROFILE_CREATED_FOR_LABELS } from "@/lib/validation/auth";
import { ageFrom } from "@/lib/profile-format";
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
  gender: "MALE" | "FEMALE" | null;
  dateOfBirth: string | null;
  city: string | null;
}

const rowSelect = {
  id: true, email: true, phone: true, phoneVerifiedAt: true, status: true, isDemo: true, createdAt: true, lastLoginAt: true,
  profile: { select: { firstName: true, lastName: true, profileCode: true, status: true, gender: true, dateOfBirth: true, city: true, ...adminPhotoSelect } },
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
    gender: r.profile?.gender ?? null,
    dateOfBirth: r.profile?.dateOfBirth.toISOString().slice(0, 10) ?? null,
    city: r.profile?.city ?? null,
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

type MemberFilter = Omit<UserSearch, "page">;

/** Members matching the admin's filters. Deleted accounts only when asked for. */
function membersWhere(f: MemberFilter): Prisma.UserWhereInput {
  const and: Prisma.UserWhereInput[] = [{ role: "USER" }, { status: f.status ?? { not: "DELETED" } }];
  if (f.q) and.push(searchWhere(f.q));
  if (f.gender) and.push({ profile: { gender: f.gender } });
  if (f.kind) and.push({ isDemo: f.kind === "demo" });
  if (f.from) and.push({ createdAt: { gte: istDayStart(f.from) } });
  if (f.to) and.push({ createdAt: { lt: new Date(istDayStart(f.to).getTime() + 86_400_000) } });
  return { AND: and };
}

export async function searchUsers(f: UserSearch): Promise<{ items: AdminUserRow[]; total: number; page: number; pageCount: number }> {
  const where = membersWhere(f);
  const [total, rows] = await Promise.all([
    db.user.count({ where }),
    db.user.findMany({ where, select: rowSelect, orderBy: [{ createdAt: "desc" }, { id: "asc" }], skip: (f.page - 1) * USERS_PAGE_SIZE, take: USERS_PAGE_SIZE }),
  ]);
  const paid = await paidUserIds(rows.map((r) => r.id));
  return { items: rows.map((r) => toRow(r, paid)), total, page: f.page, pageCount: Math.max(1, Math.ceil(total / USERS_PAGE_SIZE)) };
}

export const MEMBER_EXPORT_HEADER = [
  "Registered (IST)", "Profile ID", "First name", "Last name", "Email", "Email verified", "Mobile", "Mobile verified", "Account", "Profile status", "Demo",
  "Membership", "Last login (IST)", "Profile for", "Gender", "Date of birth", "Age", "Height (cm)", "Marital status", "Mother tongue", "Religion", "Caste",
  "Sub-caste", "Gothra", "City", "State", "Country", "Education", "Field", "Occupation", "Employer", "Annual income", "Father's occupation",
  "Mother's occupation", "Brothers", "Brothers married", "Sisters", "Sisters married", "Family type", "Family values", "Diet", "Smoking", "Drinking",
  "Rashi", "Nakshatra", "Manglik", "Time of birth", "Place of birth", "About me",
] as const;

const EXPORT_BATCH = 500;
const istDateTime = new Intl.DateTimeFormat("en-IN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Kolkata" });

/** Full data of every member matching the filters, newest first, for the spreadsheet. Super admin only; logged. */
export async function exportMembers(params: { adminId: string; filter: MemberFilter }): Promise<Array<Array<string | number | null>>> {
  const now = new Date();
  const where = membersWhere(params.filter);
  const out: Array<Array<string | number | null>> = [];
  const yes = (v: unknown) => (v ? "yes" : "no");
  let cursor: string | undefined;
  for (;;) {
    const users = await db.user.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      take: EXPORT_BATCH,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: {
        id: true, email: true, emailVerifiedAt: true, phone: true, phoneVerifiedAt: true, status: true, isDemo: true, createdAt: true, lastLoginAt: true,
        profile: true,
        subscriptions: {
          where: { status: "ACTIVE", startsAt: { lte: now }, endsAt: { gt: now } },
          orderBy: { endsAt: "desc" },
          take: 1,
          select: { plan: { select: { name: true } } },
        },
      },
    });
    for (const u of users) {
      const p = u.profile;
      out.push([
        istDateTime.format(u.createdAt), p?.profileCode ?? null, p?.firstName ?? null, p?.lastName ?? null, u.email, yes(u.emailVerifiedAt),
        // Without the "+", which spreadsheets read as the start of a formula.
        u.phone?.replace(/^\+/, "") ?? null, yes(u.phoneVerifiedAt), u.status, p?.status ?? null, yes(u.isDemo),
        u.subscriptions[0]?.plan.name ?? "Free", u.lastLoginAt ? istDateTime.format(u.lastLoginAt) : null,
        ...(p
          ? [
              PROFILE_CREATED_FOR_LABELS[p.profileCreatedFor], p.gender === "FEMALE" ? "Female" : "Male", p.dateOfBirth.toISOString().slice(0, 10),
              ageFrom(p.dateOfBirth, now), p.heightCm, p.maritalStatus && LABELS.maritalStatus[p.maritalStatus], p.motherTongue, p.religion, p.caste,
              p.subCaste, p.gothra, p.city, p.state, p.country, p.highestEducation, p.educationField, p.occupation, p.employer,
              p.annualIncome && LABELS.annualIncome[p.annualIncome], p.fatherOccupation, p.motherOccupation, p.brothers, p.brothersMarried, p.sisters,
              p.sistersMarried, p.familyType && LABELS.familyType[p.familyType], p.familyValues && LABELS.familyValues[p.familyValues],
              p.diet && LABELS.diet[p.diet], p.smoking && LABELS.habit[p.smoking], p.drinking && LABELS.habit[p.drinking], p.rashi, p.nakshatra,
              p.manglik && LABELS.manglik[p.manglik], p.timeOfBirth, p.placeOfBirth, p.aboutMe,
            ]
          : []),
      ]);
    }
    if (users.length < EXPORT_BATCH) break;
    cursor = users[users.length - 1]!.id;
  }
  const filters = Object.entries(params.filter).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}: ${v}`).join(", ");
  await logAdminAction({ adminId: params.adminId, action: "MEMBERS_EXPORT", detail: `${out.length} member(s)${filters ? ` · ${filters}` : ""}` });
  return out;
}

export interface AdminUserDetail extends AdminUserRow {
  profileId: string | null;
  blockedReason: string | null;
  deletedAt: string | null;
  emailVerifiedAt: string | null;
  hiddenReason: string | null;
  publishedAt: string | null;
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
