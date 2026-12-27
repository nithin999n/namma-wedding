import "server-only";
import { matchLinks, type MatchLink } from "@/server/services/match.service";
import { db } from "@/server/db";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import { getActiveSubscription, type ActiveSubscription } from "@/server/services/membership.service";
import { cardSelect, getViewer, toCard, visibleTo, type ProfileCard, type Viewer } from "@/server/services/search.service";
import { livePhotosOrder } from "@/server/photos/refs";
import { recordVisit } from "@/server/services/visitor.service";
import { enforceRateLimits, RateRules } from "@/server/services/rate-limit.service";
import { Prisma } from "@/generated/prisma/client";

/**
 * Everything a paid member sees beyond the free card. Loaded ONLY for paid viewers:
 * free viewers never cause this query to run, so none of it can reach them.
 */
const paidSelect = {
  lastName: true,
  profileCreatedFor: true,
  dateOfBirth: true,
  heightCm: true,
  maritalStatus: true,
  caste: true,
  subCaste: true,
  gothra: true,
  country: true,
  highestEducation: true,
  educationField: true,
  occupation: true,
  employer: true,
  annualIncome: true,
  fatherOccupation: true,
  motherOccupation: true,
  brothers: true,
  brothersMarried: true,
  sisters: true,
  sistersMarried: true,
  familyType: true,
  familyValues: true,
  diet: true,
  smoking: true,
  drinking: true,
  rashi: true,
  nakshatra: true,
  manglik: true,
  timeOfBirth: true,
  placeOfBirth: true,
  aboutMe: true,
} as const satisfies Prisma.ProfileSelect;

export type PaidDetails = Prisma.ProfileGetPayload<{ select: typeof paidSelect }>;

export interface ContactDetails {
  email: string;
  phone: string | null;
}

/**
 * Why "View contact" costs nothing: an accepted interest on a plan with unlimitedForAccepted, or the other
 * member's plan lets matches contact them (letMatchesContact), which also works for free members.
 */
export type FreeContactReason = "ACCEPTED" | "OPEN_CONTACT";

/** What the contact box shows. Contact details are only included once revealed. */
export type ContactState =
  | { state: "LOCKED" } // free member: upgrade to see contacts
  | { state: "AVAILABLE"; free: boolean; why: FreeContactReason | null; viewsLeft: number } // "View contact"
  | { state: "LIMIT_REACHED" }
  | { state: "REVEALED"; contact: ContactDetails };

export interface InterestState {
  id: string;
  /** SENT = the viewer sent it; RECEIVED = the viewed member sent it to the viewer. */
  direction: "SENT" | "RECEIVED";
  status: "PENDING" | "ACCEPTED" | "DECLINED" | "WITHDRAWN";
}

export interface ProfileView {
  card: ProfileCard;
  /** Every live photo the viewer may see, main photo first. Empty when none, or when they are for paid members only. */
  photoIds: string[];
  /** Null for free viewers: locked sections are drawn without any data. */
  details: PaidDetails | null;
  contact: ContactState;
  interest: InterestState | null;
  /** "We're getting married!" on an accepted interest. */
  match: MatchLink | null;
  /** Messages: open once an interest is accepted. A paid member starts the conversation; then both can write. */
  chat: { available: boolean; started: boolean; canStart: boolean };
  viewer: { isPaid: boolean; profileLive: boolean };
}

/** The profile behind a public profile ID, if this viewer may see it at all. */
export async function findVisible(viewer: Viewer, profileCode: string) {
  const row = await db.profile.findFirst({
    where: { AND: [visibleTo(viewer), { profileCode: profileCode.toUpperCase() }] },
    select: { id: true, userId: true, ...cardSelect },
  });
  if (!row) throw new AppError(ErrorCode.NOT_FOUND, "This profile is not available.", 404);
  return row;
}

async function interestBetween(viewerId: string, otherId: string): Promise<InterestState | null> {
  const rows = await db.interest.findMany({
    where: { OR: [{ senderId: viewerId, receiverId: otherId }, { senderId: otherId, receiverId: viewerId }] },
    orderBy: { updatedAt: "desc" },
    select: { id: true, senderId: true, status: true },
  });
  // Prefer an accepted interest in either direction, then the most recent one.
  const row = rows.find((r) => r.status === "ACCEPTED") ?? rows[0];
  return row ? { id: row.id, direction: row.senderId === viewerId ? "SENT" : "RECEIVED", status: row.status } : null;
}

const acceptedBetween = (i: InterestState | null) => i?.status === "ACCEPTED";

async function contactFor(userId: string): Promise<ContactDetails> {
  const u = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, phone: true } });
  return { email: u.email, phone: u.phone };
}

/** The other member's running plan lets anyone who can see their profile view their contact details. */
async function opensContact(userId: string): Promise<boolean> {
  return (await getActiveSubscription(userId))?.letMatchesContact ?? false;
}

function freeReason(sub: ActiveSubscription | null, interest: InterestState | null, openContact: boolean): FreeContactReason | null {
  if (openContact) return "OPEN_CONTACT";
  if (sub?.unlimitedForAccepted && acceptedBetween(interest)) return "ACCEPTED";
  return null;
}

function contactState(
  sub: ActiveSubscription | null,
  alreadyViewed: boolean,
  interest: InterestState | null,
  openContact: boolean,
): Exclude<ContactState, { state: "REVEALED" }> | "REVEAL" {
  const why = freeReason(sub, interest, openContact);
  if (!sub && !why) return { state: "LOCKED" };
  if (alreadyViewed) return "REVEAL";
  const viewsLeft = sub ? Math.max(0, sub.contactViewLimit - sub.contactViewsUsed) : 0;
  if (!why && viewsLeft === 0) return { state: "LIMIT_REACHED" };
  return { state: "AVAILABLE", free: why !== null, why, viewsLeft };
}

async function conversationExists(a: string, b: string): Promise<boolean> {
  const [userAId, userBId] = a < b ? [a, b] : [b, a];
  return (await db.conversation.count({ where: { userAId, userBId } })) > 0;
}

/**
 * A member's view of another member's profile. Free viewers get the free card only; paid
 * viewers also get the details. Contact details are sent only after "View contact" was used.
 */
export async function getProfileView(userId: string, profileCode: string): Promise<ProfileView> {
  const viewer = await getViewer(userId);
  const target = await findVisible(viewer, profileCode);
  const [sub, interest, openContact, started] = await Promise.all([
    getActiveSubscription(userId),
    interestBetween(userId, target.userId),
    opensContact(target.userId),
    conversationExists(userId, target.userId),
  ]);
  // Not awaited: a slow write must not delay the page. Skipped for private browsing (inside recordVisit).
  void recordVisit(userId, target.userId, sub);

  // Paid details are loaded only for paid viewers, so they can never reach a free member.
  const details: PaidDetails | null = sub ? await db.profile.findUniqueOrThrow({ where: { id: target.id }, select: paidSelect }) : null;
  let contact: ContactState = { state: "LOCKED" };
  if (sub || openContact) {
    const viewed = await db.contactView.findUnique({
      where: { viewerId_viewedId: { viewerId: userId, viewedId: target.userId } },
      select: { id: true },
    });
    const s = contactState(sub, viewed !== null, interest, openContact);
    contact = s === "REVEAL" ? { state: "REVEALED", contact: await contactFor(target.userId) } : s;
  }

  const card = toCard(target, viewer.isPaid);
  const photoIds =
    card.photo.kind === "PHOTO"
      ? (await db.photo.findMany({ where: { profileId: target.id, status: "LIVE" }, orderBy: [...livePhotosOrder], select: { id: true } })).map((x) => x.id)
      : [];

  return {
    card,
    photoIds,
    details,
    contact,
    interest,
    match: interest?.status === "ACCEPTED" ? ((await matchLinks(userId, [interest.id])).get(interest.id) ?? null) : null,
    chat: { available: acceptedBetween(interest), started, canStart: sub !== null },
    viewer: { isPaid: sub !== null, profileLive: viewer.profileStatus === "LIVE" && !viewer.paused },
  };
}

/**
 * "View contact". Seeing the same member again is always free. Free (no view used) when the other member's
 * plan lets matches contact them — this also works for free members, whose own profile must then be live —
 * or, on plans with unlimitedForAccepted, when an interest was accepted (either way). Otherwise paid members
 * only, and one view is taken from the plan's limit. The count and the record are written in one transaction,
 * so a double tap never charges twice and the limit can never be exceeded.
 */
export async function revealContact(
  userId: string,
  profileCode: string,
): Promise<{ contact: ContactDetails; charged: boolean; viewsLeft: number }> {
  const viewer = await getViewer(userId);
  const target = await findVisible(viewer, profileCode);
  const [sub, openContact, interest] = await Promise.all([
    getActiveSubscription(userId),
    opensContact(target.userId),
    interestBetween(userId, target.userId),
  ]);
  if (!sub && !openContact) throw new AppError(ErrorCode.PAYMENT_REQUIRED, "Upgrade to a paid plan to see contact details.", 402);
  if (!sub) {
    // Free members: only with a live profile of their own (so the other family can see who is asking),
    // and a daily cap against collecting numbers.
    if (viewer.profileStatus !== "LIVE" || viewer.paused) {
      throw new AppError(ErrorCode.FORBIDDEN, "Please publish your profile (and make sure it is not hidden) to see contact details.", 403);
    }
    const email = (await db.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } })).email;
    await enforceRateLimits([[RateRules.freeContactEmail, email]]);
  }
  const free = freeReason(sub, interest, openContact) !== null;

  const charge = () => db.$transaction(async (tx) => {
    const existing = await tx.contactView.findUnique({
      where: { viewerId_viewedId: { viewerId: userId, viewedId: target.userId } },
      select: { id: true },
    });
    if (existing) return false;
    if (!free && sub) {
      const took = await tx.subscription.updateMany({
        where: { id: sub.id, contactViewsUsed: { lt: sub.contactViewLimit } },
        data: { contactViewsUsed: { increment: 1 } },
      });
      if (took.count !== 1) {
        throw new AppError(
          ErrorCode.CONTACT_LIMIT_REACHED,
          `You have used all ${sub.contactViewLimit} contact views in your plan. Upgrade or renew to see more.`,
          403,
        );
      }
    }
    await tx.contactView.create({ data: { viewerId: userId, viewedId: target.userId, subscriptionId: sub?.id ?? null } });
    return !free;
  });
  let charged: boolean;
  try {
    charged = await charge();
  } catch (err) {
    // Two taps at once: the other request recorded this view (and was the only one charged).
    if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== "P2002") throw err;
    charged = false;
  }

  const after = sub
    ? await db.subscription.findUniqueOrThrow({ where: { id: sub.id }, select: { contactViewLimit: true, contactViewsUsed: true } })
    : null;
  return {
    contact: await contactFor(target.userId),
    charged,
    viewsLeft: after ? Math.max(0, after.contactViewLimit - after.contactViewsUsed) : 0,
  };
}
