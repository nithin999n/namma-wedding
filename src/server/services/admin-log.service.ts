import "server-only";
import { db } from "@/server/db";
import type { Prisma } from "@/generated/prisma/client";

/** Everything an admin can do that is recorded in the action log, with how it reads in /admin/log. */
export const ADMIN_ACTIONS = {
  PROFILE_HIDE: "Hid profile",
  PROFILE_BLOCK: "Blocked profile and account",
  MATCH_VIEW: "Viewed match details",
  MATCH_STATUS: "Changed match status",
  MATCH_NOTE: "Added a match note",
  MATCHES_EXPORT: "Downloaded matches",
  STORY_APPROVE: "Published success story",
  STORY_REJECT: "Refused success story",
  PROFILE_RESTORE: "Restored profile",
  REPORTS_DISMISSED: "Kept live (reports dismissed)",
  REPORTS_RESOLVED: "Marked reports resolved",
  MEMBER_WARNED: "Warned member",
  PHOTO_REMOVE: "Removed photo",
  USER_DELETE: "Deleted account",
  RATE_LIMIT_RESET: "Reset rate limits",
  VERIFICATION_RESENT: "Resent verification code",
  PLAN_CREATE: "Created plan",
  PLAN_UPDATE: "Edited plan",
  MEMBERS_EXPORT: "Downloaded member data",
  TEAM_ADD: "Added admin",
  TEAM_ROLE: "Changed admin role",
  TEAM_DISABLE: "Disabled admin",
  TEAM_ENABLE: "Enabled admin again",
  TEAM_REMOVE: "Removed admin",
  MEMBER_VIEW: "Viewed member details",
  MEMBER_DISABLE: "Disabled account",
  MEMBER_ACTIVATE: "Activated account",
  NOTE_ADD: "Added a private note",
  PAYMENTS_EXPORT: "Downloaded payments",
  MEMBERSHIPS_EXPORT: "Downloaded memberships",
  TWO_FACTOR_ON: "Set up authenticator",
  TWO_FACTOR_RESET: "Reset authenticator",
  BACKUP_CODE_USED: "Used a backup code",
  BACKUP_CODES_NEW: "Made new backup codes",
} as const;

export type AdminActionType = keyof typeof ADMIN_ACTIONS;

export interface LogEntry {
  adminId: string;
  action: AdminActionType;
  targetUserId?: string | null;
  targetLabel?: string | null;
  detail?: string | null;
}

const clip = (s: string | null | undefined, n: number) => (s ? s.slice(0, n) : null);

/** The row for an entry, for interactive transactions (`tx.adminAction.create`). */
export const adminLogRow = (e: LogEntry) => ({
  adminId: e.adminId,
  action: e.action,
  targetUserId: e.targetUserId ?? null,
  targetLabel: clip(e.targetLabel, 120),
  detail: clip(e.detail, 1000),
});

/** The create call, for use inside a transaction together with the change it records. */
export function adminLogCreate(e: LogEntry): Prisma.PrismaPromise<unknown> {
  return db.adminAction.create({ data: adminLogRow(e) });
}

/** Record an action that has already happened (outside a transaction). */
export async function logAdminAction(e: LogEntry): Promise<void> {
  await adminLogCreate(e);
}

export interface AdminLogRow {
  id: string;
  createdAt: string;
  action: AdminActionType | string;
  actionLabel: string;
  adminEmail: string;
  targetUserId: string | null;
  targetEmail: string | null;
  targetProfileCode: string | null;
  targetLabel: string | null;
  detail: string | null;
}

export const LOG_PAGE_SIZE = 50;

export async function listAdminActions(f: { page?: number; action?: string; targetUserId?: string; limit?: number } = {}): Promise<{
  items: AdminLogRow[];
  total: number;
  page: number;
  pageCount: number;
}> {
  const limit = f.limit ?? LOG_PAGE_SIZE;
  const page = Math.max(1, f.page ?? 1);
  const where: Prisma.AdminActionWhereInput = {
    ...(f.action && f.action in ADMIN_ACTIONS ? { action: f.action } : {}),
    ...(f.targetUserId ? { targetUserId: f.targetUserId } : {}),
  };
  const [total, rows] = await Promise.all([
    db.adminAction.count({ where }),
    db.adminAction.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true, createdAt: true, action: true, targetUserId: true, targetLabel: true, detail: true,
        adminEmail: true,
        admin: { select: { email: true, status: true } },
        targetUser: { select: { email: true, profile: { select: { profileCode: true } } } },
      },
    }),
  ]);
  return {
    items: rows.map((r) => ({
      id: r.id,
      createdAt: r.createdAt.toISOString(),
      action: r.action,
      actionLabel: ADMIN_ACTIONS[r.action as AdminActionType] ?? r.action,
      // After a login is removed its account no longer has the email; the log keeps it.
      adminEmail: r.admin.status === "DELETED" ? (r.adminEmail ?? "Removed admin") : r.admin.email,
      targetUserId: r.targetUserId,
      targetEmail: r.targetUser?.email ?? null,
      targetProfileCode: r.targetUser?.profile?.profileCode ?? null,
      targetLabel: r.targetLabel,
      detail: r.detail,
    })),
    total,
    page,
    pageCount: Math.max(1, Math.ceil(total / limit)),
  };
}
