import "server-only";
import { z } from "zod";
import { db } from "@/server/db";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import { ageFrom } from "@/lib/profile-format";
import { MARITAL_STATUSES, RELIGIONS, normalizeReligion } from "@/lib/validation/profile";
import { PAGE_SIZE, type SearchFilters } from "@/lib/validation/search";
import type { PhotoRef } from "@/lib/photo-rules";
import { coverPhotoSelect, photoRef } from "@/server/photos/refs";
import { getActiveSubscription } from "@/server/services/membership.service";
import type { Gender, Prisma, ProfileStatus } from "@/generated/prisma/client";

/**
 * A profile as shown in lists. Only FREE fields (photo, first name, age, city, religion,
 * mother tongue, profile ID), so lists never leak paid details, whoever is looking.
 */
export interface ProfileCard {
  profileCode: string;
  firstName: string;
  age: number;
  city: string | null;
  state: string | null;
  religion: string | null;
  motherTongue: string;
  /** The main live photo, a "paid members only" placeholder, or none. */
  photo: PhotoRef;
}

export interface ProfilePage {
  items: ProfileCard[];
  total: number;
  page: number;
  pageCount: number;
}

/** The member who is browsing: who they are and which profiles they may see. */
export interface Viewer {
  userId: string;
  profileId: string;
  gender: Gender;
  profileStatus: ProfileStatus;
  /** Has an active paid membership (decides "paid members only" photos). */
  isPaid: boolean;
}

export async function getViewer(userId: string): Promise<Viewer> {
  const [profile, sub] = await Promise.all([
    db.profile.findUnique({ where: { userId }, select: { id: true, gender: true, status: true } }),
    getActiveSubscription(userId),
  ]);
  if (!profile) {
    throw new AppError(ErrorCode.NOT_FOUND, "You need a matrimony profile to browse members.", 404);
  }
  return { userId, profileId: profile.id, gender: profile.gender, profileStatus: profile.status, isPaid: sub !== null };
}

const opposite = (g: Gender): Gender => (g === "MALE" ? "FEMALE" : "MALE");

/**
 * Who a member may ever see: live profiles of the opposite gender whose account is active
 * (never drafts, or profiles the team or member reports have hidden or blocked).
 * Shared by search, matches, the profile page and interests, so the rule lives in one place.
 */
export function visibleTo(viewer: Viewer): Prisma.ProfileWhereInput {
  return { status: "LIVE", gender: opposite(viewer.gender), user: { status: "ACTIVE" }, userId: { not: viewer.userId } };
}

export const cardSelect = {
  ...coverPhotoSelect,
  profileCode: true,
  firstName: true,
  dateOfBirth: true,
  city: true,
  state: true,
  religion: true,
  motherTongue: true,
} as const satisfies Prisma.ProfileSelect;

type CardRow = Prisma.ProfileGetPayload<{ select: typeof cardSelect }>;

export function toCard(r: CardRow, viewerIsPaid: boolean, today = new Date()): ProfileCard {
  return {
    profileCode: r.profileCode,
    firstName: r.firstName,
    age: ageFrom(r.dateOfBirth, today),
    city: r.city,
    state: r.state,
    religion: normalizeReligion(r.religion),
    motherTongue: r.motherTongue,
    photo: photoRef(r, viewerIsPaid),
  };
}

/** Dates of birth for an age range: age ≥ min ⇔ born on/before today−min years; age ≤ max ⇔ born after today−(max+1) years. */
function dobRange(ageMin: number | null | undefined, ageMax: number | null | undefined, today = new Date()): Prisma.DateTimeFilter | undefined {
  if (ageMin == null && ageMax == null) return undefined;
  const yearsAgo = (y: number) => new Date(Date.UTC(today.getFullYear() - y, today.getMonth(), today.getDate()));
  return {
    ...(ageMin != null ? { lte: yearsAgo(ageMin) } : {}),
    ...(ageMax != null ? { gt: yearsAgo(ageMax + 1) } : {}),
  };
}

const NAMED_RELIGIONS = RELIGIONS.filter((r) => r !== "Other");

/** "Other" also covers older answers such as "Jain", which the site now shows as Other. */
export function religionWhere(religions: readonly string[]): Prisma.ProfileWhereInput | undefined {
  if (!religions.length) return undefined;
  const named = religions.filter((r) => r !== "Other");
  const or: Prisma.ProfileWhereInput[] = [];
  if (named.length) or.push({ religion: { in: named } });
  if (religions.includes("Other")) or.push({ AND: [{ religion: { not: null } }, { religion: { notIn: NAMED_RELIGIONS } }] });
  return { OR: or };
}

async function page(viewer: Viewer, where: Prisma.ProfileWhereInput, pageNo: number): Promise<ProfilePage> {
  const [total, rows] = await Promise.all([
    db.profile.count({ where }),
    db.profile.findMany({
      where,
      select: cardSelect,
      orderBy: [{ publishedAt: "desc" }, { id: "asc" }],
      skip: (pageNo - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
  ]);
  const today = new Date();
  return { items: rows.map((r) => toCard(r, viewer.isPaid, today)), total, page: pageNo, pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

/** Browse / search with filters. Any member may search; results only ever contain free fields. */
export async function searchProfiles(viewer: Viewer, f: SearchFilters): Promise<ProfilePage> {
  const [ageMin, ageMax] =
    f.ageMin != null && f.ageMax != null && f.ageMin > f.ageMax ? [f.ageMax, f.ageMin] : [f.ageMin, f.ageMax];
  const and: Prisma.ProfileWhereInput[] = [visibleTo(viewer)];
  const dob = dobRange(ageMin, ageMax);
  if (dob) and.push({ dateOfBirth: dob });
  const religion = religionWhere(f.religion ? [f.religion] : []);
  if (religion) and.push(religion);
  if (f.city) and.push({ city: f.city });
  if (f.education) and.push({ highestEducation: f.education });
  if (f.maritalStatus) and.push({ maritalStatus: f.maritalStatus });
  return page(viewer, { AND: and }, f.page);
}

const stringList = z.array(z.string()).catch([]);
const maritalList = z.array(z.enum(MARITAL_STATUSES)).catch([]);

/**
 * Recommended matches: search driven by the member's own partner preferences
 * (age, height, religion, marital status). Preferences left empty mean "any".
 */
export async function recommendedMatches(viewer: Viewer, pageNo: number): Promise<ProfilePage & { usesPreferences: boolean }> {
  const pref = await db.partnerPreference.findUnique({ where: { profileId: viewer.profileId } });
  const and: Prisma.ProfileWhereInput[] = [visibleTo(viewer)];
  let usesPreferences = false;

  const dob = dobRange(pref?.ageMin, pref?.ageMax);
  if (dob) {
    and.push({ dateOfBirth: dob });
    usesPreferences = true;
  }
  if (pref?.heightMinCm != null || pref?.heightMaxCm != null) {
    and.push({ heightCm: { ...(pref.heightMinCm != null ? { gte: pref.heightMinCm } : {}), ...(pref.heightMaxCm != null ? { lte: pref.heightMaxCm } : {}) } });
    usesPreferences = true;
  }
  const religions = [...new Set(stringList.parse(pref?.religions ?? []).map((r) => normalizeReligion(r) ?? "Other"))];
  const religion = religionWhere(religions);
  if (religion) {
    and.push(religion);
    usesPreferences = true;
  }
  const marital = maritalList.parse(pref?.maritalStatuses ?? []);
  if (marital.length) {
    and.push({ maritalStatus: { in: marital } });
    usesPreferences = true;
  }
  return { ...(await page(viewer, { AND: and }, pageNo)), usesPreferences };
}

/** Choices for the city and education filters: only values that live profiles actually have. */
export async function filterOptions(viewer: Viewer): Promise<{ cities: string[]; educations: string[] }> {
  const where = visibleTo(viewer);
  const [cities, educations] = await Promise.all([
    db.profile.findMany({ where: { ...where, city: { not: null } }, distinct: ["city"], select: { city: true }, orderBy: { city: "asc" } }),
    db.profile.findMany({
      where: { ...where, highestEducation: { not: null } },
      distinct: ["highestEducation"],
      select: { highestEducation: true },
      orderBy: { highestEducation: "asc" },
    }),
  ]);
  return {
    cities: cities.map((c) => c.city).filter((c): c is string => Boolean(c)),
    educations: educations.map((e) => e.highestEducation).filter((e): e is string => Boolean(e)),
  };
}
