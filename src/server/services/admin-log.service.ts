import "server-only";
import { db } from "@/server/db";
import type { Prisma } from "@/generated/prisma/client";

/** Everything an admin can do that is recorded in the action log, with how it reads in /admin/log. */
export const ADMIN_ACTIONS = {
  PROFILE_HIDE: "Hid profile",
  PROFILE_BLOCK: "Blocked profile and account",
  PROFILE_RESTORE: "Restored / unblocked profile",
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
  TEAM_DISABLE: "Removed admin access",
  TEAM_ENABLE: "Restored admin access",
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

/** The create call, for use inside a transaction together with the change it records. */
export function adminLogCreate(e: LogEntry): Prisma.PrismaPromise<unknown> {
  return db.adminAction.create({
    data: {
      adminId: e.adminId,
      action: e.action,
      targetUserId: e.targetUserId ?? null,
      targetLabel: clip(e.targetLabel, 120),
      detail: clip(e.detail, 1000),
    },
  });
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
        admin: { select: { email: true } },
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
      adminEmail: r.admin.email,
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
