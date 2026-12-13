import "server-only";
import { randomBytes } from "node:crypto";
import { db } from "@/server/db";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import { MAX_PHOTOS, type PhotoSize } from "@/lib/photo-rules";
import type { AuthUser } from "@/server/auth/session";
import { getStorage } from "@/server/providers/storage";
import { sendNotification } from "@/server/providers/email";
import { photoRejectedEmail } from "@/server/emails/notification-emails";
import { PhotoFileError, processPhoto } from "@/server/photos/image";
import { enforceRateLimits, RateRules } from "@/server/services/rate-limit.service";
import { getActiveSubscription } from "@/server/services/membership.service";
import type { PhotoVisibility } from "@/generated/prisma/client";

// ─── Files ───────────────────────────────────────────────────

/** Random, unguessable base name. The original file name is never used or stored. */
function newStorageKey(): string {
  const id = randomBytes(16).toString("hex");
  return `photos/${id.slice(0, 2)}/${id}`;
}

const fileKey = (storageKey: string, size: PhotoSize) => `${storageKey}.${size}.webp`;

async function removeFiles(storageKey: string): Promise<void> {
  const storage = getStorage();
  await Promise.all([storage.delete(fileKey(storageKey, "lg")), storage.delete(fileKey(storageKey, "th"))]);
}

// ─── The member's own photos ────────────────────────────────

export interface MyPhoto {
  id: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  rejectionReason: string | null;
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

/** The member's photos in their order. The owner sees every status, with the reason if one was rejected. */
export async function listMyPhotos(userId: string): Promise<MyPhotos> {
  const profile = await myProfile(userId);
  const photos = await db.photo.findMany({
    where: { profileId: profile.id },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: { id: true, status: true, rejectionReason: true, isPrimary: true, width: true, height: true },
  });
  return { photos, visibility: profile.photoVisibility, max: MAX_PHOTOS };
}

const tooMany = () =>
  new AppError(ErrorCode.CONFLICT, `You can have up to ${MAX_PHOTOS} photos. Delete one to add another.`, 409);

/**
 * Upload one photo. The file is checked by its contents, resized into a large WebP and a thumbnail with
 * all metadata (EXIF, GPS) removed, and saved under a random name. It waits for admin approval before
 * anyone else can see it. The member's first photo becomes the main photo.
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
      const existing = await tx.photo.findMany({ where: { profileId: profile.id }, select: { sortOrder: true, isPrimary: true } });
      if (existing.length >= MAX_PHOTOS) throw tooMany();
      await tx.photo.create({
        data: {
          profileId: profile.id,
          storageKey,
          width: processed.width,
          height: processed.height,
          sizeBytes: processed.large.length,
          isPrimary: !existing.some((p) => p.isPrimary),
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
    select: { id: true, profileId: true, storageKey: true, isPrimary: true },
  });
  if (!photo) throw new AppError(ErrorCode.NOT_FOUND, "Photo not found.", 404);
  return photo;
}

/** Delete a photo and its files. If it was the main photo, the next one in order becomes the main photo. */
export async function deleteMyPhoto(userId: string, photoId: string): Promise<MyPhotos> {
  const photo = await ownPhoto(userId, photoId);
  await db.$transaction(async (tx) => {
    await tx.photo.delete({ where: { id: photo.id } });
    const rest = await tx.photo.findMany({
      where: { profileId: photo.profileId },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: { id: true, isPrimary: true },
    });
    const needsPrimary = !rest.some((p) => p.isPrimary);
    for (const [i, p] of rest.entries()) {
      await tx.photo.update({ where: { id: p.id }, data: { sortOrder: i, ...(needsPrimary && i === 0 ? { isPrimary: true } : {}) } });
    }
  });
  await removeFiles(photo.storageKey).catch((err: unknown) => console.error("[photos] could not delete files:", err));
  return listMyPhotos(userId);
}

/** Choose the main photo (shown on cards and first on the profile). */
export async function setPrimaryPhoto(userId: string, photoId: string): Promise<MyPhotos> {
  const photo = await ownPhoto(userId, photoId);
  await db.$transaction([
    db.photo.updateMany({ where: { profileId: photo.profileId, isPrimary: true }, data: { isPrimary: false } }),
    db.photo.update({ where: { id: photo.id }, data: { isPrimary: true } }),
  ]);
  return listMyPhotos(userId);
}

/** New order of all the member's photos. The list must contain each of their photos exactly once. */
export async function reorderMyPhotos(userId: string, ids: string[]): Promise<MyPhotos> {
  const profile = await myProfile(userId);
  const current = await db.photo.findMany({ where: { profileId: profile.id }, select: { id: true } });
  const same = ids.length === current.length && new Set(ids).size === ids.length && current.every((p) => ids.includes(p.id));
  if (!same) throw new AppError(ErrorCode.CONFLICT, "Your photos changed in another window. Please refresh and try again.", 409);
  await db.$transaction(ids.map((id, i) => db.photo.update({ where: { id }, data: { sortOrder: i } })));
  return listMyPhotos(userId);
}

/** Who can see the photos. Does not send the profile back for review. */
export async function setPhotoVisibility(userId: string, visibility: PhotoVisibility): Promise<MyPhotos> {
  const profile = await myProfile(userId);
  await db.profile.update({ where: { id: profile.id }, data: { photoVisibility: visibility } });
  return listMyPhotos(userId);
}

/** The owner's main photo (any status) for their own dashboard and profile page. */
export async function myMainPhoto(userId: string): Promise<{ id: string; status: MyPhoto["status"] } | null> {
  return db.photo.findFirst({
    where: { profile: { userId }, status: { not: "REJECTED" } },
    orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }],
    select: { id: true, status: true },
  });
}

// ─── Serving ─────────────────────────────────────────────────

const opposite = (g: "MALE" | "FEMALE") => (g === "MALE" ? "FEMALE" : "MALE");

/**
 * Who may see a photo:
 * - its owner (any status) and admins
 * - other members: only an APPROVED photo of a profile they can see in search (approved, active account,
 *   opposite gender), and for "paid members only" profiles only while they have a paid membership.
 * Everything else is answered as "not found", so photo ids cannot be probed.
 */
async function mayView(viewer: AuthUser, photo: { status: string; profile: { userId: string; status: string; gender: "MALE" | "FEMALE"; photoVisibility: PhotoVisibility; user: { status: string } } }): Promise<boolean> {
  if (viewer.role === "ADMIN" || photo.profile.userId === viewer.id) return true;
  if (photo.status !== "APPROVED") return false;
  const p = photo.profile;
  if (p.status !== "APPROVED" || p.user.status !== "ACTIVE") return false;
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
      profile: { select: { userId: true, status: true, gender: true, photoVisibility: true, user: { select: { status: true } } } },
    },
  });
  if (!photo || !(await mayView(viewer, photo))) throw new AppError(ErrorCode.NOT_FOUND, "Photo not found.", 404);
  const data = await getStorage().get(fileKey(photo.storageKey, size));
  if (!data) throw new AppError(ErrorCode.NOT_FOUND, "Photo not found.", 404);
  return data;
}

// ─── Admin review ────────────────────────────────────────────

export interface PendingPhoto {
  id: string;
  createdAt: string;
  width: number;
  height: number;
  isPrimary: boolean;
  profileCode: string;
  fullName: string;
  gender: "MALE" | "FEMALE";
  profileStatus: "DRAFT" | "PENDING_REVIEW" | "APPROVED" | "REJECTED";
  email: string;
}

/** Oldest first. Admin-only data. */
export async function listPendingPhotos(limit = 30): Promise<PendingPhoto[]> {
  const rows = await db.photo.findMany({
    where: { status: "PENDING", profile: { user: { status: "ACTIVE" } } },
    orderBy: { createdAt: "asc" },
    take: limit,
    select: {
      id: true, createdAt: true, width: true, height: true, isPrimary: true,
      profile: { select: { profileCode: true, firstName: true, lastName: true, gender: true, status: true, user: { select: { email: true } } } },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    createdAt: r.createdAt.toISOString(),
    width: r.width,
    height: r.height,
    isPrimary: r.isPrimary,
    profileCode: r.profile.profileCode,
    fullName: `${r.profile.firstName} ${r.profile.lastName}`.trim(),
    gender: r.profile.gender,
    profileStatus: r.profile.status,
    email: r.profile.user.email,
  }));
}

/** Approve a photo, or reject it with a reason the member sees (and is emailed). */
export async function reviewPhoto(params: {
  adminId: string;
  photoId: string;
  decision: "APPROVE" | "REJECT";
  reason?: string | null;
}): Promise<void> {
  const reason = params.reason?.trim() || null;
  if (params.decision === "REJECT" && !reason) {
    throw new AppError(ErrorCode.VALIDATION_ERROR, "Please give a reason so the member knows what to change.", 400, {
      fields: { reason: "Required when rejecting" },
    });
  }
  const { count } = await db.photo.updateMany({
    where: { id: params.photoId, status: "PENDING" },
    data: {
      status: params.decision === "APPROVE" ? "APPROVED" : "REJECTED",
      rejectionReason: params.decision === "REJECT" ? reason : null,
      reviewedAt: new Date(),
      reviewedById: params.adminId,
    },
  });
  if (count === 0) {
    const exists = await db.photo.findUnique({ where: { id: params.photoId }, select: { id: true } });
    if (!exists) throw new AppError(ErrorCode.NOT_FOUND, "Photo not found.", 404);
    throw new AppError(ErrorCode.CONFLICT, "This photo is no longer waiting for review.", 409);
  }
  if (params.decision === "REJECT") {
    const owner = await db.photo.findUniqueOrThrow({
      where: { id: params.photoId },
      select: { profile: { select: { firstName: true, user: { select: { email: true } } } } },
    });
    sendNotification(photoRejectedEmail({ to: owner.profile.user.email, name: owner.profile.firstName, reason: reason ?? "" }));
  }
}
