import type { NextRequest } from "next/server";
import { z } from "zod";
import { ok, parseJson, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { PHOTO_VISIBILITY } from "@/lib/validation/profile";
import { setPhotoVisibility } from "@/server/services/photo.service";

const schema = z.object({ visibility: z.enum(PHOTO_VISIBILITY) });

/** PATCH /api/v1/me/photos/visibility — { visibility: "ALL_MEMBERS" | "PAID_MEMBERS" }. No new review needed. */
export const PATCH = route(async (req: NextRequest) => {
  const user = await requireUser(req);
  const { visibility } = await parseJson(req, schema);
  return ok(await setPhotoVisibility(user.id, visibility));
});
