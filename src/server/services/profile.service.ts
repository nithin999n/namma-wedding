import "server-only";
import { z } from "zod";
import { db } from "@/server/db";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import { ABOUT_ME_MIN, MARITAL_STATUSES, type ProfileUpdate } from "@/lib/validation/profile";
import { MIN_AGE } from "@/lib/validation/auth";
import { ageFrom } from "@/lib/profile-format";
import type { Prisma } from "@/generated/prisma/client";
import { business } from "@/lib/site";
import { sendNotification } from "@/server/providers/email";
import { profileLiveEmail } from "@/server/emails/notification-emails";
import { getActiveSubscription } from "@/server/services/membership.service";
import { revalidateShowcase } from "@/server/services/showcase.service";
import { requireVerifiedPhone } from "@/server/services/phone.service";

/** The member's own profile, as shown in their account (owners see every field of their own profile). */
export type MyProfile = NonNullable<Awaited<ReturnType<typeof loadProfile>>> & {
  partner: PartnerView;
};

export interface PartnerView {
  ageMin: number | null;
  ageMax: number | null;
  heightMinCm: number | null;
  heightMaxCm: number | null;
  maritalStatuses: Array<(typeof MARITAL_STATUSES)[number]>;
  religions: string[];
  castes: string[];
  educations: string[];
  locations: string[];
  notes: string | null;
}

export interface ProfileSection {
  key: "account" | "basic" | "location" | "career" | "family" | "lifestyle" | "about" | "partner";
  label: string;
  done: boolean;
}

export interface Completeness {
  percent: number;
  sections: ProfileSection[];
  /** Every section is done, so the profile can be published. */
  ready: boolean;
}

export interface Membership {
  planName: string;
  endsAt: string;
  /** Whole days until it ends (rounded up). */
  daysLeft: number;
  contactViewLimit: number;
  contactViewsUsed: number;
  unlimitedForAccepted: boolean;
  highlightProfile: boolean;
  letMatchesContact: boolean;
  privateBrowsing: boolean;
  /** A renewal already bought, starting when this plan ends. */
  next: { planName: string; startsAt: string; endsAt: string } | null;
}

const strings = z.array(z.string()).catch([]);
const maritalList = z.array(z.enum(MARITAL_STATUSES)).catch([]);

function loadProfile(userId: string) {
  return db.profile.findUnique({
    where: { userId },
    omit: { userId: true, moderatedById: true, wizardStep: true },
    include: { partnerPreference: true, user: { select: { phone: true } } },
  });
}

/** The signed-in member's profile, or null (admins have none). */
export async function getMyProfile(userId: string): Promise<MyProfile | null> {
  const row = await loadProfile(userId);
  if (!row) return null;
  const p = row.partnerPreference;
  return {
    ...row,
    partner: {
      ageMin: p?.ageMin ?? null,
      ageMax: p?.ageMax ?? null,
      heightMinCm: p?.heightMinCm ?? null,
      heightMaxCm: p?.heightMaxCm ?? null,
      maritalStatuses: maritalList.parse(p?.maritalStatuses ?? []),
      religions: strings.parse(p?.religions ?? []),
      castes: strings.parse(p?.castes ?? []),
      educations: strings.parse(p?.educations ?? []),
      locations: strings.parse(p?.cities ?? []),
      notes: p?.notes ?? null,
    },
  };
}

const filled = (...values: unknown[]) => values.every((v) => v !== null && v !== undefined && v !== "");

/** The fields profileCompleteness looks at: a saved profile, or the form about to be saved. */
type CompletenessInput = Pick<
  MyProfile,
  | "heightCm" | "maritalStatus" | "religion" | "state" | "city" | "highestEducation" | "occupation" | "annualIncome"
  | "fatherOccupation" | "motherOccupation" | "familyType" | "diet" | "smoking" | "drinking" | "aboutMe"
> & { partner: Pick<PartnerView, "ageMin" | "ageMax"> };

/**
 * Sections a profile needs before it can be published (and must keep while live). Horoscope and photos
 * are optional (photos are managed separately, from the Photos section).
 */
export function profileCompleteness(p: CompletenessInput): Completeness {
  const sections: ProfileSection[] = [
    { key: "account", label: "Account and basic identity", done: true },
    { key: "basic", label: "Height, marital status and religion", done: filled(p.heightCm, p.maritalStatus, p.religion) },
    { key: "location", label: "State and city", done: filled(p.state, p.city) },
    { key: "career", label: "Education, occupation and income", done: filled(p.highestEducation, p.occupation, p.annualIncome) },
    { key: "family", label: "Family details", done: filled(p.fatherOccupation, p.motherOccupation, p.familyType) },
    { key: "lifestyle", label: "Diet and habits", done: filled(p.diet, p.smoking, p.drinking) },
    { key: "about", label: `About me (at least ${ABOUT_ME_MIN} characters)`, done: (p.aboutMe?.length ?? 0) >= ABOUT_ME_MIN },
    { key: "partner", label: "Partner age preference", done: filled(p.partner.ageMin, p.partner.ageMax) },
  ];
  const done = sections.filter((s) => s.done).length;
  return { percent: Math.round((done / sections.length) * 100), sections, ready: done === sections.length };
}

const missingMessage = (c: Completeness) =>
  `Please complete: ${c.sections.filter((s) => !s.done).map((s) => s.label.toLowerCase()).join("; ")}.`;

/**
 * Saves the member's own profile. Changes to a live profile are shown straight away (there is no
 * pre-approval); the schema has already refused phone numbers, emails and links in the text fields.
 * A live (or hidden) profile must stay complete, so a save cannot leave half a profile in search.
 */
export async function updateMyProfile(userId: string, input: ProfileUpdate): Promise<{ status: string }> {
  const current = await db.profile.findUnique({
    where: { userId },
    select: { id: true, status: true, showInPreview: true, user: { select: { phone: true } } },
  });
  if (!current) throw new AppError(ErrorCode.NOT_FOUND, "You do not have a matrimony profile.", 404);

  const { partner, phone, ...fields } = input;
  const phoneChanged = phone !== undefined && phone !== current.user.phone;
  if (phoneChanged && phone && (await db.user.count({ where: { phone, id: { not: userId } } }))) {
    throw new AppError(ErrorCode.PHONE_TAKEN, "This mobile number is already used by another account.", 409, {
      fields: { phone: "This number is already registered" },
    });
  }
  if (current.status !== "DRAFT") {
    const after = profileCompleteness({ ...fields, partner });
    if (!after.ready) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, `Your profile is live, so it must stay complete. ${missingMessage(after)}`, 400);
    }
  }
  const partnerData: Omit<Prisma.PartnerPreferenceUncheckedCreateInput, "profileId"> = {
    ageMin: partner.ageMin,
    ageMax: partner.ageMax,
    heightMinCm: partner.heightMinCm,
    heightMaxCm: partner.heightMaxCm,
    maritalStatuses: partner.maritalStatuses,
    religions: partner.religions,
    castes: partner.castes,
    educations: partner.educations,
    cities: partner.locations,
    notes: partner.notes,
  };

  await db.profile.update({
    where: { id: current.id },
    data: {
      ...fields,
      partnerPreference: { upsert: { create: partnerData, update: partnerData } },
      // A new number has to be verified again (when SMS verification is on).
      ...(phoneChanged ? { user: { update: { phone, phoneVerifiedAt: null } } } : {}),
    },
    select: { id: true },
  });
  if (current.showInPreview) revalidateShowcase();
  return { status: current.status };
}

/**
 * DRAFT → LIVE, once every required section is complete and the member has confirmed the details are
 * true and agreed to the profile being shown (consent is recorded). There is no pre-approval: the profile
 * is in search straight away, and the team spot-checks new profiles and acts on reports.
 * Only the team can bring back a hidden or blocked profile.
 */
export async function publishMyProfile(
  userId: string,
  consent: boolean,
  preview: { showInPreview: boolean; showPhotoToVisitors: boolean } = { showInPreview: false, showPhotoToVisitors: false },
): Promise<void> {
  const profile = await getMyProfile(userId);
  if (!profile) throw new AppError(ErrorCode.NOT_FOUND, "You do not have a matrimony profile.", 404);
  if (profile.status === "LIVE") return;
  if (profile.status === "HIDDEN" || profile.status === "BLOCKED") {
    throw new AppError(
      ErrorCode.FORBIDDEN,
      `Your profile has been hidden by our team. Please contact ${business.supportEmail} with your profile ID.`,
      403,
    );
  }
  await requireVerifiedPhone(userId);
  const completeness = profileCompleteness(profile);
  if (!completeness.ready) throw new AppError(ErrorCode.VALIDATION_ERROR, missingMessage(completeness), 400);
  // Checked at registration too; repeated here because only a legal-age profile may ever go live.
  if (ageFrom(profile.dateOfBirth) < MIN_AGE[profile.gender]) {
    throw new AppError(
      ErrorCode.FORBIDDEN,
      `${profile.gender === "FEMALE" ? "Brides" : "Grooms"} must be at least ${MIN_AGE[profile.gender]} years old (Indian marriage law).`,
      403,
    );
  }
  if (!consent) {
    throw new AppError(ErrorCode.VALIDATION_ERROR, "Please tick the confirmation box to continue.", 400, {
      fields: { consent: "Please confirm to continue" },
    });
  }
  // Only from DRAFT, so a double tap or a hide in between cannot publish twice or undo a hide.
  const now = new Date();
  const { count } = await db.profile.updateMany({
    where: { id: profile.id, status: "DRAFT" },
    data: {
      status: "LIVE",
      publishedAt: now,
      consentAt: now,
      hiddenReason: null,
      showInPreview: preview.showInPreview,
      showPhotoToVisitors: preview.showInPreview && preview.showPhotoToVisitors,
      previewConsentAt: preview.showInPreview ? now : null,
    },
  });
  if (count === 0) return;
  if (preview.showInPreview) revalidateShowcase();
  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } });
  sendNotification(profileLiveEmail({ to: user.email, name: profile.firstName, profileCode: profile.profileCode }));
}

/** The member's current paid membership, if any (dates as ISO strings for the UI). */
export async function getActiveMembership(userId: string, now = new Date()): Promise<Membership | null> {
  const sub = await getActiveSubscription(userId, now);
  if (!sub) return null;
  const next = await db.subscription.findFirst({
    where: { userId, status: "ACTIVE", startsAt: { gt: now } },
    orderBy: { startsAt: "asc" },
    select: { startsAt: true, plan: { select: { name: true } } },
  });
  const last = next
    ? await db.subscription.findFirst({ where: { userId, status: "ACTIVE" }, orderBy: { endsAt: "desc" }, select: { endsAt: true } })
    : null;
  return {
    planName: sub.planName,
    endsAt: sub.endsAt.toISOString(),
    daysLeft: Math.max(0, Math.ceil((sub.endsAt.getTime() - now.getTime()) / 86_400_000)),
    contactViewLimit: sub.contactViewLimit,
    contactViewsUsed: sub.contactViewsUsed,
    unlimitedForAccepted: sub.unlimitedForAccepted,
    highlightProfile: sub.highlightProfile,
    letMatchesContact: sub.letMatchesContact,
    privateBrowsing: sub.privateBrowsing,
    next: next && last ? { planName: next.plan.name, startsAt: next.startsAt.toISOString(), endsAt: last.endsAt.toISOString() } : null,
  };
}

export interface MemberOverview {
  firstName: string;
  email: string;
  profile: MyProfile;
  completeness: Completeness;
  membership: Membership | null;
}

/** Everything the member area needs at the top of each page. Null if the user has no profile. */
export async function getMemberOverview(userId: string): Promise<MemberOverview | null> {
  const [user, profile, membership] = await Promise.all([
    db.user.findUnique({ where: { id: userId }, select: { email: true } }),
    getMyProfile(userId),
    getActiveMembership(userId),
  ]);
  if (!user || !profile) return null;
  return { firstName: profile.firstName, email: user.email, profile, completeness: profileCompleteness(profile), membership };
}
