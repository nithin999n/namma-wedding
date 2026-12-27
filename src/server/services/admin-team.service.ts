import "server-only";
import { db } from "@/server/db";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import { ADMIN_ROLES, TEAM_ROLE_LABELS, isAdminRole, type TeamRole } from "@/lib/roles";
import type { TeamAction, TeamAddInput } from "@/lib/validation/admin";
import { hashPassword } from "@/server/auth/password";
import { adminLogCreate, adminLogRow, type AdminActionType } from "@/server/services/admin-log.service";
import { resetTwoFactor } from "@/server/services/two-factor.service";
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
  /** They have set up their authenticator app. */
  twoFactor: boolean;
}

export async function listTeam(): Promise<TeamMemberRow[]> {
  const rows = await db.user.findMany({
    where: { role: { in: [...ADMIN_ROLES] }, status: { not: "DELETED" } },
    orderBy: [{ role: "desc" }, { createdAt: "asc" }],
    select: { id: true, email: true, role: true, status: true, createdAt: true, lastLoginAt: true, twoFactor: { select: { userId: true } }, _count: { select: { adminActions: true } } },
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
          twoFactor: r.twoFactor !== null,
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

type Tx = Prisma.TransactionClient;

/**
 * Locks the active super admins, so two changes at the same moment are decided one after the other. Refuses if the
 * person asking is no longer one of them, or if `losing` is the only one left.
 */
async function lockSuperAdmins(tx: Tx, actorId: string, losing: string | null): Promise<void> {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM \`User\` WHERE role = 'SUPER_ADMIN' AND status = 'ACTIVE' FOR UPDATE`;
  if (losing && rows.some((r) => r.id === losing) && rows.length < 2) {
    throw new AppError(ErrorCode.CONFLICT, "This is the last super admin, so their access cannot be changed or removed.", 409);
  }
  if (!rows.some((r) => r.id === actorId)) throw new AppError(ErrorCode.FORBIDDEN, "Only a super admin can do this.", 403);
}

async function adminOrThrow(userId: string) {
  const u = await db.user.findUnique({ where: { id: userId }, select: { id: true, email: true, role: true, status: true } });
  if (!u || !isAdminRole(u.role) || u.status === "DELETED") throw new AppError(ErrorCode.NOT_FOUND, "Admin not found.", 404);
  return u;
}

/** Change an admin's role, disable or enable the login, or reset their authenticator. Nobody can do this to themselves. */
export async function updateTeamMember(params: { actorId: string; userId: string; action: TeamAction }): Promise<void> {
  const u = await adminOrThrow(params.userId);
  if (u.id === params.actorId) {
    throw new AppError(ErrorCode.FORBIDDEN, "You cannot change your own access. Ask another super admin.", 403);
  }
  if (params.action === "reset_2fa") return resetTwoFactor({ actorId: params.actorId, userId: u.id, email: u.email });

  const changes: Record<Exclude<TeamAction, "reset_2fa">, { data: Prisma.UserUpdateInput; log: AdminActionType; detail: string | null }> = {
    make_super: { data: { role: "SUPER_ADMIN" }, log: "TEAM_ROLE", detail: "Admin → Super admin" },
    make_admin: { data: { role: "ADMIN" }, log: "TEAM_ROLE", detail: "Super admin → Admin" },
    // The new tokenVersion signs them out everywhere straight away.
    disable: { data: { status: "BLOCKED", blockedReason: "Admin login disabled", tokenVersion: { increment: 1 } }, log: "TEAM_DISABLE", detail: null },
    enable: { data: { status: "ACTIVE", blockedReason: null }, log: "TEAM_ENABLE", detail: null },
  };
  const c = changes[params.action];
  await db.$transaction(async (tx) => {
    await lockSuperAdmins(tx, params.actorId, params.action === "disable" || params.action === "make_admin" ? u.id : null);
    await tx.user.update({ where: { id: u.id }, data: c.data });
    await tx.adminAction.create({ data: adminLogRow({ adminId: params.actorId, action: c.log, targetLabel: u.email, detail: c.detail }) });
  });
}

/**
 * Removes an admin login for good. The row stays (the action log must keep who did what) without anything that could
 * log in, and the email is freed. The log keeps the email they had.
 */
export async function removeTeamMember(params: { actorId: string; userId: string }): Promise<void> {
  const u = await adminOrThrow(params.userId);
  if (u.id === params.actorId) throw new AppError(ErrorCode.FORBIDDEN, "You cannot remove yourself. Ask another super admin.", 403);
  const mine = { where: { userId: u.id } };
  await db.$transaction(async (tx) => {
    await lockSuperAdmins(tx, params.actorId, u.id);
    await tx.adminAction.updateMany({ where: { adminId: u.id }, data: { adminEmail: u.email } });
    await tx.adminSession.deleteMany(mine);
    await tx.adminTwoFactor.deleteMany(mine);
    await tx.adminBackupCode.deleteMany(mine);
    await tx.adminDevice.deleteMany(mine);
    await tx.notification.deleteMany(mine);
    await tx.user.update({
      where: { id: u.id },
      data: {
        status: "DELETED", deletedAt: new Date(), role: "ADMIN", email: `removed-${u.id}@deleted.nammawedding.invalid`,
        // Not a bcrypt hash, so no password can ever match it.
        passwordHash: "deleted", tokenVersion: { increment: 1 }, blockedReason: "Admin login removed",
      },
    });
    await tx.adminAction.create({ data: adminLogRow({ adminId: params.actorId, action: "TEAM_REMOVE", targetLabel: u.email }) });
  });
}
