/** Photo rules shared by the upload form (early, friendly checks) and the server (the real checks). */

export const MAX_PHOTOS = 6;
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
export const MAX_PHOTO_MB = MAX_PHOTO_BYTES / (1024 * 1024);

/** What the file picker offers. HEIC/HEIF are iPhone photos; some browsers report them with an empty type. */
export const PHOTO_ACCEPT = "image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif";

const ALLOWED_EXTENSIONS = ["jpg", "jpeg", "png", "webp", "heic", "heif"];
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", ""];

/** Quick check in the browser before uploading. The server still checks the real file contents. */
export function photoFileProblem(file: { name: string; type: string; size: number }): string | null {
  const ext = file.name.toLowerCase().split(".").pop() ?? "";
  if (!ALLOWED_TYPES.includes(file.type.toLowerCase()) || !ALLOWED_EXTENSIONS.includes(ext)) {
    return `"${file.name}" is not a JPG, PNG, WEBP or HEIC photo.`;
  }
  if (file.size > MAX_PHOTO_BYTES) return `"${file.name}" is larger than ${MAX_PHOTO_MB} MB.`;
  if (file.size === 0) return `"${file.name}" is empty.`;
  return null;
}

export type PhotoSize = "lg" | "th";

/** The only URL a photo is ever shown from: an access-checked route that serves the processed WebP. */
export const photoUrl = (id: string, size: PhotoSize) => `/api/v1/photos/${id}/${size}`;

/** The same photo for an admin (own route: needs the admin session with the authenticator step). */
export const adminPhotoUrl = (id: string, size: PhotoSize) => `/api/v1/admin/photos/${id}/${size}`;

/** A member's main photo in the public preview (no login): server-blurred unless they chose to show it clearly. */
export const visitorPhotoUrl = (id: string) => `/api/v1/public/photos/${id}`;

/**
 * What another member's photo slot shows:
 * - PHOTO: a live photo they are allowed to see
 * - PAID_ONLY: live photos exist but are for paid members (a blurred placeholder, no photo id is sent)
 * - NONE: no live photo
 */
export type PhotoRef = { kind: "PHOTO"; id: string } | { kind: "PAID_ONLY" } | { kind: "NONE" };
