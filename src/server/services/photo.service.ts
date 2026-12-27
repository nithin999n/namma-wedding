import "server-only";
import { randomBytes } from "node:crypto";
import { db } from "@/server/db";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import { MAX_PHOTOS, type PhotoSize } from "@/lib/photo-rules";
import type { AuthUser } from "@/server/auth/session";
import { getStorage } from "@/server/providers/storage";
import { blockedEitherWay } from "@/server/services/block.service";
import { sendNotification } from "@/server/providers/email";
import { photoRemovedEmail } from "@/server/emails/notification-emails";
import { PhotoFileError, processPhoto } from "@/server/photos/image";
import { enforceRateLimits, RateRules } from "@/server/services/rate-limit.service";
import { getActiveSubscription } from "@/server/services/membership.service";
import { logAdminAction } from "@/server/services/admin-log.service";
import { revalidateShowcase } from "@/server/services/showcase.service";
import type { PhotoTab } from "@/lib/validation/admin";
import { REPORT_REASON_LABELS } from "@/lib/validation/report";
import type { PhotoStatus, PhotoVisibility, Prisma, ProfileStatus } from "@/generated/prisma/client";

// ─── Files ───────────────────────────────────────────────────

/** Random, unguessable base name. The original file name is never used or stored. */
function newStorageKey(): string {
  const id = randomBytes(16).toString("hex");
  return `photos/${id.slice(0, 2)}/${id}`;
}

export const fileKey = (storageKey: string, size: PhotoSize) => `${storageKey}.${size}.webp`;

async function removeFiles(storageKey: string): Promise<void> {
  const storage = getStorage();
  await Promise.all([storage.delete(fileKey(storageKey, "lg")), storage.delete(fileKey(storageKey, "th"))]);
}

// ─── The member's own photos ────────────────────────────────

export interface MyPhoto {
  id: string;
  status: PhotoStatus;
  /** Why the team removed it (REMOVED only). */
  removedReason: string | null;
  isPrimary: boolean;
  width: number;
  height: number;
}

export interface MyPhotos {
  photos: MyPhoto[];
  visibility: PhotoVisibility;
  max: number;
}

async function myProfile(userId: string) {
  const profile = await db.profile.findUnique({ where: { userId }, select: { id: true, photoVisibility: true } });
  if (!profile) throw new AppError(ErrorCode.NOT_FOUND, "You do not have a matrimony profile.", 404);
  return profile;
}

/** The member's photos in their order. The owner also sees photos the team removed, with the reason. */
export async function listMyPhotos(userId: string): Promise<MyPhotos> {
  const profile = await myProfile(userId);
  const photos = await db.photo.findMany({
    where: { profileId: profile.id },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: { id: true, status: true, removedReason: true, isPrimary: true, width: true, height: true },
  });
  return { photos, visibility: profile.photoVisibility, max: MAX_PHOTOS };
}

const tooMany = () =>
  new AppError(ErrorCode.CONFLICT, `You can have up to ${MAX_PHOTOS} photos. Delete one to add another.`, 409);

/**
 * Upload one photo. The file is checked by its contents, resized into a large WebP and a thumbnail with
 * all metadata (EXIF, GPS) removed, and saved under a random name. It is live straight away (the team
 * spot-checks new photos and can remove one). The first photo, or the first after a removed main photo,
 * becomes the main photo.
 */
export async function uploadPhoto(user: AuthUser, file: Buffer): Promise<MyPhotos> {
  await enforceRateLimits([[RateRules.photoUploadEmail, user.email]]);
  const profile = await myProfile(user.id);
  // Cheap check first, so a full profile does not cost any image processing.
  if ((await db.photo.count({ where: { profileId: profile.id } })) >= MAX_PHOTOS) throw tooMany();

  let processed;
  try {
    processed = await processPhoto(file);
  } catch (err) {
    if (err instanceof PhotoFileError) {
      throw new AppError(ErrorCode.UNSUPPORTED_MEDIA_TYPE, err.message, 415, { fields: { file: err.message } });
    }
    throw err;
  }

  const storageKey = newStorageKey();
  const storage = getStorage();
  await storage.put(fileKey(storageKey, "lg"), processed.large, "image/webp");
  await storage.put(fileKey(storageKey, "th"), processed.thumb, "image/webp");

  try {
    await db.$transaction(async (tx) => {
      // Lock the profile row so two uploads at once cannot both pass the limit.
      await tx.$queryRaw`SELECT id FROM \`Profile\` WHERE id = ${profile.id} FOR UPDATE`;
      const existing = await tx.photo.findMany({ where: { profileId: profile.id }, select: { sortOrder: true, isPrimary: true, status: true } });
      if (existing.length >= MAX_PHOTOS) throw tooMany();
      const needsPrimary = !existing.some((p) => p.isPrimary && p.status === "LIVE");
      if (needsPrimary) await tx.photo.updateMany({ where: { profileId: profile.id, isPrimary: true }, data: { isPrimary: false } });
      await tx.photo.create({
        data: {
          profileId: profile.id,
          storageKey,
          width: processed.width,
          height: processed.height,
          sizeBytes: processed.large.length,
          isPrimary: needsPrimary,
          sortOrder: existing.reduce((max, p) => Math.max(max, p.sortOrder + 1), 0),
        },
      });
    });
  } catch (err) {
    await removeFiles(storageKey).catch(() => undefined);
    throw err;
  }
  return listMyPhotos(user.id);
}

async function ownPhoto(userId: string, photoId: string) {
  const photo = await db.photo.findFirst({
    where: { id: photoId, profile: { userId } },
    select: { id: true, profileId: true, storageKey: true, isPrimary: true, status: true },
  });
  if (!photo) throw new AppError(ErrorCode.NOT_FOUND, "Photo not found.", 404);
  return photo;
}

/** Makes the first live photo (in the member's order) the main photo, if no live photo is. */
async function ensureLivePrimary(tx: Pick<typeof db, "photo">, profileId: string): Promise<void> {
  const photos = await tx.photo.findMany({
    where: { profileId },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: { id: true, isPrimary: true, status: true },
  });
  if (photos.some((p) => p.isPrimary && p.status === "LIVE")) return;
  const next = photos.find((p) => p.status === "LIVE");
  await tx.photo.updateMany({ where: { profileId, isPrimary: true }, data: { isPrimary: false } });
  if (next) await tx.photo.update({ where: { id: next.id }, data: { isPrimary: true } });
}

/** Delete a photo and its files. If it was the main photo, the next live one in order becomes the main photo. */
export async function deleteMyPhoto(userId: string, photoId: string): Promise<MyPhotos> {
  const photo = await ownPhoto(userId, photoId);
  await db.$transaction(async (tx) => {
    await tx.photo.delete({ where: { id: photo.id } });
    const rest = await tx.photo.findMany({
      where: { profileId: photo.profileId },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: { id: true },
    });
    for (const [i, p] of rest.entries()) await tx.photo.update({ where: { id: p.id }, data: { sortOrder: i } });
    await ensureLivePrimary(tx, photo.profileId);
  });
  await removeFiles(photo.storageKey).catch((err: unknown) => console.error("[photos] could not delete files:", err));
  revalidateShowcase();
  return listMyPhotos(userId);
}

/** Choose the main photo (shown on cards and first on the profile). */
export async function setPrimaryPhoto(userId: string, photoId: string): Promise<MyPhotos> {
  const photo = await ownPhoto(userId, photoId);
  if (photo.status !== "LIVE") {
    throw new AppError(ErrorCode.CONFLICT, "Our team removed this photo, so it cannot be your main photo. Please delete it.", 409);
  }
  await db.$transaction([
    db.photo.updateMany({ where: { profileId: photo.profileId, isPrimary: true }, data: { isPrimary: false } }),
    db.photo.update({ where: { id: photo.id }, data: { isPrimary: true } }),
  ]);
  revalidateShowcase();
  return listMyPhotos(userId);
}

/** New order of all the member's photos. The list must contain each of their photos exactly once. */
export async function reorderMyPhotos(userId: string, ids: string[]): Promise<MyPhotos> {
  const profile = await myProfile(userId);
  const current = await db.photo.findMany({ where: { profileId: profile.id }, select: { id: true } });
  const same = ids.length === current.length && new Set(ids).size === ids.length && current.every((p) => ids.includes(p.id));
  if (!same) throw new AppError(ErrorCode.CONFLICT, "Your photos changed in another window. Please refresh and try again.", 409);
  await db.$transaction(ids.map((id, i) => db.photo.update({ where: { id }, data: { sortOrder: i } })));
  revalidateShowcase();
  return listMyPhotos(userId);
}

/** Who can see the photos. */
export async function setPhotoVisibility(userId: string, visibility: PhotoVisibility): Promise<MyPhotos> {
  const profile = await myProfile(userId);
  await db.profile.update({ where: { id: profile.id }, data: { photoVisibility: visibility } });
  revalidateShowcase();
  return listMyPhotos(userId);
}

/** Account deletion: every photo of the profile, rows and files. Returns how many were removed. */
export async function removeAllPhotos(profileId: string): Promise<number> {
  const photos = await db.photo.findMany({ where: { profileId }, select: { id: true, storageKey: true } });
  await db.photo.deleteMany({ where: { profileId } });
  for (const ph of photos) {
    await removeFiles(ph.storageKey).catch((err: unknown) => {
      console.error("[photos] could not delete files for a deleted account:", err instanceof Error ? err.message : err);
    });
  }
  return photos.length;
}

/** The owner's main live photo for their own dashboard and profile page. */
export async function myMainPhoto(userId: string): Promise<{ id: string; status: MyPhoto["status"] } | null> {
  return db.photo.findFirst({
    where: { profile: { userId }, status: "LIVE" },
    orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }],
    select: { id: true, status: true },
  });
}

// ─── Serving ─────────────────────────────────────────────────

const opposite = (g: "MALE" | "FEMALE") => (g === "MALE" ? "FEMALE" : "MALE");

/**
 * Who may see a photo:
 * - its owner (any status). Admins use their own route (/api/v1/admin/photos), which needs the authenticator step.
 * - other members: only a LIVE photo (not removed by the team) of a profile they can see in search (live,
 *   active account, opposite gender), and for "paid members only" profiles only while they have a paid membership.
 * Everything else is answered as "not found", so photo ids cannot be probed.
 */
async function mayView(viewer: AuthUser, photo: { status: string; profile: { userId: string; status: string; pausedAt: Date | null; gender: "MALE" | "FEMALE"; photoVisibility: PhotoVisibility; user: { status: string } } }): Promise<boolean> {
  if (photo.profile.userId === viewer.id) return true;
  if (photo.status !== "LIVE") return false;
  const p = photo.profile;
  if (p.status !== "LIVE" || p.pausedAt !== null || p.user.status !== "ACTIVE") return false;
  if (await blockedEitherWay(viewer.id, p.userId)) return false;
  const own = await db.profile.findUnique({ where: { userId: viewer.id }, select: { gender: true } });
  if (!own || p.gender !== opposite(own.gender)) return false;
  if (p.photoVisibility === "PAID_MEMBERS") return (await getActiveSubscription(viewer.id)) !== null;
  return true;
}

/** The processed WebP for an allowed viewer. Only ever the large image or the thumbnail, never an original. */
export async function readPhoto(viewer: AuthUser, photoId: string, size: PhotoSize): Promise<Buffer> {
  const photo = await db.photo.findUnique({
    where: { id: photoId },
    select: {
      storageKey: true,
      status: true,
      profile: { select: { userId: true, status: true, pausedAt: true, gender: true, photoVisibility: true, user: { select: { status: true } } } },
    },
  });
  if (!photo || !(await mayView(viewer, photo))) throw new AppError(ErrorCode.NOT_FOUND, "Photo not found.", 404);
  const data = await getStorage().get(fileKey(photo.storageKey, size));
  if (!data) throw new AppError(ErrorCode.NOT_FOUND, "Photo not found.", 404);
  return data;
}

// ─── Admin: spot-check new photos, remove with a reason ──────

/** Any member's photo for an admin: private and removed ones too, while the file exists. */
export async function readPhotoForAdmin(photoId: string, size: PhotoSize): Promise<Buffer> {
  const photo = await db.photo.findUnique({ where: { id: photoId }, select: { storageKey: true } });
  const data = photo ? await getStorage().get(fileKey(photo.storageKey, size)) : null;
  if (!data) throw new AppError(ErrorCode.NOT_FOUND, "Photo not found.", 404);
  return data;
}

export interface NewPhoto {
  id: string;
  userId: string;
  createdAt: string;
  removed: boolean;
  removedReason: string | null;
  /** "Paid members only" */
  privateToPaid: boolean;
  /** Reasons of the member's open reports. */
  openReports: string[];
  isPrimary: boolean;
  profileId: string;
  profileCode: string;
  fullName: string;
  gender: "MALE" | "FEMALE";
  profileStatus: ProfileStatus;
  email: string;
}

/** Newest live photos first, so the team can spot-check what members add. Admin-only data. */
export async function listNewPhotos(limit = 48): Promise<NewPhoto[]> {
  return photoRows({ status: "LIVE", profile: { user: { status: { not: "DELETED" } } } }, 0, limit);
}

export const PHOTOS_PAGE_SIZE = 24;
const NEW_PHOTO_DAYS = 7;

/**
 * /admin/photos: every member photo, newest first. "Reported" shows the live photos of members with an open report
 * (members report a profile, not one picture). "Removed" shows the ones the team took down.
 */
export async function photoGallery(tab: PhotoTab, page: number, now = new Date()) {
  const member = { user: { status: { not: "DELETED" as const } } };
  const wheres: Record<PhotoTab, Prisma.PhotoWhereInput> = {
    all: { status: "LIVE", profile: member },
    new: { status: "LIVE", createdAt: { gte: new Date(now.getTime() - NEW_PHOTO_DAYS * 86_400_000) }, profile: member },
    reported: { status: "LIVE", profile: { user: { ...member.user, reportsAgainst: { some: { status: "OPEN" } } } } },
    removed: { status: "REMOVED", profile: member },
  };
  const [all, fresh, reported, removed, items] = await Promise.all([
    db.photo.count({ where: wheres.all }), db.photo.count({ where: wheres.new }), db.photo.count({ where: wheres.reported }), db.photo.count({ where: wheres.removed }),
    photoRows(wheres[tab], (page - 1) * PHOTOS_PAGE_SIZE, PHOTOS_PAGE_SIZE),
  ]);
  const counts: Record<PhotoTab, number> = { all, new: fresh, reported, removed };
  return { items, counts, total: counts[tab], page, pageCount: Math.max(1, Math.ceil(counts[tab] / PHOTOS_PAGE_SIZE)) };
}

async function photoRows(where: Prisma.PhotoWhereInput, skip: number, take: number): Promise<NewPhoto[]> {
  const rows = await db.photo.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip,
    take,
    select: {
      id: true, createdAt: true, isPrimary: true, status: true, removedReason: true,
      profile: {
        select: {
          id: true, userId: true, profileCode: true, firstName: true, lastName: true, gender: true, status: true, photoVisibility: true,
          user: { select: { email: true, reportsAgainst: { where: { status: "OPEN" }, select: { reason: true } } } },
        },
      },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    userId: r.profile.userId,
    removed: r.status === "REMOVED",
    removedReason: r.removedReason,
    privateToPaid: r.profile.photoVisibility === "PAID_MEMBERS",
    openReports: [...new Set(r.profile.user.reportsAgainst.map((x) => REPORT_REASON_LABELS[x.reason]))],
    createdAt: r.createdAt.toISOString(),
    isPrimary: r.isPrimary,
    profileId: r.profile.id,
    profileCode: r.profile.profileCode,
    fullName: `${r.profile.firstName} ${r.profile.lastName}`.trim(),
    gender: r.profile.gender,
    profileStatus: r.profile.status,
    email: r.profile.user.email,
  }));
}

/**
 * Remove a photo: nobody but its owner (and admins) can see it any more. The member sees the reason under
 * the photo and is emailed it. The files are kept until the member deletes the photo, so they can see
 * which one it was. A removed main photo hands "main photo" to the next live one.
 */
export async function removePhoto(params: { adminId: string; photoId: string; reason: string }): Promise<void> {
  const reason = params.reason.trim();
  if (!reason) {
    throw new AppError(ErrorCode.VALIDATION_ERROR, "Please give a reason so the member knows why.", 400, {
      fields: { reason: "Required" },
    });
  }
  const photo = await db.photo.findUnique({
    where: { id: params.photoId },
    select: { profileId: true, profile: { select: { firstName: true, profileCode: true, userId: true, user: { select: { email: true } } } } },
  });
  if (!photo) throw new AppError(ErrorCode.NOT_FOUND, "Photo not found.", 404);
  const removed = await db.$transaction(async (tx) => {
    const { count } = await tx.photo.updateMany({
      where: { id: params.photoId, status: "LIVE" },
      data: { status: "REMOVED", removedReason: reason, removedAt: new Date(), removedById: params.adminId },
    });
    if (count === 1) await ensureLivePrimary(tx, photo.profileId);
    return count === 1;
  });
  if (!removed) throw new AppError(ErrorCode.CONFLICT, "This photo was already removed.", 409);
  await logAdminAction({
    adminId: params.adminId,
    action: "PHOTO_REMOVE",
    targetUserId: photo.profile.userId,
    targetLabel: `${photo.profile.profileCode} · photo ${params.photoId}`,
    detail: `Reason: ${reason}`,
  });
  revalidateShowcase();
  sendNotification(photoRemovedEmail({ to: photo.profile.user.email, name: photo.profile.firstName, reason }));
}
