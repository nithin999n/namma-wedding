import "server-only";
import { db } from "@/server/db";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import { ADMIN_ROLES, TEAM_ROLE_LABELS, isAdminRole, type TeamRole } from "@/lib/roles";
import type { TeamAction, TeamAddInput } from "@/lib/validation/admin";
import { hashPassword } from "@/server/auth/password";
import { adminLogCreate, type AdminActionType } from "@/server/services/admin-log.service";
import { Prisma } from "@/generated/prisma/client";

/** The people who run the site. Only a super admin reaches these (checked in the routes). Every change is logged. */

export interface TeamMemberRow {
  id: string;
  email: string;
  role: TeamRole;
  /** False once a super admin has removed their access. */
  active: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  actions: number;
}

export async function listTeam(): Promise<TeamMemberRow[]> {
  const rows = await db.user.findMany({
    where: { role: { in: [...ADMIN_ROLES] }, status: { not: "DELETED" } },
    orderBy: [{ role: "desc" }, { createdAt: "asc" }],
    select: { id: true, email: true, role: true, status: true, createdAt: true, lastLoginAt: true, _count: { select: { adminActions: true } } },
  });
  return rows.flatMap((r) =>
    isAdminRole(r.role)
      ? [{
          id: r.id,
          email: r.email,
          role: r.role,
          active: r.status === "ACTIVE",
          createdAt: r.createdAt.toISOString(),
          lastLoginAt: r.lastLoginAt?.toISOString() ?? null,
          actions: r._count.adminActions,
        }]
      : [],
  );
}

const emailTaken = () =>
  new AppError(ErrorCode.EMAIL_TAKEN, "This email already has an account. Use a different email for the admin login.", 409, {
    fields: { email: "This email already has an account" },
  });

/** A new admin login. No matrimony profile: admins never appear in search. They can change the password with "Forgot password". */
export async function addTeamMember(params: { actorId: string } & TeamAddInput): Promise<{ id: string }> {
  if (await db.user.findUnique({ where: { email: params.email }, select: { id: true } })) throw emailTaken();
  const passwordHash = await hashPassword(params.password);
  try {
    const [user] = await db.$transaction([
      db.user.create({
        data: { email: params.email, passwordHash, role: params.role, status: "ACTIVE", emailVerifiedAt: new Date() },
        select: { id: true },
      }),
      adminLogCreate({ adminId: params.actorId, action: "TEAM_ADD", targetLabel: params.email, detail: `Role: ${TEAM_ROLE_LABELS[params.role]}` }),
    ]);
    return user;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") throw emailTaken();
    throw err;
  }
}

/**
 * Change an admin's role, or remove / restore their access. Nobody can change their own account, so the
 * super admin doing this always remains and the site cannot end up without one.
 */
export async function updateTeamMember(params: { actorId: string; userId: string; action: TeamAction }): Promise<void> {
  if (params.userId === params.actorId) {
    throw new AppError(ErrorCode.FORBIDDEN, "You cannot change your own access. Ask another super admin.", 403);
  }
  const u = await db.user.findUnique({ where: { id: params.userId }, select: { id: true, email: true, role: true, status: true } });
  if (!u || !isAdminRole(u.role) || u.status === "DELETED") throw new AppError(ErrorCode.NOT_FOUND, "Admin not found.", 404);

  const changes: Record<TeamAction, { data: Prisma.UserUpdateInput; log: AdminActionType; detail: string | null }> = {
    make_super: { data: { role: "SUPER_ADMIN" }, log: "TEAM_ROLE", detail: "Admin → Super admin" },
    make_admin: { data: { role: "ADMIN" }, log: "TEAM_ROLE", detail: "Super admin → Admin" },
    // The new tokenVersion signs them out everywhere straight away.
    disable: { data: { status: "BLOCKED", blockedReason: "Admin access removed", tokenVersion: { increment: 1 } }, log: "TEAM_DISABLE", detail: null },
    enable: { data: { status: "ACTIVE", blockedReason: null }, log: "TEAM_ENABLE", detail: null },
  };
  const c = changes[params.action];
  await db.$transaction([
    db.user.update({ where: { id: u.id }, data: c.data }),
    adminLogCreate({ adminId: params.actorId, action: c.log, targetLabel: u.email, detail: c.detail }),
  ]);
}
