import "server-only";
import type { PhotoRef } from "@/lib/photo-rules";
import type { PhotoVisibility, Prisma } from "@/generated/prisma/client";

/** Live photos in the order others see them: the main photo first, then the member's order. */
export const livePhotosOrder = [{ isPrimary: "desc" }, { sortOrder: "asc" }, { createdAt: "asc" }] as const satisfies Prisma.PhotoOrderByWithRelationInput[];

/** Add to a Profile select to get what a card needs to show its photo. */
export const coverPhotoSelect = {
  photoVisibility: true,
  photos: { where: { status: "LIVE" }, orderBy: [...livePhotosOrder], take: 1, select: { id: true } },
} as const satisfies Prisma.ProfileSelect;

/**
 * Which photo another member may see. Only live photos are ever considered (never ones the team removed). For "paid members only"
 * profiles, free viewers get PAID_ONLY and no photo id, so they cannot even ask for the file.
 */
export function photoRef(p: { photoVisibility: PhotoVisibility; photos: Array<{ id: string }> }, viewerIsPaid: boolean): PhotoRef {
  const cover = p.photos[0];
  if (!cover) return { kind: "NONE" };
  if (p.photoVisibility === "PAID_MEMBERS" && !viewerIsPaid) return { kind: "PAID_ONLY" };
  return { kind: "PHOTO", id: cover.id };
}
