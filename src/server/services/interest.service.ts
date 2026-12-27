import "server-only";
import { requireVerifiedPhone } from "@/server/services/phone.service";
import { db } from "@/server/db";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import { requireActiveSubscription } from "@/server/services/membership.service";
import { cardSelect, getViewer, toCard, visibleTo, type ProfileCard } from "@/server/services/search.service";
import { sendNotification } from "@/server/providers/email";
import { interestAcceptedEmail, interestReceivedEmail } from "@/server/emails/notification-emails";
import { announceMatch, createMatch, endMatchBetween, matchLinks, type MatchLink } from "@/server/services/match.service";
import { blockedEitherWay } from "@/server/services/block.service";
import { emailRecipient, notifySafely } from "@/server/services/notification.service";
import { Prisma } from "@/generated/prisma/client";

export type InterestDecision = "ACCEPT" | "DECLINE";

/**
 * Send an interest. Paid members only, and their own profile must be live, because the other
 * member will want to open it before replying (drafts and hidden profiles are not visible to anyone).
 */
export async function sendInterest(userId: string, profileCode: string, message: string | null): Promise<{ id: string }> {
  const viewer = await getViewer(userId);
  await requireActiveSubscription(userId, "send interests");
  await requireVerifiedPhone(userId);
  if (viewer.paused) {
    throw new AppError(ErrorCode.FORBIDDEN, "Your profile is hidden (Account settings). Show it again to send interests.", 403);
  }
  if (viewer.profileStatus !== "LIVE") {
    throw new AppError(
      ErrorCode.FORBIDDEN,
      viewer.profileStatus === "DRAFT"
        ? "Please publish your profile before sending interests, so members can see who you are."
        : "Your profile is hidden at the moment, so you cannot send interests. Please contact us.",
      403,
    );
  }
  const target = await db.profile.findFirst({
    where: { AND: [visibleTo(viewer), { profileCode: profileCode.toUpperCase() }] },
    select: { userId: true, firstName: true },
  });
  if (!target) throw new AppError(ErrorCode.NOT_FOUND, "This profile is not available.", 404);

  const reverse = await db.interest.findUnique({
    where: { senderId_receiverId: { senderId: target.userId, receiverId: userId } },
    select: { status: true },
  });
  if (reverse?.status === "PENDING") {
    throw new AppError(ErrorCode.CONFLICT, `${target.firstName} has already sent you an interest. Accept it from your Interests page.`, 409);
  }
  if (reverse?.status === "ACCEPTED") {
    throw new AppError(ErrorCode.CONFLICT, `You and ${target.firstName} are already connected.`, 409);
  }

  try {
    const created = await db.interest.create({
      data: { senderId: userId, receiverId: target.userId, message: message?.trim() || null },
      select: { id: true },
    });
    const me = await db.profile.findUniqueOrThrow({ where: { userId }, select: { firstName: true, profileCode: true } });
    await notifySafely(target.userId, {
      type: "INTEREST_RECEIVED",
      title: `${me.firstName} (${me.profileCode}) sent you an interest`,
      body: "Accept or decline from your Interests page.",
      link: "/account/interests",
    });
    const to = await emailRecipient(target.userId, "emailInterestReceived");
    if (to) sendNotification(interestReceivedEmail({ to: to.email, name: to.firstName, fromName: me.firstName, fromCode: me.profileCode }));
    return created;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new AppError(ErrorCode.CONFLICT, `You have already sent an interest to ${target.firstName}.`, 409);
    }
    throw err;
  }
}

/** Accept or decline an interest you received. Free members can reply; only sending needs a plan. */
export async function respondToInterest(userId: string, interestId: string, decision: InterestDecision): Promise<{ status: "ACCEPTED" | "DECLINED" }> {
  const status = decision === "ACCEPT" ? "ACCEPTED" : "DECLINED";
  const now = new Date();
  // Accepting creates the match in the same transaction.
  const { count, match } = await db.$transaction(async (tx) => {
    const updated = await tx.interest.updateMany({ where: { id: interestId, receiverId: userId, status: "PENDING" }, data: { status, respondedAt: now } });
    if (updated.count !== 1 || status !== "ACCEPTED") return { count: updated.count, match: null };
    const { senderId } = await tx.interest.findUniqueOrThrow({ where: { id: interestId }, select: { senderId: true } });
    return { count: 1, match: { id: await createMatch(tx, { interestId, senderId, receiverId: userId, acceptedAt: now }), senderId } };
  });
  if (count !== 1) {
    const exists = await db.interest.findFirst({ where: { id: interestId, receiverId: userId }, select: { status: true } });
    throw exists
      ? new AppError(ErrorCode.CONFLICT, "You have already replied to this interest.", 409)
      : new AppError(ErrorCode.NOT_FOUND, "Interest not found.", 404);
  }
  if (match) {
    // Blocked meanwhile: keep the record, already ended.
    if (await blockedEitherWay(userId, match.senderId)) await endMatchBetween(userId, match.senderId);
    else await announceMatch(match.id);
    const i = await db.interest.findUniqueOrThrow({
      where: { id: interestId },
      select: { senderId: true, receiver: { select: { profile: { select: { firstName: true, profileCode: true } } } } },
    });
    const receiver = i.receiver.profile;
    if (receiver) {
      await notifySafely(i.senderId, {
        type: "INTEREST_ACCEPTED",
        title: `${receiver.firstName} (${receiver.profileCode}) accepted your interest`,
        body: "You can now send a message and view contact details.",
        link: `/profile/${receiver.profileCode}`,
      });
      const to = await emailRecipient(i.senderId, "emailInterestAccepted");
      if (to) {
        sendNotification(interestAcceptedEmail({ to: to.email, name: to.firstName, byName: receiver.firstName, byCode: receiver.profileCode }));
      }
    }
  }
  return { status };
}

export interface InterestItem {
  id: string;
  status: "PENDING" | "ACCEPTED" | "DECLINED" | "WITHDRAWN";
  message: string | null;
  createdAt: string;
  /** "We're getting married!" for accepted interests, also when the other profile is hidden. Null once the match ended. */
  match: MatchLink | null;
  /** The other member, as a free card. Null if their profile is no longer visible (e.g. hidden or blocked). */
  other: ProfileCard | null;
}

export interface InterestLists {
  received: InterestItem[];
  sent: InterestItem[];
}

/** Interests the member received and sent, newest first. */
export async function listInterests(userId: string): Promise<InterestLists> {
  const viewer = await getViewer(userId);
  const select = { ...cardSelect, userId: true } as const;
  const [received, sent] = await Promise.all([
    db.interest.findMany({
      where: { receiverId: userId, status: { not: "WITHDRAWN" } },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: { id: true, status: true, message: true, createdAt: true, sender: { select: { profile: { select } } } },
    }),
    db.interest.findMany({
      where: { senderId: userId, status: { not: "WITHDRAWN" } },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: { id: true, status: true, message: true, createdAt: true, receiver: { select: { profile: { select } } } },
    }),
  ]);

  // Same visibility rule as search (live, active, opposite gender, not hidden for now, not blocked either way).
  const ids = [...received.map((i) => i.sender.profile?.userId), ...sent.map((i) => i.receiver.profile?.userId)].filter(
    (x): x is string => Boolean(x),
  );
  const visible = new Set(
    (await db.profile.findMany({ where: { AND: [visibleTo(viewer), { userId: { in: ids } }] }, select: { userId: true } })).map((p) => p.userId),
  );
  const show = (p: Prisma.ProfileGetPayload<{ select: typeof select }> | null) =>
    p && visible.has(p.userId) ? toCard(p, viewer.isPaid) : null;

  const links = await matchLinks(userId, [...received, ...sent].filter((i) => i.status === "ACCEPTED").map((i) => i.id));

  return {
    received: received.map((i) => ({ id: i.id, match: links.get(i.id) ?? null, status: i.status, message: i.message, createdAt: i.createdAt.toISOString(), other: show(i.sender.profile) })),
    sent: sent.map((i) => ({ id: i.id, match: links.get(i.id) ?? null, status: i.status, message: i.message, createdAt: i.createdAt.toISOString(), other: show(i.receiver.profile) })),
  };
}
