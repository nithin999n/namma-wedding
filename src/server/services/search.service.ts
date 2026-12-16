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
import { getActiveSubscription, runningSubscriptionWhere } from "@/server/services/membership.service";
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
  /** Their plan highlights their profile: shown first in search and matches, with a gold badge. */
  highlighted: boolean;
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
  /** The member hid their own profile for a while (Account settings). */
  paused: boolean;
  /** Has an active paid membership (decides "paid members only" photos). */
  isPaid: boolean;
}

export async function getViewer(userId: string): Promise<Viewer> {
  const [profile, sub] = await Promise.all([
    db.profile.findUnique({ where: { userId }, select: { id: true, gender: true, status: true, pausedAt: true } }),
    getActiveSubscription(userId),
  ]);
  if (!profile) {
    throw new AppError(ErrorCode.NOT_FOUND, "You need a matrimony profile to browse members.", 404);
  }
  return {
    userId,
    profileId: profile.id,
    gender: profile.gender,
    profileStatus: profile.status,
    paused: profile.pausedAt !== null,
    isPaid: sub !== null,
  };
}

const opposite = (g: Gender): Gender => (g === "MALE" ? "FEMALE" : "MALE");

/**
 * Who a member may ever see: live profiles of the opposite gender whose account is active
 * (never drafts, profiles the team or member reports have hidden or blocked, or profiles their owner has
 * hidden for a while), and never someone either of them has blocked.
 * Shared by search, matches, the profile page, interests and messages, so the rule lives in one place.
 */
export function visibleTo(viewer: Pick<Viewer, "userId" | "gender">): Prisma.ProfileWhereInput {
  return {
    status: "LIVE",
    pausedAt: null,
    gender: opposite(viewer.gender),
    userId: { not: viewer.userId },
    user: {
      status: "ACTIVE",
      blocksMade: { none: { blockedId: viewer.userId } },
      blockedBy: { none: { blockerId: viewer.userId } },
    },
  };
}

/** Profiles whose running plan highlights them (the "highlightProfile" perk). */
export function highlightedWhere(now = new Date()): Prisma.ProfileWhereInput {
  return { user: { subscriptions: { some: { ...runningSubscriptionWhere(now), plan: { highlightProfile: true } } } } };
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

export function toCard(r: CardRow, viewerIsPaid: boolean, today = new Date(), highlighted = false): ProfileCard {
  return {
    profileCode: r.profileCode,
    firstName: r.firstName,
    age: ageFrom(r.dateOfBirth, today),
    city: r.city,
    state: r.state,
    religion: normalizeReligion(r.religion),
    motherTongue: r.motherTongue,
    photo: photoRef(r, viewerIsPaid),
    highlighted,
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

/**
 * One page of results. Members whose plan highlights their profile come first (newest first among them),
 * then everyone else (newest first). The two groups are counted and paged as one list.
 */
async function page(viewer: Viewer, where: Prisma.ProfileWhereInput, pageNo: number): Promise<ProfilePage> {
  const now = new Date();
  const top: Prisma.ProfileWhereInput = { AND: [where, highlightedWhere(now)] };
  const rest: Prisma.ProfileWhereInput = { AND: [where, { NOT: highlightedWhere(now) }] };
  const orderBy = [{ publishedAt: "desc" as const }, { id: "asc" as const }];
  const [total, topCount] = await Promise.all([db.profile.count({ where }), db.profile.count({ where: top })]);

  const skip = (pageNo - 1) * PAGE_SIZE;
  const topRows =
    skip < topCount ? await db.profile.findMany({ where: top, select: cardSelect, orderBy, skip, take: PAGE_SIZE }) : [];
  const restTake = PAGE_SIZE - topRows.length;
  const restRows =
    restTake > 0
      ? await db.profile.findMany({ where: rest, select: cardSelect, orderBy, skip: Math.max(0, skip - topCount), take: restTake })
      : [];
  return {
    items: [...topRows.map((r) => toCard(r, viewer.isPaid, now, true)), ...restRows.map((r) => toCard(r, viewer.isPaid, now, false))],
    total,
    page: pageNo,
    pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
  };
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
