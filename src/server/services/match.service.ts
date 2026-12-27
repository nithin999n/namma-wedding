import "server-only";
import { db } from "@/server/db";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import { notifyTeam } from "@/server/services/admin-notification.service";
import { notifySafely } from "@/server/services/notification.service";
import { deleteStoryFiles } from "@/server/services/story-files";
import { revalidateShowcase } from "@/server/services/showcase.service";
import type { MatchEndReason, Prisma, StoryStatus } from "@/generated/prisma/client";

/**
 * A match is an accepted interest. It is created when the interest is accepted, ends when one member blocks the
 * other or an account is deleted, and becomes "Engaged" when both members say they are getting married.
 */

type Tx = Prisma.TransactionClient;

export const pairSelect = { select: { id: true, status: true, profile: { select: { firstName: true, lastName: true, profileCode: true } } } } as const;
const nameOf = (u: { profile: { firstName: string; lastName?: string | null; profileCode: string } | null }) =>
  u.profile ? `${u.profile.firstName} (${u.profile.profileCode})` : "A member";

/** Inside the transaction that accepts the interest, so there is never one without the other. */
export async function createMatch(tx: Tx, i: { interestId: string; senderId: string; receiverId: string; acceptedAt: Date }): Promise<string> {
  const m = await tx.memberMatch.create({ data: i, select: { id: true } });
  return m.id;
}

/** The bell entry for a new match. The email is one summary a day (see runMatchSummary). */
export async function announceMatch(matchId: string): Promise<void> {
  const m = await db.memberMatch.findUnique({ where: { id: matchId }, select: { sender: pairSelect, receiver: pairSelect } });
  if (!m) return;
  await notifyTeam({ type: "ADMIN_NEW_MATCH", title: `New match: ${nameOf(m.sender)} and ${nameOf(m.receiver)}`, link: `/admin/matches/${matchId}`, dedupeKey: `match:${matchId}` });
}

const pairWhere = (a: string, b: string): Prisma.MemberMatchWhereInput => ({ OR: [{ senderId: a, receiverId: b }, { senderId: b, receiverId: a }] });

/** Marks matches as ended and takes their story down. Never throws: blocking or deleting must always work. */
async function end(where: Prisma.MemberMatchWhereInput, reason: MatchEndReason, detail: string): Promise<void> {
  try {
    const rows = await db.memberMatch.findMany({ where: { AND: [where, { endedAt: null }] }, select: { id: true } });
    for (const { id } of rows) {
      const [ended] = await db.$transaction([
        db.memberMatch.updateMany({ where: { id, endedAt: null }, data: { endedAt: new Date(), endedReason: reason } }),
        db.matchEvent.create({ data: { matchId: id, detail } }),
      ]);
      if (ended.count) await removeStory(id);
    }
  } catch (err) {
    console.error("[matches] could not end:", err instanceof Error ? err.message : err);
  }
}

export const endMatchBetween = (a: string, b: string) => end(pairWhere(a, b), "BLOCKED", "One member blocked the other");
export const endMatchesOf = (userId: string) => end({ OR: [{ senderId: userId }, { receiverId: userId }] }, "ACCOUNT_DELETED", "An account was deleted");

/** Unblocked, and no block is left either way: the match goes on where it was. */
export async function resumeMatchBetween(a: string, b: string): Promise<void> {
  if (await db.userBlock.count({ where: { OR: [{ blockerId: a, blockedId: b }, { blockerId: b, blockedId: a }] } })) return;
  const m = await db.memberMatch.findFirst({ where: { AND: [pairWhere(a, b), { endedReason: "BLOCKED" }] }, select: { id: true } });
  if (!m) return;
  await db.$transaction([
    db.memberMatch.update({ where: { id: m.id }, data: { endedAt: null, endedReason: null } }),
    db.matchEvent.create({ data: { matchId: m.id, detail: "Unblocked: the match goes on" } }),
  ]);
}

/** Deletes a story with its photo, and drops it from the public pages at once. */
export async function removeStory(matchId: string): Promise<boolean> {
  const s = await db.successStory.findUnique({ where: { matchId }, select: { id: true, photoKey: true } });
  if (!s) return false;
  await db.successStory.deleteMany({ where: { id: s.id } });
  revalidateShowcase();
  await deleteStoryFiles(s.photoKey);
  return true;
}

// ─── For the two members ─────────────────────────────────────

export interface MyMatch {
  id: string;
  other: { firstName: string; profileCode: string };
  iConfirmed: boolean;
  otherConfirmed: boolean;
  /** Both said it, or the team set Engaged / Married: the success story can be written. */
  engaged: boolean;
  profileLive: boolean;
  profileHidden: boolean;
  story: {
    body: string;
    status: StoryStatus;
    rejectedReason: string | null;
    hasPhoto: boolean;
    photoVersion: number;
    iConsent: boolean;
    otherConsents: boolean;
    published: boolean;
  } | null;
}

const mine = (userId: string): Prisma.MemberMatchWhereInput => ({ endedAt: null, OR: [{ senderId: userId }, { receiverId: userId }] });

/** The match with this id, if it is one of the member's own and has not ended. */
export async function myMatchRow(userId: string, matchId: string) {
  const m = await db.memberMatch.findFirst({
    where: { AND: [{ id: matchId }, mine(userId)] },
    select: { id: true, status: true, senderId: true, receiverId: true, senderConfirmedAt: true, receiverConfirmedAt: true, sender: pairSelect, receiver: pairSelect, story: true },
  });
  if (!m) throw new AppError(ErrorCode.NOT_FOUND, "This match is not available.", 404);
  const iSent = m.senderId === userId;
  return { ...m, iSent, me: iSent ? m.sender : m.receiver, other: iSent ? m.receiver : m.sender };
}

export const isEngaged = (m: { status: string; senderConfirmedAt: Date | null; receiverConfirmedAt: Date | null }) =>
  m.status !== "NOT_PROCEEDING" && (m.status === "ENGAGED" || m.status === "MARRIED" || (m.senderConfirmedAt !== null && m.receiverConfirmedAt !== null));

export async function getMyMatch(userId: string, matchId: string): Promise<MyMatch> {
  const m = await myMatchRow(userId, matchId);
  const profile = await db.profile.findUnique({ where: { userId }, select: { status: true, pausedAt: true } });
  const s = m.story;
  return {
    id: m.id,
    other: { firstName: m.other.profile?.firstName ?? "your match", profileCode: m.other.profile?.profileCode ?? "" },
    iConfirmed: (m.iSent ? m.senderConfirmedAt : m.receiverConfirmedAt) !== null,
    otherConfirmed: (m.iSent ? m.receiverConfirmedAt : m.senderConfirmedAt) !== null,
    engaged: isEngaged(m),
    profileLive: profile?.status === "LIVE",
    profileHidden: profile?.pausedAt != null,
    story: s && {
      body: s.body,
      status: s.status,
      rejectedReason: s.rejectedReason,
      hasPhoto: s.photoKey !== null,
      photoVersion: s.updatedAt.getTime(),
      iConsent: (m.iSent ? s.senderConsentAt : s.receiverConsentAt) !== null,
      otherConsents: (m.iSent ? s.receiverConsentAt : s.senderConsentAt) !== null,
      published: s.status === "APPROVED" && s.senderConsentAt !== null && s.receiverConsentAt !== null,
    },
  };
}

export interface MatchLink {
  id: string;
  state: "NONE" | "I_CONFIRMED" | "THEY_CONFIRMED" | "ENGAGED";
  otherName: string;
}

/** For the Interests page and profiles: where "We're getting married!" stands, by interest id. */
export async function matchLinks(userId: string, interestIds: string[]): Promise<Map<string, MatchLink>> {
  if (!interestIds.length) return new Map();
  const rows = await db.memberMatch.findMany({
    where: { AND: [mine(userId), { interestId: { in: interestIds } }] },
    select: { id: true, interestId: true, senderId: true, status: true, senderConfirmedAt: true, receiverConfirmedAt: true, sender: pairSelect, receiver: pairSelect },
  });
  return new Map(
    rows.map((m) => {
      const iSent = m.senderId === userId;
      const [me, they] = iSent ? [m.senderConfirmedAt, m.receiverConfirmedAt] : [m.receiverConfirmedAt, m.senderConfirmedAt];
      const other = iSent ? m.receiver : m.sender;
      return [m.interestId, { id: m.id, state: isEngaged(m) ? "ENGAGED" : me ? "I_CONFIRMED" : they ? "THEY_CONFIRMED" : "NONE", otherName: other.profile?.firstName ?? "your match" }];
    }),
  );
}

/** "We're getting married!" The second confirmation makes it Engaged and tells the super admins. */
export async function confirmMarriage(userId: string, matchId: string): Promise<MyMatch> {
  const m = await myMatchRow(userId, matchId);
  const mineField = m.iSent ? "senderConfirmedAt" : "receiverConfirmedAt";
  const result = await db.$transaction(async (tx) => {
    // This update locks the row, so of two confirmations at once the second one sees the first.
    const { count } = await tx.memberMatch.updateMany({ where: { id: m.id, endedAt: null, [mineField]: null }, data: { [mineField]: new Date() } });
    if (!count) return { first: false, both: false };
    const now = await tx.memberMatch.findUniqueOrThrow({ where: { id: m.id }, select: { status: true, senderConfirmedAt: true, receiverConfirmedAt: true } });
    const both = now.senderConfirmedAt !== null && now.receiverConfirmedAt !== null;
    if (both && now.status !== "ENGAGED" && now.status !== "MARRIED") {
      await tx.memberMatch.update({ where: { id: m.id }, data: { status: "ENGAGED" } });
      await tx.matchEvent.create({ data: { matchId: m.id, fromStatus: now.status, toStatus: "ENGAGED", detail: "Both members confirmed: We're getting married!" } });
    } else {
      await tx.matchEvent.create({ data: { matchId: m.id, detail: `${nameOf(m.me)} said: We're getting married!` } });
    }
    return { first: true, both };
  });
  if (result.first) {
    const link = `/account/wedding/${m.id}`;
    if (result.both) {
      await notifyTeam({
        type: "ADMIN_ENGAGED", title: `Getting married: ${nameOf(m.sender)} and ${nameOf(m.receiver)}`, body: "Both members confirmed. The match is now Engaged.",
        link: `/admin/matches/${m.id}`, dedupeKey: `engaged:${m.id}`, superAdminsOnly: true,
      });
      for (const id of [m.senderId, m.receiverId]) {
        await notifySafely(id, { type: "MATCH_UPDATE", title: "Congratulations! You both confirmed", body: "You can hide your profile from search and share your story.", link });
      }
    } else {
      await notifySafely(m.other.id, { type: "MATCH_UPDATE", title: `${m.me.profile?.firstName ?? "Your match"} says you are getting married`, body: "Is that right? Please confirm.", link, dedupeKey: `married:${m.id}` });
    }
  }
  return getMyMatch(userId, matchId);
}

/** Takes back your own confirmation while the other member has not confirmed yet. */
export async function undoMarriage(userId: string, matchId: string): Promise<MyMatch> {
  const m = await myMatchRow(userId, matchId);
  const { count } = await db.memberMatch.updateMany({
    where: m.iSent ? { id: m.id, senderConfirmedAt: { not: null }, receiverConfirmedAt: null } : { id: m.id, receiverConfirmedAt: { not: null }, senderConfirmedAt: null },
    data: m.iSent ? { senderConfirmedAt: null } : { receiverConfirmedAt: null },
  });
  if (!count) throw new AppError(ErrorCode.CONFLICT, "You both confirmed already. Please contact us to change it.", 409);
  await db.matchEvent.create({ data: { matchId: m.id, detail: `${nameOf(m.me)} took the confirmation back` } });
  return getMyMatch(userId, matchId);
}
