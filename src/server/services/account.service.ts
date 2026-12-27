import "server-only";
import { endMatchesOf } from "@/server/services/match.service";
import { db } from "@/server/db";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import type { AuthUser } from "@/server/auth/session";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import { signSession } from "@/server/auth/jwt";
import { issueOtp, verifyOtp } from "@/server/services/otp.service";
import { enforceRateLimits, RateRules } from "@/server/services/rate-limit.service";
import { revalidateShowcase } from "@/server/services/showcase.service";
import { removeAllPhotos } from "@/server/services/photo.service";
import { sendNotification } from "@/server/providers/email";
import { accountSelfDeletedEmail, emailChangedEmail, passwordChangedEmail } from "@/server/emails/notification-emails";
import { Prisma } from "@/generated/prisma/client";

/** Account settings: password, email, hiding the profile for a while, downloading and deleting one's data. */

const firstNameOf = async (userId: string) =>
  (await db.profile.findUnique({ where: { userId }, select: { firstName: true } }))?.firstName ?? "there";

/** Checks the member's current password (rate-limited, so settings cannot be used to guess it). */
async function confirmPassword(user: AuthUser, password: string): Promise<void> {
  await enforceRateLimits([[RateRules.accountPasswordEmail, user.email]]);
  const row = await db.user.findUniqueOrThrow({ where: { id: user.id }, select: { passwordHash: true } });
  if (!(await verifyPassword(password, row.passwordHash))) {
    throw new AppError(ErrorCode.INVALID_CREDENTIALS, "Your current password is not correct.", 400, {
      fields: { currentPassword: "Incorrect password", password: "Incorrect password" },
    });
  }
}

// ─── Password ────────────────────────────────────────────────

/**
 * Changes the password and signs out every other device (tokenVersion). Returns a fresh session token so the
 * device that made the change stays logged in.
 */
export async function changePassword(user: AuthUser, currentPassword: string, newPassword: string): Promise<{ token: string }> {
  await confirmPassword(user, currentPassword);
  const updated = await db.user.update({
    where: { id: user.id },
    data: { passwordHash: await hashPassword(newPassword), tokenVersion: { increment: 1 } },
    select: { id: true, role: true, tokenVersion: true, email: true },
  });
  // Any reset code still waiting is no longer needed.
  await db.otp.updateMany({ where: { userId: user.id, purpose: "PASSWORD_RESET", consumedAt: null }, data: { consumedAt: new Date() } });
  sendNotification(passwordChangedEmail({ to: updated.email, name: await firstNameOf(user.id), keptThisDevice: true }));
  return { token: await signSession({ sub: updated.id, role: updated.role, tv: updated.tokenVersion, sid: user.sessionId }) };
}

// ─── Email ───────────────────────────────────────────────────

const emailTaken = () =>
  new AppError(ErrorCode.EMAIL_TAKEN, "This email is already used by another account.", 409, { fields: { newEmail: "Already in use" } });

/** Step 1: password check, then a code to the NEW address. The address changes only once the code is entered. */
export async function startEmailChange(user: AuthUser, newEmail: string, password: string, ip: string): Promise<{ sentTo: string }> {
  await confirmPassword(user, password);
  if (newEmail === user.email) {
    throw new AppError(ErrorCode.VALIDATION_ERROR, "This is already your email address.", 400, { fields: { newEmail: "Same as your current email" } });
  }
  if (await db.user.findUnique({ where: { email: newEmail }, select: { id: true } })) throw emailTaken();
  await enforceRateLimits([
    [RateRules.otpSendEmail, user.email],
    [RateRules.otpSendIp, ip],
  ]);
  await db.user.update({ where: { id: user.id }, data: { pendingEmail: newEmail } });
  await issueOtp({ userId: user.id, email: newEmail, name: await firstNameOf(user.id), purpose: "EMAIL_CHANGE" });
  return { sentTo: newEmail };
}

/** Step 2: the code from the new address. The old address is told about the change. */
export async function confirmEmailChange(user: AuthUser, code: string, ip: string): Promise<{ email: string }> {
  await enforceRateLimits([
    [RateRules.otpVerifyEmail, user.email],
    [RateRules.otpVerifyIp, ip],
  ]);
  const row = await db.user.findUniqueOrThrow({ where: { id: user.id }, select: { email: true, pendingEmail: true } });
  if (!row.pendingEmail) throw new AppError(ErrorCode.INVALID_OTP, "Please ask for a new code first.", 400);
  await verifyOtp({ userId: user.id, purpose: "EMAIL_CHANGE", code });
  try {
    await db.user.update({ where: { id: user.id }, data: { email: row.pendingEmail, pendingEmail: null } });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") throw emailTaken();
    throw err;
  }
  sendNotification(emailChangedEmail({ to: row.email, name: await firstNameOf(user.id), newEmail: row.pendingEmail }));
  return { email: row.pendingEmail };
}

// ─── Hide profile for a while ────────────────────────────────

/**
 * Hides (or shows again) the member's own live profile: out of search, matches, profile pages and the public
 * preview, at once. Interests, messages and the membership are kept. Not the same as HIDDEN by the team.
 */
export async function setProfilePaused(userId: string, paused: boolean): Promise<{ paused: boolean }> {
  const p = await db.profile.findUnique({ where: { userId }, select: { id: true, status: true, pausedAt: true } });
  if (!p) throw new AppError(ErrorCode.NOT_FOUND, "You do not have a profile yet.", 404);
  if (paused && p.status !== "LIVE") {
    throw new AppError(ErrorCode.CONFLICT, "Only a live profile can be hidden. Publish your profile first.", 409);
  }
  if (paused !== (p.pausedAt !== null)) {
    await db.profile.update({ where: { id: p.id }, data: { pausedAt: paused ? new Date() : null } });
    revalidateShowcase();
  }
  return { paused };
}

// ─── Download my data ────────────────────────────────────────

const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;

/**
 * Everything we hold about the member, as JSON (Privacy Policy: "ask for a summary of the personal information
 * we hold"). Other members appear only by profile ID and first name. Photos are listed (the images can be saved
 * from the profile page); the password hash, codes and internal notes are never included.
 */
export async function exportMyData(user: AuthUser): Promise<Record<string, unknown>> {
  await enforceRateLimits([[RateRules.dataExportEmail, user.email]]);
  const u = await db.user.findUniqueOrThrow({
    where: { id: user.id },
    select: {
      email: true, phone: true, phoneVerifiedAt: true, emailVerifiedAt: true, createdAt: true, lastLoginAt: true,
      emailInterestReceived: true, emailInterestAccepted: true, emailNewMessage: true, emailProfileViewed: true, emailMembership: true,
      profile: {
        omit: { id: true, userId: true, moderatedById: true, wizardStep: true, hiddenReason: true },
        include: { partnerPreference: { omit: { id: true, profileId: true } }, photos: { select: { id: true, status: true, isPrimary: true, createdAt: true } } },
      },
    },
  });
  const who = { select: { profile: { select: { profileCode: true, firstName: true } } } } as const;
  const [interestsSent, interestsReceived, conversations, orders, subscriptions, contactViews, visitsMade, blocks, reports, notifications, matches] =
    await Promise.all([
      db.interest.findMany({ where: { senderId: user.id }, select: { status: true, message: true, createdAt: true, respondedAt: true, receiver: who } }),
      db.interest.findMany({ where: { receiverId: user.id }, select: { status: true, message: true, createdAt: true, respondedAt: true, sender: who } }),
      db.conversation.findMany({
        where: { OR: [{ userAId: user.id }, { userBId: user.id }] },
        select: {
          userAId: true, createdAt: true, userA: who, userB: who,
          messages: { orderBy: { createdAt: "asc" }, select: { senderId: true, body: true, createdAt: true } },
        },
      }),
      db.order.findMany({
        where: { userId: user.id },
        select: { id: true, amountPaise: true, status: true, provider: true, isTest: true, createdAt: true, paidAt: true, planSnapshot: true },
      }),
      db.subscription.findMany({
        where: { userId: user.id },
        select: { status: true, startsAt: true, endsAt: true, contactViewLimit: true, contactViewsUsed: true, plan: { select: { name: true } } },
      }),
      db.contactView.findMany({ where: { viewerId: user.id }, select: { createdAt: true, viewed: who } }),
      db.profileVisit.findMany({ where: { viewerId: user.id }, select: { visits: true, firstViewedAt: true, lastViewedAt: true, viewed: who } }),
      db.userBlock.findMany({ where: { blockerId: user.id }, select: { createdAt: true, blocked: who } }),
      db.report.findMany({ where: { reporterId: user.id }, select: { reason: true, details: true, status: true, createdAt: true, reported: who } }),
      db.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 500, select: { type: true, title: true, createdAt: true, readAt: true } }),
      db.memberMatch.findMany({
        where: { OR: [{ senderId: user.id }, { receiverId: user.id }] },
        select: { senderId: true, acceptedAt: true, senderConfirmedAt: true, receiverConfirmedAt: true, sender: who, receiver: who, story: { select: { body: true, status: true, senderConsentAt: true, receiverConsentAt: true, createdAt: true } } },
      }),
    ]);
  const member = (x: { profile: { profileCode: string; firstName: string } | null }) =>
    x.profile ? `${x.profile.firstName} (${x.profile.profileCode})` : "A deleted member";

  return {
    exportedAt: new Date().toISOString(),
    note: "Your Nammawedding data. Other members are shown by first name and profile ID only.",
    account: {
      email: u.email,
      phone: u.phone,
      emailVerifiedAt: iso(u.emailVerifiedAt),
      phoneVerifiedAt: iso(u.phoneVerifiedAt),
      createdAt: iso(u.createdAt),
      lastLoginAt: iso(u.lastLoginAt),
      emailSettings: {
        interestReceived: u.emailInterestReceived,
        interestAccepted: u.emailInterestAccepted,
        newMessage: u.emailNewMessage,
        profileViewed: u.emailProfileViewed,
        membership: u.emailMembership,
      },
    },
    profile: u.profile,
    interests: {
      sent: interestsSent.map((i) => ({ to: member(i.receiver), status: i.status, message: i.message, sentAt: iso(i.createdAt), repliedAt: iso(i.respondedAt) })),
      received: interestsReceived.map((i) => ({ from: member(i.sender), status: i.status, message: i.message, receivedAt: iso(i.createdAt), repliedAt: iso(i.respondedAt) })),
    },
    matches: matches.map((m) => {
      const iSent = m.senderId === user.id;
      return {
        with: member(iSent ? m.receiver : m.sender),
        since: iso(m.acceptedAt),
        iSaidGettingMarriedAt: iso(iSent ? m.senderConfirmedAt : m.receiverConfirmedAt),
        successStory: m.story ? { text: m.story.body, status: m.story.status, writtenAt: iso(m.story.createdAt), iAgreedToPublishAt: iso(iSent ? m.story.senderConsentAt : m.story.receiverConsentAt) } : null,
      };
    }),
    conversations: conversations.map((c) => {
      const other = c.userAId === user.id ? c.userB : c.userA;
      return {
        with: member(other),
        startedAt: iso(c.createdAt),
        messages: c.messages.map((m) => ({ from: m.senderId === user.id ? "me" : member(other), text: m.body, at: iso(m.createdAt) })),
      };
    }),
    payments: orders.map((o) => ({ ...o, amountRupees: o.amountPaise / 100, createdAt: iso(o.createdAt), paidAt: iso(o.paidAt) })),
    memberships: subscriptions.map((s) => ({ plan: s.plan.name, status: s.status, startsAt: iso(s.startsAt), endsAt: iso(s.endsAt), contactViewsUsed: s.contactViewsUsed, contactViewLimit: s.contactViewLimit })),
    contactsViewed: contactViews.map((c) => ({ member: member(c.viewed), at: iso(c.createdAt) })),
    profilesVisited: visitsMade.map((v) => ({ member: member(v.viewed), visits: v.visits, first: iso(v.firstViewedAt), last: iso(v.lastViewedAt) })),
    blockedMembers: blocks.map((b) => ({ member: member(b.blocked), at: iso(b.createdAt) })),
    reportsMade: reports.map((r) => ({ member: member(r.reported), reason: r.reason, details: r.details, status: r.status, at: iso(r.createdAt) })),
    notifications: notifications.map((n) => ({ type: n.type, title: n.title, at: iso(n.createdAt), read: n.readAt !== null })),
  };
}

// ─── Delete my account ───────────────────────────────────────

/**
 * Soft delete by the member (Privacy Policy §6): the account can no longer log in and the profile leaves search
 * at once; personal details are anonymised now rather than within 90 days. Photos (files too), messages they sent,
 * visits, blocks, notifications and partner preferences are deleted. Orders, payments and memberships stay for the
 * accounts, attached to the anonymised account. The email and phone number are freed so they can register again.
 */
export async function deleteMyAccount(user: AuthUser, password: string): Promise<void> {
  await confirmPassword(user, password);
  const u = await db.user.findUniqueOrThrow({
    where: { id: user.id },
    select: { id: true, email: true, role: true, profile: { select: { id: true, firstName: true, dateOfBirth: true } } },
  });
  if (u.role !== "USER") throw new AppError(ErrorCode.FORBIDDEN, "Admin accounts cannot be deleted here.", 403);
  const now = new Date();
  const p = u.profile;

  await db.$transaction([
    db.user.update({
      where: { id: u.id },
      data: {
        status: "DELETED",
        deletedAt: now,
        email: `deleted-${u.id}@deleted.nammawedding.invalid`,
        pendingEmail: null,
        phone: null,
        phoneVerifiedAt: null,
        // Not a bcrypt hash, so no password can ever match it.
        passwordHash: "deleted",
        tokenVersion: { increment: 1 },
        blockedReason: "Deleted by the member",
        lastLoginAt: null,
      },
    }),
    ...(p
      ? [
          db.profile.update({
            where: { id: p.id },
            data: {
              firstName: "Deleted",
              lastName: "member",
              // Keep only the birth year (for anonymous statistics); the exact date is personal.
              dateOfBirth: new Date(Date.UTC(p.dateOfBirth.getUTCFullYear(), 0, 1)),
              caste: null, subCaste: null, gothra: null,
              city: null, state: null,
              highestEducation: null, educationField: null, occupation: null, employer: null, annualIncome: null,
              fatherOccupation: null, motherOccupation: null,
              brothers: null, brothersMarried: null, sisters: null, sistersMarried: null, familyType: null, familyValues: null,
              diet: null, smoking: null, drinking: null,
              rashi: null, nakshatra: null, manglik: null, timeOfBirth: null, placeOfBirth: null,
              aboutMe: null, heightCm: null,
              showInPreview: false, showPhotoToVisitors: false, previewConsentAt: null, pausedAt: null,
              hiddenReason: "Account deleted by the member",
            },
          }),
          db.partnerPreference.deleteMany({ where: { profileId: p.id } }),
        ]
      : []),
    db.message.deleteMany({ where: { senderId: u.id } }),
    db.profileVisit.deleteMany({ where: { OR: [{ viewerId: u.id }, { viewedId: u.id }] } }),
    db.userBlock.deleteMany({ where: { OR: [{ blockerId: u.id }, { blockedId: u.id }] } }),
    db.notification.deleteMany({ where: { userId: u.id } }),
    db.shortlist.deleteMany({ where: { OR: [{ ownerId: u.id }, { targetId: u.id }] } }),
    db.otp.deleteMany({ where: { userId: u.id } }),
    db.loginEvent.deleteMany({ where: { userId: u.id } }),
    db.adminNote.deleteMany({ where: { userId: u.id } }),
    db.matchNote.deleteMany({ where: { match: { OR: [{ senderId: u.id }, { receiverId: u.id }] } } }),
    // The history names members ("Kavya (NW123456) said…"); status changes stay.
    db.matchEvent.deleteMany({ where: { toStatus: null, match: { OR: [{ senderId: u.id }, { receiverId: u.id }] } } }),
    // Interests waiting for them are closed; nobody can reply to a deleted member.
    db.interest.updateMany({ where: { OR: [{ senderId: u.id }, { receiverId: u.id }], status: "PENDING" }, data: { status: "WITHDRAWN" } }),
    db.subscription.updateMany({ where: { userId: u.id, status: "ACTIVE" }, data: { status: "CANCELLED" } }),
    // Their open reports against others stay; reports against them are closed.
    db.report.updateMany({ where: { reportedId: u.id, status: "OPEN" }, data: { status: "RESOLVED", adminNote: "Account deleted by the member", resolvedAt: now } }),
  ]);
  if (p) await removeAllPhotos(p.id);
  await endMatchesOf(u.id);
  revalidateShowcase();
  sendNotification(accountSelfDeletedEmail({ to: u.email, name: p?.firstName ?? "there" }));
}
