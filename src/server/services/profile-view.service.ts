import "server-only";
import { db } from "@/server/db";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import { getActiveSubscription, type ActiveSubscription } from "@/server/services/membership.service";
import { cardSelect, getViewer, toCard, visibleTo, type ProfileCard, type Viewer } from "@/server/services/search.service";
import { approvedPhotosOrder } from "@/server/photos/refs";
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

/** What the contact box shows. Contact details are only included once revealed. */
export type ContactState =
  | { state: "LOCKED" } // free member: upgrade to see contacts
  | { state: "AVAILABLE"; free: boolean; viewsLeft: number } // paid: "View contact" (free = accepted interest on an unlimited plan)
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
  /** Every approved photo the viewer may see, main photo first. Empty when none, or when they are for paid members only. */
  photoIds: string[];
  /** Null for free viewers: locked sections are drawn without any data. */
  details: PaidDetails | null;
  contact: ContactState;
  interest: InterestState | null;
  viewer: { isPaid: boolean; profileApproved: boolean };
}

/** The profile behind a public profile ID, if this viewer may see it at all. */
async function findVisible(viewer: Viewer, profileCode: string) {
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

function contactState(
  sub: ActiveSubscription | null,
  alreadyViewed: boolean,
  interest: InterestState | null,
): Exclude<ContactState, { state: "REVEALED" }> | "REVEAL" {
  if (!sub) return { state: "LOCKED" };
  if (alreadyViewed) return "REVEAL";
  const free = sub.unlimitedForAccepted && acceptedBetween(interest);
  const viewsLeft = Math.max(0, sub.contactViewLimit - sub.contactViewsUsed);
  if (!free && viewsLeft === 0) return { state: "LIMIT_REACHED" };
  return { state: "AVAILABLE", free, viewsLeft };
}

/**
 * A member's view of another member's profile. Free viewers get the free card only; paid
 * viewers also get the details. Contact details are sent only after "View contact" was used.
 */
export async function getProfileView(userId: string, profileCode: string): Promise<ProfileView> {
  const viewer = await getViewer(userId);
  const target = await findVisible(viewer, profileCode);
  const [sub, interest] = await Promise.all([getActiveSubscription(userId), interestBetween(userId, target.userId)]);

  let details: PaidDetails | null = null;
  let contact: ContactState = { state: "LOCKED" };
  if (sub) {
    const [d, viewed] = await Promise.all([
      db.profile.findUniqueOrThrow({ where: { id: target.id }, select: paidSelect }),
      db.contactView.findUnique({ where: { viewerId_viewedId: { viewerId: userId, viewedId: target.userId } }, select: { id: true } }),
    ]);
    details = d;
    const s = contactState(sub, viewed !== null, interest);
    contact = s === "REVEAL" ? { state: "REVEALED", contact: await contactFor(target.userId) } : s;
  }

  const card = toCard(target, viewer.isPaid);
  const photoIds =
    card.photo.kind === "PHOTO"
      ? (await db.photo.findMany({ where: { profileId: target.id, status: "APPROVED" }, orderBy: [...approvedPhotosOrder], select: { id: true } })).map((x) => x.id)
      : [];

  return {
    card,
    photoIds,
    details,
    contact,
    interest,
    viewer: { isPaid: sub !== null, profileApproved: viewer.profileStatus === "APPROVED" },
  };
}

/**
 * "View contact": paid members only. Seeing the same member again is always free. On plans with
 * unlimitedForAccepted, members who accepted an interest (either way) are free too; otherwise one
 * view is taken from the plan's limit. The count and the record are written in one transaction,
 * so a double tap never charges twice and the limit can never be exceeded.
 */
export async function revealContact(
  userId: string,
  profileCode: string,
): Promise<{ contact: ContactDetails; charged: boolean; viewsLeft: number }> {
  const viewer = await getViewer(userId);
  const target = await findVisible(viewer, profileCode);
  const sub = await getActiveSubscription(userId);
  if (!sub) throw new AppError(ErrorCode.PAYMENT_REQUIRED, "Upgrade to a paid plan to see contact details.", 402);

  const interest = await interestBetween(userId, target.userId);
  const free = sub.unlimitedForAccepted && acceptedBetween(interest);

  const charge = () => db.$transaction(async (tx) => {
    const existing = await tx.contactView.findUnique({
      where: { viewerId_viewedId: { viewerId: userId, viewedId: target.userId } },
      select: { id: true },
    });
    if (existing) return false;
    if (!free) {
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
    await tx.contactView.create({ data: { viewerId: userId, viewedId: target.userId, subscriptionId: sub.id } });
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

  const after = await db.subscription.findUniqueOrThrow({
    where: { id: sub.id },
    select: { contactViewLimit: true, contactViewsUsed: true },
  });
  return {
    contact: await contactFor(target.userId),
    charged,
    viewsLeft: Math.max(0, after.contactViewLimit - after.contactViewsUsed),
  };
}
