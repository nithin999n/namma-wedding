import "server-only";
import sharp from "sharp";
import { cacheLife, cacheTag, revalidateTag } from "next/cache";
import { db } from "@/server/db";
import { isProduction } from "@/server/env";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import { ageFrom } from "@/lib/profile-format";
import { normalizeReligion } from "@/lib/validation/profile";
import { SHOWCASE_PAGE_SIZE, type PreviewSettings, type ShowcaseFilters } from "@/lib/validation/showcase";
import { livePhotosOrder } from "@/server/photos/refs";
import { getStorage } from "@/server/providers/storage";
import { fileKey } from "@/server/services/photo.service";
import { religionWhere } from "@/server/services/search.service";
import type { Gender, Prisma } from "@/generated/prisma/client";

/**
 * Public preview of member profiles for visitors who are not logged in (home page and /browse).
 *
 * Only members who opted in, with a live profile and an active account, are ever shown; never admins, and
 * never the demo members in production. A preview carries ONLY first name, age, city, religion, occupation
 * and profile ID (plus a photo reference) — no last name, contact details, birth date, family or income.
 */

export const SHOWCASE_TAG = "showcase";

/** Drop cached previews now (a member turned the preview off, was hidden or blocked, changed a photo...). */
export function revalidateShowcase(): void {
  try {
    revalidateTag(SHOWCASE_TAG, { expire: 0 });
  } catch {
    // Outside a request (scripts, tests): nothing is cached there.
  }
}

/** What a visitor sees in a photo slot: the main photo clearly (if the member allowed it), blurred, or none. */
export type VisitorPhoto = { kind: "CLEAR"; id: string } | { kind: "BLURRED"; id: string } | { kind: "NONE" };

export interface PreviewCard {
  profileCode: string;
  firstName: string;
  age: number;
  city: string | null;
  religion: string | null;
  occupation: string | null;
  /** Not shown; used for the "register free" link (who the visitor is looking for). */
  gender: Gender;
  photo: VisitorPhoto;
}

export interface PreviewPage {
  items: PreviewCard[];
  total: number;
  page: number;
  pageCount: number;
}

/** The one rule for who may appear publicly. */
export function showcaseWhere(): Prisma.ProfileWhereInput {
  return {
    showInPreview: true,
    status: "LIVE",
    pausedAt: null,
    user: { status: "ACTIVE", role: "USER", ...(isProduction() ? { isDemo: false } : {}) },
  };
}

const previewSelect = {
  profileCode: true,
  firstName: true,
  dateOfBirth: true,
  city: true,
  state: true,
  religion: true,
  occupation: true,
  gender: true,
  publishedAt: true,
  showPhotoToVisitors: true,
  photoVisibility: true,
  photos: { where: { status: "LIVE" }, orderBy: [...livePhotosOrder], take: 1, select: { id: true } },
} as const satisfies Prisma.ProfileSelect;

type PreviewRow = Prisma.ProfileGetPayload<{ select: typeof previewSelect }>;

/** Clear only when the member chose it AND their photos are not limited to paid members. */
const photoIsClear = (p: Pick<PreviewRow, "showPhotoToVisitors" | "photoVisibility">) =>
  p.showPhotoToVisitors && p.photoVisibility === "ALL_MEMBERS";

function toPreview(r: PreviewRow, today: Date): PreviewCard {
  const cover = r.photos[0];
  return {
    profileCode: r.profileCode,
    firstName: r.firstName,
    age: ageFrom(r.dateOfBirth, today),
    city: r.city ?? r.state,
    religion: normalizeReligion(r.religion),
    occupation: r.occupation,
    gender: r.gender,
    photo: !cover ? { kind: "NONE" } : photoIsClear(r) ? { kind: "CLEAR", id: cover.id } : { kind: "BLURRED", id: cover.id },
  };
}

/** Home page "Recently joined": newest first, brides and grooms alternating. Cached for a few minutes. */
export async function recentlyJoined(perGender = 6): Promise<PreviewCard[]> {
  "use cache";
  cacheTag(SHOWCASE_TAG);
  cacheLife("minutes");

  const newest = (gender: Gender) =>
    db.profile.findMany({
      where: { ...showcaseWhere(), gender },
      select: previewSelect,
      orderBy: [{ publishedAt: "desc" }, { id: "asc" }],
      take: perGender,
    });
  const [women, men] = await Promise.all([newest("FEMALE"), newest("MALE")]);
  const today = new Date();
  const mixed: PreviewRow[] = [];
  for (let i = 0; i < Math.max(women.length, men.length); i++) {
    // Whoever published more recently goes first in each pair.
    const pair = [women[i], men[i]].filter((x): x is PreviewRow => Boolean(x));
    pair.sort((a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0));
    mixed.push(...pair);
  }
  return mixed.map((r) => toPreview(r, today));
}

/** /browse: opted-in profiles with simple filters, newest first. */
export async function browsePreviews(f: ShowcaseFilters): Promise<PreviewPage> {
  const and: Prisma.ProfileWhereInput[] = [showcaseWhere()];
  if (f.lookingFor) and.push({ gender: f.lookingFor });
  const religion = religionWhere(f.religion ? [f.religion] : []);
  if (religion) and.push(religion);
  if (f.city) and.push({ city: f.city });
  const where = { AND: and };
  const [total, rows] = await Promise.all([
    db.profile.count({ where }),
    db.profile.findMany({
      where,
      select: previewSelect,
      orderBy: [{ publishedAt: "desc" }, { id: "asc" }],
      skip: (f.page - 1) * SHOWCASE_PAGE_SIZE,
      take: SHOWCASE_PAGE_SIZE,
    }),
  ]);
  const today = new Date();
  return {
    items: rows.map((r) => toPreview(r, today)),
    total,
    page: f.page,
    pageCount: Math.max(1, Math.ceil(total / SHOWCASE_PAGE_SIZE)),
  };
}

/** One preview (the page behind a card), or null if the member is not (or no longer) shown publicly. */
export async function getPreview(profileCode: string): Promise<PreviewCard | null> {
  const row = await db.profile.findFirst({ where: { ...showcaseWhere(), profileCode: profileCode.toUpperCase() }, select: previewSelect });
  return row ? toPreview(row, new Date()) : null;
}

/** Cities that opted-in profiles actually have (for the /browse city filter). */
export async function previewCities(): Promise<string[]> {
  "use cache";
  cacheTag(SHOWCASE_TAG);
  cacheLife("minutes");
  const rows = await db.profile.findMany({
    where: { ...showcaseWhere(), city: { not: null } },
    distinct: ["city"],
    select: { city: true },
    orderBy: { city: "asc" },
  });
  return rows.map((r) => r.city).filter((c): c is string => Boolean(c));
}

/**
 * A photo for a visitor. Only the main photo of a profile shown publicly, and only its thumbnail. Unless the
 * member chose "show my photo clearly", it is shrunk to a few pixels and blurred on the server, so the real
 * photo never reaches the visitor (a CSS blur could simply be switched off).
 */
export async function readVisitorPhoto(photoId: string): Promise<{ data: Buffer; blurred: boolean }> {
  const notFound = () => new AppError(ErrorCode.NOT_FOUND, "Photo not found.", 404);
  const photo = await db.photo.findFirst({
    where: { id: photoId, status: "LIVE", profile: showcaseWhere() },
    select: {
      storageKey: true,
      profile: {
        select: {
          showPhotoToVisitors: true,
          photoVisibility: true,
          photos: { where: { status: "LIVE" }, orderBy: [...livePhotosOrder], take: 1, select: { id: true } },
        },
      },
    },
  });
  if (!photo || photo.profile.photos[0]?.id !== photoId) throw notFound();
  const thumb = await getStorage().get(fileKey(photo.storageKey, "th"));
  if (!thumb) throw notFound();
  if (photoIsClear(photo.profile)) return { data: thumb, blurred: false };
  const data = await sharp(thumb).resize(16, 20, { fit: "cover" }).blur(1.2).webp({ quality: 50 }).toBuffer();
  return { data, blurred: true };
}

// ─── Member settings ─────────────────────────────────────────

export async function getPreviewSettings(userId: string): Promise<PreviewSettings & { previewConsentAt: string | null }> {
  const p = await db.profile.findUnique({ where: { userId }, select: { showInPreview: true, showPhotoToVisitors: true, previewConsentAt: true } });
  if (!p) throw new AppError(ErrorCode.NOT_FOUND, "You do not have a matrimony profile.", 404);
  return { showInPreview: p.showInPreview, showPhotoToVisitors: p.showPhotoToVisitors, previewConsentAt: p.previewConsentAt?.toISOString() ?? null };
}

/** Turn the public preview (and the clear photo) on or off. Takes effect at once. */
export async function updatePreviewSettings(userId: string, s: PreviewSettings): Promise<PreviewSettings> {
  const current = await db.profile.findUnique({ where: { userId }, select: { id: true, showInPreview: true } });
  if (!current) throw new AppError(ErrorCode.NOT_FOUND, "You do not have a matrimony profile.", 404);
  await db.profile.update({
    where: { id: current.id },
    data: {
      showInPreview: s.showInPreview,
      showPhotoToVisitors: s.showPhotoToVisitors,
      ...(s.showInPreview && !current.showInPreview ? { previewConsentAt: new Date() } : {}),
    },
  });
  revalidateShowcase();
  return s;
}
