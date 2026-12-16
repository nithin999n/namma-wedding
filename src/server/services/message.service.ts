import "server-only";
import { db } from "@/server/db";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import { findContactInfo, type ContactKind } from "@/lib/contact-filter";
import type { AuthUser } from "@/server/auth/session";
import { getActiveSubscription } from "@/server/services/membership.service";
import { cardSelect, getViewer, toCard, visibleTo, type ProfileCard, type Viewer } from "@/server/services/search.service";
import { findVisible } from "@/server/services/profile-view.service";
import { emailRecipient, notifySafely } from "@/server/services/notification.service";
import { enforceRateLimits, RateRules } from "@/server/services/rate-limit.service";
import { requireVerifiedPhone } from "@/server/services/phone.service";
import { sendNotification } from "@/server/providers/email";
import { newMessageEmail } from "@/server/emails/notification-emails";
import { Prisma } from "@/generated/prisma/client";

/**
 * Messages between two members. Rules (all enforced here, never only in the UI):
 * - Only between members who can see each other (visibleTo: live, opposite gender, not blocked either way),
 *   whose own profile is live, and after an interest between them was ACCEPTED (either direction).
 * - A paid member must send the first message. After that both can write, whatever their plan.
 * - Free members cannot send phone numbers, email addresses, links or social media IDs (same filter as profile text).
 * - New-message emails: at most one per conversation per hour, never with the text, and only if wanted.
 */

const HOUR_MS = 60 * 60 * 1000;
/** If the recipient read the conversation this recently, they are probably looking at it: no email. */
const ACTIVE_READER_MS = 2 * 60 * 1000;
export const THREAD_PAGE_SIZE = 50;

export interface ChatMessage {
  id: string;
  fromMe: boolean;
  body: string;
  createdAt: string;
  /** My message has been seen by the other member. Always false for their messages. */
  seen: boolean;
}

export type SendBlock = "NOT_CONNECTED" | "PAID_TO_START" | "OWN_PROFILE";

export interface Thread {
  other: ProfileCard;
  started: boolean;
  messages: ChatMessage[];
  /** Older messages exist before the first one returned. */
  hasEarlier: boolean;
  /** When the other member last opened the conversation ("Seen"). */
  otherLastReadAt: string | null;
  /** Null when the member can send; otherwise why not, with a message to show. */
  cannotSend: { reason: SendBlock; message: string } | null;
  /** The member's messages are checked for contact details (free members). */
  contactFilter: boolean;
}

export interface ConversationSummary {
  profileCode: string;
  firstName: string;
  /** Null when the other member can no longer be seen (hidden, blocked, deleted…). */
  card: ProfileCard | null;
  lastMessage: { body: string; fromMe: boolean; createdAt: string } | null;
  unread: number;
  lastMessageAt: string;
}

const sorted = (a: string, b: string) => (a < b ? { userAId: a, userBId: b } : { userAId: b, userBId: a });
/** Which side of the conversation a member is on. */
const sideOf = (c: { userAId: string }, userId: string): "a" | "b" => (c.userAId === userId ? "a" : "b");

async function acceptedBetween(a: string, b: string): Promise<boolean> {
  const n = await db.interest.count({
    where: { status: "ACCEPTED", OR: [{ senderId: a, receiverId: b }, { senderId: b, receiverId: a }] },
  });
  return n > 0;
}

function ownProfileBlock(viewer: Viewer): { reason: SendBlock; message: string } | null {
  if (viewer.paused) return { reason: "OWN_PROFILE", message: "Your profile is hidden (Account settings). Show it again to send messages." };
  if (viewer.profileStatus !== "LIVE") {
    return {
      reason: "OWN_PROFILE",
      message:
        viewer.profileStatus === "DRAFT"
          ? "Publish your profile to send messages, so members can see who you are."
          : "Your profile is hidden at the moment, so you cannot send messages. Please contact us.",
    };
  }
  return null;
}

/** Why this member cannot send a message right now, or null. */
async function sendBlock(viewer: Viewer, otherId: string, otherName: string, started: boolean, isPaid: boolean) {
  const own = ownProfileBlock(viewer);
  if (own) return own;
  if (!(await acceptedBetween(viewer.userId, otherId))) {
    return { reason: "NOT_CONNECTED" as const, message: `You can message ${otherName} once one of you accepts the other's interest.` };
  }
  if (!started && !isPaid) {
    return {
      reason: "PAID_TO_START" as const,
      message: `A paid member starts the conversation. Upgrade to message ${otherName} now, or wait for ${otherName} to write first; you can always reply.`,
    };
  }
  return null;
}

const NAMES: Record<ContactKind, string> = { phone: "phone numbers", email: "email addresses", link: "links or social media IDs" };

/** The message a free member sees when their chat message contains contact details. */
export function chatContactMessage(kinds: ContactKind[]): string {
  const list = kinds.map((k) => NAMES[k]);
  const what = list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}` : list[0];
  return `Please remove ${what}. Free members cannot share contact details in messages; upgrade to share them, or use "View contact" on the profile.`;
}

function toChatMessage(m: { id: string; senderId: string; body: string; createdAt: Date }, me: string, otherLastReadAt: Date | null): ChatMessage {
  const fromMe = m.senderId === me;
  return {
    id: m.id,
    fromMe,
    body: m.body,
    createdAt: m.createdAt.toISOString(),
    seen: fromMe && otherLastReadAt !== null && otherLastReadAt >= m.createdAt,
  };
}

function parseCursor(v: string | null | undefined): Date | null {
  if (!v) return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) throw new AppError(ErrorCode.VALIDATION_ERROR, "Invalid cursor.", 400);
  return d;
}

/**
 * The conversation with one member (by their profile ID). `after`: only messages from that time on (polling;
 * the client drops ones it already has). `before`: the page of older messages. Opening it marks it read.
 */
export async function getThread(
  userId: string,
  profileCode: string,
  opts: { after?: string | null; before?: string | null; markRead?: boolean } = {},
): Promise<Thread> {
  const viewer = await getViewer(userId);
  const target = await findVisible(viewer, profileCode);
  const pair = sorted(userId, target.userId);
  const [conversation, sub] = await Promise.all([
    db.conversation.findUnique({ where: { userAId_userBId: pair } }),
    getActiveSubscription(userId),
  ]);
  const card = toCard(target, viewer.isPaid);
  const cannotSend = await sendBlock(viewer, target.userId, target.firstName, conversation !== null, sub !== null);
  const base = { other: card, cannotSend, contactFilter: sub === null };
  if (!conversation) return { ...base, started: false, messages: [], hasEarlier: false, otherLastReadAt: null };

  const me = sideOf(conversation, userId);
  const otherLastReadAt = me === "a" ? conversation.bLastReadAt : conversation.aLastReadAt;
  const after = parseCursor(opts.after);
  const before = parseCursor(opts.before);

  let rows: Array<{ id: string; senderId: string; body: string; createdAt: Date }>;
  let hasEarlier = false;
  const select = { id: true, senderId: true, body: true, createdAt: true } as const;
  if (after) {
    rows = await db.message.findMany({
      where: { conversationId: conversation.id, createdAt: { gte: after } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: 200,
      select,
    });
  } else {
    const desc = await db.message.findMany({
      where: { conversationId: conversation.id, ...(before ? { createdAt: { lt: before } } : {}) },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: THREAD_PAGE_SIZE + 1,
      select,
    });
    hasEarlier = desc.length > THREAD_PAGE_SIZE;
    rows = desc.slice(0, THREAD_PAGE_SIZE).reverse();
  }

  if (opts.markRead !== false) {
    const myUnread = me === "a" ? conversation.aUnread : conversation.bUnread;
    await db.conversation.update({
      where: { id: conversation.id },
      data: me === "a" ? { aLastReadAt: new Date(), aUnread: 0 } : { bLastReadAt: new Date(), bUnread: 0 },
    });
    if (myUnread > 0) {
      await db.notification.updateMany({
        where: { userId, dedupeKey: `msg:${target.profileCode}`, readAt: null },
        data: { readAt: new Date() },
      });
    }
  }

  return {
    ...base,
    started: true,
    messages: rows.map((m) => toChatMessage(m, userId, otherLastReadAt)),
    hasEarlier,
    otherLastReadAt: otherLastReadAt?.toISOString() ?? null,
  };
}

/** Sends a message (starting the conversation if this is the first one). */
export async function sendMessage(user: AuthUser, profileCode: string, body: string): Promise<ChatMessage> {
  await enforceRateLimits([[RateRules.messageSendEmail, user.email]]);
  await requireVerifiedPhone(user.id);
  const viewer = await getViewer(user.id);
  const target = await findVisible(viewer, profileCode);
  const pair = sorted(user.id, target.userId);
  const [existing, sub] = await Promise.all([
    db.conversation.findUnique({ where: { userAId_userBId: pair }, select: { id: true } }),
    getActiveSubscription(user.id),
  ]);

  const blocked = await sendBlock(viewer, target.userId, target.firstName, existing !== null, sub !== null);
  if (blocked) {
    throw blocked.reason === "PAID_TO_START"
      ? new AppError(ErrorCode.PAYMENT_REQUIRED, blocked.message, 402)
      : new AppError(ErrorCode.FORBIDDEN, blocked.message, 403);
  }
  if (!sub) {
    const kinds = findContactInfo(body);
    if (kinds.length) {
      const message = chatContactMessage(kinds);
      throw new AppError(ErrorCode.VALIDATION_ERROR, message, 400, { fields: { body: message } });
    }
  }

  const now = new Date();
  const conversationId = existing?.id ?? (await openConversation(pair, user.id));
  const { message, conversation } = await db.$transaction(async (tx) => {
    const message = await tx.message.create({
      data: { conversationId, senderId: user.id, body, createdAt: now },
      select: { id: true, senderId: true, body: true, createdAt: true },
    });
    const isA = pair.userAId === user.id;
    // The sender has read everything up to their own message; the other side gets one more unread.
    const conversation = await tx.conversation.update({
      where: { id: conversationId },
      data: isA
        ? { lastMessageAt: now, aLastReadAt: now, aUnread: 0, bUnread: { increment: 1 } }
        : { lastMessageAt: now, bLastReadAt: now, bUnread: 0, aUnread: { increment: 1 } },
    });
    return { message, conversation };
  });

  await tellRecipient(user.id, target.userId, conversation, now);
  const otherLastReadAt = pair.userAId === user.id ? conversation.bLastReadAt : conversation.aLastReadAt;
  return toChatMessage(message, user.id, otherLastReadAt);
}

/** Creates the conversation, or returns the one created by a simultaneous first message. */
async function openConversation(pair: { userAId: string; userBId: string }, startedById: string): Promise<string> {
  try {
    return (await db.conversation.create({ data: { ...pair, startedById }, select: { id: true } })).id;
  } catch (err) {
    if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== "P2002") throw err;
    return (await db.conversation.findUniqueOrThrow({ where: { userAId_userBId: pair }, select: { id: true } })).id;
  }
}

/** Bell (one line per conversation) and, at most hourly, an email without the text. */
async function tellRecipient(
  senderId: string,
  recipientId: string,
  c: { id: string; userAId: string; aLastReadAt: Date | null; bLastReadAt: Date | null },
  now: Date,
): Promise<void> {
  const me = await db.profile.findUnique({ where: { userId: senderId }, select: { firstName: true, profileCode: true } });
  if (!me) return;
  await notifySafely(recipientId, {
    type: "NEW_MESSAGE",
    title: `New message from ${me.firstName} (${me.profileCode})`,
    link: `/account/messages/${me.profileCode}`,
    dedupeKey: `msg:${me.profileCode}`,
  });

  const recipientSide = sideOf(c, recipientId);
  const lastRead = recipientSide === "a" ? c.aLastReadAt : c.bLastReadAt;
  if (lastRead && now.getTime() - lastRead.getTime() < ACTIVE_READER_MS) return;
  const to = await emailRecipient(recipientId, "emailNewMessage");
  if (!to) return;
  const hourAgo = new Date(now.getTime() - HOUR_MS);
  // Only the request that moves the timestamp sends the email, so two quick messages never send two.
  const claimed = await db.conversation.updateMany({
    where:
      recipientSide === "a"
        ? { id: c.id, OR: [{ aEmailedAt: null }, { aEmailedAt: { lt: hourAgo } }] }
        : { id: c.id, OR: [{ bEmailedAt: null }, { bEmailedAt: { lt: hourAgo } }] },
    data: recipientSide === "a" ? { aEmailedAt: now } : { bEmailedAt: now },
  });
  if (claimed.count === 1) {
    sendNotification(newMessageEmail({ to: to.email, name: to.firstName, fromName: me.firstName, fromCode: me.profileCode }));
  }
}

/** The member's conversations, most recent first. */
export async function listConversations(userId: string): Promise<ConversationSummary[]> {
  const viewer = await getViewer(userId);
  const profileSelect = { profile: { select: { ...cardSelect, userId: true } } } as const;
  const rows = await db.conversation.findMany({
    where: { OR: [{ userAId: userId }, { userBId: userId }] },
    orderBy: { lastMessageAt: "desc" },
    take: 100,
    select: {
      userAId: true,
      aUnread: true,
      bUnread: true,
      lastMessageAt: true,
      userA: { select: profileSelect },
      userB: { select: profileSelect },
      messages: { orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 1, select: { senderId: true, body: true, createdAt: true } },
    },
  });
  const others = rows.map((r) => (r.userAId === userId ? r.userB.profile : r.userA.profile));
  const ids = others.flatMap((p) => (p ? [p.userId] : []));
  const visible = new Set(
    (await db.profile.findMany({ where: { AND: [visibleTo(viewer), { userId: { in: ids } }] }, select: { userId: true } })).map((p) => p.userId),
  );
  const now = new Date();
  return rows.flatMap((r, i) => {
    const p = others[i];
    if (!p) return [];
    const last = r.messages[0];
    return [
      {
        profileCode: p.profileCode,
        firstName: p.firstName,
        card: visible.has(p.userId) ? toCard(p, viewer.isPaid, now) : null,
        lastMessage: last ? { body: last.body.slice(0, 140), fromMe: last.senderId === userId, createdAt: last.createdAt.toISOString() } : null,
        unread: r.userAId === userId ? r.aUnread : r.bUnread,
        lastMessageAt: r.lastMessageAt.toISOString(),
      },
    ];
  });
}

/** A message this member received, if they are in its conversation (for reporting it). */
export async function receivedMessage(userId: string, messageId: string) {
  const m = await db.message.findUnique({
    where: { id: messageId },
    select: {
      id: true,
      body: true,
      senderId: true,
      conversation: { select: { userAId: true, userBId: true } },
      sender: { select: { profile: { select: { profileCode: true } } } },
    },
  });
  const inIt = m && (m.conversation.userAId === userId || m.conversation.userBId === userId);
  if (!m || !inIt || m.senderId === userId || !m.sender.profile) {
    throw new AppError(ErrorCode.NOT_FOUND, "Message not found.", 404);
  }
  return { id: m.id, body: m.body, senderId: m.senderId, profileCode: m.sender.profile.profileCode };
}
