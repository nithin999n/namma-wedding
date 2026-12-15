import "server-only";
import { requireVerifiedPhone } from "@/server/services/phone.service";
import { db } from "@/server/db";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import { requireActiveSubscription } from "@/server/services/membership.service";
import { cardSelect, getViewer, toCard, visibleTo, type ProfileCard } from "@/server/services/search.service";
import { sendNotification } from "@/server/providers/email";
import { interestAcceptedEmail, interestReceivedEmail } from "@/server/emails/notification-emails";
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
    select: { userId: true, firstName: true, user: { select: { email: true } } },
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
    sendNotification(
      interestReceivedEmail({ to: target.user.email, name: target.firstName, fromName: me.firstName, fromCode: me.profileCode }),
    );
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
  const updated = await db.interest.updateMany({
    where: { id: interestId, receiverId: userId, status: "PENDING" },
    data: { status, respondedAt: new Date() },
  });
  if (updated.count !== 1) {
    const exists = await db.interest.findFirst({ where: { id: interestId, receiverId: userId }, select: { status: true } });
    throw exists
      ? new AppError(ErrorCode.CONFLICT, "You have already replied to this interest.", 409)
      : new AppError(ErrorCode.NOT_FOUND, "Interest not found.", 404);
  }
  if (status === "ACCEPTED") {
    const i = await db.interest.findUniqueOrThrow({
      where: { id: interestId },
      select: {
        sender: { select: { email: true, profile: { select: { firstName: true } } } },
        receiver: { select: { profile: { select: { firstName: true, profileCode: true } } } },
      },
    });
    const receiver = i.receiver.profile;
    if (receiver) {
      sendNotification(
        interestAcceptedEmail({
          to: i.sender.email,
          name: i.sender.profile?.firstName ?? "there",
          byName: receiver.firstName,
          byCode: receiver.profileCode,
        }),
      );
    }
  }
  return { status };
}

export interface InterestItem {
  id: string;
  status: "PENDING" | "ACCEPTED" | "DECLINED" | "WITHDRAWN";
  message: string | null;
  createdAt: string;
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
  const select = {
    ...cardSelect,
    status: true,
    gender: true,
    user: { select: { status: true } },
  } as const;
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

  // Same visibility rule as search: only live, active, opposite-gender profiles are shown.
  const show = (p: Prisma.ProfileGetPayload<{ select: typeof select }> | null) =>
    p && p.status === "LIVE" && p.gender !== viewer.gender && p.user.status === "ACTIVE" ? toCard(p, viewer.isPaid) : null;

  return {
    received: received.map((i) => ({ id: i.id, status: i.status, message: i.message, createdAt: i.createdAt.toISOString(), other: show(i.sender.profile) })),
    sent: sent.map((i) => ({ id: i.id, status: i.status, message: i.message, createdAt: i.createdAt.toISOString(), other: show(i.receiver.profile) })),
  };
}
