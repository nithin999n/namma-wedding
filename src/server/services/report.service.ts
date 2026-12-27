import "server-only";
import { revalidateShowcase } from "@/server/services/showcase.service";
import type { ProfileStatus, ReportReason } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import { REPORT_REASON_LABELS } from "@/lib/validation/report";
import type { AuthUser } from "@/server/auth/session";
import { sendNotification } from "@/server/providers/email";
import { profileReportedEmail } from "@/server/emails/notification-emails";
import { enforceRateLimits, RateRules } from "@/server/services/rate-limit.service";
import { getViewer, visibleTo } from "@/server/services/search.service";
import { adminProfileSelect, toAdminProfile, type AdminProfile } from "@/server/services/admin.service";
import { receivedMessage } from "@/server/services/message.service";
import { notifyTeam } from "@/server/services/admin-notification.service";

/** Open reports from this many different members hide a live profile until an admin checks it. */
export const AUTO_HIDE_REPORTS = 3;

/** How many different members have an open report on this account. */
function openReporters(reportedId: string): Promise<number> {
  return db.report
    .groupBy({ by: ["reporterId"], where: { reportedId, status: "OPEN" } })
    .then((rows) => rows.length);
}

/**
 * A member reports a profile they can see. One open report per member per profile. Once members from
 * AUTO_HIDE_REPORTS different accounts have open reports, a live profile is hidden automatically until
 * an admin restores or blocks it. The support inbox is emailed about every report.
 */
export async function reportProfile(
  user: AuthUser,
  profileCode: string,
  input: { reason: ReportReason; details: string | null },
): Promise<{ autoHidden: boolean }> {
  await enforceRateLimits([[RateRules.reportEmail, user.email]]);
  const viewer = await getViewer(user.id);
  const target = await db.profile.findFirst({
    where: { AND: [visibleTo(viewer), { profileCode: profileCode.toUpperCase() }] },
    select: { id: true, userId: true, profileCode: true },
  });
  if (!target) throw new AppError(ErrorCode.NOT_FOUND, "This profile is not available.", 404);

  const already = await db.report.findFirst({
    where: { reporterId: user.id, reportedId: target.userId, status: "OPEN" },
    select: { id: true },
  });
  if (already) {
    throw new AppError(ErrorCode.CONFLICT, "You have already reported this profile. Our team will look into it.", 409);
  }
  await db.report.create({
    data: { reporterId: user.id, reportedId: target.userId, reason: input.reason, details: input.details },
  });
  return afterReport({ userId: target.userId, profileCode: target.profileCode }, input.reason, input.details);
}

/**
 * A member reports a message they received. It counts like a profile report towards the automatic hide
 * (reports from different members). The message text is kept with the report as it was, for the team.
 */
export async function reportMessage(
  user: AuthUser,
  messageId: string,
  input: { reason: ReportReason; details: string | null },
): Promise<{ autoHidden: boolean }> {
  await enforceRateLimits([[RateRules.reportEmail, user.email]]);
  const m = await receivedMessage(user.id, messageId);
  const already = await db.report.findFirst({ where: { reporterId: user.id, messageId: m.id }, select: { id: true } });
  if (already) throw new AppError(ErrorCode.CONFLICT, "You have already reported this message. Our team will look into it.", 409);
  await db.report.create({
    data: { reporterId: user.id, reportedId: m.senderId, reason: input.reason, details: input.details, messageId: m.id, messageText: m.body },
  });
  return afterReport({ userId: m.senderId, profileCode: m.profileCode }, input.reason, input.details, true);
}

/** Auto-hide after reports from several members, and tell the support inbox. */
async function afterReport(
  target: { userId: string; profileCode: string },
  reason: ReportReason,
  details: string | null,
  aboutMessage = false,
): Promise<{ autoHidden: boolean }> {
  const reporters = await openReporters(target.userId);
  let autoHidden = false;
  if (reporters >= AUTO_HIDE_REPORTS) {
    // Only a live profile; never undoes a block. moderatedBy stays empty: no admin has looked yet.
    const { count } = await db.profile.updateMany({
      where: { userId: target.userId, status: "LIVE" },
      data: {
        status: "HIDDEN",
        hiddenReason: `Hidden automatically after reports from ${reporters} members`,
        moderatedAt: null,
        moderatedById: null,
      },
    });
    autoHidden = count === 1;
    if (autoHidden) revalidateShowcase();
  }
  const link = `/admin/moderation?report=${target.profileCode}`;
  await notifyTeam({
    type: "ADMIN_REPORT",
    title: `${aboutMessage ? "Message" : "Profile"} reported: ${target.profileCode}`,
    body: `${REPORT_REASON_LABELS[reason]} · ${reporters} member${reporters === 1 ? "" : "s"} with an open report`,
    link,
  });
  if (autoHidden) {
    await notifyTeam({ type: "ADMIN_AUTO_HIDDEN", title: `Profile hidden automatically: ${target.profileCode}`, body: `After reports from ${reporters} members. Restore it or disable the account.`, link });
  }
  sendNotification(
    profileReportedEmail({
      profileCode: target.profileCode,
      reason: `${aboutMessage ? "a message: " : ""}${REPORT_REASON_LABELS[reason]}`,
      details,
      openReports: reporters,
      autoHidden,
    }),
  );
  return { autoHidden };
}

// ─── Admin queue ─────────────────────────────────────────────

export interface ReportItem {
  id: string;
  reason: ReportReason;
  details: string | null;
  createdAt: string;
  /** The reporter's own profile ID (or their email if they have none), so the admin can follow up. */
  reporter: string;
  /** For a reported chat message: its text as it was when reported. */
  messageText: string | null;
}

export interface ReportedProfile {
  profile: AdminProfile;
  status: ProfileStatus;
  /** Every live photo, so an inappropriate one can be removed from here. */
  photoIds: string[];
  reports: ReportItem[];
  /** Different members with an open report. */
  reporters: number;
}

/**
 * Profiles with open reports: automatically hidden ones first (they are waiting on us), then by how many
 * members reported them, then the oldest report. `firstCode` (from a notification) goes to the top. Admin-only data.
 */
export async function listReportedProfiles(limit = 30, firstCode?: string): Promise<ReportedProfile[]> {
  const open = await db.report.findMany({
    where: { status: "OPEN" },
    orderBy: { createdAt: "asc" },
    take: 500,
    select: {
      id: true, reason: true, details: true, createdAt: true, reportedId: true, reporterId: true, messageText: true,
      reporter: { select: { email: true, profile: { select: { profileCode: true } } } },
    },
  });
  const byUser = new Map<string, typeof open>();
  for (const r of open) byUser.set(r.reportedId, [...(byUser.get(r.reportedId) ?? []), r]);
  if (!byUser.size) return [];

  const profiles = await db.profile.findMany({
    where: { userId: { in: [...byUser.keys()] }, user: { status: { not: "DELETED" } } },
    select: {
      ...adminProfileSelect,
      userId: true,
      photos: { where: { status: "LIVE" }, orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], select: { id: true } },
    },
  });
  const now = new Date();
  const list: ReportedProfile[] = profiles.map((p) => {
    const reports = byUser.get(p.userId) ?? [];
    return {
      profile: toAdminProfile(p, now),
      status: p.status,
      photoIds: p.photos.map((x) => x.id),
      reporters: new Set(reports.map((r) => r.reporterId)).size,
      reports: reports.map((r) => ({
        id: r.id,
        reason: r.reason,
        details: r.details,
        createdAt: r.createdAt.toISOString(),
        reporter: r.reporter.profile?.profileCode ?? r.reporter.email,
        messageText: r.messageText,
      })),
    };
  });
  const autoHidden = (x: ReportedProfile) => (x.status === "HIDDEN" ? 0 : 1);
  const asked = (x: ReportedProfile) => (firstCode && x.profile.profileCode === firstCode ? 0 : 1);
  list.sort(
    (a, b) =>
      asked(a) - asked(b) ||
      autoHidden(a) - autoHidden(b) ||
      b.reporters - a.reporters ||
      a.reports[0]!.createdAt.localeCompare(b.reports[0]!.createdAt),
  );
  return list.slice(0, limit);
}
