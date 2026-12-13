import "server-only";
import { z } from "zod";
import { db } from "@/server/db";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import { ABOUT_ME_MIN, MARITAL_STATUSES, type ProfileUpdate } from "@/lib/validation/profile";
import type { Prisma } from "@/generated/prisma/client";
import { sendNotification } from "@/server/providers/email";
import { profileSubmittedEmail } from "@/server/emails/notification-emails";
import { getActiveSubscription } from "@/server/services/membership.service";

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
  /** Every section is done, so the profile can be sent for review. */
  ready: boolean;
}

export interface Membership {
  planName: string;
  endsAt: string;
  contactViewLimit: number;
  contactViewsUsed: number;
  unlimitedForAccepted: boolean;
}

const strings = z.array(z.string()).catch([]);
const maritalList = z.array(z.enum(MARITAL_STATUSES)).catch([]);

function loadProfile(userId: string) {
  return db.profile.findUnique({
    where: { userId },
    omit: { userId: true, reviewedById: true, wizardStep: true },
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

/**
 * Sections a profile needs before review. Horoscope and photos are optional
 * (photos are added from the profile page once photo upload is enabled).
 */
export function profileCompleteness(p: MyProfile): Completeness {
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

/**
 * Saves the member's own profile. Editing an approved profile sends it back for review,
 * so nothing unreviewed is ever shown in search.
 */
export async function updateMyProfile(userId: string, input: ProfileUpdate): Promise<{ status: string }> {
  const current = await db.profile.findUnique({ where: { userId }, select: { id: true, status: true } });
  if (!current) throw new AppError(ErrorCode.NOT_FOUND, "You do not have a matrimony profile.", 404);

  const { partner, phone, ...fields } = input;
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

  const backToReview = current.status === "APPROVED";
  const saved = await db.profile.update({
    where: { id: current.id },
    data: {
      ...fields,
      ...(backToReview ? { status: "PENDING_REVIEW", submittedAt: new Date() } : {}),
      partnerPreference: { upsert: { create: partnerData, update: partnerData } },
      ...(phone !== undefined ? { user: { update: { phone } } } : {}),
    },
    select: { firstName: true, profileCode: true, user: { select: { email: true } } },
  });
  if (backToReview) {
    sendNotification(
      profileSubmittedEmail({ to: saved.user.email, name: saved.firstName, profileCode: saved.profileCode }),
    );
  }
  return { status: backToReview ? "PENDING_REVIEW" : current.status };
}

/**
 * DRAFT / REJECTED → PENDING_REVIEW, once every required section is complete and the member
 * has confirmed the details are true and agreed to the profile being shown (consent is recorded).
 */
export async function submitMyProfile(userId: string, consent: boolean): Promise<void> {
  const profile = await getMyProfile(userId);
  if (!profile) throw new AppError(ErrorCode.NOT_FOUND, "You do not have a matrimony profile.", 404);
  if (profile.status === "PENDING_REVIEW") return;
  if (profile.status === "APPROVED") {
    throw new AppError(ErrorCode.CONFLICT, "Your profile is already approved.", 409);
  }
  const completeness = profileCompleteness(profile);
  if (!completeness.ready) {
    const missing = completeness.sections.filter((s) => !s.done).map((s) => s.label.toLowerCase());
    throw new AppError(ErrorCode.VALIDATION_ERROR, `Please complete: ${missing.join("; ")}.`, 400);
  }
  if (!consent) {
    throw new AppError(ErrorCode.VALIDATION_ERROR, "Please tick the confirmation box to continue.", 400, {
      fields: { consent: "Please confirm to continue" },
    });
  }
  const submitted = await db.profile.update({
    where: { id: profile.id },
    data: { status: "PENDING_REVIEW", submittedAt: new Date(), consentAt: new Date(), rejectionReason: null },
    select: { firstName: true, profileCode: true, user: { select: { email: true } } },
  });
  sendNotification(
    profileSubmittedEmail({ to: submitted.user.email, name: submitted.firstName, profileCode: submitted.profileCode }),
  );
}

/** The member's current paid membership, if any (dates as ISO strings for the UI). */
export async function getActiveMembership(userId: string, now = new Date()): Promise<Membership | null> {
  const sub = await getActiveSubscription(userId, now);
  return sub
    ? {
        planName: sub.planName,
        endsAt: sub.endsAt.toISOString(),
        contactViewLimit: sub.contactViewLimit,
        contactViewsUsed: sub.contactViewsUsed,
        unlimitedForAccepted: sub.unlimitedForAccepted,
      }
    : null;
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
