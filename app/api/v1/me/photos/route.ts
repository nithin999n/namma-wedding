import type { NextRequest } from "next/server";
import { AppError, ok, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { ErrorCode } from "@/lib/api-types";
import { MAX_PHOTO_BYTES, MAX_PHOTO_MB } from "@/lib/photo-rules";
import { listMyPhotos, uploadPhoto } from "@/server/services/photo.service";

/** Room for the multipart wrapping around a full-size photo. */
const MAX_BODY_BYTES = MAX_PHOTO_BYTES + 256 * 1024;

const tooLarge = () => new AppError(ErrorCode.VALIDATION_ERROR, `Photos can be up to ${MAX_PHOTO_MB} MB.`, 413, { fields: { file: `Up to ${MAX_PHOTO_MB} MB` } });

/** GET /api/v1/me/photos — the member's photos (every status), order and who can see them. */
export const GET = route(async (req: NextRequest) => {
  const user = await requireUser(req);
  return ok(await listMyPhotos(user.id));
});

/**
 * POST /api/v1/me/photos — multipart/form-data with one `file` (JPG, PNG, WEBP or HEIC, up to 5 MB).
 * Returns the updated list. The new photo waits for admin approval.
 */
export const POST = route(async (req: NextRequest) => {
  const user = await requireUser(req);
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY_BYTES) throw tooLarge();

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new AppError(ErrorCode.VALIDATION_ERROR, "Please choose a photo to upload.", 400, { fields: { file: "Required" } });
  }
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) {
    throw new AppError(ErrorCode.VALIDATION_ERROR, "Please choose a photo to upload.", 400, { fields: { file: "Required" } });
  }
  if (file.size > MAX_PHOTO_BYTES) throw tooLarge();
  const data = await uploadPhoto(user, Buffer.from(await file.arrayBuffer()));
  return ok(data, { status: 201 });
});
