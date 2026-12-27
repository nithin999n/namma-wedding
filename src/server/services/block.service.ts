import "server-only";
import { db } from "@/server/db";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import { endMatchBetween, resumeMatchBetween } from "@/server/services/match.service";
import { Prisma } from "@/generated/prisma/client";

/**
 * Blocking a member hides each from the other everywhere (search, matches, profile pages, interests,
 * messages; see visibleTo) and stops messages both ways. Only the member who blocked can undo it.
 */

/** True if either member has blocked the other. */
export async function blockedEitherWay(a: string, b: string): Promise<boolean> {
  const n = await db.userBlock.count({
    where: { OR: [{ blockerId: a, blockedId: b }, { blockerId: b, blockedId: a }] },
  });
  return n > 0;
}

export async function blockMember(userId: string, profileCode: string): Promise<{ blocked: true }> {
  const target = await db.profile.findUnique({
    where: { profileCode: profileCode.toUpperCase() },
    select: { userId: true, user: { select: { role: true, status: true } } },
  });
  // Anyone you could have met (also a member who has since hidden their profile), never yourself or the team.
  if (!target || target.userId === userId || target.user.role !== "USER" || target.user.status === "DELETED") {
    throw new AppError(ErrorCode.NOT_FOUND, "This profile is not available.", 404);
  }
  try {
    await db.userBlock.create({ data: { blockerId: userId, blockedId: target.userId } });
  } catch (err) {
    // Already blocked: blocking is idempotent.
    if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== "P2002") throw err;
  }
  await endMatchBetween(userId, target.userId);
  return { blocked: true };
}

export async function unblockMember(userId: string, profileCode: string): Promise<{ blocked: false }> {
  const target = await db.profile.findUnique({ where: { profileCode: profileCode.toUpperCase() }, select: { userId: true } });
  if (target) {
    const { count } = await db.userBlock.deleteMany({ where: { blockerId: userId, blockedId: target.userId } });
    if (count) await resumeMatchBetween(userId, target.userId);
  }
  return { blocked: false };
}

export interface BlockedMember {
  profileCode: string;
  firstName: string;
  blockedAt: string;
}

/** Members this member has blocked, newest first (Account settings → Blocked members). Name and ID only. */
export async function listBlocked(userId: string): Promise<BlockedMember[]> {
  const rows = await db.userBlock.findMany({
    where: { blockerId: userId, blocked: { status: { not: "DELETED" } } },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: { createdAt: true, blocked: { select: { profile: { select: { profileCode: true, firstName: true } } } } },
  });
  return rows.flatMap((r) =>
    r.blocked.profile
      ? [{ profileCode: r.blocked.profile.profileCode, firstName: r.blocked.profile.firstName, blockedAt: r.createdAt.toISOString() }]
      : [],
  );
}
