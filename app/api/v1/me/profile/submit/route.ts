import type { NextRequest } from "next/server";
import { z } from "zod";
import { ok, parseJson, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { submitMyProfile } from "@/server/services/profile.service";

const submitSchema = z.object({ consent: z.boolean().default(false) });

/**
 * POST /api/v1/me/profile/submit — send a complete profile to the team for review.
 * Body: { consent: true } — the member confirms the details are true and agrees to the profile being shown.
 */
export const POST = route(async (req: NextRequest) => {
  const auth = await requireUser(req);
  const input = await parseJson(req, submitSchema);
  await submitMyProfile(auth.id, input.consent);
  return ok({ status: "PENDING_REVIEW" });
});
