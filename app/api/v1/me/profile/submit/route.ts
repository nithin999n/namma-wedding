import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { submitMyProfile } from "@/server/services/profile.service";

/** POST /api/v1/me/profile/submit — send a complete profile to the team for review. */
export const POST = route(async (req: NextRequest) => {
  const auth = await requireUser(req);
  await submitMyProfile(auth.id);
  return ok({ status: "PENDING_REVIEW" });
});
