import type { NextRequest } from "next/server";
import { AppError, ok, parseJson, route } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import { requireUser } from "@/server/auth/session";
import { profileUpdateSchema } from "@/lib/validation/profile";
import { getMyProfile, profileCompleteness, updateMyProfile } from "@/server/services/profile.service";

/** GET /api/v1/me/profile — the signed-in member's own profile (every field: it is their own). */
export const GET = route(async (req: NextRequest) => {
  const auth = await requireUser(req);
  const profile = await getMyProfile(auth.id);
  if (!profile) throw new AppError(ErrorCode.NOT_FOUND, "You do not have a matrimony profile.", 404);
  const res = ok({ profile, completeness: profileCompleteness(profile) });
  res.headers.set("Cache-Control", "private, no-store");
  return res;
});

/** PATCH /api/v1/me/profile — save the profile form. Changes to a live profile show straight away; a live profile must stay complete. */
export const PATCH = route(async (req: NextRequest) => {
  const auth = await requireUser(req);
  const input = await parseJson(req, profileUpdateSchema);
  const result = await updateMyProfile(auth.id, input);
  const profile = await getMyProfile(auth.id);
  return ok({ status: result.status, completeness: profile ? profileCompleteness(profile) : null });
});
